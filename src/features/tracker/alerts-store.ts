import { createMMKV } from 'react-native-mmkv'

export const storage = createMMKV({ id: 'seeker-tracker-alerts' })

export interface AlertSettings {
  newLaunches: boolean
  skrMove: boolean
  skrMovePct: number
}

export interface PriceAlert {
  id: string
  mint: string
  symbol: string
  metric: 'price' | 'liquidity'
  direction: 'above' | 'below'
  value: number
  active: boolean
  createdAt: string
}

const DEFAULT_SETTINGS: AlertSettings = { newLaunches: true, skrMove: true, skrMovePct: 5 }

function read<T>(key: string, fallback: T): T {
  const raw = storage.getString(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}
const write = (key: string, v: unknown) => storage.set(key, JSON.stringify(v))

export const getSettings = () => ({ ...DEFAULT_SETTINGS, ...read<Partial<AlertSettings>>('settings', {}) })
export const setSettings = (s: AlertSettings) => write('settings', s)
export const getAlerts = () => read<PriceAlert[]>('alerts', [])
export const setAlerts = (a: PriceAlert[]) => write('alerts', a)
export function addAlert(a: Omit<PriceAlert, 'id' | 'active' | 'createdAt'>) {
  const list = getAlerts()
  list.unshift({ ...a, id: `${Date.now()}`, active: true, createdAt: new Date().toISOString() })
  setAlerts(list)
}
export const removeAlert = (id: string) => setAlerts(getAlerts().filter((a) => a.id !== id))

export const getSeenLaunches = () => read<string[]>('seenLaunches', [])
export const setSeenLaunches = (p: string[]) => write('seenLaunches', p.slice(0, 300))
export const getSkrBaseline = () => read<number | null>('skrBaseline', null)
export const setSkrBaseline = (v: number) => write('skrBaseline', v)
// Where the baseline price came from; a move is only alerted when both prices come from the same fresh source.
export const getSkrBaselineSource = () => read<string | null>('skrBaselineSource', null)
export const setSkrBaselineSource = (v: string) => write('skrBaselineSource', v)
export const getLastCheck = () => read<string | null>('lastCheck', null)
export const setLastCheck = (v: string) => write('lastCheck', v)

export interface WidgetSnapshot {
  skrPrice: number | null
  skrChange: number | null
  launches: string[]
  updatedAt: string
}
export const getWidgetSnapshot = () => read<WidgetSnapshot | null>('widget', null)
export const setWidgetSnapshot = (s: WidgetSnapshot) => write('widget', s)

// Sign-In-With-Solana session issued by the Worker after it verifies the signature (24h).
export interface WorkerSession {
  address: string
  token: string
  sgt: boolean | null
  issuedAt: string
}
export const getSession = (address: string | null | undefined) => {
  if (!address) return null
  const s = read<WorkerSession | null>('session', null)
  if (!s || s.address !== address) return null
  if (Date.now() - Date.parse(s.issuedAt) > 23 * 3600 * 1000) return null
  return s
}
export const setSession = (s: WorkerSession | null) => (s ? write('session', s) : storage.remove('session'))

export const getSeenVoiceMemos = () => read<string[]>('seenVoiceMemos', [])
export const setSeenVoiceMemos = (ids: string[]) => write('seenVoiceMemos', ids.slice(0, 200))
export const getAnySession = () => {
  const s = read<WorkerSession | null>('session', null)
  if (!s) return null
  if (Date.now() - Date.parse(s.issuedAt) > 23 * 3600 * 1000) return null
  return s
}
