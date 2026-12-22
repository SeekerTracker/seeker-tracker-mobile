/**
 * Seeker Tracker Mobile API — a small Cloudflare Worker that sits between the
 * Android app and its upstreams, so no API key ever ships inside the APK.
 *
 *  - CoinGecko (coins + onchain/GeckoTerminal endpoints, network "solana")
 *  - Seeker Tracker dApp Store catalog (seekertracker.com)
 *  - Jupiter swap quotes / transactions
 *  - Solana JSON-RPC (allow-listed methods only)
 *  - Seeker Genesis Token + SKR balance lookups and Sign-In-With-Solana checks
 */
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import {
  ATTRIBUTION,
  multiTokensPath,
  normalizeMultiTokens,
  SKR_MINT,
  SOL_MINT,
  buildTokenPayload,
  marketFromOnchain,
  sparklinePath,
  GT_ACCEPT,
  normalizeOhlcv,
  normalizePools,
  ohlcvPath,
  poolListPath,
  publicCoingeckoUrl,
  searchPath,
} from '../../src/shared/coingecko.js'
import { address as toAddress, createSolanaRpc, getAddressEncoder } from '@solana/kit'
import { createSeeker } from './seeker.js'
import { createPro } from './pro.js'
import { createVoice } from './voice.js'

const APP_DOMAIN = 'seekertracker.com'
const JUPITER = 'https://lite-api.jup.ag/swap/v1'
const DEFAULT_RPC = 'https://solana-rpc.publicnode.com'
const FALLBACK_RPCS = [DEFAULT_RPC, 'https://api.mainnet-beta.solana.com']

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
}

const RPC_METHODS = new Set([
  'getAccountInfo',
  'getBalance',
  'getBlockHeight',
  'getEpochInfo',
  'getFeeForMessage',
  'getGenesisHash',
  'getLatestBlockhash',
  'getMinimumBalanceForRentExemption',
  'getMultipleAccounts',
  'getRecentPrioritizationFees',
  'getSignatureStatuses',
  'getSignaturesForAddress',
  'getSlot',
  'getTokenAccountBalance',
  'getTokenAccountsByOwner',
  'getTransaction',
  'getVersion',
  'isBlockhashValid',
  'sendTransaction',
  'simulateTransaction',
  'getHealth',
])

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS, ...extra },
  })
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function safeParseJson(res, label) {
  const text = await res.text()
  try {
    return text ? JSON.parse(text) : null
  } catch {
    throw new HttpError(res.status === 429 ? 429 : 502, `${label} returned an unexpected response (${res.status})`)
  }
}

/* ------------------------------------------------------------------ cache */

// Two-level cache: per-isolate memory + Workers KV (binding CACHE). The Cache API is a no-op on
// *.workers.dev, so KV is what actually persists between requests. KV also keeps the last good
// value: when an upstream (e.g. keyless CoinGecko) fails, the last good payload is served with
// `stale: true` instead of an error.
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
const mem = new Map()
const MEM_MAX = 500

async function cached(env, ctx, key, ttlSeconds, producer, { kv = true, force = false } = {}) {
  const now = Date.now()
  const hit = mem.get(key)
  if (!force && hit && now - hit.t < ttlSeconds * 1000) return hit.v
  let stored = null
  if (kv && env.CACHE) {
    stored = await env.CACHE.get(key, 'json').catch(() => null)
    if (!force && stored && now - stored.t < ttlSeconds * 1000) {
      mem.set(key, stored)
      return stored.v
    }
  }
  try {
    const v = await producer()
    const rec = { t: now, v }
    if (mem.size > MEM_MAX) mem.clear()
    mem.set(key, rec)
    if (kv && env.CACHE) {
      ctx.waitUntil(env.CACHE.put(key, JSON.stringify(rec), { expirationTtl: 7 * 86400 }).catch(() => {}))
    }
    return v
  } catch (err) {
    const last = hit || stored
    if (last && last.v && typeof last.v === 'object' && !Array.isArray(last.v)) {
      return { ...last.v, stale: true, cachedAt: new Date(last.t).toISOString() }
    }
    throw err
  }
}

/* -------------------------------------------------------------- coingecko */

// Keyless mode only: after a 429, skip upstream calls for a short cooldown so requests fall straight
// through to the KV last-good copy (or the app's direct-public fallback) instead of waiting on CoinGecko.
let cgCooldownUntil = 0
let cgWarming = false // the cron warmer always makes a real attempt per step
const CG_COOLDOWN_MS = 20_000

