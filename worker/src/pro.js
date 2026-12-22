/**
 * Seeker Tracker Pro: one-time payment of 1,000 SKR (SPL transfer) to the wallet that owns sal.skr.
 *
 * Safety design:
 *  - The destination is PINNED in worker config (PRO_DESTINATION). It is never re-resolved from the
 *    .skr name at payment time, so a domain transfer cannot redirect funds.
 *  - A payment counts only if the transaction is finalized, succeeded, was signed by the paying wallet,
 *    moved >= price in SKR from that wallet to the pinned destination (read from the transaction's own
 *    pre/post token balances), and carries the memo `seekertracker-pro:<payer>`.
 *  - Each signature can be redeemed once; Pro status is stored per wallet in KV.
 */
export const PRO_MEMO_PREFIX = 'seekertracker-pro:'
const SKR_MINT_DEFAULT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const SKR_DECIMALS = 6

export function proConfig(env) {
  const price = Number(env.PRO_PRICE_SKR || 1000)
  return {
    price,
    priceBaseUnits: String(BigInt(Math.round(price)) * 10n ** BigInt(SKR_DECIMALS)),
    mint: env.SKR_MINT || SKR_MINT_DEFAULT,
    decimals: SKR_DECIMALS,
    destination: env.PRO_DESTINATION || null,
    destinationName: env.PRO_DESTINATION_NAME || 'sal.skr',
    // Fixed read-only reference account added to the transfer so payments can be found again on restore.
    reference: env.PRO_REFERENCE || null,
    memoPrefix: PRO_MEMO_PREFIX,
    pinned: true,
    note: 'The destination address is pinned in Worker config at the time Pro was built; it is not re-resolved from the .skr name.',
  }
}

/** Wallets that are always Pro (OWNER_PRO_WALLETS plus the pinned destination). Not stored in KV. */
export function ownerWallets(env) {
  const set = new Set()
  for (const a of String(env.OWNER_PRO_WALLETS || '').split(/[,\s]+/)) if (a) set.add(a)
  if (env.PRO_DESTINATION) set.add(env.PRO_DESTINATION)
  return set
}

export function isOwnerWallet(env, address) {
  return Boolean(address) && ownerWallets(env).has(address)
}

/** 64-byte ed25519 signatures encode to 86–88 base58 characters. */
export function isProSignature(signature) {
  const sig = String(signature || '').trim()
  return /^[1-9A-HJ-NP-Za-km-z]{86,88}$/.test(sig)
}

const baseUnits = (b) => {
  try {
    return BigInt(b?.uiTokenAmount?.amount ?? '0')
  } catch {
    return 0n
  }
}

/**
 * Pure check of a parsed transaction (getTransaction with encoding jsonParsed).
 * Returns { ok, reason, payer, amount (base units, string), memoOk, signature }.
 */
export function evaluateProTransaction(tx, cfg, { requireMemo = true } = {}) {
  const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra })
  if (!tx) return fail('Transaction not found or not finalized yet')
  if (tx.meta?.err) return fail('Transaction failed onchain')
  const keys = tx.transaction?.message?.accountKeys || []
  const payer = keys.find((k) => k.signer)?.pubkey
  if (!payer) return fail('No signer found')
  const signature = tx.transaction?.signatures?.[0] || null
  const pre = tx.meta?.preTokenBalances || []
  const post = tx.meta?.postTokenBalances || []
  const delta = (owner) => {
    let d = 0n
    for (const p of post) if (p.mint === cfg.mint && p.owner === owner) d += baseUnits(p)
    for (const p of pre) if (p.mint === cfg.mint && p.owner === owner) d -= baseUnits(p)
    return d
  }
  const received = delta(cfg.destination)
  const spent = -delta(payer)
  const min = BigInt(cfg.priceBaseUnits)
  if (received < min)
    return fail(`SKR received by the pinned destination is below ${cfg.price}`, { payer, amount: String(received) })
  if (spent < min) return fail('The paying wallet did not spend the required SKR', { payer, amount: String(received) })
  const memos = (tx.transaction?.message?.instructions || [])
    .filter((ix) => ix.program === 'spl-memo' && typeof ix.parsed === 'string')
    .map((ix) => ix.parsed)
  const memoOk = memos.some((m) => m.trim() === `${PRO_MEMO_PREFIX}${payer}`)
  if (requireMemo && !memoOk)
    return fail(`Missing memo ${PRO_MEMO_PREFIX}<payer>`, { payer, amount: String(received), memoOk })
  return { ok: true, payer, amount: String(received), memoOk, signature }
}

