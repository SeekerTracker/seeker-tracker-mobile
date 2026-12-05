import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, TextInput, View } from 'react-native'

import { daysSince, fmtNum, short, timeAgo } from '../format'
import { useNetwork, useSeekerIds, useStakeOverview } from '../hooks'
import { C } from '../theme'
import { ExportButton } from '../pro-ui'
import { api } from '../api'
import { Btn, Card, Chip, ErrorNote, H, Loading, Row, Screen, Sparkline, Stat, T } from '../ui'

const asOf = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

/** Headline counts. Every figure comes straight from the Worker (seekertracker.com + on-chain); nothing is estimated. */
export function TotalsCard() {
  const net = useNetwork()
  const dir = useSeekerIds({ query: '', page: 1, sortBy: 'newest' })
  const stake = useStakeOverview()
  const n = net.data
  const registered = n?.totalIds ?? dir.data?.totalIds ?? null
  const listed = dir.data?.total ?? null
  const dash = (v: number | null | undefined) => (v == null ? '—' : fmtNum(v, 0))
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold size={17}>
          Seeker totals
        </T>
        <T muted size={12}>
          Active as of {asOf(n?.activeAsOf)}
        </T>
      </Row>
      <Row style={{ flexWrap: 'wrap' }} gap={12}>
        <Stat
          label="Seeker IDs registered"
          value={
            <T bold size={22}>
              {dash(registered)}
            </T>
          }
        />
        <Stat
          label="Listed in directory"
          value={
            <T bold size={22}>
              {dash(listed)}
            </T>
          }
        />
        <Stat
          label="Active Seekers (daily)"
          value={
            <T bold size={22}>
              {dash(n?.dailyActive)}
            </T>
          }
        />
        <Stat
          label="SKR stakers"
          value={
            <T bold size={22}>
              {dash(stake.data?.stakers)}
            </T>
          }
        />
      </Row>
      <T muted size={11}>
        Genesis Token holder count isn’t published by any source this app uses, so it isn’t shown. Stakers are wallets
        with SKR staked on-chain.
      </T>
    </Card>
  )
}

export function NetworkCard() {
  const net = useNetwork()
  if (net.isLoading) return <Loading />
  if (net.error) return <ErrorNote error={net.error} onRetry={() => net.refetch()} />
  const n = net.data!
  const staleDays = daysSince(n.activeAsOf)
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold size={17}>
          Seeker network
        </T>
        <T muted size={12}>
          Active as of {asOf(n.activeAsOf)}
        </T>
      </Row>
      <Row style={{ flexWrap: 'wrap' }} gap={12}>
        <Stat label="Daily active Seekers" value={fmtNum(n.dailyActive, 0)} />
        <Stat label="Weekly active" value={fmtNum(n.weeklyActive, 0)} />
        <Stat label="Monthly active" value={fmtNum(n.monthlyActive, 0)} />
        <Stat label="Seeker IDs (.skr)" value={fmtNum(n.totalIds, 0)} />
        <Stat label="New IDs today (UTC)" value={fmtNum(n.newIdsToday, 0)} />
        <Stat label="New IDs this week" value={fmtNum(n.newIdsThisWeek, 0)} />
      </Row>
      {n.newIdsHistory.length > 1 ? (
        <>
          <T muted size={12}>
            New Seeker IDs per day (30 days)
          </T>
          <Sparkline data={n.newIdsHistory.map((d) => d.count)} height={50} />
        </>
      ) : null}
      {staleDays !== null && staleDays > 3 ? (
        <T size={12} color={C.warn}>
          Activity figures were last refreshed {Math.round(staleDays)} days ago by the Seeker Tracker scanner.
        </T>
      ) : null}
      <T muted size={11}>
        {n.activeDefinition} Source: seekertracker.com
      </T>
    </Card>
  )
}

export function StakingCard() {
  const s = useStakeOverview()
  const [showAll, setShowAll] = useState(false)
  if (s.isLoading) return <Loading />
  if (s.error) return <ErrorNote error={s.error} onRetry={() => s.refetch()} />
  const d = s.data!
  const list = showAll ? d.guardians : d.guardians.slice(0, 5)
  return (
    <Card>
      <T bold size={17}>
        SKR staking
      </T>
      <Row style={{ flexWrap: 'wrap' }} gap={12}>
        <Stat label="Total staked" value={`${fmtNum(d.totalStaked / 1e6, 1)}M SKR`} />
        <Stat label="Stakers" value={fmtNum(d.stakers, 0)} />
        <Stat label="Trailing APY (est.)" value={d.apy === null ? '—' : `${d.apy.toFixed(2)}%`} />
        <Stat label="Unstake cooldown" value={`${fmtNum(d.cooldownHours, 0)}h`} />
      </Row>
      <T muted size={11}>
        {d.apyMethod}
      </T>
      <T bold>Guardians ({d.guardians.length})</T>
      {list.map((g) => (
        <Row key={g.pool} style={{ justifyContent: 'space-between' }}>
          <T size={13}>{short(g.guardian, 5)}</T>
          <T size={13} muted>
            {fmtNum(g.staked / 1e6, 1)}M SKR · {g.commissionPct}% fee {g.active ? '' : '· inactive'}
          </T>
        </Row>
      ))}
      {d.guardians.length > 5 ? (
        <Btn
          variant="ghost"
          title={showAll ? 'Show fewer' : 'Show all guardians'}
          onPress={() => setShowAll(!showAll)}
        />
      ) : null}
      <ExportButton
        name="skr-staking-guardians"
        subject="Seeker Tracker SKR staking: guardians"
        load={async () => ({
          columns: ['guardian', 'pool', 'staked_skr', 'commission_pct', 'active'],
          rows: d.guardians.map((g) => [g.guardian, g.pool, g.staked / 1e6, g.commissionPct, g.active]),
        })}
      />
      <T muted size={11}>
        Read onchain from the SKR staking program · updated {timeAgo(d.updatedAt)}
      </T>
    </Card>
  )
}