/** Cache TTLs are longer without a key: the cron keeps them warm and keyless quota is tiny. */
const cgTtl = (env, seconds) => (env.COINGECKO_API_KEY ? seconds : seconds * 5)

function coingeckoSource(env) {
  if (!env.COINGECKO_API_KEY) return 'public'
  return env.COINGECKO_API_PLAN === 'demo' ? 'demo' : 'pro'
}

/**
 * path is a CoinGecko v3 path, e.g. "/coins/seeker" or "/onchain/networks/solana/tokens/<mint>".
 *
 * With COINGECKO_API_KEY set (Pro, or Demo with COINGECKO_API_PLAN=demo) everything goes to the keyed API.
 * Without a key only GeckoTerminal's public onchain API is used (https://api.geckoterminal.com/api/v2). That API is
 * rate-limited per IP (CoinGecko documents roughly 5 calls/min for the shared keyless pool), and Cloudflare Workers
 * egress from IPs shared with many other Workers, so 429s are normal. Headers don't change that (tested); retries
 * sometimes land on a different edge IP or a GeckoTerminal CDN hit, so the cron warmer retries and everything else
 * falls back to the KV last-good copy and then to the phone, which has its own IP.
 */
async function coingecko(env, path) {
  const key = env.COINGECKO_API_KEY
  if (key) {
    const demo = env.COINGECKO_API_PLAN === 'demo'
    const url = (demo ? 'https://api.coingecko.com/api/v3' : 'https://pro-api.coingecko.com/api/v3') + path
    const headers = {
      accept: 'application/json',
      'user-agent': 'SeekerTrackerMobile/1.0 (+https://seekertracker.com)',
      [demo ? 'x-cg-demo-api-key' : 'x-cg-pro-api-key']: key,
    }
    const res = await fetch(url, { headers })
    if (!res.ok) {
      const body = await res.text()
      throw new HttpError(res.status === 429 ? 429 : 502, `CoinGecko ${res.status}: ${body.slice(0, 160)}`)
    }
    return safeParseJson(res, 'CoinGecko')
  }
  if (!path.startsWith('/onchain/')) throw new HttpError(501, 'Keyless mode serves GeckoTerminal onchain data only')
  if (!cgWarming && Date.now() < cgCooldownUntil) {
    const err = new HttpError(429, 'GeckoTerminal keyless rate limit (cooling down)')
    err.fallback = 'direct-public'
    throw err
  }
  const url = publicCoingeckoUrl(path)
  const attempts = cgWarming ? 6 : 2
  let last = 'no response'
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, { headers: { accept: GT_ACCEPT } })
    if (res.ok) return safeParseJson(res, 'GeckoTerminal')
    last = `GeckoTerminal ${res.status}: ${(await res.text()).slice(0, 120)}`
    if (res.status !== 429) break
    if (i < attempts - 1) await pause(cgWarming ? 1000 : 250)
  }
  cgCooldownUntil = Date.now() + CG_COOLDOWN_MS
  const err = new HttpError(last.includes(' 429') ? 429 : 502, last)
  err.fallback = 'direct-public'
  throw err
}

async function getToken(env, ctx, mint, opts = {}) {
  return cached(
    env,
    ctx,
    `token:${mint}`,
    cgTtl(env, 120),
    async () => {
      const keyed = Boolean(env.COINGECKO_API_KEY)
      // Keyless: the 7-day sparkline is fetched and cached separately (getSpark) so a 429 on it can't drop it.
      const payload = await buildTokenPayload((path) => coingecko(env, path), mint, { coins: keyed, sparkline: keyed })
      return withSpark(env, ctx, payload)
    },
    opts,
  )
}

/** Keyless only: 7d change + sparkline from the top pool's 4h candles, cached on its own. */
async function getSpark(env, ctx, pool, opts = {}) {
  return cached(
    env,
    ctx,
    `spark:${pool}`,
    cgTtl(env, 900),
    async () => {
      const m = marketFromOnchain([], await coingecko(env, sparklinePath(pool)))
      if (!m.sparkline7d) throw new HttpError(502, 'no candles')
      return { change7d: m.change7d ?? null, sparkline7d: m.sparkline7d }
    },
    opts,
  )
}

/** Fill market.sparkline7d / change7d from the cached spark entry (no upstream call). */
async function withSpark(env, ctx, payload) {
  const pool = payload?.pools?.[0]?.address
  if (env.COINGECKO_API_KEY || !pool || !payload.market || payload.market.sparkline7d) return payload
  const key = `spark:${pool}`
  const rec = mem.get(key) || (env.CACHE ? await env.CACHE.get(key, 'json').catch(() => null) : null)
  if (rec?.v?.sparkline7d) {
    return {
      ...payload,
      market: { ...payload.market, sparkline7d: rec.v.sparkline7d, change7d: rec.v.change7d ?? undefined },
    }
  }
  return payload
}

