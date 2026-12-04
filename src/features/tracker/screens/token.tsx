import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, Linking, TextInput, View } from 'react-native'

import { addAlert } from '../alerts-store'
import { ensureNotificationPermission } from '../alerts-task'
import { fmtUsd, short } from '../format'
import { useOhlcv, useToken } from '../hooks'
import { PoolRow } from '../pool-row'
import { C } from '../theme'
import {
  Avatar,
  Btn,
  Card,
  Change,
  Chip,
  CoinGeckoAttribution,
  ErrorNote,
  H,
  Loading,
  Row,
  Screen,
  Sparkline,
  Stat,
  T,
} from '../ui'

export function TokenScreen() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const router = useRouter()
  const q = useToken(mint)
  const [tf, setTf] = useState<'minute' | 'hour' | 'day'>('hour')
  const topPool = q.data?.pools[0]?.address
  const ohlcv = useOhlcv(topPool, tf)
  const [metric, setMetric] = useState<'price' | 'liquidity'>('price')
  const [direction, setDirection] = useState<'above' | 'below'>('above')
  const [value, setValue] = useState('')
  const t = q.data?.token
  const m = q.data?.market

  async function createAlert() {
    const v = Number(value)
    if (!t || !Number.isFinite(v) || v <= 0) return Alert.alert('Enter a positive USD value')
    const ok = await ensureNotificationPermission()
    addAlert({ mint: t.address, symbol: t.symbol, metric, direction, value: v })
    setValue('')
    Alert.alert('Alert saved', `${t.symbol} ${metric} ${direction} ${fmtUsd(v)}${ok ? '' : ' (notifications are off)'}`)
  }

  return (
    <Screen refreshing={q.isFetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen options={{ title: t?.symbol ?? 'Token' }} />
      {q.isLoading ? <Loading /> : null}
      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : null}
      {t ? (
        <>
          <Row gap={12}>
            <Avatar uri={m?.image || t.image} label={t.symbol} size={52} />
            <View style={{ flex: 1 }}>
              <T bold size={20}>
                {t.name}
              </T>
              <T muted size={12}>
                {t.symbol} · {short(t.address, 6)}
              </T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T bold size={20}>
                {fmtUsd(t.priceUsd)}
              </T>
              <Change value={m?.change24h} />
            </View>
          </Row>
          <Card>
            <Row gap={8}>
              {(['minute', 'hour', 'day'] as const).map((x) => (
                <Chip
                  key={x}
                  label={x === 'minute' ? '15m' : x === 'hour' ? '1h' : '1d'}
                  active={tf === x}
                  onPress={() => setTf(x)}
                />
              ))}
            </Row>
            {ohlcv.isLoading ? <Loading /> : null}
            {ohlcv.data?.candles.length ? <Sparkline data={ohlcv.data.candles.map((c) => c.c)} height={140} /> : null}
            <T muted size={11}>
              Top pool OHLCV · {q.data?.pools[0]?.name}
            </T>
            <Row style={{ flexWrap: 'wrap' }} gap={12}>
              <Stat label="Liquidity" value={fmtUsd(t.liquidityUsd, { compact: true })} />
              <Stat label="24h volume" value={fmtUsd(t.volume24hUsd, { compact: true })} />
              <Stat label="Market cap" value={fmtUsd(t.marketCapUsd, { compact: true })} />
              <Stat label="FDV" value={fmtUsd(t.fdvUsd, { compact: true })} />
            </Row>
            <CoinGeckoAttribution />
          </Card>
          <Row gap={10}>
            <View style={{ flex: 1 }}>
              <Btn
                title={`Buy ${t.symbol}`}
                icon="swap-horizontal"
                onPress={() =>
                  router.push(
                    `/markets/swap?mint=${t.address}&symbol=${encodeURIComponent(t.symbol)}&decimals=${t.decimals}` as never,
                  )
                }
              />
            </View>
            {m?.coingeckoUrl ? (
              <View style={{ flex: 1 }}>
                <Btn
                  title="CoinGecko"
                  variant="ghost"
                  icon="open-outline"
                  onPress={() => Linking.openURL(m.coingeckoUrl!)}
                />
              </View>
            ) : null}
          </Row>

          <H>Alert me</H>
          <Card>
            <Row gap={8}>
              <Chip label="Price" active={metric === 'price'} onPress={() => setMetric('price')} />
              <Chip label="Liquidity" active={metric === 'liquidity'} onPress={() => setMetric('liquidity')} />
              <Chip label="Above" active={direction === 'above'} onPress={() => setDirection('above')} />
              <Chip label="Below" active={direction === 'below'} onPress={() => setDirection('below')} />
            </Row>
            <TextInput
              value={value}
              onChangeText={setValue}
              keyboardType="decimal-pad"
              placeholder={`USD ${metric}, e.g. ${metric === 'price' ? (t.priceUsd ?? 1).toPrecision(3) : '250000'}`}
              placeholderTextColor={C.faint}
              style={{
                color: C.text,
                borderColor: C.border,
                borderWidth: 1,
                borderRadius: 12,
                padding: 12,
                fontSize: 15,
              }}
            />
            <Btn title="Save alert" icon="notifications-outline" variant="ghost" onPress={() => void createAlert()} />
            <T muted size={11}>
              Checked in the background about every 15 minutes.
            </T>
          </Card>

          <H>Pools</H>
          {q.data?.pools.slice(0, 10).map((p) => (
            <PoolRow key={p.address} pool={p} />
          ))}
          <CoinGeckoAttribution />
        </>
      ) : null}
    </Screen>
  )
}
