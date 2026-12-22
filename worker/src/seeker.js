/**
 * Seeker features for the mobile API: Seeker ID (.skr) lookup and directory, SKR staking,
 * Seeker network activity, wallet balances, sign-in sessions and gated onchain memo messages.
 *
 * Data sources (no fabricated numbers):
 *  - .skr names: onchain via @solana-mobile/skr-domain (authoritative owner), directory and ranks
 *    from the Seeker Tracker public API (seekertracker.com/api/domains, /api/lookup).
 *  - SKR staking: onchain accounts of the SKR staking program (StakeConfig, GuardianDelegationPool,
 *    UserStake), plus staker count from seekertracker.com/api/skr/stakers.
 *  - Daily active Seekers: seekertracker.com/api/das (Seeker Tracker's DAS scanner).
 */
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { normalizeSkrName, resolveSkrDomain } from '@solana-mobile/skr-domain'
import { address as toAddress, createSolanaRpc, getAddressDecoder } from '@solana/kit'

export const TRACKER_MINT = 'ehipS3kn9GUSnEMgtB9RxCNBVfH5gTNRVxNtqFTBAGS'
export const TRACKER_DECIMALS = 9 // checked onchain (SPL Token mint, 9 decimals)
export const TRACKER_MIN_TO_MESSAGE = 100_000
export const FREE_MESSAGES_PER_SGT_PER_DAY = 3
export const MEMO_TAG = '[seekertracker]'

const STAKING_PROGRAM = 'SKRskrmtL83pcL4YqLWt6iPefDqwXQWHSw9S9vz94BZ'
const STAKE_CONFIG = '4HQy82s9CHTv1GsYKnANHMiHfhcqesYkK6sB3RDSYyqw'
const SHARE_PRECISION = 1_000_000_000n
const SKR_DIVISOR = 1e6
const USER_STAKE_SIZE = 169
const GUARDIAN_POOL_SIZE = 188
// Share price observed onchain in the Staked event of tx cwYLCV7jaq9QBggZwDgbEZtXxJs7uzMzKRyNwAEsXS8AkqUuLyzSDVQWTyisJMNvSuS8DZG3DSpWYfSk8y38wNt
// (block time 2026-09-16T05:33:06Z). Used as the baseline for the trailing staking yield until the
// Worker has its own daily snapshots older than 7 days.
const SHARE_PRICE_ANCHOR = { t: Date.parse('2026-09-16T05:33:06Z'), price: 1_139_766_368n, source: 'onchain-event' }

const SPL_TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
const addrDecoder = getAddressDecoder()
const readAddr = (d, o) => addrDecoder.decode(d.subarray(o, o + 32))
function readU(d, o, len) {
  let v = 0n
  for (let i = len - 1; i >= 0; i--) v = (v << 8n) | BigInt(d[o + i])
  return v
}
const u64 = (d, o) => readU(d, o, 8)
const u128 = (d, o) => readU(d, o, 16)
const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10)