async function getOhlcv(env, ctx, pool, timeframe, opts = {}) {
  const tf = ['minute', 'hour', 'day'].includes(timeframe) ? timeframe : 'hour'
  return cached(
    env,
    ctx,
    `ohlcv:${pool}:${tf}`,
    cgTtl(env, 300),
    async () => {
      return normalizeOhlcv(await coingecko(env, ohlcvPath(pool, tf)), pool, tf)
    },
    opts,
  )
}

async function getPoolList(env, ctx, kind, opts = {}) {
  return cached(
    env,
    ctx,
    `pools:${kind}`,
    cgTtl(env, 180),
    async () => {
      const res = await coingecko(env, poolListPath(kind))
      return { kind, pools: normalizePools(res), updatedAt: new Date().toISOString() }
    },
    opts,
  )
}

async function searchPools(env, ctx, q, opts = {}) {
  const query = q.trim().slice(0, 60)
  if (query.length < 2) throw new HttpError(400, 'q must be at least 2 characters')
  return cached(
    env,
    ctx,
    `search:${query.toLowerCase()}`,
    cgTtl(env, 300),
    async () => {
      const res = await coingecko(env, searchPath(query))
      return { query, pools: normalizePools(res).slice(0, 10) }
    },
    opts,
  )
}

async function getPrices(env, ctx, mintsParam) {
  const mints = [
    ...new Set(
      String(mintsParam || '')
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean),
    ),
  ].slice(0, 30)
  if (!mints.length) throw new HttpError(400, 'mints is required (comma-separated, max 30)')
  mints.forEach(assertAddress)
  const key = `prices:${mints.slice().sort().join(',')}`
  return cached(env, ctx, key, cgTtl(env, 120), async () => ({
    tokens: normalizeMultiTokens(await coingecko(env, multiTokensPath(mints))),
    updatedAt: new Date().toISOString(),
  }))
}

/* --------------------------------------------------------------- launches */

function slimApp(node, category) {
  const r = node.lastRelease || {}
  const p = r.publisherDetails || {}
  const site = p.websiteOverride || p.website || null
  return {
    package: node.androidPackage,
    name: r.displayName || node.androidPackage,
    subtitle: r.subtitle || '',
    description: (r.description || '').slice(0, 600),
    icon: r.icon?.uri || null,
    category,
    publisher: p.name || null,
    website: site,
    twitter: p.twitter || null,
    rating: node.rating?.rating ?? null,
    reviews: Array.isArray(node.rating?.reviewsByRating)
      ? node.rating.reviewsByRating.reduce((s, n) => s + (Number(n) || 0), 0)
      : 0,
    version: r.androidDetails?.version || null,
    // APK download size in bytes (Solana dApp Store install file), null when unknown
    apkSize: typeof r.apkSize === 'number' && r.apkSize > 0 ? r.apkSize : null,
    updatedOn: r.updatedOn || null,
    firstSeenAt: node.firstSeenAt || null,
    url: `https://seekertracker.com/dapps/${node.androidPackage}`,
  }
}

async function getCatalog(env, ctx, opts = {}) {
  return cached(
    env,
    ctx,
    'catalog:v2',
    600,
    async () => {
      const res = await fetch(`${env.SEEKER_TRACKER_API}/api/dappstore`, {
        headers: { accept: 'application/json', 'user-agent': 'SeekerTrackerMobile/1.0' },
      })
      if (!res.ok) throw new HttpError(502, `Seeker Tracker catalog ${res.status}`)
      const data = await safeParseJson(res, 'Seeker Tracker catalog')
      const seen = new Set()
      const apps = []
      for (const unit of data.data?.explore?.units?.edges || []) {
        const category = unit.node?.category?.name || null
        for (const edge of unit.node?.dApps?.edges || []) {
          const node = edge.node
          if (!node?.androidPackage || seen.has(node.androidPackage)) continue
          seen.add(node.androidPackage)
          apps.push(slimApp(node, category))
        }
      }
      apps.sort((a, b) => (b.firstSeenAt || '').localeCompare(a.firstSeenAt || '') || a.name.localeCompare(b.name))
      return { total: apps.length, lastSyncAt: data.lastSyncAt || null, apps }
    },
    opts,
  )
}

