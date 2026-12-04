import { useLocalSearchParams, useRouter } from 'expo-router'
import { Linking } from 'react-native'

import { fmtNum, fmtUsd, short, timeAgo } from '../format'
import { useSeekerId } from '../hooks'
import { C } from '../theme'
import { Btn, Card, CoinGeckoAttribution, ErrorNote, Loading, Row, Screen, Stat, T } from '../ui'
import { SeekerIdCard } from './id-card'

export function SeekerIdScreen() {
  const { name } = useLocalSearchParams<{ name: string }>()
  const router = useRouter()
  const id = useSeekerId(name)
  if (id.isLoading) return <Loading />
  if (id.error) return <ErrorNote error={id.error} onRetry={() => id.refetch()} />
  const d = id.data!
  const w = d.wallet
  return (
    <Screen refreshing={id.isRefetching} onRefresh={() => void id.refetch()}>
      <Card style={{ backgroundColor: C.cardHi }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold size={22}>
            {d.name}
          </T>
          <T bold color={w?.seekerGenesisToken ? C.mint : C.muted}>
            {w?.seekerGenesisToken
              ? '✓ Seeker Genesis Token'
              : w?.seekerGenesisToken === false
                ? 'No Genesis Token'
                : ''}
          </T>
        </Row>
        <T muted size={12}>
          Owner {short(d.owner, 6)} (onchain)
        </T>
        <Row style={{ flexWrap: 'wrap' }} gap={12}>
          <Stat label="ID rank" value={d.rank ? `#${fmtNum(d.rank, 0)}` : '—'} />
          <Stat label="Registered" value={d.createdAt ? timeAgo(d.createdAt) : '—'} />
          <Stat label="SOL" value={w ? fmtNum(w.sol, 4) : '—'} />
          <Stat label="SKR held" value={w ? fmtNum(w.skr, 2) : '—'} />
          <Stat label="SKR value" value={w?.skrUsd != null ? fmtUsd(w.skrUsd) : '—'} />
          <Stat label="SKR staked" value={d.stake ? fmtNum(d.stake.staked, 2) : '—'} />
        </Row>
        <Btn
          title={`Message ${d.name}`}
          icon="chatbubble-ellipses-outline"
          onPress={() => router.push(`/seekers/messages?to=${encodeURIComponent(d.name)}` as never)}
        />
        <Btn
          variant="ghost"
          title="View on Solscan"
          onPress={() => void Linking.openURL(`https://solscan.io/account/${d.owner}`)}
        />
      </Card>
      <SeekerIdCard
        data={{
          name: d.name,
          owner: d.owner,
          genesis: w?.seekerGenesisToken ?? null,
          skrHeld: w?.skr ?? null,
          skrStaked: d.stake?.staked ?? null,
          rank: d.rank,
        }}
      />
      <T muted size={11}>
        Owner resolved onchain; rank and registration date from seekertracker.com.
      </T>
      <CoinGeckoAttribution />
    </Screen>
  )
}
