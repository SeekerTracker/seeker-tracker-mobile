import { useQuery } from '@tanstack/react-query'

import { SKR_MINT } from '@/shared/coingecko'

import { api } from './api'

export function useToken(mint: string | undefined) {
  return useQuery({
    queryKey: ['token', mint],
    queryFn: () => api.token(mint!),
    enabled: !!mint,
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
}

export const useSkr = () => useToken(SKR_MINT)

export function useOhlcv(pool: string | undefined, timeframe: 'minute' | 'hour' | 'day') {
  return useQuery({
    queryKey: ['ohlcv', pool, timeframe],
    queryFn: () => api.ohlcv(pool!, timeframe),
    enabled: !!pool,
    staleTime: 60_000,
  })
}

export function usePools(kind: 'trending' | 'new') {
  return useQuery({ queryKey: ['pools', kind], queryFn: () => api.pools(kind), staleTime: 60_000 })
}

export function useSearchPools(q: string) {
  return useQuery({
    queryKey: ['search', q],
    queryFn: () => api.search(q),
    enabled: q.trim().length >= 2,
    staleTime: 5 * 60_000,
  })
}

export function useLaunches(params: { q?: string; category?: string; limit?: number }) {
  return useQuery({
    queryKey: ['launches', params],
    queryFn: () => api.launches({ limit: 60, ...params }),
    staleTime: 5 * 60_000,
  })
}

export function useLaunch(pkg: string | undefined) {
  return useQuery({ queryKey: ['launch', pkg], queryFn: () => api.launch(pkg!), enabled: !!pkg })
}

export function useWalletSummary(address: string | undefined) {
  return useQuery({
    queryKey: ['wallet-summary', address],
    queryFn: () => api.wallet(address!),
    enabled: !!address,
    staleTime: 30_000,
  })
}