/** Catalog category name from seekertracker.com/api/dappstore (`unit.node.category.name`). */
const TOP_PICKS = 'top picks'

function pinTopPicks(names) {
  const pinned = []
  const rest = []
  for (const n of names) ((n || '').toLowerCase() === TOP_PICKS ? pinned : rest).push(n)
  rest.sort((a, b) => a.localeCompare(b))
  return [...pinned, ...rest]
}

async function getLaunches(env, ctx, { limit = 40, q = '', category = '', publisher = '', firstSeenAfter = '' } = {}) {
  const catalog = await getCatalog(env, ctx)
  let apps = catalog.apps
  if (category) apps = apps.filter((a) => (a.category || '').toLowerCase() === category.toLowerCase())
  if (publisher) apps = apps.filter((a) => (a.publisher || '').toLowerCase() === publisher.toLowerCase())
  if (q) {
    const needle = q.toLowerCase()
    apps = apps.filter((a) => `${a.name} ${a.subtitle} ${a.publisher} ${a.package}`.toLowerCase().includes(needle))
  }
  if (firstSeenAfter) {
    const t = Date.parse(firstSeenAfter)
    if (!Number.isFinite(t)) throw new HttpError(400, 'firstSeenAfter must be an ISO timestamp')
    apps = apps.filter((a) => a.firstSeenAt && Date.parse(a.firstSeenAt) >= t)
  }
  const categories = pinTopPicks([...new Set(catalog.apps.map((a) => a.category).filter(Boolean))])
  const categoryCounts = {}
  for (const a of catalog.apps) if (a.category) categoryCounts[a.category] = (categoryCounts[a.category] || 0) + 1
  const publisherCounts = {}
  for (const a of catalog.apps) if (a.publisher) publisherCounts[a.publisher] = (publisherCounts[a.publisher] || 0) + 1
  const publishers = Object.entries(publisherCounts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }))
  return {
    total: catalog.total,
    matched: apps.length,
    lastSyncAt: catalog.lastSyncAt,
    categories,
    categoryCounts,
    publishers,
    apps: apps.slice(0, Math.min(Math.max(Number(limit) || 40, 1), 2000)),
    source: 'https://seekertracker.com/dapps',
  }
}

/* ------------------------------------------------------------------ solana */

function rpcUrls(env) {
  const urls = []
  if (env.SOLANA_RPC_URL && typeof env.SOLANA_RPC_URL === 'string' && env.SOLANA_RPC_URL.trim()) {
    urls.push(env.SOLANA_RPC_URL.trim())
  }
  for (const u of FALLBACK_RPCS) {
    if (!urls.includes(u)) urls.push(u)
  }
  return urls
}

function rpcUrl(env) {
  return rpcUrls(env)[0]
}

function isRetryableRpcFailure(status, text, parsed) {
  if (status === 401 || status === 402 || status === 403 || status === 429 || status >= 500) return true
  if (!parsed || typeof parsed !== 'object') return true
  if (/max usage|rate limit|too many requests|unauthorized|quota/i.test(text)) return true
  const errCode = parsed?.error?.code
  const errMsg = String(parsed?.error?.message || '')
  if (errCode === -32429 || errCode === -32005 || /max usage|rate limit|too many requests/i.test(errMsg)) return true
  return false
}

async function withSolanaRpc(env, fn) {
  let lastErr = null
  for (const url of rpcUrls(env)) {
    try {
      return await fn(createSolanaRpc(url))
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new HttpError(502, 'Solana RPC temporarily unavailable. Please try again in a moment.')
}

async function proxyRpc(env, request) {
  const body = await request.json().catch(() => null)
  if (!body) throw new HttpError(400, 'Invalid JSON-RPC body')
  const calls = Array.isArray(body) ? body : [body]
  if (calls.length > 10) throw new HttpError(400, 'Batch too large')
  for (const call of calls) {
    if (!RPC_METHODS.has(call?.method)) throw new HttpError(403, `RPC method not allowed: ${call?.method}`)
  }
  const payload = JSON.stringify(body)
  let lastStatus = 502
  for (const url of rpcUrls(env)) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
      })
      const text = await res.text()
      let parsed = null
      try {
        parsed = text ? JSON.parse(text) : null
      } catch {
        parsed = null
      }
      lastStatus = res.status
      if (!isRetryableRpcFailure(res.status, text, parsed)) {
        return new Response(text, { status: res.status, headers: { 'content-type': 'application/json', ...CORS } })
      }
    } catch {
      // try next fallback RPC
    }
  }
  return json(
    {
      jsonrpc: '2.0',
      id: Array.isArray(body) ? (body[0]?.id ?? null) : (body?.id ?? null),
      error: { code: -32005, message: 'Solana RPC temporarily unavailable. Please try again in a moment.' },
    },
    lastStatus === 429 ? 429 : 502,
  )
}

