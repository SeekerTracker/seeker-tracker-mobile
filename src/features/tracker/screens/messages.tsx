import Ionicons from '@expo/vector-icons/Ionicons'
import { useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native'

import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useAppWallet } from '@/features/wallet/data-access/app-wallet'

import { registerVoicePushToken } from '../alerts-task'
import { api } from '../api'
import { short, timeAgo } from '../format'
import { useVoiceEligibility, useVoiceThread, useVoiceThreads } from '../hooks'
import { getSession, signInAndVerify } from '../messages'
import { C } from '../theme'
import type { VoiceMemo } from '../types'
import { Avatar, Btn, Card, ErrorNote, Loading, Row, Screen, T } from '../ui'
import { formatDurationShort, formatExpiryCountdown, readAudioAsBase64 } from '../voice'
import { VoiceMemoBubble, VoiceRecorderBar } from '../voice-player'

export function MessagesScreen() {
  const params = useLocalSearchParams<{ to?: string; peer?: string }>()
  const router = useRouter()
  const navigation = useNavigation()
  const insets = useSafeAreaInsets()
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
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)

  const session = getSession(wallet.address)
  const sessionToken = session?.token ?? null

  const eligibility = useVoiceEligibility(sessionToken)
  const threads = useVoiceThreads(sessionToken)
  const thread = useVoiceThread(sessionToken, activePeer || null)
  const memoCount = thread.data?.memos.length ?? 0

  // In a thread, the thread's own header (back + peer) replaces the stack header, so there is one back button.
  const inThread = !!sessionToken && !!activePeer
  useEffect(() => {
    navigation.setOptions({ headerShown: !inThread })
    return () => navigation.setOptions({ headerShown: true })
  }, [navigation, inThread])

  // Android back inside a thread returns to the chat list instead of leaving Voice Chat.
  useEffect(() => {
    if (!inThread) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActiveMemoId(null)
      setPeerOverride({ forParam: paramPeer, peer: '' })
      return true
    })
    return () => sub.remove()
  }, [inThread, paramPeer])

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
              Voice Chat
            </T>
          </Row>
          <T muted>Connect your Seeker wallet to send 1:1 voice memos.</T>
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
              Voice Chat
            </T>
          </Row>
          <T muted>Sign in once with your Seeker wallet to start sending voice memos.</T>
          {error ? <ErrorNote error={error} /> : null}
          <Btn
            title={signingIn ? 'Signing in…' : 'Sign in'}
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
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 8,
            borderBottomColor: C.border,
            borderBottomWidth: 1,
            backgroundColor: C.bgDeep,
          }}
        >
          <Row gap={4}>
            <Pressable
              onPress={() => {
                setActiveMemoId(null)
                setActivePeer('')
              }}
              accessibilityLabel="Back to voice chats"
              hitSlop={8}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="arrow-back" size={24} color={C.mint} />
            </Pressable>
            <Pressable
              disabled={!thread.data?.peerName}
              onPress={() =>
                router.push(
                  ('/seekers/id/' + encodeURIComponent(thread.data!.peerName!.replace(/\.skr$/, ''))) as never,
                )
              }
              style={{ flex: 1 }}
            >
              <Row gap={10}>
                <Avatar label={peerLabel} size={34} />
                <T bold size={17} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {peerLabel}
                </T>
              </Row>
            </Pressable>
          </Row>
        </View>

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 20, flexGrow: 1 }}
          onContentSizeChange={() => {
            if (memoCount > 0) scrollRef.current?.scrollToEnd({ animated: true })
          }}
        >
          {error ? <ErrorNote error={error} /> : null}
          {thread.isLoading ? <Loading /> : null}
          {thread.error ? <ErrorNote error={thread.error} onRetry={() => void thread.refetch()} /> : null}
          {!thread.isLoading && !thread.error && memos.length === 0 ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Ionicons name="mic-outline" size={36} color={C.faint} />
              <T muted>Tap the mic to record</T>
            </View>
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
        </ScrollView>

        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 10,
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
      </KeyboardAvoidingView>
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
      <Row gap={8}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            borderColor: C.border,
            borderWidth: 1,
            borderRadius: 14,
            backgroundColor: C.card,
            paddingHorizontal: 12,
          }}
        >
          <Ionicons name="search" size={18} color={C.faint} />
          <TextInput
            value={peerInput}
            onChangeText={setPeerInput}
            onSubmitEditing={() => openPeer(peerInput)}
            returnKeyType="go"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="New chat: name.skr or address"
            placeholderTextColor={C.faint}
            style={{ flex: 1, color: C.text, paddingVertical: 13, fontSize: 15 }}
          />
        </View>
        <Pressable
          onPress={() => openPeer(peerInput)}
          disabled={!peerInput.trim()}
          accessibilityLabel="Start voice chat"
          style={({ pressed }) => ({
            width: 50,
            height: 50,
            borderRadius: 14,
            backgroundColor: C.mint,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: !peerInput.trim() ? 0.4 : pressed ? 0.8 : 1,
          })}
        >
          <Ionicons name="mic" size={22} color={C.bgDeep} />
        </Pressable>
      </Row>

      {!eligibility.isLoading && !isEligible ? (
        <Row gap={6}>
          <Ionicons name="lock-closed-outline" size={14} color={C.warn} />
          <T size={12} color={C.warn} style={{ flex: 1 }}>
            {gateReason}
          </T>
        </Row>
      ) : null}

      {error ? <ErrorNote error={error} /> : null}
      {threads.isLoading ? <Loading /> : null}
      {threads.error ? <ErrorNote error={threads.error} onRetry={() => void threads.refetch()} /> : null}

      {threads.data && threads.data.threads.length === 0 ? (
        <T muted style={{ textAlign: 'center', marginTop: 24 }}>
          No voice chats yet
        </T>
      ) : null}

      <View>
        {threads.data?.threads.map((t) => {
          const label = t.peerName || short(t.peer, 6)
          const unread = t.unreadCount > 0
          return (
            <Pressable
              key={t.peer}
              onPress={() => openPeer(t.peerName || t.peer)}
              style={({ pressed }) => ({
                paddingVertical: 12,
                borderBottomColor: C.border,
                borderBottomWidth: 1,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Row gap={12}>
                <Avatar label={label} size={46} />
                <View style={{ flex: 1, gap: 3 }}>
                  <T bold size={16} numberOfLines={1}>
                    {label}
                  </T>
                  <Row gap={5}>
                    <Ionicons name="mic" size={13} color={unread ? C.mint : C.muted} />
                    <T size={13} color={unread ? C.mint : C.muted} bold={unread}>
                      {t.lastMemo.direction === 'sent' ? 'You · ' : ''}
                      {formatDurationShort(t.lastMemo.durationMs)}
                    </T>
                  </Row>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 5 }}>
                  <T size={11} muted>
                    {timeAgo(t.lastMemo.createdAt)}
                  </T>
                  {unread ? (
                    <View
                      style={{
                        minWidth: 20,
                        backgroundColor: C.mint,
                        borderRadius: 999,
                        paddingHorizontal: 6,
                        paddingVertical: 1,
                        alignItems: 'center',
                      }}
                    >
                      <T bold size={11} color={C.bgDeep}>
                        {t.unreadCount}
                      </T>
                    </View>
                  ) : (
                    <T size={11} color={C.faint}>
                      {formatExpiryCountdown(t.lastMemo.expiresAt)}
                    </T>
                  )}
                </View>
              </Row>
            </Pressable>
          )
        })}
      </View>
    </Screen>
  )
}
