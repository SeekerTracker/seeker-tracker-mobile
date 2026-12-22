import { type ReactNode, useState } from 'react'
import { View } from 'react-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'

import { describeWalletError, type WalletErrorContext } from '@/features/wallet/util/format-error'
import { ToolsUiStatusAlert } from '@/features/tools/ui/tools-ui-status-alert'

export type ToolsActionStatus = {
  description: string
  status: 'danger' | 'success' | 'warning'
  title: string
}

export function ToolsUiActionCard({
  actionLabel,
  defaultText,
  description,
  errorContext = 'transaction',
  isLoading,
  onSubmit,
  renderExtra,
  title,
}: {
  actionLabel: string
  defaultText: string
  description: string
  errorContext?: WalletErrorContext
  isLoading: boolean
  onSubmit(text: string): Promise<ToolsActionStatus>
  renderExtra?: (text: string) => ReactNode
  title: string
}) {
  const [status, setStatus] = useState<ToolsActionStatus | null>(null)
  const [text, setText] = useState(defaultText)
  const submitDisabled = !text.trim() || isLoading

  async function submit() {
    const value = text.trim()
    if (!value || isLoading) {
      return
    }

    try {
      setStatus(null)
      setStatus(await onSubmit(value))
    } catch (error) {
      const details = describeWalletError(error, errorContext)
      setStatus({
        description: `${details.message} ${details.recovery}`,
        status: details.variant,
        title: details.title,
      })
    }
  }

  return (
    <Card className="w-full gap-3 p-4">
      <Card.Body className="gap-4">
        <View className="gap-1">
          <Card.Title className="text-xl font-bold">{title}</Card.Title>
          <Card.Description className="leading-relaxed">{description}</Card.Description>
        </View>
        {renderExtra?.(text)}
        <Input autoCapitalize="none" editable={!isLoading} onChangeText={setText} placeholder="Text" value={text} />
        {status ? (
          <View className="gap-2">
            <ToolsUiStatusAlert {...status} />
            {status.status !== 'success' ? (
              <View className="flex-row gap-2">
                <Button
                  className="flex-1"
                  isDisabled={submitDisabled}
                  size="sm"
                  variant="outline"
                  onPress={() => void submit()}
                >
                  Try Again
                </Button>
                <Button className="flex-1" size="sm" variant="ghost" onPress={() => setStatus(null)}>
                  Dismiss
                </Button>
              </View>
            ) : null}
          </View>
        ) : null}
        <Button isDisabled={submitDisabled} variant="outline" onPress={() => void submit()}>
          {isLoading ? 'Working...' : actionLabel}
        </Button>
      </Card.Body>
    </Card>
  )
}