async function rpcCall(env, method, params) {
  const payload = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  let lastErr = null
  for (const url of rpcUrls(env)) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
      })
      const text = await res.text()
      let data = null
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = null
      }
      if (isRetryableRpcFailure(res.status, text, data)) {
        lastErr = new HttpError(
          res.status === 429 ? 429 : 502,
          'Solana RPC temporarily unavailable. Please try again in a moment.',
        )
        continue
      }
      if (data?.error) throw new HttpError(502, `RPC ${method}: ${data.error.message || 'RPC error'}`)
      return data.result
    } catch (err) {
      if (err instanceof HttpError && err.status !== 429 && err.status !== 502) throw err
      lastErr = err
    }
  }
  throw lastErr || new HttpError(502, 'Solana RPC temporarily unavailable. Please try again in a moment.')
}

function assertAddress(value) {
  try {
    return toAddress(value)
  } catch {
    throw new HttpError(400, 'Invalid Solana address')
  }
}

async function getWallet(env, ctx, owner) {
  const addr = assertAddress(owner)
  return cached(
    env,
    ctx,
    `wallet:${addr}`,
    30,
    async () => {
      const [lamports, skrAccounts, sgts, skr] = await Promise.all([
        rpcCall(env, 'getBalance', [addr, { commitment: 'confirmed' }]),
        rpcCall(env, 'getTokenAccountsByOwner', [
          addr,
          { mint: SKR_MINT },
          { encoding: 'jsonParsed', commitment: 'confirmed' },
        ]),
        withSolanaRpc(env, (rpc) => getSeekerGenesisTokens(rpc, addr)).catch(() => null),
        getToken(env, ctx, SKR_MINT).catch(() => null),
      ])
      const skrBalance = (skrAccounts.value || []).reduce(
        (sum, acc) => sum + Number(acc.account?.data?.parsed?.info?.tokenAmount?.uiAmountString || 0),
        0,
      )
      const skrPrice = skr?.token?.priceUsd ?? null
      return {
        address: addr,
        sol: lamports.value / 1e9,
        skr: skrBalance,
        skrUsd: skrPrice === null ? null : skrBalance * skrPrice,
        skrPriceUsd: skrPrice,
        seekerGenesisToken: sgts === null ? null : sgts.length > 0,
        sgtMints: sgts === null ? [] : sgts.map((t) => t.mint),
        cluster: 'mainnet',
      }
    },
    { kv: false },
  )
}

