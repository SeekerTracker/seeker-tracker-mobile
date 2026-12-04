import { useState } from 'react'
import { ScrollView, TextInput, View } from 'react-native'

import { useLaunches } from '../hooks'
import { C } from '../theme'
import { Chip, ErrorNote, Loading, Screen, T } from '../ui'
import { LaunchCard } from './launch-card'

export function LaunchesScreen() {
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const query = useLaunches({ q: q.trim(), category, limit: 60 })
  const cats = query.data?.categories ?? []

  return (
    <Screen refreshing={query.isFetching} onRefresh={() => void query.refetch()}>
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
        <Chip label="All" active={!category} onPress={() => setCategory('')} />
        {cats.map((c) => (
          <Chip key={c} label={c} active={category === c} onPress={() => setCategory(category === c ? '' : c)} />
        ))}
      </ScrollView>
      <T muted size={12}>
        Newest first · from seekertracker.com/dapps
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
