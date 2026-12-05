import { Stack } from 'expo-router/stack'

import { stackOptions } from '@/features/tracker/stack'

export default function Layout() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title: 'Pulse', headerShown: false }} />
      <Stack.Screen name="token/[mint]" options={{ title: 'Token' }} />
      <Stack.Screen name="swap" options={{ title: 'Swap', presentation: 'modal' }} />
    </Stack>
  )
}