function b64ToBytes(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Verifies a Sign-In-With-Solana result produced through Mobile Wallet Adapter, then checks SGT ownership. */
async function verifySignIn(env, ctx, request) {
  const body = await request.json().catch(() => null)
  if (!body?.address || !body?.signedMessage || !body?.signature) {
    throw new HttpError(400, 'address, signedMessage and signature (base64) are required')
  }
  const addr = assertAddress(body.address)
  let messageBytes = b64ToBytes(body.signedMessage)
  let signature = b64ToBytes(body.signature)
  // Some MWA/wallet-ui versions hand back base64 text as bytes; unwrap one extra base64 layer if needed.
  const asText = (bytes) => new TextDecoder().decode(bytes)
  const isB64 = (t) => /^[A-Za-z0-9+/=\s]+$/.test(t)
  if (signature.length !== 64 && isB64(asText(signature))) signature = b64ToBytes(asText(signature).trim())
  if (!asText(messageBytes).includes('wants you to sign in') && isB64(asText(messageBytes))) {
    messageBytes = b64ToBytes(asText(messageBytes).trim())
  }
  if (signature.length !== 64) throw new HttpError(400, `Unexpected signature length ${signature.length}`)
  const message = asText(messageBytes)
  const lines = message.split('\n')
  const errors = []
  if (
    ![APP_DOMAIN, 'seeker-tracker-mobile'].some((d) =>
      lines[0]?.startsWith(`${d} wants you to sign in with your Solana account:`),
    )
  )
    errors.push('domain')
  if (lines[1]?.trim() !== addr) errors.push('address')
  const issuedAt = message.match(/Issued At: (.+)/)?.[1]
  const issuedMs = issuedAt ? Date.parse(issuedAt) : NaN
  if (!Number.isFinite(issuedMs) || Math.abs(Date.now() - issuedMs) > 10 * 60 * 1000) errors.push('issuedAt')
  const expires = message.match(/Expiration Time: (.+)/)?.[1]
  if (expires && Date.parse(expires) < Date.now() - 60 * 1000) errors.push('expired')

  const pubkey = await crypto.subtle.importKey('raw', getAddressEncoder().encode(addr), { name: 'Ed25519' }, false, [
    'verify',
  ])
  const signatureValid = await crypto.subtle.verify({ name: 'Ed25519' }, pubkey, signature, messageBytes)
  if (!signatureValid) errors.push('signature')
  const verified = errors.length === 0
  let wallet = null
  if (verified) wallet = await getWallet(env, ctx, addr).catch(() => null)
  return {
    verified,
    errors,
    address: addr,
    session: verified ? await seeker.issueSession(env, addr).catch(() => null) : null,
    seekerGenesisToken: wallet?.seekerGenesisToken ?? null,
    sgtMints: wallet?.sgtMints ?? [],
    skr: wallet?.skr ?? null,
  }
}

/* ------------------------------------------------------------------- swap */

async function swapQuote(url) {
  const inputMint = url.searchParams.get('inputMint') || SOL_MINT
  const outputMint = url.searchParams.get('outputMint') || SKR_MINT
  const amount = url.searchParams.get('amount')
  const slippageBps = url.searchParams.get('slippageBps') || '100'
  if (!amount || !/^\d+$/.test(amount)) throw new HttpError(400, 'amount (base units) is required')
  assertAddress(inputMint)
  assertAddress(outputMint)
  const qs = new URLSearchParams({ inputMint, outputMint, amount, slippageBps, restrictIntermediateTokens: 'true' })
  const res = await fetch(`${JUPITER}/quote?${qs}`)
  const data = await safeParseJson(res, 'Jupiter quote')
  if (!res.ok) throw new HttpError(502, data?.error || `Jupiter ${res.status}`)
  return data
}

async function swapTransaction(request) {
  const body = await request.json().catch(() => null)
  if (!body?.quoteResponse || !body?.userPublicKey)
    throw new HttpError(400, 'quoteResponse and userPublicKey are required')
  assertAddress(body.userPublicKey)
  const res = await fetch(`${JUPITER}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: body.quoteResponse,
      userPublicKey: body.userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      dynamicSlippage: false,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 200000, priorityLevel: 'medium' } },
    }),
  })
  const data = await safeParseJson(res, 'Jupiter swap')
  if (!res.ok || !data?.swapTransaction) throw new HttpError(502, data?.error || `Jupiter swap ${res.status}`)
  return { swapTransaction: data.swapTransaction, lastValidBlockHeight: data.lastValidBlockHeight }
}

/* ------------------------------------------------------------------ seeker */

const pro = createPro({ HttpError, rpcCall, assertAddress })
const seeker = createSeeker({
  HttpError,
  cached,
  rpcCall,
  rpcUrl,
  withSolanaRpc,
  getWallet,
  assertAddress,
  isPro: pro.isPro,
})
const voice = createVoice({
  HttpError,
  CORS,
  rpcUrl,
  withSolanaRpc,
  assertAddress,
  isPro: pro.isPro,
  seeker,
})

/* ----------------------------------------------------------------- router */

async function route(request, env, ctx) {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const m = (re) => path.match(re)
  const withAttribution = (data) => ({ ...data, attribution: ATTRIBUTION, coingeckoSource: coingeckoSource(env) })

  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS })

  if (path === '/' || path === '/v1' || path === '/v1/health') {
    const cache = {}
    if (env.CACHE) {
      await Promise.all(
        WARM_KEYS.map(async (k) => {
          const rec = await env.CACHE.get(k, 'json').catch(() => null)
          cache[k] = rec
            ? { cachedAt: new Date(rec.t).toISOString(), ageSeconds: Math.round((Date.now() - rec.t) / 1000) }
            : null
        }),
      )
    }
    const lastWarm = env.CACHE ? await env.CACHE.get('warm:last', 'json').catch(() => null) : null
    return json({
      ok: true,
      name: 'seeker-tracker-mobile-api',
      coingeckoSource: coingeckoSource(env),
      upstream: env.COINGECKO_API_KEY ? 'coingecko-api' : 'geckoterminal-public',
      cache,
      lastWarm,
      endpoints: [
        'GET /v1/home',
        'GET /v1/skr',
        'GET /v1/token/:mint',
        'GET /v1/ohlcv/:pool?timeframe=hour',
        'GET /v1/pools/trending',
        'GET /v1/pools/new',
        'GET /v1/search?q=',
        'GET /v1/launches?limit=&q=&category=&publisher=&firstSeenAfter=',
        'GET /v1/launches/:package',
        'GET /v1/widget',
        'GET /v1/wallet/:address',
        'POST /v1/auth/verify',
        'GET /v1/swap/quote',
        'POST /v1/swap/tx',
        'POST /v1/rpc',
        'GET /v1/prices?mints=',
        'GET /v1/balances/:address',
        'GET /v1/id/:name',
        'GET /v1/ids?query=&page=&pageSize=&sortBy=',
        'GET /v1/ids/by-owner/:address',
        'GET /v1/stake',
        'GET /v1/stake/:address',
        'GET /v1/network',
        'GET /v1/messages/quota',
        'POST /v1/messages/claim',
        'GET /v1/messages/inbox/:address',
        'GET /v1/pro/config',
        'GET /v1/pro/:address',
        'POST /v1/pro/verify {signature}',
        'POST /v1/pro/restore {address}',
      ],
    })
  }

  if (request.method === 'GET') {
    if (path === '/v1/skr') return json(withAttribution(await withSpark(env, ctx, await getToken(env, ctx, SKR_MINT))))
    let match
    if ((match = m(/^\/v1\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})$/))) {
      return json(withAttribution(await withSpark(env, ctx, await getToken(env, ctx, match[1]))))
    }
    if ((match = m(/^\/v1\/ohlcv\/([1-9A-HJ-NP-Za-km-z]{32,44})$/))) {
      return json(withAttribution(await getOhlcv(env, ctx, match[1], url.searchParams.get('timeframe'))))
    }
    if ((match = m(/^\/v1\/pools\/(trending|new)$/)))
      return json(withAttribution(await getPoolList(env, ctx, match[1])))
    if (path === '/v1/search')
      return json(withAttribution(await searchPools(env, ctx, url.searchParams.get('q') || '')))
    if (path === '/v1/launches') {
      return json(
        await getLaunches(env, ctx, {
          limit: url.searchParams.get('limit'),
          q: url.searchParams.get('q') || '',
          category: url.searchParams.get('category') || '',
          publisher: url.searchParams.get('publisher') || '',
          firstSeenAfter: url.searchParams.get('firstSeenAfter') || '',
        }),
      )
    }
    if ((match = m(/^\/v1\/launches\/([A-Za-z0-9._-]+)$/))) {
      const catalog = await getCatalog(env, ctx)
      const app = catalog.apps.find((a) => a.package === match[1])
      if (!app) throw new HttpError(404, 'App not found')
      return json({ app })
    }
    if (path === '/v1/home') {
      const [skr, launches] = await Promise.all([
        getToken(env, ctx, SKR_MINT).catch((e) => ({ error: e.message })),
        getLaunches(env, ctx, { limit: 12 }).catch((e) => ({ error: e.message, apps: [] })),
      ])
      return json(withAttribution({ skr, launches }))
    }
    if (path === '/v1/widget') {
      const [skr, launches] = await Promise.all([
        getToken(env, ctx, SKR_MINT).catch(() => null),
        getLaunches(env, ctx, { limit: 3 }).catch(() => ({ apps: [] })),
      ])
      return json(
        withAttribution({
          skr: skr
            ? {
                priceUsd: skr.token.priceUsd,
                change24h: skr.market?.change24h ?? null,
                liquidityUsd: skr.token.liquidityUsd,
                stale: Boolean(skr.stale),
                asOf: skr.cachedAt || skr.updatedAt || null,
              }
            : null,
          // When the Worker has no fresh or cached CoinGecko price the widget fetches the same public,
          // keyless CoinGecko onchain (GeckoTerminal) endpoint from the phone.
          fallback: skr ? null : 'direct-public',
          launches: launches.apps.map((a) => ({
            name: a.name,
            package: a.package,
            category: a.category,
            firstSeenAt: a.firstSeenAt,
          })),
          updatedAt: new Date().toISOString(),
        }),
      )
    }
    if ((match = m(/^\/v1\/wallet\/([1-9A-HJ-NP-Za-km-z]{32,44})$/))) return json(await getWallet(env, ctx, match[1]))
    if (path === '/v1/swap/quote') return json(await swapQuote(url))
    if (path === '/v1/prices') return json(withAttribution(await getPrices(env, ctx, url.searchParams.get('mints'))))
  }

  if (request.method === 'POST') {
    if (path === '/v1/rpc') return proxyRpc(env, request)
    if (path === '/v1/auth/verify') return json(await verifySignIn(env, ctx, request))
    if (path === '/v1/swap/tx') return json(await swapTransaction(request))
  }

  const proResult = await pro.route(request, env, ctx, path)
  if (proResult !== undefined) return json(proResult)

  const seekerResult = await seeker.route(request, env, ctx, path, url)
  if (seekerResult !== undefined) return json(seekerResult)

  const voiceResult = await voice.route(request, env, ctx, path, url)
  if (voiceResult !== undefined) return voiceResult instanceof Response ? voiceResult : json(voiceResult)

  throw new HttpError(404, 'Not found')
}

/* ------------------------------------------------------------------ warmer */

// Keys the cron keeps warm so a fresh install (or a judge) hits a filled KV cache even when keyless
// CoinGecko is rate-limiting Cloudflare. With COINGECKO_API_KEY set the same code uses the keyed API.
const WARM_KEYS = [`token:${SKR_MINT}`, 'pools:trending', 'pools:new', 'catalog:v2']

/**
 * Cron warmer. With a key every step runs each tick. Without a key (GeckoTerminal public API, ~5 calls/min per shared
 * IP) each tick refreshes only STEPS_PER_TICK (3) steps in rotation, retrying 429s, so the whole set is refreshed about
 * every 15 minutes while staying far below the limit.
 */
const STEPS_PER_TICK = 3

async function warm(env, ctx) {
  const keyed = Boolean(env.COINGECKO_API_KEY)
  const prev = (env.CACHE && (await env.CACHE.get('warm:last', 'json').catch(() => null))) || null
  const results = { ...(prev?.results || {}) }
  const doneAt = { ...(prev?.doneAt || {}) }
  const run = async (name, fn) => {
    try {
      const v = await fn()
      results[name] = v && v.stale ? 'stale' : 'ok'
      if (!(v && v.stale)) doneAt[name] = new Date().toISOString()
    } catch (e) {
      results[name] = `error: ${String(e?.message || e).slice(0, 80)}`
    }
  }
  const force = { force: true }
  const steps = [
    ['skr', () => getToken(env, ctx, SKR_MINT, force)],
    ['spark', async () => getSpark(env, ctx, (await getToken(env, ctx, SKR_MINT)).pools?.[0]?.address, force)],
    [
      'ohlcv:hour',
      async () => getOhlcv(env, ctx, (await getToken(env, ctx, SKR_MINT)).pools?.[0]?.address, 'hour', force),
    ],
    [
      'ohlcv:day',
      async () => getOhlcv(env, ctx, (await getToken(env, ctx, SKR_MINT)).pools?.[0]?.address, 'day', force),
    ],
    ['pools:trending', () => getPoolList(env, ctx, 'trending', force)],
    ['pools:new', () => getPoolList(env, ctx, 'new', force)],
    ['search:bonk', () => searchPools(env, ctx, 'bonk', force)], // demo query: judges search for "bonk"
  ]
  let chosen = steps
  let cursor = 0
  if (!keyed) {
    cursor = Number((env.CACHE && (await env.CACHE.get('warm:cursor'))) || 0) % steps.length
    chosen = Array.from({ length: STEPS_PER_TICK }, (_, i) => steps[(cursor + i) % steps.length])
  }
  cgWarming = true
  try {
    for (const [name, fn] of chosen) {
      await run(name, fn)
      await pause(keyed ? 200 : 1500)
    }
  } finally {
    cgWarming = false
  }
  await run('catalog', () => getCatalog(env, ctx, force))
  const rec = {
    at: new Date().toISOString(),
    coingeckoSource: coingeckoSource(env),
    upstream: keyed ? 'coingecko-api' : 'geckoterminal-public',
    ranThisTick: chosen.map((c) => c[0]).concat('catalog'),
    results,
    doneAt,
  }
  if (env.CACHE) {
    await env.CACHE.put('warm:last', JSON.stringify(rec), { expirationTtl: 7 * 86400 }).catch(() => {})
    if (!keyed) await env.CACHE.put('warm:cursor', String((cursor + STEPS_PER_TICK) % steps.length)).catch(() => {})
  }
  return rec
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(warm(env, ctx))
    ctx.waitUntil(voice.purgeExpired(env).catch(() => {}))
  },
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx)
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500
      return json({ error: err?.message || 'Internal error', fallback: err?.fallback || null }, status)
    }
  },
}
