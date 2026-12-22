import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import { GT_ACCEPT, publicCoingeckoUrl, SKR_MINT } from '@/shared/coingecko'

import { getWidgetSnapshot, setWidgetSnapshot } from '../alerts-store'
import { SkrWidget } from './SkrWidget'

const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://seeker-tracker-mobile-api.gm-4e8.workers.dev').replace(
  /\/$/,
  '',
)

type SkrQuote = { priceUsd: number | null; change24h: number | null }

// Keyless fallback: the same public CoinGecko onchain (GeckoTerminal) endpoint the app uses when the
// Worker is rate-limited. Pools carry the 24h change; the first pool is the deepest.
async function directSkr(): Promise<SkrQuote | null> {
  const path = `/onchain/networks/solana/tokens/${SKR_MINT}/pools?page=1`
  const res = await fetch(publicCoingeckoUrl(path), { headers: { accept: GT_ACCEPT } })
  if (!res.ok) return null
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    return null
  }
  const pool = data?.data?.[0]?.attributes
  if (!pool) return null
  const base = pool.name?.startsWith('SKR')
  const price = Number(base ? pool.base_token_price_usd : pool.quote_token_price_usd)
  const change = Number(pool.price_change_percentage?.h24)
  return {
    priceUsd: Number.isFinite(price) ? price : null,
    // The pool's 24h change is for its base token; only use it when SKR is the base.
    change24h: base && Number.isFinite(change) ? change : null,
  }
}

async function refresh() {
  const prev = getWidgetSnapshot()
  let launches: string[] = prev?.launches ?? []
  let skr: SkrQuote | null = null
  try {
    const res = await fetch(`${API_URL}/v1/widget`)
    const text = await res.text()
    const data = res.ok && text ? JSON.parse(text) : null
    if (!data) throw new Error('empty widget payload')
    if (Array.isArray(data.launches)) launches = data.launches.map((l: { name: string }) => l.name)
    if (data.skr?.priceUsd != null) skr = { priceUsd: data.skr.priceUsd, change24h: data.skr.change24h ?? null }
  } catch {
    // fall through to the direct fallback
  }
  if (!skr) skr = await directSkr().catch(() => null)
  setWidgetSnapshot({
    skrPrice: skr?.priceUsd ?? prev?.skrPrice ?? null,
    skrChange: skr?.change24h ?? prev?.skrChange ?? null,
    launches,
    updatedAt: new Date().toISOString(),
  })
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
