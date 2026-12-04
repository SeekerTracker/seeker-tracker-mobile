import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { fmtUsd } from './format'
import type { Pool } from './types'
import { Avatar, Card, Change, Row, T } from './ui'

/** Pool row. `focus` = which side of the pair the row is about (defaults to the base token). */
export function PoolRow({ pool, focus = 'base' }: { pool: Pool; focus?: 'base' | 'quote' }) {
  const router = useRouter()
  const tok = focus === 'base' ? pool.baseToken : pool.quoteToken
  return (
    <Card onPress={() => router.push(`/markets/token/${tok.address}` as never)} style={{ padding: 12 }}>
      <Row>
        <Avatar uri={tok.image} label={tok.symbol} size={38} />
        <View style={{ flex: 1 }}>
          <T bold numberOfLines={1}>
            {pool.name}
          </T>
          <T muted size={12} numberOfLines={1}>
            {pool.dex ?? 'dex'} · Liq {fmtUsd(pool.liquidityUsd, { compact: true })} · Vol{' '}
            {fmtUsd(pool.volume24hUsd, { compact: true })}
          </T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T bold>{fmtUsd(focus === 'base' ? pool.priceUsd : pool.quotePriceUsd)}</T>
          {focus === 'base' ? <Change value={pool.change24h} size={12} /> : null}
        </View>
      </Row>
    </Card>
  )
}
