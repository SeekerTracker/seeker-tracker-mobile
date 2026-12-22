import { useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useAppWallet } from '@/features/wallet/data-access/app-wallet'

import { getSession, signInAndVerify } from '../messages'
import { fmtNum, fmtUsd } from '../format'
import { useSkr, useWalletSummary } from '../hooks'
import { C } from '../theme'
import type { VerifyPayload } from '../types'
import { Btn, Card, CoinGeckoAttribution, ErrorNote, Row, Stat, T } from '../ui'

export function SeekerCard() {
  const wallet = useAppWallet()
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
  const session = getSession(account.address.toString())

  async function signIn() {
    setVerifying(true)
    setError(null)
    try {
      setVerify(
        await signInAndVerify({
          address: account.address.toString(),
          cluster: cluster.id,
          statement: 'Sign in to Seeker Tracker to verify your Seeker Genesis Token.',
          signIn: wallet.signIn,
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
        <T bold size={17}>
          Seeker profile
        </T>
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
          Genesis Token holders get 3 free onchain messages a day per token. Your Genesis Token is checked server-side
          after Sign In With Solana.
        </T>
      ) : null}
      {verify ? (
        <T size={12} color={verify.verified ? C.mint : C.down}>
          {verify.verified
            ? `Signature verified by Seeker Tracker${verify.seekerGenesisToken ? ' · Verified Seeker owner' : ''}`
            : `Verification failed: ${verify.errors.join(', ')}`}
        </T>
      ) : null}
      {!verify && session ? (
        <T size={12} color={C.mint}>
          {`Signed in with Solana · session active${session.sgt ? ' · Verified Seeker owner' : ''}`}
        </T>
      ) : null}
      {error ? (
        <ErrorNote error={error} context="sign-in" onRetry={() => void signIn()} onDismiss={() => setError(null)} />
      ) : null}
      <View style={{ gap: 8 }}>
        <Btn
          title={session || verify?.verified ? 'Sign in again' : 'Sign in with Solana & verify Seeker'}
          icon="shield-checkmark-outline"
          variant={session || verify?.verified ? 'ghost' : undefined}
          loading={verifying}
          onPress={() => void signIn()}
        />
        <Btn
          title="Buy SKR"
          icon="swap-horizontal"
          variant="ghost"
          onPress={() => router.push('/markets/swap' as never)}
        />
      </View>
      <CoinGeckoAttribution />
    </Card>
  )
}
