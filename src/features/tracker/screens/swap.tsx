import { getBase64Encoder, getTransactionDecoder } from '@solana/kit'
import { useAppWallet } from '@/features/wallet/data-access/app-wallet'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Linking, TextInput, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { SKR_MINT, SOL_MINT } from '@/shared/coingecko'

import { api } from '../api'
import { fmtNum, fmtUsd } from '../format'
import { useToken } from '../hooks'
import { C } from '../theme'
import { Btn, Card, CoinGeckoAttribution, ErrorNote, Row, Screen, T } from '../ui'

export function SwapScreen() {
  const params = useLocalSearchParams<{ mint?: string; symbol?: string; decimals?: string }>()
  const mint = params.mint || SKR_MINT
  const symbol = params.symbol || 'SKR'
  const decimals = Number(params.decimals || 6)
  const wallet = useAppWallet()
  const { client, cluster } = useAppCluster()
  const out = useToken(mint)
  const [amount, setAmount] = useState('0.05')
  const [quote, setQuote] = useState<any>(null)
  const [quoting, setQuoting] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [sig, setSig] = useState<string | null>(null)
  const isMainnet = cluster.id === 'solana:mainnet'

  useEffect(() => {
    const sol = Number(amount)
    setQuote(null)
    if (!Number.isFinite(sol) || sol <= 0) return
    let cancelled = false
    const timer = setTimeout(async () => {
      setQuoting(true)
      setError(null)
      try {
        const q = await api.swapQuote(SOL_MINT, mint, String(Math.round(sol * 1e9)), 100)
        if (!cancelled) setQuote(q)
      } catch (e) {
        if (!cancelled) setError(e)
      } finally {
        if (!cancelled) setQuoting(false)
      }
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [amount, mint])

  async function swap() {
    if (!quote) return
    setSending(true)
    setError(null)
    setSig(null)
    try {
      const owner = await wallet.ensureConnected()
      const { swapTransaction } = await api.swapTx(quote, owner)
      const tx = getTransactionDecoder().decode(getBase64Encoder().encode(swapTransaction))
      const { context } = await client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
      setSig(await wallet.signAndSend(tx, context.slot))
    } catch (e) {
      setError(e)
    } finally {
      setSending(false)
    }
  }

  const outAmount = quote ? Number(quote.outAmount) / 10 ** decimals : null
  return (
    <Screen>
      <T bold size={22}>
        Buy {symbol} with SOL
      </T>
      {!isMainnet ? (
        <Card style={{ borderColor: C.warn }}>
          <T color={C.warn} bold>
            Switch to Mainnet to swap
          </T>
          <T muted size={13}>
            Jupiter routes only exist on mainnet. Change the network in Settings → Cluster.
          </T>
        </Card>
      ) : null}
      <Card>
        <T muted size={12}>
          You pay (SOL)
        </T>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          style={{ color: C.text, fontSize: 30, fontWeight: '700', paddingVertical: 4 }}
        />
        <Row gap={8}>
          {['0.01', '0.05', '0.1', '0.5'].map((v) => (
            <Btn key={v} title={v} variant="ghost" onPress={() => setAmount(v)} />
          ))}
        </Row>
      </Card>
      <Card>
        <T muted size={12}>
          You receive (est.)
        </T>
        <T bold size={26}>
          {quoting ? '…' : outAmount !== null ? `${fmtNum(outAmount, 4)} ${symbol}` : '—'}
        </T>
        {outAmount !== null && out.data?.token.priceUsd ? (
          <T muted size={12}>
            ≈ {fmtUsd(outAmount * out.data.token.priceUsd)} at CoinGecko price
          </T>
        ) : null}
        {quote ? (
          <T muted size={12}>
            Route:{' '}
            {quote.routePlan
              ?.map((r: any) => r.swapInfo?.label)
              .filter(Boolean)
              .join(' → ')}{' '}
            · impact {(Number(quote.priceImpactPct) * 100).toFixed(3)}% · slippage 1%
          </T>
        ) : null}
      </Card>
      <Btn
        title={wallet.account ? `Swap via wallet` : 'Connect wallet & swap'}
        icon="flash"
        loading={sending}
        disabled={!quote || !isMainnet}
        onPress={() => void swap()}
      />
      {error ? (
        <ErrorNote
          error={error}
          context="transaction"
          onRetry={quote && isMainnet ? () => void swap() : undefined}
          onDismiss={() => setError(null)}
        />
      ) : null}
      {sig ? (
        <Card style={{ borderColor: C.mint }}>
          <T color={C.mint} bold>
            Swap sent
          </T>
          <T muted size={12} numberOfLines={1}>
            {sig}
          </T>
          <Btn
            title="View on Solscan"
            variant="ghost"
            onPress={() => Linking.openURL(`https://solscan.io/tx/${sig}`)}
          />
        </Card>
      ) : null}
      <View style={{ gap: 4 }}>
        <T muted size={11}>
          Quotes and routing by Jupiter. Your wallet signs the transaction via Seeker Connect or Mobile Wallet Adapter.
        </T>
        <CoinGeckoAttribution />
      </View>
    </Screen>
  )
}
