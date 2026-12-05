import { Stack } from 'expo-router/stack'

import { stackOptions } from '@/features/tracker/stack'

export default function Layout() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title: 'New DApps' }} />
      <Stack.Screen name="[pkg]" options={{ title: 'DApp' }} />
    </Stack>
  )
}
