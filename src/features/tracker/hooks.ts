import { useQuery } from '@tanstack/react-query'

import { SKR_MINT, SOL_MINT as SOL_MINT_ADDR } from '@/shared/coingecko'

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

export function useLaunches(params: {
  q?: string
  category?: string
  publisher?: string
  limit?: number
  firstSeenAfter?: string
}) {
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

export function useNetwork() {
  return useQuery({ queryKey: ['network'], queryFn: () => api.network(), staleTime: 5 * 60_000 })
}

export function useStakeOverview() {
  return useQuery({ queryKey: ['stake'], queryFn: () => api.stake(), staleTime: 5 * 60_000 })
}

export function useUserStake(address: string | null | undefined) {
  return useQuery({
    queryKey: ['stake', address],
    queryFn: () => api.userStake(address!),
    enabled: !!address,
    staleTime: 60_000,
  })
}

export function useSeekerId(name: string | undefined) {
  return useQuery({ queryKey: ['seeker-id', name], queryFn: () => api.seekerId(name!), enabled: !!name })
}

export function useSeekerIds(params: { query?: string; page?: number; sortBy?: string }) {
  return useQuery({ queryKey: ['seeker-ids', params], queryFn: () => api.seekerIds(params), staleTime: 2 * 60_000 })
}

export function useIdsByOwner(address: string | null | undefined) {
  return useQuery({
    queryKey: ['ids-by-owner', address],
    queryFn: () => api.idsByOwner(address!),
    enabled: !!address,
    staleTime: 10 * 60_000,
  })
}

export function useInbox(address: string | null | undefined) {
  return useQuery({
    queryKey: ['inbox', address],
    queryFn: () => api.inbox(address!),
    enabled: !!address,
    refetchInterval: 60_000,
  })
}

export function usePortfolio(address: string | null | undefined) {
  return useQuery({
    queryKey: ['portfolio', address],
    enabled: !!address,
    staleTime: 60_000,
    queryFn: async () => {
      const b = await api.balances(address!)
      const mints = [SOL_MINT_ADDR, ...b.tokens.map((t) => t.mint)]
      const prices = await api.prices(mints.slice(0, 60)).catch(() => ({}) as Record<string, never>)
      const rows = [{ mint: SOL_MINT_ADDR, amount: b.sol, decimals: 9 }, ...b.tokens].map((t) => {
        const p = (prices as Record<string, import('./types').PricedToken>)[t.mint]
        return {
          ...t,
          symbol: p?.symbol ?? (t.mint === SOL_MINT_ADDR ? 'SOL' : null),
          name: p?.name ?? null,
          image: p?.image ?? null,
          priceUsd: p?.priceUsd ?? null,
          valueUsd: p?.priceUsd != null ? p.priceUsd * t.amount : null,
        }
      })
      rows.sort((a, b2) => (b2.valueUsd ?? -1) - (a.valueUsd ?? -1))
      const totalUsd = rows.reduce((s, r) => s + (r.valueUsd ?? 0), 0)
      return { rows, totalUsd, priced: rows.filter((r) => r.priceUsd != null).length }
    },
  })
}

export function useProConfig() {
  return useQuery({ queryKey: ['pro-config'], queryFn: () => api.proConfig(), staleTime: 60 * 60_000 })
}

/** Pro status for a wallet (server-side, per wallet). */
export function usePro(address: string | null | undefined) {
  return useQuery({
    queryKey: ['pro', address],
    queryFn: () => api.proStatus(address!),
    enabled: !!address,
    staleTime: 2 * 60_000,
  })
}

export function useVoiceEligibility(session: string | null | undefined) {
  return useQuery({
    queryKey: ['voice-eligibility', session],
    queryFn: () => api.voiceEligibility(session!),
    enabled: !!session,
    staleTime: 2 * 60_000,
  })
}

export function useVoiceThreads(session: string | null | undefined) {
  return useQuery({
    queryKey: ['voice-threads', session],
    queryFn: () => api.voiceThreads(session!),
    enabled: !!session,
    refetchInterval: 20_000,
  })
}

export function useVoiceThread(session: string | null | undefined, peer: string | null | undefined) {
  return useQuery({
    queryKey: ['voice-thread', session, peer],
    queryFn: () => api.voiceThread(session!, peer!),
    enabled: !!session && !!peer,
    refetchInterval: 10_000,
  })
}
