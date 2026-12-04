import { useState } from 'react'
import { ScrollView, TextInput, View } from 'react-native'

import { fmtNum } from '../format'
import { useLaunches } from '../hooks'
import { C } from '../theme'
import { Chip, ErrorNote, Loading, Screen, T } from '../ui'
import { LaunchCard } from './launch-card'

export function LaunchesScreen() {
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const query = useLaunches({ q: q.trim(), category, limit: 60 })
  const cats = query.data?.categories ?? []

  const counts = query.data?.categoryCounts ?? {}
  const total = query.data?.total
  const filtering = !!q.trim() || !!category
  const matched = query.data?.matched ?? query.data?.apps.length

  return (
    <Screen refreshing={query.isFetching} onRefresh={() => void query.refetch()}>
      {total != null ? (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T bold size={28}>
            {fmtNum(total, 0)}
          </T>
          <T muted size={14}>
            Seeker dApps in the catalog · {cats.length} categories
          </T>
        </View>
      ) : null}
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search Seeker dApps"
        placeholderTextColor={C.faint}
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip
          label={total != null ? `All · ${fmtNum(total, 0)}` : 'All'}
          active={!category}
          onPress={() => setCategory('')}
        />
        {cats.map((c) => (
          <Chip
            key={c}
            label={counts[c] != null ? `${c} · ${fmtNum(counts[c], 0)}` : c}
            active={category === c}
            onPress={() => setCategory(category === c ? '' : c)}
          />
        ))}
      </ScrollView>
      <T muted size={12}>
        {filtering && matched != null && total != null
          ? `Showing ${fmtNum(Math.min(matched, query.data?.apps.length ?? matched), 0)} of ${fmtNum(matched, 0)} matches · ${fmtNum(total, 0)} total`
          : query.data
            ? `Showing ${fmtNum(query.data.apps.length, 0)} of ${fmtNum(total ?? query.data.apps.length, 0)}`
            : ''}
        {' · newest first · from seekertracker.com/dapps'}
      </T>
      {query.isLoading ? <Loading /> : null}
      {query.error ? <ErrorNote error={query.error} onRetry={() => query.refetch()} /> : null}
      <View style={{ gap: 10 }}>
        {query.data?.apps.map((a) => (
          <LaunchCard key={a.package} app={a} />
        ))}
      </View>
      {query.data && query.data.apps.length === 0 ? <T muted>No dApps match.</T> : null}
    </Screen>
  )
}
