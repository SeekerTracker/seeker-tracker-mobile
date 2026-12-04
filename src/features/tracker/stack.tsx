import { Stack } from 'expo-router/stack'

import { C } from './theme'

export const stackOptions = {
  headerShadowVisible: false,
  headerStyle: { backgroundColor: C.bg },
  headerTintColor: C.mint,
  headerTitleStyle: { color: C.text, fontWeight: '700' as const },
  contentStyle: { backgroundColor: C.bg },
}

export function TrackerStack({ title }: { title: string }) {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title }} />
    </Stack>
  )
}
