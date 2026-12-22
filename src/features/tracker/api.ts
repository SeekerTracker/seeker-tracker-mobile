import {
  buildTokenPayload,
  GT_ACCEPT,
  multiTokensPath,
  normalizeMultiTokens,
  normalizeOhlcv,
  normalizePools,
  ohlcvPath,
  poolListPath,
  publicCoingeckoUrl,
  searchPath,
} from '@/shared/coingecko'

import { API_URL } from './config'
import type {
  Balances,
  Candle,
  InboxMessage,
  LaunchApp,
  LaunchesPayload,
  MessageClaim,
  MessageQuota,
  NetworkStats,
  Pool,
  PricedToken,
  ProConfig,
  ProStatus,
  SeekerDirectory,
  SeekerIdProfile,
  StakeOverview,
  TokenPayload,
  UserStake,
  VerifyPayload,
  VoiceEligibility,
  VoiceMemo,
  VoiceThreadPayload,
  VoiceThreadsPayload,
  VoiceUnreadPayload,
  WalletPayload,
} from './types'

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fallback: string | null = null,
  ) {
    super(message)
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Right after a Mobile Wallet Adapter round-trip Android can briefly report the network as unavailable
// (UnknownHostException) while the app returns to the foreground, so retry network-level failures.
async function fetchWithRetry(url: string, init: RequestInit, attempts = 4): Promise<Response> {
  for (let i = 0; ; i++) {
    try {
      return await fetch(url, init)
    } catch (e) {
      if (i >= attempts - 1) throw e
      await sleep(800 * (i + 1))
    }
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetchWithRetry(`${API_URL}${path}`, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', ...(init?.headers || {}) },
  })
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    throw new ApiError(`Bad response from API (${res.status})`, res.status)
  }
  if (!res.ok) throw new ApiError(data?.error || `API error ${res.status}`, res.status, data?.fallback ?? null)
  return data as T
}

// --- CoinGecko via our Worker, with a keyless on-device fallback --------------------------------
// The Worker holds the CoinGecko API key. Until a key is configured it uses CoinGecko's keyless
// public API, which often rate-limits shared Cloudflare IPs; in that case (and only then) the
// Worker answers `fallback: "direct-public"` and the app calls the same public, keyless endpoint
// itself. No API key is ever shipped in the app.
let directUntil = 0

async function publicCoingecko(path: string) {
  const res = await fetch(publicCoingeckoUrl(path), { headers: { accept: GT_ACCEPT } })
  const text = await res.text()
  if (!res.ok) throw new ApiError(`GeckoTerminal ${res.status}`, res.status)
  try {
    return text ? JSON.parse(text) : null
  } catch {
    throw new ApiError(`Bad response from GeckoTerminal (${res.status})`, res.status)
  }
}

const STALE_MS = 10 * 60 * 1000

type Sourced = { stale?: boolean; cachedAt?: string; source?: 'worker' | 'direct' | 'stale' }

const tag = <T>(v: T, source: 'worker' | 'direct' | 'stale'): T =>
  v && typeof v === 'object' && !Array.isArray(v) ? ({ ...(v as object), source } as T) : v

async function viaCoingecko<T>(workerPath: string, direct: () => Promise<T>): Promise<T> {
  if (Date.now() < directUntil) {
    try {
      return tag(await direct(), 'direct')
    } catch {
      directUntil = 0 // phone is rate-limited too; go back to the Worker (fresh or last-good)
    }
  }
  try {
    const res = await request<T>(workerPath)
    const s = res as unknown as Sourced
    // The Worker served its last-good copy. If that copy is old, prefer fresh data from the phone.
    if (s?.stale) {
      const age = s.cachedAt ? Date.now() - Date.parse(s.cachedAt) : Infinity
      if (age > STALE_MS) {
        try {
          return tag(await direct(), 'direct')
        } catch {
          return tag(res, 'stale')
        }
      }
      return tag(res, 'stale')
    }
    return tag(res, 'worker')
  } catch (e) {
    if (e instanceof ApiError && e.fallback === 'direct-public') {
      directUntil = Date.now() + 5 * 60 * 1000
      return tag(await direct(), 'direct')
    }
    throw e
  }
}

