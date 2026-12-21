import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { Linking, Pressable, View } from 'react-native'

import { formatBytes, timeAgo } from '../format'
import { useLaunch, useSearchPools } from '../hooks'
import { PoolRow } from '../pool-row'
import { C } from '../theme'
import { Avatar, Btn, Card, CoinGeckoAttribution, ErrorNote, H, Loading, Row, Screen, T } from '../ui'

export function LaunchDetailScreen() {
  const router = useRouter()
  const { pkg } = useLocalSearchParams<{ pkg: string }>()
  const q = useLaunch(pkg)
  const app = q.data?.app
  const tokens = useSearchPools(app?.name && app.name.length >= 3 ? app.name.split(' - ')[0].split(':')[0] : '')

  return (
    <Screen>
      <Stack.Screen options={{ title: app?.name ?? 'DApp' }} />
      {q.isLoading ? <Loading /> : null}
      {q.error ? <ErrorNote error={q.error} /> : null}
      {app ? (
        <>
          <Row gap={14}>
            <Avatar uri={app.icon} label={app.name} size={72} />
            <View style={{ flex: 1, gap: 3 }}>
              <T bold size={22}>
                {app.name}
              </T>
              <T muted>{app.subtitle}</T>
              <T size={12} color={C.teal}>
                {app.category} {app.version ? `· v${app.version}` : ''}{' '}
                {app.rating ? `· ★ ${app.rating.toFixed(1)} (${app.reviews})` : ''}
                {formatBytes(app.apkSize) ? ` · ${formatBytes(app.apkSize)}` : ''}
              </T>
            </View>
          </Row>
          <Btn
            title="Open in Solana DApp Store"
            icon="download-outline"
            onPress={() =>
              Linking.openURL(`solanadappstore://details?id=${app.package}`).catch(() => Linking.openURL(app.url))
            }
          />
          <Card>
            <T>{app.description}</T>
            {app.publisher ? (
              <Pressable
                onPress={() =>
                  router.navigate({ pathname: '/launches', params: { publisher: app.publisher! } } as never)
                }
              >
                <T muted size={12}>
                  By{' '}
                  <T size={12} color={C.mint}>
                    {app.publisher}
                  </T>
                  {' · '}first seen {timeAgo(app.firstSeenAt)}
                </T>
              </Pressable>
            ) : (
              <T muted size={12}>
                First seen {timeAgo(app.firstSeenAt)}
              </T>
            )}
          </Card>
          <Row gap={10} style={{ flexWrap: 'wrap' }}>
            {app.website ? (
              <Btn title="Website" variant="ghost" icon="globe-outline" onPress={() => Linking.openURL(app.website!)} />
            ) : null}
            {app.twitter ? (
              <Btn
                title={`@${app.twitter}`}
                variant="ghost"
                icon="logo-twitter"
                onPress={() => Linking.openURL(`https://x.com/${app.twitter}`)}
              />
            ) : null}
            <Btn title="Seeker Tracker" variant="ghost" icon="open-outline" onPress={() => Linking.openURL(app.url)} />
          </Row>

          <H>Token search on CoinGecko</H>
          <T muted size={12}>
            Solana pools whose name matches “{app.name}”. These are search results, not verified links to this app —
            always check the contract before trading.
          </T>
          {tokens.isLoading ? <Loading /> : null}
          {tokens.data?.pools.length === 0 ? <T muted>No matching tokens found.</T> : null}
          {tokens.data?.pools.slice(0, 5).map((p) => (
            <PoolRow key={p.address} pool={p} />
          ))}
          <CoinGeckoAttribution />
        </>
      ) : null}
    </Screen>
  )
}
