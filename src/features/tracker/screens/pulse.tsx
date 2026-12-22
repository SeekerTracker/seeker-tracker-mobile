import { useRouter } from 'expo-router'
import { Image, View } from 'react-native'

import { SKR_MINT } from '@/shared/coingecko'

import { fmtUsd, timeAgo } from '../format'
import { useLaunches, useSkr } from '../hooks'
import { PoolRow } from '../pool-row'
import { C } from '../theme'
import { Btn, Card, Change, CoinGeckoAttribution, ErrorNote, H, Loading, Row, Screen, Sparkline, Stat, T } from '../ui'
import { LaunchCard } from './launch-card'

export function PulseScreen() {
  const router = useRouter()
  const skr = useSkr()
  const launches = useLaunches({ limit: 6 })
  const t = skr.data?.token
  const m = skr.data?.market
  const pairs = (skr.data?.pools || []).filter((p) => p.quoteToken.symbol === 'SKR').slice(0, 3)

  return (
    <Screen
      refreshing={skr.isFetching || launches.isFetching}
      onRefresh={() => {
        void skr.refetch()
        void launches.refetch()
      }}
    >
      <Card style={{ backgroundColor: C.cardHi, gap: 8 }}>
        <Row>
          <Image source={require('../../../../assets/images/logo.png')} style={{ width: 34, height: 34 }} />
          <View style={{ flex: 1 }}>
            <T muted size={12}>
              Seeker · SKR
            </T>
            <T bold size={28}>
              {fmtUsd(t?.priceUsd)}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Change value={m?.change24h} size={16} />
            <T muted size={11}>
              24h
            </T>
          </View>
        </Row>
        {skr.isLoading ? <Loading /> : null}
        {skr.error ? <ErrorNote error={skr.error} onRetry={() => skr.refetch()} /> : null}
        {m?.sparkline7d?.length ? <Sparkline data={m.sparkline7d} height={80} /> : null}
        <Row style={{ flexWrap: 'wrap' }} gap={12}>
          <Stat label="Market cap" value={fmtUsd(t?.marketCapUsd, { compact: true })} />
          <Stat label="Liquidity (onchain)" value={fmtUsd(t?.liquidityUsd, { compact: true })} />
          <Stat label="24h volume" value={fmtUsd(t?.volume24hUsd, { compact: true })} />
          <Stat label="7d" value={<Change value={m?.change7d} />} />
        </Row>
        <Row gap={10}>
          <View style={{ flex: 1 }}>
            <Btn title="Buy SKR" icon="swap-horizontal" onPress={() => router.push('/markets/swap' as never)} />
          </View>
          <View style={{ flex: 1 }}>
            <Btn
              title="Details"
              variant="ghost"
              icon="stats-chart"
              onPress={() => router.push(`/markets/token/${t?.address || SKR_MINT}` as never)}
            />
          </View>
        </Row>
        <CoinGeckoAttribution />
      </Card>

      <H
        right={
          <T muted size={12} style={{ color: C.mint }}>
            {launches.data ? `${launches.data.total} apps tracked` : ''}
          </T>
        }
      >
        Fresh on the DApp Store
      </H>
      {launches.isLoading ? <Loading /> : null}
      {launches.error ? <ErrorNote error={launches.error} onRetry={() => launches.refetch()} /> : null}
      {launches.data?.apps.slice(0, 5).map((a) => (
        <LaunchCard key={a.package} app={a} />
      ))}
      {launches.data ? (
        <Btn title="All new DApps" variant="ghost" onPress={() => router.push('/launches' as never)} />
      ) : null}
      {launches.data?.lastSyncAt ? (
        <T muted size={11} style={{ textAlign: 'center' }}>
          Catalog synced {timeAgo(launches.data.lastSyncAt)} · seekertracker.com
        </T>
      ) : null}

      {pairs.length ? (
        <>
          <H>Trading against SKR</H>
          {pairs.map((p) => (
            <PoolRow key={p.address} pool={p} />
          ))}
          <CoinGeckoAttribution />
        </>
      ) : null}
    </Screen>
  )
}
