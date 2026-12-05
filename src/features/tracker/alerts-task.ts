import * as BackgroundTask from 'expo-background-task'
import * as Notifications from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'

import { SKR_MINT } from '@/shared/coingecko'

import {
  getAlerts,
  getSeenLaunches,
  getSettings,
  getSkrBaseline,
  getSkrBaselineSource,
  setAlerts,
  setLastCheck,
  setSeenLaunches,
  setSkrBaseline,
  setSkrBaselineSource,
  setWidgetSnapshot,
} from './alerts-store'
import { api } from './api'
import { fmtPct, fmtUsd } from './format'

export const ALERTS_TASK = 'seeker-tracker-alerts'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
})

const ALERTS_CHANNEL = 'alerts'
let channelReady: Promise<unknown> | null = null
const ensureChannel = () =>
  (channelReady ??= Notifications.setNotificationChannelAsync(ALERTS_CHANNEL, {
    name: 'Launch & price alerts',
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: '#00FF88',
  }).catch(() => (channelReady = null)))

async function notify(title: string, body: string, data: Record<string, string> = {}) {
  await ensureChannel()
  // Android: post on the app's own "alerts" channel (not Expo's fallback channel).
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data },
    trigger: { channelId: ALERTS_CHANNEL },
  })
}

export async function ensureNotificationPermission() {
  await ensureChannel()
  const current = await Notifications.getPermissionsAsync()
  if (current.granted) return true
  const req = await Notifications.requestPermissionsAsync()
  return req.granted
}

/** One alert pass: new dApp launches, SKR moves, and user price/liquidity alerts. Returns a summary. */
export async function runAlertCheck({ silentFirstRun = true } = {}) {
  const settings = getSettings()
  const out: string[] = []
  let latestNames: string[] = []

  // New Seeker dApp Store launches (from Seeker Tracker)
  try {
    const { apps } = await api.launches({ limit: 25 })
    const seen = getSeenLaunches()
    if (seen.length === 0 && silentFirstRun) {
      setSeenLaunches(apps.map((a) => a.package))
    } else {
      const fresh = apps.filter((a) => !seen.includes(a.package))
      if (settings.newLaunches) {
        for (const app of fresh.slice(0, 3)) {
          await notify(`New on the Seeker DApp Store: ${app.name}`, app.subtitle || app.category || 'New DApp', {
            url: `/launches/${app.package}`,
          })
        }
        if (fresh.length > 3) await notify('More new Seeker DApps', `${fresh.length - 3} more launches just landed`)
      }
      out.push(`${fresh.length} new launches`)
      setSeenLaunches([...fresh.map((a) => a.package), ...seen])
    }
    latestNames = apps.slice(0, 3).map((a) => a.name)
  } catch (e) {
    out.push(`launches failed: ${(e as Error).message}`)
  }

  // SKR price move (CoinGecko)
  let skrPrice: number | null = null
  let skrChange: number | null = null
  try {
    const skr = await api.token(SKR_MINT)
    skrPrice = skr.token.priceUsd
    skrChange = skr.market?.change24h ?? null
    const base = getSkrBaseline()
    // 'worker' and 'direct' are both live CoinGecko reads; 'stale' is a cached copy.
    const source = skr.source === 'stale' ? 'stale' : 'live'
    if (skrPrice !== null && source === 'stale') {
      out.push('skr move skipped (cached price)')
    } else if (skrPrice !== null) {
      if (base === null || getSkrBaselineSource() !== source) {
        // First run, or the baseline came from a different source: re-baseline instead of alerting.
        setSkrBaseline(skrPrice)
        setSkrBaselineSource(source)
      } else {
        const move = ((skrPrice - base) / base) * 100
        if (settings.skrMove && Math.abs(move) >= settings.skrMovePct) {
          await notify(
            `SKR ${move > 0 ? 'up' : 'down'} ${fmtPct(move)}`,
            `SKR is now ${fmtUsd(skrPrice)} (CoinGecko)`,
            {
              url: '/',
            },
          )
          setSkrBaseline(skrPrice)
          setSkrBaselineSource(source)
        }
      }
    }
  } catch (e) {
    out.push(`skr failed: ${(e as Error).message}`)
  }

  // User price / liquidity alerts
  const alerts = getAlerts()
  let changed = false
  for (const a of alerts.filter((x) => x.active)) {
    try {
      const t = await api.token(a.mint)
      if (t.source === 'stale') continue // only trigger on live prices
      const v = a.metric === 'price' ? t.token.priceUsd : t.token.liquidityUsd
      if (v === null) continue
      const hit = a.direction === 'above' ? v >= a.value : v <= a.value
      if (hit) {
        await notify(
          `${a.symbol} ${a.metric} ${a.direction} ${fmtUsd(a.value, { compact: a.metric === 'liquidity' })}`,
          `${a.symbol} ${a.metric} is now ${fmtUsd(v, { compact: a.metric === 'liquidity' })} (CoinGecko)`,
          { url: `/markets/token/${a.mint}` },
        )
        a.active = false
        changed = true
      }
    } catch {
      // try again next run
    }
  }
  if (changed) setAlerts(alerts)

  const launches = latestNames
  setWidgetSnapshot({ skrPrice, skrChange, launches, updatedAt: new Date().toISOString() })
  try {
    const { updateWidgets } = await import('./widget/update')
    await updateWidgets()
  } catch {
    // widget not placed / not supported
  }
  setLastCheck(new Date().toISOString())
  return out.join(', ')
}

TaskManager.defineTask(ALERTS_TASK, async () => {
  try {
    await runAlertCheck()
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

export async function registerAlertsTask() {
  const status = await BackgroundTask.getStatusAsync()
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false
  const registered = await TaskManager.isTaskRegisteredAsync(ALERTS_TASK)
  if (!registered) await BackgroundTask.registerTaskAsync(ALERTS_TASK, { minimumInterval: 15 })
  return true
}
