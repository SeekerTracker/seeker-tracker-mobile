import { describeWalletError, type WalletErrorContext } from '@/features/wallet/util/format-error'
import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps, ReactNode } from 'react'
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  type ViewStyle,
} from 'react-native'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'

import { COINGECKO_URL, GECKOTERMINAL_URL } from './config'
import { fmtPct } from './format'
import { C } from './theme'

export function Screen({
  children,
  refreshing,
  onRefresh,
}: {
  children: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
}) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.mint} colors={[C.mint]} />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  )
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: ViewStyle; onPress?: () => void }) {
  const s: ViewStyle = {
    backgroundColor: C.card,
    borderColor: C.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    gap: 10,
    ...style,
  }
  if (onPress)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s, pressed && { backgroundColor: C.cardHi }]}>
        {children}
      </Pressable>
    )
  return <View style={s}>{children}</View>
}

export function H({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>{children}</Text>
      {right}
    </View>
  )
}

export function T({
  children,
  muted,
  size = 14,
  bold,
  color,
  numberOfLines,
  style,
  selectable,
  onPress,
}: {
  children: ReactNode
  muted?: boolean
  size?: number
  bold?: boolean
  color?: string
  numberOfLines?: number
  style?: object
  selectable?: boolean
  onPress?: () => void
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      selectable={selectable}
      onPress={onPress}
      style={[{ color: color ?? (muted ? C.muted : C.text), fontSize: size, fontWeight: bold ? '700' : '400' }, style]}
    >
      {children}
    </Text>
  )
}

export function Change({ value, size = 14 }: { value: number | null | undefined; size?: number }) {
  const v = value ?? null
  const color = v === null ? C.muted : v >= 0 ? C.up : C.down
  return (
    <T size={size} bold color={color}>
      {fmtPct(v)}
    </T>
  )
}

export function Btn({
  title,
  onPress,
  icon,
  variant = 'primary',
  loading,
  disabled,
}: {
  title: string
  onPress: () => void
  icon?: ComponentProps<typeof Ionicons>['name']
  variant?: 'primary' | 'ghost'
  loading?: boolean
  disabled?: boolean
}) {
  const primary = variant === 'primary'
  return (
    <Pressable
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 13,
        paddingHorizontal: 16,
        borderRadius: 14,
        backgroundColor: primary ? C.mint : 'transparent',
        borderWidth: primary ? 0 : 1,
        borderColor: C.mint,
        opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator color={primary ? C.bg : C.mint} />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={primary ? C.bg : C.mint} />
      ) : null}
      <Text style={{ color: primary ? C.bg : C.mint, fontWeight: '800', fontSize: 15 }}>{title}</Text>
    </Pressable>
  )
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? C.mint : C.border,
        backgroundColor: active ? 'rgba(0,255,136,0.12)' : 'transparent',
      }}
    >
      <Text style={{ color: active ? C.mint : C.muted, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  )
}

export function Avatar({ uri, label, size = 40 }: { uri?: string | null; label?: string; size?: number }) {
  if (uri)
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: size / 4, backgroundColor: C.cardHi }}
      />
    )
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 4,
        backgroundColor: C.cardHi,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: C.mint, fontWeight: '800' }}>{(label || '?').slice(0, 1).toUpperCase()}</Text>
    </View>
  )
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={{ flex: 1, minWidth: '45%', gap: 2 }}>
      <T muted size={12}>
        {label}
      </T>
      {typeof value === 'string' ? (
        <T bold size={15}>
          {value}
        </T>
      ) : (
        value
      )}
    </View>
  )
}

export function Sparkline({ data, width = 300, height = 70 }: { data: number[]; width?: number; height?: number }) {
  if (!data || data.length < 2) return <View style={{ height }} />
  const min = Math.min(...data)
  const max = Math.max(...data)
  const span = max - min || 1
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - 4 - ((v - min) / span) * (height - 8)])
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const up = data[data.length - 1] >= data[0]
  const stroke = up ? C.up : C.down
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={stroke} stopOpacity={0.35} />
          <Stop offset="1" stopColor={stroke} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={`${line} L${width},${height} L0,${height} Z`} fill="url(#g)" />
      <Path d={line} stroke={stroke} strokeWidth={2} fill="none" />
    </Svg>
  )
}

/** CoinGecko attribution — shown wherever CoinGecko data is displayed. */
export function CoinGeckoAttribution() {
  const link = { color: C.mint, fontWeight: '700' as const, textDecorationLine: 'underline' as const }
  return (
    <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center', paddingVertical: 6 }}>
      Data provided by{' '}
      <Text style={link} onPress={() => Linking.openURL(COINGECKO_URL)}>
        CoinGecko
      </Text>
      {' · On-chain data powered by '}
      <Text style={link} onPress={() => Linking.openURL(GECKOTERMINAL_URL)}>
        GeckoTerminal
      </Text>
    </Text>
  )
}

export function Loading() {
  return (
    <View style={{ padding: 30, alignItems: 'center' }}>
      <ActivityIndicator color={C.mint} />
    </View>
  )
}

export function ErrorNote({
  error,
  context = 'load',
  onRetry,
  onDismiss,
}: {
  error: unknown
  context?: WalletErrorContext
  onRetry?: () => void
  onDismiss?: () => void
}) {
  const details = describeWalletError(error, context)
  const accent = details.variant === 'warning' ? C.warn : C.down
  return (
    <Card style={{ borderColor: accent }}>
      <T color={accent} bold>
        {details.title}
      </T>
      <T size={13}>{details.message}</T>
      <T muted size={12}>
        {details.recovery}
      </T>
      {onRetry || onDismiss ? (
        <Row gap={8}>
          {onRetry ? (
            <View style={{ flex: 1 }}>
              <Btn title="Try Again" variant="ghost" onPress={onRetry} />
            </View>
          ) : null}
          {onDismiss ? (
            <View style={{ flex: 1 }}>
              <Btn title="Dismiss" variant="ghost" onPress={onDismiss} />
            </View>
          ) : null}
        </Row>
      ) : null}
    </Card>
  )
}

export function Row({ children, gap = 10, style }: { children: ReactNode; gap?: number; style?: ViewStyle }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap, ...style }}>{children}</View>
}
