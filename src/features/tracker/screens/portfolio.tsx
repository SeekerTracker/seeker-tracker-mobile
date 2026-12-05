import { useRouter } from 'expo-router'
import { useState } from 'react'

import { fmtNum, fmtUsd, short } from '../format'
import { useIdsByOwner, usePortfolio, useUserStake, useWalletSummary } from '../hooks'
import { C } from '../theme'
import { ExportButton } from '../pro-ui'
import { Avatar, Btn, Card, CoinGeckoAttribution, ErrorNote, Loading, Row, Stat, T } from '../ui'
import { SeekerIdCard } from './id-card'

/** Every token in the wallet, priced with CoinGecko onchain data. */
export function PortfolioCard({ address }: { address: string }) {
  const router = useRouter()
  const p = usePortfolio(address)
  const [all, setAll] = useState(false)
  if (p.isLoading) return <Loading />
  if (p.error) return <ErrorNote error={p.error} onRetry={() => p.refetch()} />
  const d = p.data!
  const rows = all ? d.rows : d.rows.slice(0, 8)
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold size={17}>
          Portfolio
        </T>
        <T bold size={17} color={C.mint}>
          {fmtUsd(d.totalUsd)}
        </T>
      </Row>
      <T muted size={12}>
        {d.rows.length} tokens · {d.priced} priced by CoinGecko (mainnet)
      </T>
      {rows.map((r) => (
        <Card key={r.mint} onPress={() => router.push(`/markets/token/${r.mint}` as never)} style={{ padding: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row>
              <Avatar uri={r.image} label={r.symbol ?? '?'} size={32} />
              <T bold>{r.symbol ?? short(r.mint, 4)}</T>
            </Row>
            <T bold>{r.valueUsd != null ? fmtUsd(r.valueUsd) : '—'}</T>
          </Row>
          <T muted size={12}>
            {fmtNum(r.amount, 4)} {r.priceUsd != null ? `· ${fmtUsd(r.priceUsd)}` : '· no CoinGecko price'}
          </T>
        </Card>
      ))}
      {d.rows.length > 8 ? (
        <Btn variant="ghost" title={all ? 'Show top 8' : `Show all ${d.rows.length}`} onPress={() => setAll(!all)} />
      ) : null}
      <ExportButton
        name="portfolio"
        subject="Seeker Tracker wallet portfolio"
        load={async () => ({
          columns: ['wallet', 'symbol', 'mint', 'amount', 'price_usd', 'value_usd'],
          rows: d.rows.map((r) => [address, r.symbol, r.mint, r.amount, r.priceUsd, r.valueUsd]),
        })}
      />
      <CoinGeckoAttribution />
    </Card>
  )
}

export function MyStakeCard({ address }: { address: string }) {
  const s = useUserStake(address)
  if (s.isLoading) return <Loading />
  if (s.error) return <ErrorNote error={s.error} onRetry={() => s.refetch()} />
  const d = s.data!
  return (
    <Card>
      <T bold size={17}>
        My SKR stake
      </T>
      {d.positions.length === 0 ? (
        <T muted>This wallet has no SKR stake.</T>
      ) : (
        <Row style={{ flexWrap: 'wrap' }} gap={12}>
          <Stat label="Staked (incl. rewards)" value={`${fmtNum(d.staked, 2)} SKR`} />
          <Stat label="Rewards earned" value={`${fmtNum(d.rewards, 2)} SKR`} />
          <Stat label="Deposited" value={`${fmtNum(d.deposited, 2)} SKR`} />
          <Stat label="Unstaking" value={`${fmtNum(d.unstaking, 2)} SKR`} />
        </Row>
      )}
      <ExportButton
        name="my-skr-stake"
        subject="Seeker Tracker SKR stake and rewards"
        load={async () => ({
          columns: [
            'wallet',
            'position_account',
            'guardian_pool',
            'staked_skr',
            'unstaking_skr',
            'unstake_at',
            'total_rewards_skr',
          ],
          rows: d.positions.map((p) => [
            address,
            p.account,
            p.guardianPool,
            p.staked,
            p.unstaking,
            p.unstakeAt ? new Date(p.unstakeAt * 1000).toISOString() : '',
            d.rewards,
          ]),
        })}
      />
      <T muted size={11}>
        Read onchain from your UserStake accounts in the SKR staking program.
      </T>
    </Card>
  )
}

export function MySeekerIdCard({ address }: { address: string }) {
  const ids = useIdsByOwner(address)
  const summary = useWalletSummary(address)
  const stake = useUserStake(address)
  const name = ids.data?.ids[0]?.name ?? null
  return (
    <SeekerIdCard
      data={{
        name,
        owner: address,
        genesis: summary.data?.seekerGenesisToken ?? null,
        skrHeld: summary.data?.skr ?? null,
        skrStaked: stake.data?.staked ?? null,
        rank: ids.data?.ids[0]?.rank ?? null,
      }}
    />
  )
}