export function SeekersScreen() {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>('newest')
  const [page, setPage] = useState(1)
  const ids = useSeekerIds({ query, page, sortBy })
  const net = useNetwork()

  function lookup() {
    const name = q
      .trim()
      .toLowerCase()
      .replace(/\.skr$/, '')
    if (name) router.push(`/seekers/id/${encodeURIComponent(name)}` as never)
  }

  return (
    <Screen refreshing={net.isRefetching} onRefresh={() => void net.refetch()}>
      <TotalsCard />
      <Card>
        <T bold size={17}>
          Find a Seeker ID
        </T>
        <Row>
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={lookup}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="name.skr"
            placeholderTextColor={C.faint}
            style={{ flex: 1, color: C.text, borderColor: C.border, borderWidth: 1, borderRadius: 12, padding: 12 }}
          />
          <Btn title="Look up" icon="search" onPress={lookup} />
        </Row>
        <Row gap={8}>
          <Btn
            variant="ghost"
            title="Filter directory"
            icon="filter"
            onPress={() => {
              setPage(1)
              setQuery(
                q
                  .trim()
                  .toLowerCase()
                  .replace(/\.skr$/, ''),
              )
            }}
          />
          <Btn
            variant="ghost"
            title="Messages"
            icon="chatbubbles-outline"
            onPress={() => router.push('/seekers/messages' as never)}
          />
        </Row>
      </Card>
      <NetworkCard />
      <StakingCard />
      <H
        right={
          <T muted size={12}>
            {ids.data?.total != null
              ? query || ids.data.totalIds == null
                ? query
                  ? `${fmtNum(ids.data.total, 0)} ${ids.data.total === 1 ? 'result' : 'results'}`
                  : `${fmtNum(ids.data.total, 0)} IDs`
                : `${fmtNum(ids.data.total, 0)} listed · ${fmtNum(ids.data.totalIds, 0)} registered`
              : ''}
          </T>
        }
      >
        {query ? `Directory · "${query}"` : 'Directory'}
      </H>
      <Row gap={8}>
        {(['newest', 'oldest', 'name'] as const).map((s) => (
          <Chip
            key={s}
            label={s === 'name' ? 'A–Z' : s[0].toUpperCase() + s.slice(1)}
            active={sortBy === s}
            onPress={() => {
              setPage(1)
              setSortBy(s)
            }}
          />
        ))}
      </Row>
      <ExportButton
        name={query ? `seeker-ids-${query}` : 'seeker-ids'}
        subject={query ? `Seeker Tracker Seeker IDs matching "${query}"` : 'Seeker Tracker Seeker ID directory'}
        load={async () => {
          // Up to 1,000 rows of the current search/sort (20 pages of 50).
          const first = await api.seekerIds({ query, page: 1, pageSize: 50, sortBy })
          const pages = Math.min(first.totalPages ?? 1, 20)
          const rest = await Promise.all(
            Array.from({ length: pages - 1 }, (_, i) => api.seekerIds({ query, page: i + 2, pageSize: 50, sortBy })),
          )
          const all = [first, ...rest].flatMap((p) => p.ids)
          return {
            columns: ['name', 'owner', 'rank', 'created_at'],
            rows: all.map((r) => [r.name, r.owner, r.rank, r.createdAt]),
          }
        }}
      />
      {ids.isLoading ? <Loading /> : null}
      {ids.error ? <ErrorNote error={ids.error} onRetry={() => ids.refetch()} /> : null}
      {ids.data?.ids.map((r) => (
        <Card key={r.name} onPress={() => router.push(`/seekers/id/${encodeURIComponent(r.name)}` as never)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold>{r.name}</T>
            <T muted size={12}>
              #{fmtNum(r.rank, 0)}
            </T>
          </Row>
          <T muted size={12}>
            {short(r.owner, 5)} · {timeAgo(r.createdAt)}
          </T>
        </Card>
      ))}
      {ids.data ? (
        <Row gap={8} style={{ justifyContent: 'center' }}>
          <Btn variant="ghost" title="Previous" disabled={page <= 1} onPress={() => setPage(page - 1)} />
          <T muted>
            Page {page}
            {ids.data.totalPages ? ` of ${fmtNum(ids.data.totalPages, 0)}` : ''}
          </T>
          <Btn
            variant="ghost"
            title="Next"
            disabled={!!ids.data.totalPages && page >= ids.data.totalPages}
            onPress={() => setPage(page + 1)}
          />
        </Row>
      ) : null}
      <View style={{ alignItems: 'center' }}>
        <T muted size={11} style={{ textAlign: 'center' }}>
          Directory and ranks from Seeker Tracker (seekertracker.com). Owners are re-checked onchain when you open an
          ID.
        </T>
        <Btn
          variant="ghost"
          title="Open seekertracker.com"
          onPress={() => void Linking.openURL('https://seekertracker.com')}
        />
      </View>
    </Screen>
  )
}
