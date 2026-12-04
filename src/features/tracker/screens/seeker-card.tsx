import { getBase64Decoder } from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import { executeWalletSignIn } from '@/features/wallet/util/execute-wallet-sign-in'

import { api } from '../api'
import { fmtNum, fmtUsd } from '../format'
import { useSkr, useWalletSummary } from '../hooks'
import { C } from '../theme'
import type { VerifyPayload } from '../types'
import { Btn, Card, CoinGeckoAttribution, ErrorNote, Row, Stat, T } from '../ui'

export function SeekerCard({ wallet }: { wallet: ReturnType<typeof useMobileWallet> }) {
  const account = wallet.account!
  const router = useRouter()
  const { cluster } = useAppCluster()
  const summary = useWalletSummary(account.address.toString())
  const skr = useSkr()
  const [verifying, setVerifying] = useState(false)
  const [verify, setVerify] = useState<VerifyPayload | null>(null)
  const [error, setError] = useState<unknown>(null)
  const price = summary.data?.skrPriceUsd ?? skr.data?.token.priceUsd ?? null
  const sgt = verify?.seekerGenesisToken ?? summary.data?.seekerGenesisToken ?? null

  async function signIn() {
    setVerifying(true)
    setError(null)
    try {
      const result = await executeWalletSignIn({
        account,
        cluster: cluster.id,
        session: createSignInSession(),
        signIn: wallet.signIn,
        statement: 'Sign in to Seeker Tracker to verify your Seeker Genesis Token.',
      })
      const b64 = getBase64Decoder()
      setVerify(
        await api.verify({
          address: account.address.toString(),
          signedMessage: b64.decode(result.signedMessage),
          signature: b64.decode(result.signature),
        }),
      )
    } catch (e) {
      setError(e)
    } finally {
      setVerifying(false)
    }
  }

  return (
    <Card style={{ backgroundColor: C.cardHi }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold size={17}>Seeker profile</T>
        <T bold color={sgt ? C.mint : sgt === false ? C.muted : C.faint}>
          {sgt ? '✓ Seeker Genesis Token' : sgt === false ? 'No Genesis Token' : 'Checking…'}
        </T>
      </Row>
      <Row style={{ flexWrap: 'wrap' }} gap={12}>
        <Stat label="SKR balance (mainnet)" value={summary.data ? fmtNum(summary.data.skr, 2) : '…'} />
        <Stat label="SKR value" value={summary.data && price !== null ? fmtUsd(summary.data.skr * price) : '—'} />
        <Stat label="SOL (mainnet)" value={summary.data ? fmtNum(summary.data.sol, 4) : '…'} />
        <Stat label="SKR price" value={fmtUsd(price)} />
      </Row>
      {summary.error ? <ErrorNote error={summary.error} onRetry={() => summary.refetch()} /> : null}
      {sgt ? (
        <T size={12} color={C.teal}>
          Genesis Token holder perks: priority launch alerts and Seeker-only rewards as they go live. Your SGT mint is
          checked server-side after Sign In With Solana.
        </T>
      ) : null}
      {verify ? (
        <T size={12} color={verify.verified ? C.mint : C.down}>
          {verify.verified
            ? `Signature verified by Seeker Tracker${verify.seekerGenesisToken ? ' · Verified Seeker owner' : ''}`
            : `Verification failed: ${verify.errors.join(', ')}`}
        </T>
      ) : null}
      {error ? <ErrorNote error={error} /> : null}
      <View style={{ gap: 8 }}>
        <Btn title="Sign in with Solana & verify Seeker" icon="shield-checkmark-outline" loading={verifying} onPress={() => void signIn()} />
        <Btn title="Buy SKR" icon="swap-horizontal" variant="ghost" onPress={() => router.push('/markets/swap' as never)} />
      </View>
      <CoinGeckoAttribution />
    </Card>
  )
}
