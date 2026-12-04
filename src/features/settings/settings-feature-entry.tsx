import Constants from 'expo-constants'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Card } from 'heroui-native/card'
import { Pressable, Text, View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { AlertsSection } from '@/features/tracker/screens/alerts'

export function SettingsFeatureEntry() {
  const { tintColor } = useTheme()
  const appName = Constants.expoConfig?.name ?? 'Seeker Tracker Mobile'
  const appVersion = Constants.expoConfig?.version ?? '?'
  const versionCode = Constants.expoConfig?.android?.versionCode

  return (
    <ShellUiPage contentClassName="flex-1 justify-between gap-0">
      <View className="gap-6">
        <AlertsSection />
        <Link asChild href="/settings/cluster">
          <Pressable accessibilityRole="button">
            <Card className="gap-2 p-5">
              <View className="flex-row items-center gap-2">
                <Ionicons color={tintColor} name="server-outline" size={22} />
                <Card.Title className="flex-1 text-xl font-bold">Cluster</Card.Title>
                <Ionicons color={tintColor} name="chevron-forward" size={18} />
              </View>
              <Card.Description className="leading-relaxed">RPC and wallet authorization target.</Card.Description>
            </Card>
          </Pressable>
        </Link>
        <Link asChild href="/tools">
          <Pressable accessibilityRole="button">
            <Card className="gap-2 p-5">
              <View className="flex-row items-center gap-2">
                <Ionicons color={tintColor} name="construct-outline" size={22} />
                <Card.Title className="flex-1 text-xl font-bold">Wallet tools</Card.Title>
                <Ionicons color={tintColor} name="chevron-forward" size={18} />
              </View>
              <Card.Description className="leading-relaxed">
                Sign a message, sign in, or send a memo transaction via Mobile Wallet Adapter (works on devnet).
              </Card.Description>
            </Card>
          </Pressable>
        </Link>
      </View>
      <Text className="w-full py-3 text-center text-muted">{`${appName} v${appVersion}${versionCode ? ` (${versionCode})` : ''}`}</Text>
    </ShellUiPage>
  )
}
