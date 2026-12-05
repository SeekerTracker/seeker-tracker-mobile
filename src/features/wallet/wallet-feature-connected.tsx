import Ionicons from '@expo/vector-icons/Ionicons'
import { Link, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { MyStakeCard, MySeekerIdCard, PortfolioCard } from '@/features/tracker/screens/portfolio'
import { ProCard } from '@/features/tracker/screens/pro'
import { SeekerCard } from '@/features/tracker/screens/seeker-card'
import { useAppWallet } from '@/features/wallet/data-access/app-wallet'
import { WalletFeatureAccount } from '@/features/wallet/wallet-feature-account'
import { WalletFeatureBalance } from '@/features/wallet/wallet-feature-balance'

export function WalletFeatureConnected() {
  const { tintColor } = useTheme()
  const router = useRouter()
  const wallet = useAppWallet()
  const account = wallet.account!
  const address = account.address.toString()

  return (
    <View className="gap-6">
      <WalletFeatureAccount account={account} disconnect={wallet.disconnect} />
      <SeekerCard />
      <ProCard />
      <PortfolioCard address={address} />
      <MyStakeCard address={address} />
      <MySeekerIdCard address={address} />
      <Button variant="outline" onPress={() => router.push('/seekers/messages' as never)}>
        <View className="flex-row items-center justify-center gap-2">
          <Ionicons color={tintColor} name="chatbubbles-outline" size={18} />
          <Button.Label>Messages</Button.Label>
        </View>
      </Button>
      <WalletFeatureBalance account={account} />
      <Link asChild href="./activity">
        <Button variant="outline">
          <View className="flex-row items-center justify-center gap-2">
            <Ionicons color={tintColor} name="time-outline" size={18} />
            <Button.Label>Activity</Button.Label>
          </View>
        </Button>
      </Link>
    </View>
  )
}
