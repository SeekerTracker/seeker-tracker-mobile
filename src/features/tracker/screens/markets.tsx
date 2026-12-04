import { useState } from 'react'
import { ScrollView, TextInput } from 'react-native'

import { useDeferredValue } from 'react'

import { usePools, useSearchPools, useSkr } from '../hooks'
import { PoolRow } from '../pool-row'
import { C } from '../theme'
import { Chip, CoinGeckoAttribution, ErrorNote, Loading, Screen, T } from '../ui'

type Tab = 'skr' | 'trending' | 'new'

export function MarketsScreen() {
  const [tab, setTab] = useState<Tab>('skr')
  const [q, setQ] = useState('')
  const dq = useDeferredValue(q.trim())
  const skr = useSkr()
  const trending = usePools('trending')
  const fresh = usePools('new')
  const search = useSearchPools(dq)

  const active = tab === 'skr' ? skr : tab === 'trending' ? trending : fresh
  const pools = dq.length >= 2 ? search.data?.pools : tab === 'skr' ? skr.data?.pools : (active.data as any)?.pools

  return (
    <Screen refreshing={active.isFetching} onRefresh={() => void active.refetch()}>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search Solana tokens & pools"
        placeholderTextColor={C.faint}
        autoCapitalize="none"
        style={{
          backgroundColor: C.card,
          borderColor: C.border,
          borderWidth: 1,
          borderRadius: 14,
          color: C.text,
          paddingHorizontal: 14,
          paddingVertical: 11,
          fontSize: 15,
        }}
      />
      {dq.length < 2 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="SKR pools" active={tab === 'skr'} onPress={() => setTab('skr')} />
          <Chip label="Trending on Solana" active={tab === 'trending'} onPress={() => setTab('trending')} />
          <Chip label="New pools" active={tab === 'new'} onPress={() => setTab('new')} />
        </ScrollView>
      ) : null}
      <T muted size={12}>
        {dq.length >= 2
          ? `CoinGecko onchain search: “${dq}”`
          : tab === 'skr'
            ? 'Every pool trading SKR — including long-tail tokens priced in SKR.'
            : tab === 'trending'
              ? 'Trending Solana pools right now.'
              : 'Newest Solana pools — long tail, high risk.'}
      </T>
      {(dq.length >= 2 ? search.isLoading : active.isLoading) ? <Loading /> : null}
      {active.error && dq.length < 2 ? <ErrorNote error={active.error} onRetry={() => active.refetch()} /> : null}
      {pools?.map((p: any) => (
        <PoolRow
          key={p.address}
          pool={p}
          focus={tab === 'skr' && dq.length < 2 && p.baseToken.symbol === 'SKR' ? 'base' : 'base'}
        />
      ))}
      <CoinGeckoAttribution />
    </Screen>
  )
}