function b64url(bytes) {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromB64url(s) {
  return b64ToBytes(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
}

export function createSeeker({ HttpError, cached, rpcCall, rpcUrl, withSolanaRpc, getWallet, assertAddress, isPro }) {
  /* ------------------------------------------------------------ seeker.com */
  async function st(env, path, timeoutMs = 15000) {
    const res = await fetch(`${env.SEEKER_TRACKER_API}${path}`, {
      headers: { accept: 'application/json', 'user-agent': 'SeekerTrackerMobile/1.1' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) throw new HttpError(502, `Seeker Tracker ${path.split('?')[0]} ${res.status}`)
    const text = await res.text()
    try {
      return text ? JSON.parse(text) : null
    } catch {
      throw new HttpError(502, `Seeker Tracker ${path.split('?')[0]} returned an unexpected response`)
    }
  }

  /* --------------------------------------------------------------- .skr IDs */
  function cleanName(raw) {
    const name = normalizeSkrName(String(raw || '').trim())
    if (!/^[a-z0-9-_]{1,63}$/.test(name)) throw new HttpError(400, 'Invalid .skr name')
    return name
  }

  /** Forward resolution is onchain and never cached: the result can be a message/payment target. */
  async function resolveName(env, raw) {
    const name = cleanName(raw)
    const rec = await (withSolanaRpc
      ? withSolanaRpc(env, (rpc) => resolveSkrDomain(rpc, `${name}.skr`))
      : resolveSkrDomain(createSolanaRpc(rpcUrl(env)), `${name}.skr`))
    if (!rec?.owner) return null
    return { name: `${name}.skr`, owner: rec.owner, nameAccount: rec.nameAccount, expiresAt: rec.expiresAt ?? null }
  }

  async function idProfile(env, ctx, raw) {
    const resolved = await resolveName(env, raw)
    if (!resolved) throw new HttpError(404, '.skr name not found')
    const [meta, wallet, stake] = await Promise.all([
      st(env, `/api/domain?domain=${encodeURIComponent(resolved.name)}`).catch(() => null),
      getWallet(env, ctx, resolved.owner).catch(() => null),
      userStake(env, ctx, resolved.owner).catch(() => null),
    ])
    return {
      ...resolved,
      rank: meta?.rank ?? null,
      createdAt: meta?.createdAt ?? null,
      wallet,
      stake,
      sources: { owner: 'onchain (.skr name account)', rank: 'seekertracker.com' },
    }
  }

  async function directory(env, ctx, url) {
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get('pageSize')) || 30))
    const sortBy = ['newest', 'oldest', 'name', 'length'].includes(url.searchParams.get('sortBy'))
      ? url.searchParams.get('sortBy')
      : 'newest'
    const query = (url.searchParams.get('query') || '')
      .trim()
      .toLowerCase()
      .replace(/\.skr$/, '')
      .slice(0, 40)
    const key = `ids:${sortBy}:${page}:${pageSize}:${query}`
    return cached(
      env,
      ctx,
      key,
      120,
      async () => {
        const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sortBy })
        if (query) qs.set('query', query)
        const d = await st(env, `/api/domains?${qs}`)
        return {
          page,
          pageSize,
          total: d.pagination?.total ?? null,
          totalPages: d.pagination?.totalPages ?? null,
          totalIds: d.totalDomains ?? null,
          ids: (d.data || []).map((r) => ({
            name: `${r.subdomain}${r.domain || '.skr'}`,
            owner: r.owner,
            rank: r.rank ?? null,
            createdAt: r.created_at || null,
          })),
          source: 'https://seekertracker.com/api/domains',
        }
      },
      { kv: false },
    )
  }

  async function idsByOwner(env, ctx, owner) {
    const addr = assertAddress(owner)
    return cached(
      env,
      ctx,
      `idsby:${addr}`,
      600,
      async () => {
        const d = await st(env, `/api/lookup?wallet=${addr}`)
        return {
          owner: addr,
          ids: (d.domains || []).map((x) => ({
            name: `${x.subdomain}${x.domain || '.skr'}`,
            rank: Number(x.rank) || null,
            createdAt: x.createdAt || null,
          })),
        }
      },
      { kv: false },
    )
  }

  /* ----------------------------------------------------------------- staking */
  async function stakeConfig(env) {
    const info = await rpcCall(env, 'getAccountInfo', [STAKE_CONFIG, { encoding: 'base64', commitment: 'confirmed' }])
    if (!info?.value) throw new HttpError(502, 'StakeConfig not found')
    const d = b64ToBytes(info.value.data[0])
    const totalShares = u128(d, 121)
    const sharePrice = u128(d, 137)
    return {
      vault: readAddr(d, 73),
      minStake: Number(u64(d, 105)) / SKR_DIVISOR,
      cooldownSeconds: Number(u64(d, 113)),
      totalShares,
      sharePrice,
      totalStaked: Number((totalShares * sharePrice) / SHARE_PRECISION) / SKR_DIVISOR,
    }
  }

  async function guardians(env) {
    const accts = await rpcCall(env, 'getProgramAccounts', [
      STAKING_PROGRAM,
      { encoding: 'base64', commitment: 'confirmed', filters: [{ dataSize: GUARDIAN_POOL_SIZE }] },
    ])
    return accts.map((a) => {
      const d = b64ToBytes(a.account.data[0])
      return {
        pool: a.pubkey,
        guardian: readAddr(d, 40),
        authority: readAddr(d, 72),
        totalShares: u128(d, 104),
        commissionBps: d[168] | (d[169] << 8),
        active: d[171] === 1,
      }
    })
  }

  async function sharePriceBaseline(env, ctx, now, price) {
    if (!env.CACHE) return SHARE_PRICE_ANCHOR
    const today = utcDay(now)
    ctx.waitUntil(
      env.CACHE.get(`stake:sp:${today}`)
        .then((v) =>
          v
            ? null
            : env.CACHE.put(`stake:sp:${today}`, JSON.stringify({ t: now, price: price.toString() }), {
                expirationTtl: 400 * 86400,
              }),
        )
        .catch(() => {}),
    )
    // Prefer our own snapshot from ~30 days ago, if we have one; otherwise the onchain anchor.
    const old = await env.CACHE.get(`stake:sp:${utcDay(now - 30 * 86400000)}`, 'json').catch(() => null)
    if (old?.price) return { t: old.t, price: BigInt(old.price), source: 'worker-snapshot' }
    return SHARE_PRICE_ANCHOR
  }

  async function stakeOverview(env, ctx) {
    return cached(env, ctx, 'stake:overview', 300, async () => {
      const now = Date.now()
      const [cfg, pools, stakers] = await Promise.all([
        stakeConfig(env),
        guardians(env),
        st(env, '/api/skr/stakers').catch(() => null),
      ])
      const base = await sharePriceBaseline(env, ctx, now, cfg.sharePrice)
      const growth = Number(cfg.sharePrice) / Number(base.price) - 1
      const days = (now - base.t) / 86400000
      const apy = days >= 7 ? (Math.pow(1 + growth, 365 / days) - 1) * 100 : null
      const sp = Number(cfg.sharePrice) / Number(SHARE_PRECISION)
      return {
        totalStaked: cfg.totalStaked,
        stakers: stakers?.stakerCount ?? null,
        sharePrice: sp,
        minStake: cfg.minStake,
        cooldownHours: cfg.cooldownSeconds / 3600,
        apy: apy === null ? null : Math.round(apy * 100) / 100,
        apyMethod: `Trailing share-price growth over ${Math.round(days)} days, annualised (baseline: ${base.source}, ${new Date(base.t).toISOString().slice(0, 10)}). Past yield, not a promise.`,
        guardians: pools
          .map((g) => ({
            pool: g.pool,
            guardian: g.guardian,
            staked: Number((g.totalShares * cfg.sharePrice) / SHARE_PRECISION) / SKR_DIVISOR,
            commissionPct: g.commissionBps / 100,
            active: g.active,
          }))
          .sort((a, b) => b.staked - a.staked),
        program: STAKING_PROGRAM,
        updatedAt: new Date(now).toISOString(),
        sources: { staking: 'onchain (SKR staking program)', stakers: 'seekertracker.com/api/skr/stakers' },
      }
    })
  }

  async function userStake(env, ctx, owner) {
    const addr = assertAddress(owner)
    return cached(
      env,
      ctx,
      `stake:user:${addr}`,
      60,
      async () => {
        const [cfg, accts] = await Promise.all([
          stakeConfig(env),
          rpcCall(env, 'getProgramAccounts', [
            STAKING_PROGRAM,
            {
              encoding: 'base64',
              commitment: 'confirmed',
              filters: [{ dataSize: USER_STAKE_SIZE }, { memcmp: { offset: 41, bytes: addr } }],
            },
          ]),
        ])
        let shares = 0n
        let deposited = 0n
        let unstaking = 0n
        const positions = accts.map((a) => {
          const d = b64ToBytes(a.account.data[0])
          const s = u128(d, 105)
          const costBasis = u128(d, 121)
          const un = u64(d, 153)
          shares += s
          deposited += (s * costBasis) / SHARE_PRECISION
          unstaking += un
          return {
            account: a.pubkey,
            guardianPool: readAddr(d, 73),
            staked: Number((s * cfg.sharePrice) / SHARE_PRECISION) / SKR_DIVISOR,
            unstaking: Number(un) / SKR_DIVISOR,
            unstakeAt: Number(u64(d, 161)) || null,
          }
        })
        const current = Number((shares * cfg.sharePrice) / SHARE_PRECISION) / SKR_DIVISOR
        const dep = Number(deposited) / SKR_DIVISOR
        return {
          address: addr,
          staked: current,
          deposited: dep,
          rewards: Math.max(0, current - dep),
          unstaking: Number(unstaking) / SKR_DIVISOR,
          positions,
          updatedAt: new Date().toISOString(),
        }
      },
      { kv: false },
    )
  }

  /* ----------------------------------------------------------------- network */
  async function network(env, ctx) {
    return cached(env, ctx, 'network:v1', 300, async () => {
      const [das, act, health] = await Promise.all([
        st(env, '/api/das').catch(() => null),
        st(env, '/api/activations').catch(() => null),
        st(env, '/api/health').catch(() => null),
      ])
      if (!das && !act) throw new HttpError(502, 'Seeker Tracker network stats unavailable')
      return {
        dailyActive: das?.das ?? null,
        weeklyActive: das?.was ?? null,
        monthlyActive: das?.mas ?? null,
        activeAsOf: das?.updatedAt ? new Date(das.updatedAt * 1000).toISOString() : null,
        activeHistory: (das?.history || []).slice(-30),
        activeDefinition:
          'Seeker IDs (.skr owners) whose wallet sent at least one transaction in the window, per the Seeker Tracker DAS scanner.',
        totalIds: health?.domains ?? act?.totalDomains ?? null,
        newIdsToday: act?.todayCount ?? null,
        newIdsThisWeek: act?.thisWeekCount ?? null,
        newIdsHistory: act?.data || [],
        source: 'https://seekertracker.com/das',
        updatedAt: new Date().toISOString(),
      }
    })
  }

  /* ---------------------------------------------------------------- balances */
  async function balances(env, ctx, owner) {
    const addr = assertAddress(owner)
    return cached(
      env,
      ctx,
      `balances:${addr}`,
      30,
      async () => {
        const [lamports, spl, t22] = await Promise.all([
          rpcCall(env, 'getBalance', [addr, { commitment: 'confirmed' }]),
          rpcCall(env, 'getTokenAccountsByOwner', [
            addr,
            { programId: SPL_TOKEN },
            { encoding: 'jsonParsed', commitment: 'confirmed' },
          ]),
          rpcCall(env, 'getTokenAccountsByOwner', [
            addr,
            { programId: TOKEN_2022 },
            { encoding: 'jsonParsed', commitment: 'confirmed' },
          ]),
        ])
        const byMint = new Map()
        for (const acc of [...(spl.value || []), ...(t22.value || [])]) {
          const info = acc.account?.data?.parsed?.info
          const amt = info?.tokenAmount
          if (!info?.mint || !amt || Number(amt.uiAmountString) <= 0) continue
          if (amt.decimals === 0) continue // NFTs and Genesis Tokens are shown elsewhere
          const prev = byMint.get(info.mint)
          byMint.set(info.mint, {
            mint: info.mint,
            amount: (prev?.amount || 0) + Number(amt.uiAmountString),
            decimals: amt.decimals,
          })
        }
        return {
          address: addr,
          sol: lamports.value / 1e9,
          tokens: [...byMint.values()].sort((a, b) => b.amount - a.amount).slice(0, 100),
          updatedAt: new Date().toISOString(),
        }
      },
      { kv: false },
    )
  }

  /* ---------------------------------------------------------------- sessions */
  async function hmacKey(env) {
    if (!env.SESSION_SECRET) throw new HttpError(503, 'Sessions are not configured')
    return crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(env.SESSION_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    )
  }

  async function issueSession(env, addr) {
    if (!env.SESSION_SECRET) return null
    const payload = new TextEncoder().encode(JSON.stringify({ a: addr, exp: Date.now() + 24 * 3600 * 1000 }))
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), payload))
    return `${b64url(payload)}.${b64url(sig)}`
  }

  async function sessionAddress(env, request) {
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    const [p, s] = token.split('.')
    if (!p || !s) throw new HttpError(401, 'Sign in with Solana first')
    const payload = fromB64url(p)
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64url(s), payload)
    if (!ok) throw new HttpError(401, 'Invalid session')
    const data = JSON.parse(new TextDecoder().decode(payload))
    if (!data?.a || data.exp < Date.now()) throw new HttpError(401, 'Session expired, sign in again')
    return assertAddress(data.a)
  }

  /* ---------------------------------------------------------------- messages */
  async function trackerBalance(env, addr) {
    const res = await rpcCall(env, 'getTokenAccountsByOwner', [
      addr,
      { mint: TRACKER_MINT },
      { encoding: 'jsonParsed', commitment: 'confirmed' },
    ])
    return (res.value || []).reduce(
      (s, a) => s + Number(a.account?.data?.parsed?.info?.tokenAmount?.uiAmountString || 0),
      0,
    )
  }

  async function quotaFor(env, addr) {
    if (isPro && (await isPro(env, addr))) {
      return {
        address: addr,
        pro: true,
        day: utcDay(),
        resetsAt: new Date(Date.parse(utcDay()) + 86400000).toISOString(),
        seekerGenesisTokens: [],
        freePerSgtPerDay: FREE_MESSAGES_PER_SGT_PER_DAY,
        freeLeft: 0,
        tracker: { mint: TRACKER_MINT, balance: 0, required: TRACKER_MIN_TO_MESSAGE, eligible: false },
        canSend: true,
        rule: 'Seeker Tracker Pro: unlimited messages. The daily free limit and the $TRACKER requirement do not apply.',
      }
    }
    const [sgts, tracker] = await Promise.all([
      withSolanaRpc
        ? withSolanaRpc(env, (rpc) => getSeekerGenesisTokens(rpc, toAddress(addr)))
        : getSeekerGenesisTokens(createSolanaRpc(rpcUrl(env)), toAddress(addr)),
      trackerBalance(env, addr),
    ])
    const day = utcDay()
    const perSgt = await Promise.all(
      sgts.map(async (t) => {
        const used = Number((env.CACHE && (await env.CACHE.get(`msg:${t.mint}:${day}`))) || 0)
        return { mint: t.mint, used, left: Math.max(0, FREE_MESSAGES_PER_SGT_PER_DAY - used) }
      }),
    )
    const freeLeft = perSgt.reduce((s, x) => s + x.left, 0)
    const holdsTracker = tracker >= TRACKER_MIN_TO_MESSAGE
    return {
      address: addr,
      day,
      resetsAt: new Date(Date.parse(day) + 86400000).toISOString(),
      seekerGenesisTokens: perSgt,
      freePerSgtPerDay: FREE_MESSAGES_PER_SGT_PER_DAY,
      freeLeft,
      tracker: { mint: TRACKER_MINT, balance: tracker, required: TRACKER_MIN_TO_MESSAGE, eligible: holdsTracker },
      canSend: freeLeft > 0 || holdsTracker,
      rule: `Free: ${FREE_MESSAGES_PER_SGT_PER_DAY} messages per Seeker Genesis Token per UTC day. After that, hold ${TRACKER_MIN_TO_MESSAGE.toLocaleString('en-US')} $TRACKER.`,
    }
  }

  async function claimMessage(env, request) {
    const addr = await sessionAddress(env, request)
    const body = await request.json().catch(() => ({}))
    const to = String(body?.to || '').trim()
    if (!to) throw new HttpError(400, 'to (.skr name or address) is required')
    let recipient
    let recipientName = null
    if (/\.skr$/i.test(to) || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(to)) {
      const r = await resolveName(env, to)
      if (!r) throw new HttpError(404, `${to} is not a registered .skr name`)
      recipient = r.owner
      recipientName = r.name
    } else recipient = assertAddress(to)
    if (recipient === addr) throw new HttpError(400, 'You cannot message yourself')
    if (isPro && (await isPro(env, addr)))
      return { allowed: true, via: 'pro', freeLeft: 0, recipient, recipientName, memoTag: MEMO_TAG }
    const q = await quotaFor(env, addr)
    const sgt = q.seekerGenesisTokens.find((t) => t.left > 0)
    if (sgt && env.CACHE) {
      await env.CACHE.put(`msg:${sgt.mint}:${q.day}`, String(sgt.used + 1), { expirationTtl: 3 * 86400 })
      return {
        allowed: true,
        via: 'free',
        sgtMint: sgt.mint,
        freeLeft: q.freeLeft - 1,
        recipient,
        recipientName,
        memoTag: MEMO_TAG,
      }
    }
    if (q.tracker.eligible)
      return { allowed: true, via: 'tracker', freeLeft: 0, recipient, recipientName, memoTag: MEMO_TAG }
    throw new HttpError(
      403,
      q.seekerGenesisTokens.length
        ? `Daily free messages used. Hold ${TRACKER_MIN_TO_MESSAGE.toLocaleString('en-US')} $TRACKER to keep messaging.`
        : `Messaging needs a Seeker Genesis Token (3 free a day) or ${TRACKER_MIN_TO_MESSAGE.toLocaleString('en-US')} $TRACKER.`,
    )
  }

  async function inbox(env, ctx, owner) {
    const addr = assertAddress(owner)
    return cached(
      env,
      ctx,
      `inbox:${addr}`,
      60,
      async () => {
        const sigs = await rpcCall(env, 'getSignaturesForAddress', [addr, { limit: 300, commitment: 'confirmed' }])
        // Some RPCs return memo:null here even for memo txs, so trust s.memo only when it is present:
        // tagged memos are always fetched, unknown (null) ones are fetched from the most recent 40 and parsed.
        const ok = sigs.filter((s) => !s.err)
        const candidates = ok
          .filter((s, i) => (typeof s.memo === 'string' ? s.memo.includes(MEMO_TAG) : i < 40))
          .slice(0, 60)
        const txs = []
        for (let i = 0; i < candidates.length; i += 10) {
          const chunk = await Promise.all(
            candidates
              .slice(i, i + 10)
              .map((s) =>
                rpcCall(env, 'getTransaction', [
                  s.signature,
                  { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' },
                ]).catch(() => null),
              ),
          )
          txs.push(...chunk)
        }
        const memoOf = (tx) =>
          (tx?.transaction?.message?.instructions || []).find(
            (ix) => ix.program === 'spl-memo' && typeof ix.parsed === 'string' && ix.parsed.includes(MEMO_TAG),
          )
        const tagged = []
        const taggedTxs = []
        candidates.forEach((s, i) => {
          if (memoOf(txs[i]) || (typeof s.memo === 'string' && s.memo.includes(MEMO_TAG))) {
            tagged.push(s)
            taggedTxs.push(txs[i])
          }
        })
        const messages = []
        tagged.slice(0, 25).forEach((s, i) => {
          const tx = taggedTxs[i]
          const keys = tx?.transaction?.message?.accountKeys || []
          const from = keys.find((k) => k.signer)?.pubkey || keys[0]?.pubkey || null
          const ixs = tx?.transaction?.message?.instructions || []
          const memoIx = memoOf(tx) || ixs.find((ix) => ix.program === 'spl-memo')
          const transfer = ixs.find((ix) => ix.program === 'system' && ix.parsed?.type === 'transfer')
          const text =
            typeof memoIx?.parsed === 'string' ? memoIx.parsed : String(s.memo || '').replace(/^\[\d+\]\s*/, '')
          messages.push({
            signature: s.signature,
            from,
            to: transfer?.parsed?.info?.destination || null,
            direction: from === addr ? 'sent' : 'received',
            text: text.replace(MEMO_TAG, '').trim(),
            blockTime: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null,
          })
        })
        // Reverse-lookup .skr names for the counterparties (cached per owner).
        const peers = [...new Set(messages.flatMap((x) => [x.from, x.to]).filter(Boolean))].slice(0, 16)
        const names = new Map()
        await Promise.all(
          peers.map(async (p) => {
            const r = await idsByOwner(env, ctx, p).catch(() => null)
            const best = (r?.ids || []).slice().sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))[0]
            if (best) names.set(p, best.name)
          }),
        )
        for (const x of messages) {
          x.fromName = (x.from && names.get(x.from)) || null
          x.toName = (x.to && names.get(x.to)) || null
        }
        return {
          address: addr,
          messages,
          scanned: sigs.length,
          parsed: candidates.length,
          updatedAt: new Date().toISOString(),
        }
      },
      { kv: false },
    )
  }

  return {
    issueSession,
    sessionAddress,
    resolveName,
    idsByOwner,
    async route(request, env, ctx, path, url) {
      const m = (re) => path.match(re)
      let match
      if (request.method === 'GET') {
        if (path === '/v1/ids') return directory(env, ctx, url)
        if ((match = m(/^\/v1\/ids\/by-owner\/([1-9A-HJ-NP-Za-km-z]{32,44})$/))) return idsByOwner(env, ctx, match[1])
        if ((match = m(/^\/v1\/id\/([^/]{1,80})$/))) return idProfile(env, ctx, decodeURIComponent(match[1]))
        if (path === '/v1/stake') return stakeOverview(env, ctx)
        if ((match = m(/^\/v1\/stake\/([1-9A-HJ-NP-Za-km-z]{32,44})$/))) return userStake(env, ctx, match[1])
        if (path === '/v1/network') return network(env, ctx)
        if ((match = m(/^\/v1\/balances\/([1-9A-HJ-NP-Za-km-z]{32,44})$/))) return balances(env, ctx, match[1])
        if (path === '/v1/messages/quota') return quotaFor(env, await sessionAddress(env, request))
        if ((match = m(/^\/v1\/messages\/inbox\/([1-9A-HJ-NP-Za-km-z]{32,44})$/))) return inbox(env, ctx, match[1])
      }
      if (request.method === 'POST') {
        if (path === '/v1/messages/claim') return claimMessage(env, request)
      }
      return undefined
    },
  }
}
