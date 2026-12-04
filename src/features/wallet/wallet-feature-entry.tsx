import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { View } from 'react-native'

import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { T } from '@/features/tracker/ui'
import { C } from '@/features/tracker/theme'
import { useAppWallet } from '@/features/wallet/data-access/app-wallet'
import { WalletFeatureConnected } from '@/features/wallet/wallet-feature-connected'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

export function WalletFeatureEntry() {
  const wallet = useAppWallet()

  return (
    <ShellUiPage>
      {wallet.account ? (
        <WalletFeatureConnected />
      ) : (
        <View style={{ gap: 14 }}>
          {/* Seeker Connect: straight to the Seeker's own wallet, no wallet picker. */}
          <WalletUiConnectButton
            connect={wallet.connectSeeker}
            size="lg"
            render={(onPress) => <SeekerConnectButton onPress={onPress} theme="dark" style={{ height: 56 }} />}
          >
            Connect with Seeker
          </WalletUiConnectButton>
          <T size={12} color={C.muted} style={{ textAlign: 'center' }}>
            {wallet.seekerAvailability === 'certified'
              ? 'Seeker wallet detected.'
              : 'Not on a Seeker? Use any Mobile Wallet Adapter wallet instead.'}
          </T>
          <WalletUiConnectButton connect={wallet.connectMwa} size="lg">
            Use another wallet (Mobile Wallet Adapter)
          </WalletUiConnectButton>
        </View>
      )}
    </ShellUiPage>
  )
}
