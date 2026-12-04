import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { timeAgo } from '../format'
import type { LaunchApp } from '../types'
import { Avatar, Card, Row, T } from '../ui'
import { C } from '../theme'

export function LaunchCard({ app }: { app: LaunchApp }) {
  const router = useRouter()
  return (
    <Card onPress={() => router.push(`/launches/${app.package}` as never)} style={{ padding: 12 }}>
      <Row>
        <Avatar uri={app.icon} label={app.name} size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <T bold numberOfLines={1}>
            {app.name}
          </T>
          <T muted size={12} numberOfLines={1}>
            {app.subtitle || app.publisher || app.package}
          </T>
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
          </Row>
        </View>
      </Row>
    </Card>
  )
}
