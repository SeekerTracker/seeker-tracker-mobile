'use no memo'
import { FlexWidget, TextWidget } from 'react-native-android-widget'

import type { WidgetSnapshot } from '../alerts-store'

function price(v: number | null) {
  if (v === null || v === undefined) return '—'
  return `$${v < 0.01 ? v.toFixed(6) : v.toFixed(4)}`
}

export function SkrWidget({ snap }: { snap: WidgetSnapshot | null }) {
  const change = snap?.skrChange ?? null
  const up = (change ?? 0) >= 0
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#031A17',
        borderRadius: 22,
        padding: 14,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <TextWidget text="SEEKER TRACKER" style={{ fontSize: 11, color: '#00FF88', fontWeight: '700' }} />
        <TextWidget
          text={change === null ? '' : `${up ? '+' : ''}${change.toFixed(2)}%`}
          style={{ fontSize: 12, color: up ? '#00FF88' : '#FF5C7A', fontWeight: '700' }}
        />
      </FlexWidget>
      <TextWidget
        text={`SKR ${price(snap?.skrPrice ?? null)}`}
        style={{ fontSize: 24, color: '#ECFFF8', fontWeight: '700' }}
      />
      <TextWidget
        text={snap?.launches?.length ? `New: ${snap.launches.join(' · ')}` : 'Open the app to load launches'}
        maxLines={2}
        truncate="END"
        style={{ fontSize: 12, color: '#7FB3A6' }}
      />
      <TextWidget text="Data provided by CoinGecko" style={{ fontSize: 9, color: '#4D7E72' }} />
    </FlexWidget>
  )
}
