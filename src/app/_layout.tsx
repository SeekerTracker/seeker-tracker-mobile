import '../global.css'

import Ionicons from '@expo/vector-icons/Ionicons'
import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { useEffect } from 'react'
import { Uniwind } from 'uniwind'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { registerAlertsTask } from '@/features/tracker/alerts-task'
import { C } from '@/features/tracker/theme'

Uniwind.setTheme('dark')

export default function Layout() {
  useEffect(() => {
    void registerAlertsTask().catch(() => undefined)
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const url = response.notification.request.content.data?.url
      if (typeof url === 'string') router.push(url as never)
    })
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      const url = response?.notification.request.content.data?.url
      if (typeof url === 'string') router.push(url as never)
    })
    return () => sub.remove()
  }, [])

  return (
    <AppProviders>
      <AppTabs />
    </AppProviders>
  )
}

type IconName = React.ComponentProps<typeof Ionicons>['name']
const icon =
  (on: IconName, off: IconName) =>
  ({ color, focused, size }: { color: unknown; focused: boolean; size: number }) => (
    <Ionicons color={color as string} name={focused ? on : off} size={size} />
  )

function AppTabs() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: C.bg },
        tabBarActiveTintColor: C.mint,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: C.faint,
        tabBarStyle: { backgroundColor: C.bgDeep, borderTopColor: C.border },
      }}
    >
      <Tabs.Screen name="(pulse)" options={{ title: 'Pulse', tabBarIcon: icon('pulse', 'pulse-outline') }} />
      <Tabs.Screen name="launches" options={{ title: 'New DApps', tabBarIcon: icon('rocket', 'rocket-outline') }} />
      {/* Token and swap routes stay under /markets (Pulse, portfolio, alerts, Buy SKR) but the Markets tab is gone. */}
      <Tabs.Screen name="markets" options={{ href: null, title: 'Token' }} />
      <Tabs.Screen name="seekers" options={{ title: 'Seekers', tabBarIcon: icon('people', 'people-outline') }} />
      <Tabs.Screen name="wallet" options={{ title: 'Wallet', tabBarIcon: icon('wallet', 'wallet-outline') }} />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Alerts', tabBarIcon: icon('notifications', 'notifications-outline') }}
      />
      <Tabs.Screen name="tools" options={{ href: null, title: 'Tools' }} />
    </Tabs>
  )
}