export function createPro({ HttpError, rpcCall, assertAddress }) {
  const walletKey = (a) => `pro:wallet:${a}`
  const sigKey = (s) => `pro:sig:${s}`

  async function status(env, address) {
    const addr = assertAddress(address)
    if (isOwnerWallet(env, addr)) return { address: addr, pro: true, reason: 'owner' }
    const rec = env.CACHE ? await env.CACHE.get(walletKey(addr), 'json').catch(() => null) : null
    return rec
      ? {
          address: addr,
          pro: true,
          reason: 'payment',
          since: rec.verifiedAt,
          signature: rec.signature,
          amountSkr: rec.amountSkr,
        }
      : { address: addr, pro: false }
  }

  async function isPro(env, address) {
    if (!address) return false
    if (isOwnerWallet(env, address)) return true
    if (!env.CACHE) return false
    return Boolean(await env.CACHE.get(walletKey(address)).catch(() => null))
  }

  async function redeem(env, tx, signature) {
    const cfg = proConfig(env)
    if (!cfg.destination) throw new HttpError(503, 'Pro is not configured')
    const r = evaluateProTransaction(tx, cfg)
    if (!r.ok) throw new HttpError(422, r.reason)
    const sig = signature || r.signature
    const prior = await env.CACHE.get(sigKey(sig), 'json').catch(() => null)
    if (prior && prior.payer !== r.payer)
      throw new HttpError(409, 'This payment was already redeemed by another wallet')
    const rec = {
      signature: sig,
      payer: r.payer,
      amountSkr: Number(BigInt(r.amount)) / 10 ** cfg.decimals,
      destination: cfg.destination,
      verifiedAt: prior?.verifiedAt || new Date().toISOString(),
    }
    await env.CACHE.put(sigKey(sig), JSON.stringify({ payer: r.payer, at: rec.verifiedAt }))
    await env.CACHE.put(walletKey(r.payer), JSON.stringify(rec))
    return { address: r.payer, pro: true, since: rec.verifiedAt, signature: sig, amountSkr: rec.amountSkr }
  }

  const getFinalized = (env, signature) =>
    rpcCall(env, 'getTransaction', [
      signature,
      { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'finalized' },
    ])

  async function verify(env, request) {
    if (!env.CACHE) throw new HttpError(503, 'Storage unavailable')
    const body = await request.json().catch(() => ({}))
    const signature = String(body?.signature || '').trim()
    if (!signature) throw new HttpError(400, 'signature is required')
    if (!isProSignature(signature)) throw new HttpError(400, 'malformed or wrong-length signature')
    let tx
    try {
      tx = await getFinalized(env, signature)
    } catch (e) {
      const msg = String(e?.message || e)
      if (/WrongSize|invalid signature|invalid param/i.test(msg))
        throw new HttpError(400, 'malformed or wrong-length signature')
      throw e
    }
    if (!tx) throw new HttpError(404, 'Transaction not found or not finalized yet. Try again in a few seconds.')
    return redeem(env, tx, signature)
  }

  /** Rescan a wallet's history for a qualifying payment (reinstall / new device). */
  async function restore(env, request) {
    if (!env.CACHE) throw new HttpError(503, 'Storage unavailable')
    const body = await request.json().catch(() => ({}))
    const addr = assertAddress(String(body?.address || ''))
    const existing = await status(env, addr)
    if (existing.pro) return { ...existing, restored: false, scanned: 0 }
    const cfg = proConfig(env)
    if (!cfg.destination) throw new HttpError(503, 'Pro is not configured')
    const finalized = { commitment: 'finalized' }
    const [mine, refs] = await Promise.all([
      rpcCall(env, 'getSignaturesForAddress', [addr, { limit: 1000, ...finalized }]),
      cfg.reference
        ? rpcCall(env, 'getSignaturesForAddress', [cfg.reference, { limit: 1000, ...finalized }]).catch(() => [])
        : Promise.resolve([]),
    ])
    const refSet = new Set(refs.filter((s) => !s.err).map((s) => s.signature))
    const hits = mine.filter(
      (s) => !s.err && (refSet.has(s.signature) || (typeof s.memo === 'string' && s.memo.includes(PRO_MEMO_PREFIX))),
    )
    let scanned = 0
    for (const s of hits.slice(0, 10)) {
      scanned++
      const tx = await getFinalized(env, s.signature).catch(() => null)
      const r = evaluateProTransaction(tx, cfg)
      if (r.ok && r.payer === addr) return { ...(await redeem(env, tx, s.signature)), restored: true, scanned }
    }
    return { address: addr, pro: false, restored: false, scanned, candidates: hits.length }
  }

  return {
    isPro,
    async route(request, env, ctx, path) {
      let match
      if (request.method === 'GET') {
        if (path === '/v1/pro/config') return proConfig(env)
        if ((match = path.match(/^\/v1\/pro\/([1-9A-HJ-NP-Za-km-z]{32,44})$/))) return status(env, match[1])
      }
      if (request.method === 'POST') {
        if (path === '/v1/pro/verify') return verify(env, request)
        if (path === '/v1/pro/restore') return restore(env, request)
      }
      return undefined
    },
  }
}
