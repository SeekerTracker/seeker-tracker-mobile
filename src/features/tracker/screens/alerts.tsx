import { Link } from 'expo-router'
import { useState } from 'react'
import { Pressable, Switch, View } from 'react-native'

import {
  type AlertSettings,
  getAlerts,
  getLastCheck,
  getSettings,
  removeAlert,
  setSettings as saveSettings,
} from '../alerts-store'
import { ensureNotificationPermission, runAlertCheck } from '../alerts-task'
import { fmtUsd, timeAgo } from '../format'
import { C } from '../theme'
import { Btn, Card, Chip, CoinGeckoAttribution, H, Row, T } from '../ui'

export function AlertsSection() {
  const [settings, setSettings] = useState<AlertSettings>(getSettings())
  const [alerts, setAlertsState] = useState(getAlerts())
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<string | null>(null)

  function update(next: AlertSettings) {
    setSettings(next)
    saveSettings(next)
    void ensureNotificationPermission()
  }

  return (
    <View style={{ gap: 12 }}>
      <H>Alerts</H>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T bold>New Seeker dApp launches</T>
            <T muted size={12}>
              Notify when a new app lands on the dApp Store
            </T>
          </View>
          <Switch
            value={settings.newLaunches}
            onValueChange={(v) => update({ ...settings, newLaunches: v })}
            thumbColor={C.mint}
          />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T bold>SKR price moves</T>
            <T muted size={12}>
              Notify when SKR moves ±{settings.skrMovePct}% (CoinGecko)
            </T>
          </View>
          <Switch
            value={settings.skrMove}
            onValueChange={(v) => update({ ...settings, skrMove: v })}
            thumbColor={C.mint}
          />
        </Row>
        <Row gap={8}>
          {[3, 5, 10, 20].map((p) => (
            <Chip
              key={p}
              label={`±${p}%`}
              active={settings.skrMovePct === p}
              onPress={() => update({ ...settings, skrMovePct: p })}
            />
          ))}
        </Row>
      </Card>
      <T muted size={12}>
        Token price & liquidity alerts — add them from any token page.
      </T>
      {alerts.length === 0 ? <T muted>No token alerts yet.</T> : null}
      {alerts.map((a) => (
        <Card key={a.id} style={{ padding: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Link href={`/markets/token/${a.mint}` as never} asChild>
              <Pressable style={{ flex: 1 }}>
                <T bold>
                  {a.symbol} {a.metric} {a.direction} {fmtUsd(a.value, { compact: a.metric === 'liquidity' })}
                </T>
                <T muted size={12}>
                  {a.active ? 'Active' : 'Triggered'} · {timeAgo(a.createdAt)}
                </T>
              </Pressable>
            </Link>
            <Btn
              title="Remove"
              variant="ghost"
              onPress={() => {
                removeAlert(a.id)
                setAlertsState(getAlerts())
              }}
            />
          </Row>
        </Card>
      ))}
      <Btn
        title="Check now"
        icon="refresh"
        variant="ghost"
        loading={checking}
        onPress={async () => {
          setChecking(true)
          await ensureNotificationPermission()
          setResult(await runAlertCheck({ silentFirstRun: false }).catch((e) => String(e)))
          setAlertsState(getAlerts())
          setChecking(false)
        }}
      />
      <T muted size={11}>
        {result ? `${result} · ` : ''}Background checks run about every 15 min
        {getLastCheck() ? ` · last ${timeAgo(getLastCheck())}` : ''}. Add the “SKR Pulse” home-screen widget from your
        launcher.
      </T>
      <CoinGeckoAttribution />
    </View>
  )
}
