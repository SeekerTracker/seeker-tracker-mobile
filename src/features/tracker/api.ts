import {
  buildTokenPayload,
  normalizeOhlcv,
  normalizePools,
  ohlcvPath,
  poolListPath,
  publicCoingeckoUrl,
  searchPath,
} from '@/shared/coingecko'

import { API_URL } from './config'
import type { Candle, LaunchApp, LaunchesPayload, Pool, TokenPayload, VerifyPayload, WalletPayload } from './types'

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
  const res = await fetch(publicCoingeckoUrl(path), { headers: { accept: 'application/json' } })
  if (!res.ok) throw new ApiError(`CoinGecko ${res.status}`, res.status)
  return res.json()
}

async function viaCoingecko<T>(workerPath: string, direct: () => Promise<T>): Promise<T> {
  if (Date.now() < directUntil) return direct()
  try {
    return await request<T>(workerPath)
  } catch (e) {
    if (e instanceof ApiError && e.fallback === 'direct-public') {
      directUntil = Date.now() + 5 * 60 * 1000
      return direct()
    }
    throw e
  }
}

export const api = {
  token: (mint: string) =>
    viaCoingecko<TokenPayload>(`/v1/token/${mint}`, () => buildTokenPayload(publicCoingecko, mint)),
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
  launches: (params: { limit?: number; q?: string; category?: string } = {}) => {
    const qs = new URLSearchParams()
    if (params.limit) qs.set('limit', String(params.limit))
    if (params.q) qs.set('q', params.q)
    if (params.category) qs.set('category', params.category)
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
  swapTx: (quoteResponse: unknown, userPublicKey: string) =>
    request<{ swapTransaction: string; lastValidBlockHeight: number }>('/v1/swap/tx', {
      method: 'POST',
      body: JSON.stringify({ quoteResponse, userPublicKey }),
    }),
}
