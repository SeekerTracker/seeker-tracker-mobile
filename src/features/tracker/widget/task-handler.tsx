import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import { getWidgetSnapshot, setWidgetSnapshot } from '../alerts-store'
import { SkrWidget } from './SkrWidget'

const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://seeker-tracker-mobile-api.gm-4e8.workers.dev').replace(/\/$/, '')

async function refresh() {
  try {
    const res = await fetch(`${API_URL}/v1/widget`)
    const data = await res.json()
    const prev = getWidgetSnapshot()
    setWidgetSnapshot({
      skrPrice: data.skr?.priceUsd ?? prev?.skrPrice ?? null,
      skrChange: data.skr?.change24h ?? prev?.skrChange ?? null,
      launches: (data.launches || []).map((l: { name: string }) => l.name),
      updatedAt: new Date().toISOString(),
    })
  } catch {
    // keep last snapshot
  }
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(<SkrWidget snap={getWidgetSnapshot()} />)
      await refresh()
      props.renderWidget(<SkrWidget snap={getWidgetSnapshot()} />)
      break
    default:
      break
  }
}
