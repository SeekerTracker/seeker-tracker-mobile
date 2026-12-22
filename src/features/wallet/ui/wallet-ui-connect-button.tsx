import { Button, type ButtonRootProps } from 'heroui-native/button'
import { useToast } from 'heroui-native/toast'
import type { PropsWithChildren, ReactNode } from 'react'

import { describeWalletError } from '@/features/wallet/util/format-error'

const WALLET_CONNECT_TOAST_ID = 'wallet-connect-error'

export function WalletUiConnectButton({
  children = 'Connect Wallet',
  connect,
  size,
  render,
}: PropsWithChildren<{
  connect: () => Promise<unknown>
  size?: ButtonRootProps['size']
  /** Optional custom control (e.g. the native Seeker Connect button); receives the press handler. */
  render?: (onPress: () => void) => ReactNode
}>) {
  const { toast } = useToast()

  async function handleConnect() {
    try {
      toast.hide(WALLET_CONNECT_TOAST_ID)
      await connect()
    } catch (error) {
      const details = describeWalletError(error, 'connect')

      toast.show({
        actionLabel: 'Try Again',
        description: `${details.message} ${details.recovery}`,
        duration: 'persistent',
        id: WALLET_CONNECT_TOAST_ID,
        label: details.title,
        onActionPress: ({ hide }) => {
          hide(WALLET_CONNECT_TOAST_ID)
          void handleConnect()
        },
        placement: 'bottom',
        variant: details.variant,
      })
    }
  }

  if (render) return <>{render(() => void handleConnect())}</>

  return (
    <Button size={size} onPress={() => void handleConnect()}>
      {children}
    </Button>
  )
}
