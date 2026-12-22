import { useQueryClient } from '@tanstack/react-query'
import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useAppWallet } from '@/features/wallet/data-access/app-wallet'

import { ApiError, api } from '../api'
import { fmtNum, short, timeAgo } from '../format'
import { useProConfig, usePro, useWalletSummary } from '../hooks'
import { buildProPaymentTransaction, PRO_PRICE_LABEL } from '../pro'
import { C } from '../theme'
import { Btn, Card, ErrorNote, Loading, Row, Screen, T } from '../ui'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const BENEFITS = [
  'Unlimited onchain messages: no 3-a-day Genesis limit and no 100,000 $TRACKER requirement',
  'Export any list to email as a CSV: messages, portfolio, Seeker IDs, DApps (including developer filters), staking and rewards',
  'One-time payment, no subscription. Linked to your wallet, restorable after a reinstall',
]

/** Small status card for the Wallet screen. */
export function ProCard() {
  const router = useRouter()
  const wallet = useAppWallet()
  const pro = usePro(wallet.address)
  const cfg = useProConfig()
  const isOwner =
    pro.data?.reason === 'owner' ||
    (!!wallet.address && !!cfg.data?.destination && wallet.address === cfg.data.destination)
  const active = !!pro.data?.pro || isOwner
  return (
    <Card onPress={() => router.push('/wallet/pro' as never)} style={{ backgroundColor: C.cardHi }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold size={17}>
          Seeker Tracker Pro
        </T>
        <T bold color={active ? C.mint : C.muted}>
          {active ? (isOwner ? '✓ Active (owner)' : '✓ Active') : pro.isLoading ? '…' : 'Locked'}
        </T>
      </Row>
      <T muted size={13}>
        {active
          ? isOwner
            ? 'This wallet owns sal.skr, so Pro is included automatically.'
            : 'Unlimited messages and CSV export to email are unlocked.'
          : `Unlimited messages and CSV export to email. ${PRO_PRICE_LABEL}.`}
      </T>
    </Card>
  )
}

type Step = 'idle' | 'confirm' | 'signing' | 'verifying'

export function ProScreen() {
  const wallet = useAppWallet()
  const { cluster } = useAppCluster()
  const qc = useQueryClient()
  const cfg = useProConfig()
  const pro = usePro(wallet.address)
  const summary = useWalletSummary(wallet.address ?? undefined)
  const [step, setStep] = useState<Step>('idle')
  const [error, setError] = useState<unknown>(null)
  const [note, setNote] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const isMainnet = cluster.id === 'solana:mainnet'
  const c = cfg.data
  const balance = summary.data?.skr ?? null
  const enough = balance === null || !c ? true : balance >= c.price
  const isOwner =
    pro.data?.reason === 'owner' || (!!wallet.address && !!c?.destination && wallet.address === c.destination)
  const active = !!pro.data?.pro || isOwner
  const isSelfPay = !!wallet.address && !!c?.destination && wallet.address === c.destination

  async function pay() {
    if (!wallet.address || !c) return
    if (wallet.address === c.destination) {
      setError(new Error('You cannot pay Pro to your own wallet.'))
      return
    }
    setError(null)
    setNote(null)
    setStep('signing')
    try {
      const { tx, minContextSlot } = await buildProPaymentTransaction(wallet.address, c)
      // The wallet shows its own approval prompt; nothing is sent until the owner approves it there.
      const signature = await wallet.signAndSend(tx, minContextSlot)
      setStep('verifying')
      let last: unknown = null
      for (let i = 0; i < 20; i++) {
        try {
          const r = await api.proVerify(signature)
          if (r.pro) {
            await qc.invalidateQueries({ queryKey: ['pro'] })
            await qc.invalidateQueries({ queryKey: ['message-quota'] })
            setNote('Payment verified onchain. Pro is active.')
            setStep('idle')
            return
          }
        } catch (e) {
          last = e
          if (
            !(e instanceof ApiError) ||
            (e.status !== 404 && e.status !== 502 && e.status !== 429 && e.status !== 500)
          )
            throw e
        }
        await sleep(5000)
      }
      throw last ?? new Error('Payment sent but not finalized yet. Tap Restore in a minute.')
    } catch (e) {
      setError(e)
      setStep('idle')
    }
  }

  async function restore() {
    if (!wallet.address) return
    setRestoring(true)
    setError(null)
    setNote(null)
    try {
      const r = await api.proRestore(wallet.address)
      await qc.invalidateQueries({ queryKey: ['pro'] })
      setNote(
        r.pro
          ? r.restored
            ? 'Found your Pro payment onchain. Pro restored.'
            : 'Pro is already active on this wallet.'
          : `No qualifying payment found in this wallet's history (${r.scanned ?? 0} checked).`,
      )
    } catch (e) {
      setError(e)
    } finally {
      setRestoring(false)
    }
  }

  return (
    <Screen refreshing={pro.isFetching} onRefresh={() => void pro.refetch()}>
      <Stack.Screen options={{ title: 'Seeker Tracker Pro' }} />
      <Card style={{ backgroundColor: C.cardHi }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold size={20}>
            Seeker Tracker Pro
          </T>
          <T bold color={active ? C.mint : C.muted}>
            {active
              ? isOwner
                ? '✓ Active (owner)'
                : '✓ Active'
              : wallet.address
                ? pro.isLoading
                  ? '…'
                  : 'Not unlocked'
                : 'Connect wallet'}
          </T>
        </Row>
        {active && isOwner ? (
          <T size={13} color={C.teal}>
            This wallet owns {c?.destinationName ?? 'sal.skr'}, so Pro is included automatically. There is no payment to
            make.
          </T>
        ) : pro.data?.pro ? (
          <T size={13} color={C.teal}>
            Unlocked {timeAgo(pro.data.since ?? null)} · paid {fmtNum(pro.data.amountSkr ?? 0, 0)} SKR
            {pro.data.signature ? ` · tx ${short(pro.data.signature, 6)}` : ''}
          </T>
        ) : null}
        <T bold size={26}>
          {c ? `${fmtNum(c.price, 0)} SKR` : '1,000 SKR'}
        </T>
        <T muted size={13}>
          One-time payment, paid in SKR to {c?.destinationName ?? 'sal.skr'}.
        </T>
      </Card>

      <Card>
        <T bold size={16}>
          What you get
        </T>
        {BENEFITS.map((b) => (
          <T key={b} size={13}>
            • {b}
          </T>
        ))}
      </Card>

      <Card>
        <T bold size={16}>
          Payment destination
        </T>
        {cfg.isLoading ? <Loading /> : null}
        {cfg.error ? <ErrorNote error={cfg.error} onRetry={() => cfg.refetch()} /> : null}
        {c ? (
          <>
            <T size={13}>{c.destinationName} · pinned address</T>
            <T size={12} muted selectable>
              {c.destination}
            </T>
            <T muted size={11}>
              {c.note} Verified onchain by the Seeker Tracker Worker: finalized, from your wallet, {fmtNum(c.price, 0)}+
              SKR to this address, with memo “{c.memoPrefix}&lt;your wallet&gt;”.
            </T>
          </>
        ) : null}
      </Card>

      {!wallet.address ? (
        <Btn
          title="Connect wallet"
          icon="wallet-outline"
          onPress={() => void wallet.ensureConnected().catch(setError)}
        />
      ) : active ? null : isSelfPay ? (
        <T size={13} color={C.warn}>
          You cannot pay Pro to your own wallet.
        </T>
      ) : step === 'confirm' && c ? (
        <Card style={{ borderColor: C.mint }}>
          <T bold size={17}>
            Confirm payment
          </T>
          <T>
            Send <T bold>{fmtNum(c.price, 0)} SKR</T> to <T bold>{c.destinationName}</T>
          </T>
          <T size={12} muted selectable>
            {c.destination}
          </T>
          <T size={12} muted>
            From {short(wallet.address, 6)} · memo {c.memoPrefix}
            {short(wallet.address, 4)}… · plus the network fee (and about 0.002 SOL only if the destination has no SKR
            account yet).
          </T>
          <T size={12} color={enough ? C.teal : C.down}>
            Your SKR balance: {balance === null ? '…' : `${fmtNum(balance, 2)} SKR`}
            {enough ? '' : ' · not enough SKR'}
          </T>
          <T size={12} color={C.warn}>
            Your wallet will ask you to approve this transfer. Nothing is sent until you approve it there.
          </T>
          <Btn
            title="Approve in wallet"
            icon="shield-checkmark-outline"
            disabled={!enough}
            onPress={() => void pay()}
          />
          <Btn title="Cancel" variant="ghost" onPress={() => setStep('idle')} />
        </Card>
      ) : (
        <View style={{ gap: 8 }}>
          <Btn
            title={PRO_PRICE_LABEL}
            icon="lock-open-outline"
            loading={step === 'signing' || step === 'verifying'}
            disabled={!c || !isMainnet}
            onPress={() => setStep('confirm')}
          />
          {step === 'verifying' ? (
            <T size={12} color={C.teal}>
              Payment sent. Waiting for it to finalize onchain, then verifying…
            </T>
          ) : null}
          {!isMainnet ? (
            <T size={12} color={C.warn}>
              Pro payments are mainnet only. Change the network in Settings → Cluster.
            </T>
          ) : null}
        </View>
      )}

      {wallet.address && !active ? (
        <Btn
          title="Restore purchase"
          variant="ghost"
          icon="refresh"
          loading={restoring}
          onPress={() => void restore()}
        />
      ) : null}
      {note ? (
        <T size={13} color={C.mint}>
          {note}
        </T>
      ) : null}
      {error ? (
        <ErrorNote
          error={error}
          context="transaction"
          onRetry={!active && isMainnet && !isSelfPay && c ? () => void pay() : undefined}
          onDismiss={() => setError(null)}
        />
      ) : null}
      <T muted size={11}>
        Restore rescans your wallet&apos;s history for a qualifying payment, so a reinstall or a new phone does not lose
        Pro. Pro is stored per wallet by the Seeker Tracker Worker.
      </T>
      {c ? (
        <T
          size={11}
          color={C.faint}
          onPress={() => void Linking.openURL(`https://solscan.io/account/${c.destination}`)}
        >
          View destination on Solscan
        </T>
      ) : null}
    </Screen>
  )
}
