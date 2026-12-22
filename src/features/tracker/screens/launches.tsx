import { useLocalSearchParams, useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, Modal, Pressable, ScrollView, TextInput, View } from 'react-native'

import { fmtNum } from '../format'
import { api } from '../api'
import { useLaunches } from '../hooks'
import { ExportButton } from '../pro-ui'
import { C } from '../theme'
import type { PublisherCount } from '../types'
import { Btn, Chip, ErrorNote, Loading, Row, Screen, T } from '../ui'
import { LaunchCard } from './launch-card'

const pinTopPicks = (cats: string[]) => {
  const pinned = cats.filter((c) => c.toLowerCase() === 'top picks')
  const rest = cats.filter((c) => c.toLowerCase() !== 'top picks')
  return [...pinned, ...rest]
}

/** Start of the current calendar day in this device's local timezone, as UTC ISO. */
export function startOfLocalDayIso(now = new Date()) {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

function PublisherPicker({
  visible,
  publishers,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean
  publishers: PublisherCount[]
  selected: string
  onSelect: (name: string) => void
  onClose: () => void
}) {
  const [needle, setNeedle] = useState('')
  const list = useMemo(() => {
    const q = needle.trim().toLowerCase()
    return q ? publishers.filter((p) => p.name.toLowerCase().includes(q)) : publishers
  }, [publishers, needle])

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingHorizontal: 16, paddingTop: 20, gap: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold size={18}>
            Developers
          </T>
          <Btn title="Close" variant="ghost" onPress={onClose} />
        </Row>
        <TextInput
          value={needle}
          onChangeText={setNeedle}
          placeholder="Search developers"
          placeholderTextColor={C.faint}
          autoCorrect={false}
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
        <T muted size={12}>
          {fmtNum(list.length, 0)} of {fmtNum(publishers.length, 0)} · sorted by app count
        </T>
        <FlatList
          data={list}
          keyExtractor={(p) => p.name}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const active = selected === item.name
            return (
              <Pressable
                onPress={() => {
                  onSelect(item.name)
                  setNeedle('')
                  onClose()
                }}
                style={{
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderBottomColor: C.border,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <T bold={active} color={active ? C.mint : C.text} style={{ flex: 1 }} numberOfLines={1}>
                  {item.name}
                </T>
                <T muted size={13}>
                  {fmtNum(item.count, 0)}
                </T>
              </Pressable>
            )
          }}
        />
      </View>
    </Modal>
  )
}

export function LaunchesScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<{ publisher?: string }>()
  const publisher = typeof params.publisher === 'string' ? params.publisher : ''
  const setPublisher = (name: string) => router.setParams({ publisher: name })

  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [newToday, setNewToday] = useState(false)
  const [picker, setPicker] = useState(false)
  const dayStart = useMemo(() => startOfLocalDayIso(), [])
  const query = useLaunches({
    q: q.trim(),
    category: newToday ? '' : category,
    publisher,
    firstSeenAfter: newToday ? dayStart : undefined,
    limit: publisher || q.trim() || category || newToday ? 2000 : 60,
  })
  const todayQuery = useLaunches({ firstSeenAfter: dayStart, limit: 1 })
  const todayCount = todayQuery.data?.matched
  const cats = pinTopPicks(query.data?.categories ?? [])
  const counts = query.data?.categoryCounts ?? {}
  const publishers = query.data?.publishers ?? []
  const total = query.data?.total
  const filtering = !!q.trim() || !!category || !!publisher || newToday
  const matched = query.data?.matched ?? query.data?.apps.length
  const pubCount = publishers.find((p) => p.name === publisher)?.count

  return (
    <Screen refreshing={query.isFetching} onRefresh={() => void query.refetch()}>
      {total != null ? (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T bold size={28}>
            {fmtNum(total, 0)}
          </T>
          <T muted size={14}>
            Seeker DApps in the catalog · {cats.length} categories
          </T>
        </View>
      ) : null}
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search Seeker DApps or developers"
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
          active={!category && !newToday}
          onPress={() => {
            setCategory('')
            setNewToday(false)
          }}
        />
        <Chip
          label={todayCount != null ? `New Today · ${fmtNum(todayCount, 0)}` : 'New Today'}
          active={newToday}
          onPress={() => {
            setNewToday((v) => !v)
            setCategory('')
          }}
        />
        {cats.map((c) => (
          <Chip
            key={c}
            label={counts[c] != null ? `${c} · ${fmtNum(counts[c], 0)}` : c}
            active={!newToday && category === c}
            onPress={() => {
              setNewToday(false)
              setCategory(!newToday && category === c ? '' : c)
            }}
          />
        ))}
      </ScrollView>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Chip label="Developers" active={picker} onPress={() => setPicker(true)} />
        {publisher ? (
          <Chip
            label={`${publisher}${pubCount != null ? ` · ${fmtNum(pubCount, 0)}` : ''}  ×`}
            active
            onPress={() => setPublisher('')}
          />
        ) : null}
      </Row>
      <T muted size={12}>
        {filtering && matched != null && total != null
          ? `Showing ${fmtNum(Math.min(matched, query.data?.apps.length ?? matched), 0)} of ${fmtNum(matched, 0)} matches · ${fmtNum(total, 0)} total`
          : query.data
            ? `Showing ${fmtNum(query.data.apps.length, 0)} of ${fmtNum(total ?? query.data.apps.length, 0)}`
            : ''}
        {' · newest first · from seekertracker.com/dapps'}
        {newToday
          ? ' · New Today is this phone’s calendar day, using firstSeenAt (when seekertracker.com first listed the app)'
          : ''}
      </T>
      <ExportButton
        name={
          newToday
            ? 'DApps-new-today'
            : publisher
              ? 'DApps-by-developer'
              : category
                ? 'DApps-category'
                : q.trim()
                  ? 'DApps-search'
                  : 'DApps'
        }
        subject={`Seeker Tracker DApps${newToday ? ' · New Today' : ''}${publisher ? ` by ${publisher}` : ''}${!newToday && category ? ` · ${category}` : ''}${q.trim() ? ` · "${q.trim()}"` : ''}`}
        load={async () => {
          const r = await api.launches({
            q: q.trim(),
            category: newToday ? '' : category,
            publisher,
            firstSeenAfter: newToday ? dayStart : undefined,
            limit: 2000,
          })
          return {
            columns: [
              'name',
              'package',
              'category',
              'developer',
              'rating',
              'reviews',
              'version',
              'first_seen',
              'updated_on',
              'website',
              'twitter',
              'url',
            ],
            rows: r.apps.map((a) => [
              a.name,
              a.package,
              a.category,
              a.publisher,
              a.rating,
              a.reviews,
              a.version,
              a.firstSeenAt,
              a.updatedOn,
              a.website,
              a.twitter,
              a.url,
            ]),
          }
        }}
      />
      {query.isLoading ? <Loading /> : null}
      {query.error ? <ErrorNote error={query.error} onRetry={() => query.refetch()} /> : null}
      <View style={{ gap: 10 }}>
        {query.data?.apps.map((a) => (
          <LaunchCard key={a.package} app={a} onPublisherPress={setPublisher} />
        ))}
      </View>
      {query.data && query.data.apps.length === 0 ? (
        <T muted>
          {newToday
            ? 'No new DApps today. Newly listed apps will show up here. Today is this phone’s calendar day.'
            : 'No DApps match.'}
        </T>
      ) : null}
      <PublisherPicker
        visible={picker}
        publishers={publishers}
        selected={publisher}
        onSelect={setPublisher}
        onClose={() => setPicker(false)}
      />
    </Screen>
  )
}
