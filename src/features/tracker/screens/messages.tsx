import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, TextInput } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useAppWallet } from '@/features/wallet/data-access/app-wallet'

import { ApiError, api } from '../api'
import { fmtNum, short, timeAgo } from '../format'
import { useInbox } from '../hooks'
import { buildMemoTransaction, getSession, MAX_MESSAGE_CHARS, signInAndVerify } from '../messages'
import { C } from '../theme'
import { ExportButton } from '../pro-ui'
import { Btn, Card, ErrorNote, H, Loading, Row, Screen, T } from '../ui'

const inputStyle = { color: C.text, borderColor: C.border, borderWidth: 1, borderRadius: 12, padding: 12 }

export function MessagesScreen() {
  const params = useLocalSearchParams<{ to?: string }>()
  const router = useRouter()
  const qc = useQueryClient()
  const wallet = useAppWallet()
  const { cluster } = useAppCluster()
  const [to, setTo] = useState(params.to ?? '')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [sent, setSent] = useState<string | null>(null)
  const inbox = useInbox(wallet.address)
  const session = getSession(wallet.address)

  const quotaQuery = useQuery({
    queryKey: ['message-quota', session?.token],
    queryFn: () => api.messageQuota(session!.token),
    enabled: !!session,
  })
  const quota = quotaQuery.data ?? null

  async function signIn() {
    setBusy('signin')
    setError(null)
    try {
      const address = await wallet.ensureConnected()
      const v = await signInAndVerify({
        address,
        cluster: cluster.id,
        statement: 'Sign in to Seeker Tracker to send messages to Seeker IDs.',
        signIn: wallet.signIn,
      })
      if (!v.verified) throw new Error(`Sign-in not verified: ${v.errors.join(', ')}`)
      await qc.invalidateQueries({ queryKey: ['message-quota'] })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }

  async function send() {
    if (!wallet.address || !session) return
    setBusy('send')
    setError(null)
    setSent(null)
    try {
      const claim = await api.claimMessage(session.token, to.trim())
      const memo = `${claim.memoTag} ${text.trim()}`
      const { tx, minContextSlot } = await buildMemoTransaction(wallet.address, claim.recipient, memo)
      const signature = await wallet.signAndSend(tx, minContextSlot)
      setSent(signature)
      setText('')
      void quotaQuery.refetch()
      void qc.invalidateQueries({ queryKey: ['inbox', wallet.address] })
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? new Error('Session expired, sign in again') : e)
    } finally {
      setBusy(null)
    }
  }

  if (!wallet.address) {
    return (
      <Screen>
        <Card>
          <T bold size={17}>
            Messages
          </T>
          <T muted>Connect your wallet to read and send onchain messages to Seeker IDs.</T>
          <Btn title="Go to Wallet" icon="wallet-outline" onPress={() => router.push('/wallet' as never)} />
        </Card>
      </Screen>
    )
  }

  const chars = text.trim().length
  return (
    <Screen refreshing={inbox.isRefetching} onRefresh={() => void inbox.refetch()}>
      <Card>
        <T bold size={17}>
          Send a message
        </T>
        <T muted size={12}>
          Messages are public onchain memos sent from your wallet to the .skr owner&apos;s wallet (network fee only, 0
          SOL transferred). Anyone can read them.
        </T>
        {session ? (
          quota ? (
            <T size={12} color={quota.canSend ? C.teal : C.warn}>
              {quota.pro
                ? '✓ Seeker Tracker Pro: unlimited messages, no daily limit and no $TRACKER needed.'
                : quota.seekerGenesisTokens.length
                  ? `${quota.freeLeft} free left today (${quota.freePerSgtPerDay}/day per Genesis Token, resets 00:00 UTC). `
                  : 'No Seeker Genesis Token in this wallet. '}
              {quota.pro ? '' : `$TRACKER: ${fmtNum(quota.tracker.balance, 0)} / ${fmtNum(quota.tracker.required, 0)}`}
              {!quota.pro && quota.tracker.eligible ? ' ✓' : ''}
            </T>
          ) : (
            <Loading />
          )
        ) : (
          <Btn
            title="Sign in with Solana to message"
            icon="shield-checkmark-outline"
            loading={busy === 'signin'}
            onPress={() => void signIn()}
          />
        )}
        <TextInput
          value={to}
          onChangeText={setTo}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="To: name.skr"
          placeholderTextColor={C.faint}
          style={inputStyle}
        />
        <TextInput
          value={text}
          onChangeText={(v) => setText(v.slice(0, MAX_MESSAGE_CHARS))}
          placeholder="Message"
          placeholderTextColor={C.faint}
          multiline
          style={{ ...inputStyle, minHeight: 90, textAlignVertical: 'top' }}
        />
        <Row style={{ justifyContent: 'space-between' }}>
          <T muted size={12}>
            {chars}/{MAX_MESSAGE_CHARS}
          </T>
        </Row>
        <Btn
          title="Sign & send message"
          icon="send"
          loading={busy === 'send'}
          disabled={!session || !quota?.canSend || !to.trim() || chars === 0}
          onPress={() => void send()}
        />
        {sent ? <T size={12} color={C.mint}>{`Sent · ${short(sent, 8)}`}</T> : null}
        {sent ? (
          <Btn
            variant="ghost"
            title="View on Solscan"
            onPress={() => void Linking.openURL(`https://solscan.io/tx/${sent}`)}
          />
        ) : null}
        {error ? (
          <ErrorNote
            error={error}
            context={session ? 'transaction' : 'sign-in'}
            onRetry={() => (session ? void send() : void signIn())}
            onDismiss={() => setError(null)}
          />
        ) : null}
      </Card>
      <H>Inbox</H>
      <ExportButton
        name="messages"
        subject="Seeker Tracker messages (inbox and sent)"
        load={async () => ({
          columns: ['direction', 'time_utc', 'from', 'from_name', 'to', 'to_name', 'text', 'signature'],
          rows: (inbox.data?.messages ?? []).map((m) => [
            m.direction,
            m.blockTime,
            m.from,
            m.fromName,
            m.to,
            m.toName,
            m.text,
            m.signature,
          ]),
        })}
      />
      {inbox.isLoading ? <Loading /> : null}
      {inbox.error ? <ErrorNote error={inbox.error} onRetry={() => inbox.refetch()} /> : null}
      {inbox.data && inbox.data.messages.length === 0 ? (
        <T muted>No Seeker Tracker messages in this wallet&apos;s recent history yet.</T>
      ) : null}
      {inbox.data?.messages.map((m) => (
        <Card key={m.signature} onPress={() => void Linking.openURL(`https://solscan.io/tx/${m.signature}`)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold size={13} color={m.direction === 'sent' ? C.muted : C.mint}>
              {m.direction === 'sent'
                ? `To ${m.toName ?? (m.to ? short(m.to, 4) : '—')}`
                : `From ${m.fromName ?? (m.from ? short(m.from, 4) : '—')}`}
            </T>
            <T muted size={12}>
              {timeAgo(m.blockTime)}
            </T>
          </Row>
          <T>{m.text}</T>
        </Card>
      ))}
    </Screen>
  )
}