export const api = {
  token: (mint: string) =>
    viaCoingecko<TokenPayload>(`/v1/token/${mint}`, () => buildTokenPayload(publicCoingecko, mint, { coins: false })),
  ohlcv: (pool: string, timeframe: 'minute' | 'hour' | 'day' = 'hour') =>
    viaCoingecko<{ candles: Candle[] }>(`/v1/ohlcv/${pool}?timeframe=${timeframe}`, async () =>
      normalizeOhlcv(await publicCoingecko(ohlcvPath(pool, timeframe)), pool, timeframe),
    ),
  pools: (kind: 'trending' | 'new') =>
    viaCoingecko<{ pools: Pool[] }>(`/v1/pools/${kind}`, async () => ({
      pools: normalizePools(await publicCoingecko(poolListPath(kind))),
    })),
  search: (q: string) =>
    viaCoingecko<{ pools: Pool[] }>(`/v1/search?q=${encodeURIComponent(q)}`, async () => ({
      pools: normalizePools(await publicCoingecko(searchPath(q))).slice(0, 10),
    })),
  launches: (
    params: { limit?: number; q?: string; category?: string; publisher?: string; firstSeenAfter?: string } = {},
  ) => {
    const qs = new URLSearchParams()
    if (params.limit) qs.set('limit', String(params.limit))
    if (params.q) qs.set('q', params.q)
    if (params.category) qs.set('category', params.category)
    if (params.publisher) qs.set('publisher', params.publisher)
    if (params.firstSeenAfter) qs.set('firstSeenAfter', params.firstSeenAfter)
    return request<LaunchesPayload>(`/v1/launches?${qs}`)
  },
  launch: (pkg: string) => request<{ app: LaunchApp }>(`/v1/launches/${encodeURIComponent(pkg)}`),
  wallet: (address: string) => request<WalletPayload>(`/v1/wallet/${address}`),
  verify: (body: { address: string; signedMessage: string; signature: string }) =>
    request<VerifyPayload>('/v1/auth/verify', { method: 'POST', body: JSON.stringify(body) }),
  swapQuote: (inputMint: string, outputMint: string, amount: string, slippageBps = 100) =>
    request<any>(
      `/v1/swap/quote?${new URLSearchParams({ inputMint, outputMint, amount, slippageBps: String(slippageBps) })}`,
    ),
  /** CoinGecko onchain prices for up to 30 mints per call, keyless fallback on-device. */
  prices: async (mints: string[]) => {
    const out: Record<string, PricedToken> = {}
    for (let i = 0; i < mints.length; i += 30) {
      const chunk = mints.slice(i, i + 30)
      const res = await viaCoingecko<{ tokens: Record<string, PricedToken> }>(
        `/v1/prices?mints=${chunk.join(',')}`,
        async () => ({ tokens: normalizeMultiTokens(await publicCoingecko(multiTokensPath(chunk))) }),
      )
      Object.assign(out, res.tokens)
    }
    return out
  },
  balances: (address: string) => request<Balances>(`/v1/balances/${address}`),
  seekerId: (name: string) => request<SeekerIdProfile>(`/v1/id/${encodeURIComponent(name)}`),
  seekerIds: (p: { query?: string; page?: number; pageSize?: number; sortBy?: string } = {}) => {
    const qs = new URLSearchParams()
    if (p.query) qs.set('query', p.query)
    qs.set('page', String(p.page ?? 1))
    qs.set('pageSize', String(p.pageSize ?? 30))
    if (p.sortBy) qs.set('sortBy', p.sortBy)
    return request<SeekerDirectory>(`/v1/ids?${qs}`)
  },
  idsByOwner: (address: string) =>
    request<{ owner: string; ids: { name: string; rank: number | null; createdAt: string | null }[] }>(
      `/v1/ids/by-owner/${address}`,
    ),
  stake: () => request<StakeOverview>('/v1/stake'),
  userStake: (address: string) => request<UserStake>(`/v1/stake/${address}`),
  network: () => request<NetworkStats>('/v1/network'),
  messageQuota: (session: string) =>
    request<MessageQuota>('/v1/messages/quota', { headers: { authorization: `Bearer ${session}` } }),
  claimMessage: (session: string, to: string) =>
    request<MessageClaim>('/v1/messages/claim', {
      method: 'POST',
      headers: { authorization: `Bearer ${session}` },
      body: JSON.stringify({ to }),
    }),
  proConfig: () => request<ProConfig>('/v1/pro/config'),
  proStatus: (address: string) => request<ProStatus>(`/v1/pro/${address}`),
  proVerify: (signature: string) =>
    request<ProStatus>('/v1/pro/verify', { method: 'POST', body: JSON.stringify({ signature }) }),
  proRestore: (address: string) =>
    request<ProStatus>('/v1/pro/restore', { method: 'POST', body: JSON.stringify({ address }) }),
  inbox: (address: string) => request<{ messages: InboxMessage[] }>(`/v1/messages/inbox/${address}`),
  voiceEligibility: (session: string) =>
    request<VoiceEligibility>('/v1/voice/eligibility', { headers: { authorization: 'Bearer ' + session } }),
  voiceThreads: (session: string) =>
    request<VoiceThreadsPayload>('/v1/voice/threads', { headers: { authorization: 'Bearer ' + session } }),
  voiceThread: (session: string, peer: string) =>
    request<VoiceThreadPayload>('/v1/voice/threads/' + encodeURIComponent(peer), {
      headers: { authorization: 'Bearer ' + session },
    }),
  sendVoiceMemo: (
    session: string,
    body: { to: string; durationMs: number; contentType: string; audioBase64: string },
  ) =>
    request<{ memo: VoiceMemo }>('/v1/voice/memos', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + session },
      body: JSON.stringify(body),
    }),
  markVoiceMemoListened: (session: string, memoId: string) =>
    request<{ ok: boolean; id: string; listenedAt: string | null }>('/v1/voice/memos/' + memoId + '/listened', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + session },
    }),
  voiceUnread: (session: string) =>
    request<VoiceUnreadPayload>('/v1/voice/unread', { headers: { authorization: 'Bearer ' + session } }),
  registerVoicePushToken: (session: string, token: string, platform: 'android' | 'ios' = 'android') =>
    request<{ ok: boolean }>('/v1/voice/push-token', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + session },
      body: JSON.stringify({ token, platform }),
    }),
  voiceAudioUrl: (memoId: string, session: string) =>
    API_URL + '/v1/voice/memos/' + memoId + '/audio?token=' + encodeURIComponent(session),
  swapTx: (quoteResponse: unknown, userPublicKey: string) =>
    request<{ swapTransaction: string; lastValidBlockHeight: number }>('/v1/swap/tx', {
      method: 'POST',
      body: JSON.stringify({ quoteResponse, userPublicKey }),
    }),
}
