import type { Candle, Pool, TokenPayload } from '@/features/tracker/types'

export const SKR_MINT: string
export const SOL_MINT: string
export const ATTRIBUTION: { text: string; url: string; onchainText: string; onchainUrl: string }
export const GT_ACCEPT: string
export function publicCoingeckoUrl(path: string): string
export function normalizePools(payload: unknown): Pool[]
export function normalizeOhlcv(
  payload: unknown,
  pool: string,
  timeframe: string,
): { pool: string; timeframe: string; candles: Candle[] }
export function tokenPaths(mint: string): { token: string; pools: string }
export function ohlcvPath(pool: string, tf: string): string
export function poolListPath(kind: string): string
export function searchPath(q: string): string
export function buildTokenPayload(
  fetcher: (path: string) => Promise<unknown>,
  mint: string,
  opts?: { coins?: boolean; sparkline?: boolean },
): Promise<TokenPayload>

export function multiTokensPath(mints: string[]): string
export function normalizeMultiTokens(payload: unknown): Record<string, import('@/features/tracker/types').PricedToken>
