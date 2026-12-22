import { Stack } from 'expo-router/stack'

import { stackOptions } from '@/features/tracker/stack'

export default function Layout() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title: 'Seekers' }} />
      <Stack.Screen name="id/[name]" options={{ title: 'Seeker ID' }} />
      <Stack.Screen name="messages" options={{ title: 'Voice Chat' }} />
    </Stack>
  )
}
