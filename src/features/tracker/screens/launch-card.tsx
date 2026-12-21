import { useRouter } from 'expo-router'
import { Pressable, View } from 'react-native'

import { formatBytes, timeAgo } from '../format'
import type { LaunchApp } from '../types'
import { Avatar, Card, Row, T } from '../ui'
import { C } from '../theme'

export function LaunchCard({
  app,
  onPublisherPress,
}: {
  app: LaunchApp
  onPublisherPress?: (publisher: string) => void
}) {
  const router = useRouter()
  return (
    <Card onPress={() => router.push(`/launches/${app.package}` as never)} style={{ padding: 12 }}>
      <Row>
        <Avatar uri={app.icon} label={app.name} size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <T bold numberOfLines={1}>
            {app.name}
          </T>
          {app.subtitle ? (
            <T muted size={12} numberOfLines={1}>
              {app.subtitle}
            </T>
          ) : null}
          <Row gap={6}>
            {app.category ? (
              <T size={11} color={C.teal}>
                {app.category}
              </T>
            ) : null}
            <T size={11} color={C.faint}>
              · {timeAgo(app.firstSeenAt)}
            </T>
            {app.rating ? (
              <T size={11} color={C.warn}>
                · ★ {app.rating.toFixed(1)}
              </T>
            ) : null}
            {formatBytes(app.apkSize) ? (
              <T size={11} color={C.faint}>
                · {formatBytes(app.apkSize)}
              </T>
            ) : null}
          </Row>
          {app.publisher ? (
            <Pressable
              onPress={() =>
                onPublisherPress
                  ? onPublisherPress(app.publisher!)
                  : router.navigate({ pathname: '/launches', params: { publisher: app.publisher! } } as never)
              }
              hitSlop={8}
            >
              <T size={11} color={C.mint} numberOfLines={1}>
                {app.publisher}
              </T>
            </Pressable>
          ) : null}
        </View>
      </Row>
    </Card>
  )
}
