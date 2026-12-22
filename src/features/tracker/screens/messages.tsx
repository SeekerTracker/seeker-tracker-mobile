import Ionicons from '@expo/vector-icons/Ionicons'
import { useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useAppWallet } from '@/features/wallet/data-access/app-wallet'

import { registerVoicePushToken } from '../alerts-task'
import { api } from '../api'
import { short, timeAgo } from '../format'
import { useVoiceEligibility, useVoiceThread, useVoiceThreads } from '../hooks'
import { getSession, signInAndVerify } from '../messages'
import { C } from '../theme'
import type { VoiceMemo } from '../types'
import { Btn, Card, ErrorNote, H, Loading, Row, Screen, T } from '../ui'
import { formatDurationShort, formatExpiryCountdown, readAudioAsBase64 } from '../voice'
import { VoiceMemoBubble, VoiceRecorderBar } from '../voice-player'

const inputStyle = {
  flex: 1,
  color: C.text,
  borderColor: C.border,
  borderWidth: 1,
  borderRadius: 12,
  padding: 12,
}

export function MessagesScreen() {
  const params = useLocalSearchParams<{ to?: string; peer?: string }>()
  const router = useRouter()
  const qc = useQueryClient()
  const wallet = useAppWallet()
  const { cluster } = useAppCluster()

  const paramPeer = (params.peer || params.to || '').trim()
  const [peerOverride, setPeerOverride] = useState<{ forParam: string; peer: string } | null>(null)
  const activePeer = peerOverride && peerOverride.forParam === paramPeer ? peerOverride.peer : paramPeer
  const setActivePeer = (peer: string) => setPeerOverride({ forParam: paramPeer, peer })
  const [peerInput, setPeerInput] = useState('')
  const [activeMemoId, setActiveMemoId] = useState<string | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const session = getSession(wallet.address)
  const sessionToken = session?.token ?? null

  const eligibility = useVoiceEligibility(sessionToken)
  const threads = useVoiceThreads(sessionToken)
  const thread = useVoiceThread(sessionToken, activePeer || null)

  useEffect(() => {
    if (sessionToken) {
      void registerVoicePushToken(sessionToken)
    }
  }, [sessionToken])

  async function signIn() {
    if (!wallet.address) return
    setError(null)
    setSigningIn(true)
    try {
      const verified = await signInAndVerify({
        address: wallet.address,
        cluster: cluster.id,
        statement: 'Sign in to Seeker Tracker for 1:1 voice memo chat.',
        signIn: wallet.signIn,
      })
      if (verified.session) {
        void registerVoicePushToken(verified.session)
      }
      await qc.invalidateQueries({ queryKey: ['voice-eligibility'] })
      await qc.invalidateQueries({ queryKey: ['voice-threads'] })
      await qc.invalidateQueries({ queryKey: ['voice-thread'] })
    } catch (e) {
      setError(e)
    } finally {
      setSigningIn(false)
    }
  }

  function openPeer(raw: string) {
    const cleaned = raw.trim()
    if (!cleaned) return
    setError(null)
    setActiveMemoId(null)
    setActivePeer(cleaned)
    setPeerInput('')
  }

  async function handleSendMemo(clip: { uri: string; durationMs: number }) {
    if (!sessionToken || !activePeer) return
    setError(null)
    setSending(true)
    try {
      const audioBase64 = await readAudioAsBase64(clip.uri)
      await api.sendVoiceMemo(sessionToken, {
        to: thread.data?.peer || activePeer,
        durationMs: clip.durationMs,
        contentType: 'audio/mp4',
        audioBase64,
      })
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['voice-thread', sessionToken, activePeer] }),
        qc.invalidateQueries({ queryKey: ['voice-threads', sessionToken] }),
      ])
    } catch (e) {
      setError(e)
      throw e
    } finally {
      setSending(false)
    }
  }

  function handleFirstPlay(memo: VoiceMemo) {
    if (!sessionToken || memo.direction !== 'received' || memo.listenedAt) return
    void api.markVoiceMemoListened(sessionToken, memo.id).then(() => {
      void qc.invalidateQueries({ queryKey: ['voice-threads', sessionToken] })
      void qc.invalidateQueries({ queryKey: ['voice-thread', sessionToken, activePeer] })
    })
  }

  if (!wallet.address) {
    return (
      <Screen>
        <Card>
          <Row gap={8}>
            <Ionicons name="mic-outline" size={22} color={C.mint} />
            <T bold size={18}>
              1:1 Voice Memo Chat
            </T>
          </Row>
          <T muted>
            Connect your Seeker wallet to send and receive 1:1 voice memos with verified .skr and Seeker Genesis Token
            holders.
          </T>
          <T size={12} muted>
            Voice-only · Always preview & replay before sending · Max 30s · Auto-expires after 48 hours.
          </T>
          <Btn title="Connect wallet" icon="wallet-outline" onPress={() => router.push('/wallet' as never)} />
        </Card>
      </Screen>
    )
  }

  if (!sessionToken) {
    return (
      <Screen>
        <Card>
          <Row gap={8}>
            <Ionicons name="mic-outline" size={22} color={C.mint} />
            <T bold size={18}>
              Sign in to Voice Chat
            </T>
          </Row>
          <T muted>
            Sign in once with your Seeker wallet to verify your .skr / Seeker Genesis Token and unlock unlimited 1:1
            voice memos.
          </T>
          {error ? <ErrorNote error={error} /> : null}
          <Btn
            title={signingIn ? 'Signing in…' : 'Sign in with Solana'}
            icon="shield-checkmark-outline"
            disabled={signingIn}
            onPress={() => void signIn()}
          />
        </Card>
      </Screen>
    )
  }

  const isEligible = eligibility.data?.eligible ?? true
  const gateReason =
    eligibility.data?.reason || 'Voice memos are limited to verified Seeker Genesis Token or .skr domain holders.'

  /* --------------------------------------------------- 1:1 Voice Thread */
  if (activePeer) {
    const peerLabel = thread.data?.peerName || (activePeer.endsWith('.skr') ? activePeer : short(activePeer, 6))
    const memos = thread.data?.memos ?? []
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View
          style={{
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderBottomColor: C.border,
            borderBottomWidth: 1,
            backgroundColor: C.bgDeep,
          }}
        >
          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable
              onPress={() => {
                setActiveMemoId(null)
                setActivePeer('')
              }}
              style={{ paddingVertical: 4, paddingRight: 8 }}
            >
              <Row gap={6}>
                <Ionicons name="arrow-back" size={20} color={C.mint} />
                <View>
                  <T bold size={16}>
                    {peerLabel}
                  </T>
                  <T size={11} muted>
                    1:1 Voice Memos · Auto-expire in 48h
                  </T>
                </View>
              </Row>
            </Pressable>
            {thread.data?.peerName ? (
              <Btn
                variant="ghost"
                title="Profile"
                onPress={() =>
                  router.push(
                    ('/seekers/id/' + encodeURIComponent(thread.data!.peerName!.replace(/\.skr$/, ''))) as never,
                  )
                }
              />
            ) : null}
          </Row>
        </View>

        <Screen refreshing={thread.isRefetching} onRefresh={() => void thread.refetch()}>
          {error ? <ErrorNote error={error} /> : null}
          {thread.isLoading ? <Loading /> : null}
          {thread.error ? <ErrorNote error={thread.error} onRetry={() => void thread.refetch()} /> : null}
          {!thread.isLoading && !thread.error && memos.length === 0 ? (
            <Card>
              <Row gap={8}>
                <Ionicons name="mic-circle-outline" size={22} color={C.mint} />
                <T bold size={15}>
                  Start a voice chat with {peerLabel}
                </T>
              </Row>
              <T size={13} muted>
                Tap Record below to record up to 30 seconds. You can listen and replay your memo as many times as you
                like before sending.
              </T>
            </Card>
          ) : null}
          {memos.map((memo) => (
            <VoiceMemoBubble
              key={memo.id}
              memo={memo}
              audioUrl={api.voiceAudioUrl(memo.id, sessionToken)}
              isActive={activeMemoId === memo.id}
              onActivate={setActiveMemoId}
              onFirstPlay={handleFirstPlay}
            />
          ))}
        </Screen>

        <View
          style={{
            padding: 12,
            borderTopColor: C.border,
            borderTopWidth: 1,
            backgroundColor: C.bgDeep,
          }}
        >
          <VoiceRecorderBar
            eligible={isEligible}
            gateReason={gateReason}
            sending={sending}
            onBeforeRecord={() => setActiveMemoId(null)}
            onSend={handleSendMemo}
          />
        </View>
      </View>
    )
  }

  /* --------------------------------------------------- 1:1 Voice Inbox */
  return (
    <Screen
      refreshing={threads.isRefetching}
      onRefresh={() => {
        void threads.refetch()
        void eligibility.refetch()
      }}
    >
      <Card style={{ backgroundColor: C.cardHi }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8}>
            <Ionicons name="mic" size={20} color={C.mint} />
            <T bold size={18}>
              Voice Memo Chat
            </T>
          </Row>
          <T size={11} color={isEligible ? C.mint : C.warn}>
            {eligibility.isLoading ? 'Checking…' : isEligible ? '✓ Unlimited' : 'Gated'}
          </T>
        </Row>
        <T size={12} muted>
          {eligibility.data?.eligible
            ? 'Verified ' +
              (eligibility.data.skrName || 'Seeker Genesis Token') +
              ' · Unlimited 1:1 voice memos · Up to 30s · Auto-expires in 48h.'
            : gateReason}
        </T>
        <Row gap={8}>
          <TextInput
            value={peerInput}
            onChangeText={setPeerInput}
            onSubmitEditing={() => openPeer(peerInput)}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="name.skr or Solana address"
            placeholderTextColor={C.faint}
            style={inputStyle}
          />
          <Btn title="Chat" icon="mic-outline" disabled={!peerInput.trim()} onPress={() => openPeer(peerInput)} />
        </Row>
      </Card>

      {error ? <ErrorNote error={error} /> : null}

      <H
        right={
          <T muted size={12}>
            48h retention
          </T>
        }
      >
        Recent 1:1 voice chats
      </H>

      {threads.isLoading ? <Loading /> : null}
      {threads.error ? <ErrorNote error={threads.error} onRetry={() => void threads.refetch()} /> : null}

      {threads.data && threads.data.threads.length === 0 ? (
        <Card>
          <T muted>
            No active voice chats yet. Enter a .skr name above or tap Voice memo on any Seeker ID profile to start.
          </T>
        </Card>
      ) : null}

      {threads.data?.threads.map((t) => (
        <Card key={t.peer} onPress={() => openPeer(t.peerName || t.peer)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={8}>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: t.unreadCount > 0 ? C.mint : C.cardHi,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="mic" size={18} color={t.unreadCount > 0 ? C.bgDeep : C.mint} />
              </View>
              <View>
                <T bold size={15}>
                  {t.peerName || short(t.peer, 6)}
                </T>
                <T size={12} muted>
                  {t.lastMemo.direction === 'sent' ? 'You' : t.peerName || short(t.peer, 4)} ·{' '}
                  {formatDurationShort(t.lastMemo.durationMs)} voice memo
                </T>
              </View>
            </Row>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <T size={11} muted>
                {timeAgo(t.lastMemo.createdAt)}
              </T>
              <Row gap={6}>
                <T size={11} color={C.teal}>
                  {formatExpiryCountdown(t.lastMemo.expiresAt)}
                </T>
                {t.unreadCount > 0 ? (
                  <View
                    style={{
                      backgroundColor: C.mint,
                      borderRadius: 999,
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                    }}
                  >
                    <T bold size={11} color={C.bgDeep}>
                      {t.unreadCount}
                    </T>
                  </View>
                ) : null}
              </Row>
            </View>
          </Row>
        </Card>
      ))}
    </Screen>
  )
}
