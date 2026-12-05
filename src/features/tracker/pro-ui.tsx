import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, View } from 'react-native'

import { useAppWallet } from '@/features/wallet/data-access/app-wallet'

import { type CsvValue, exportCsvByEmail } from './export'
import { usePro } from './hooks'
import { PRO_PRICE_LABEL } from './pro'
import { C } from './theme'
import { Btn, Row, T } from './ui'

/**
 * Export-to-email button. Pro wallets get the CSV straight into their mail app; everyone else sees the lock and the
 * "Unlock Pro, 1,000 SKR" upsell, which opens the Pro screen.
 * `load` may fetch more rows (e.g. every page of a result list) and returns the CSV content.
 */
export function ExportButton({
  name,
  subject,
  load,
  disabled,
}: {
  name: string
  subject: string
  load: () => Promise<{ columns: string[]; rows: CsvValue[][] }>
  disabled?: boolean
}) {
  const router = useRouter()
  const wallet = useAppWallet()
  const pro = usePro(wallet.address)
  const [busy, setBusy] = useState(false)

  if (!pro.data?.pro) {
    return (
      <View style={{ gap: 4 }}>
        <Btn
          variant="ghost"
          icon="lock-closed"
          title={`Export CSV · ${PRO_PRICE_LABEL}`}
          onPress={() => router.push('/wallet/pro' as never)}
        />
        <T muted size={11}>
          Export to email is a Seeker Tracker Pro feature.
        </T>
      </View>
    )
  }
  return (
    <Btn
      variant="ghost"
      icon="mail-outline"
      title="Export CSV to email"
      loading={busy}
      disabled={disabled}
      onPress={async () => {
        setBusy(true)
        try {
          const { columns, rows } = await load()
          if (rows.length === 0) {
            Alert.alert('Nothing to export', 'There are no rows to export yet.')
            return
          }
          await exportCsvByEmail({ name, subject, columns, rows })
        } catch (e) {
          Alert.alert('Export failed', e instanceof Error ? e.message : String(e))
        } finally {
          setBusy(false)
        }
      }}
    />
  )
}

export function ProBadge() {
  return (
    <Row gap={4}>
      <Ionicons name="star" size={12} color={C.mint} />
      <T size={12} color={C.mint} bold>
        Pro
      </T>
    </Row>
  )
}
