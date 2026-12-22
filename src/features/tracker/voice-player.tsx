import Ionicons from '@expo/vector-icons/Ionicons'
import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, View } from 'react-native'

import { timeAgo } from './format'
import { C } from './theme'
import type { VoiceMemo } from './types'
import { Btn, Row, T } from './ui'
import {
  deleteLocalAudio,
  formatDurationMs,
  formatExpiryCountdown,
  VOICE_MAX_DURATION_MS,
  VOICE_MAX_DURATION_SEC,
  VOICE_RECORDING_OPTIONS,
} from './voice'

/* -------------------------------------------------- In-thread memo player */

export function VoiceMemoBubble({
  memo,
  audioUrl,
  isActive,
  onActivate,
  onFirstPlay,
}: {
  memo: VoiceMemo
  audioUrl: string
  isActive: boolean
  onActivate: (id: string) => void
  onFirstPlay?: (memo: VoiceMemo) => void
}) {
  const [loaded, setLoaded] = useState(false)
  const pendingPlayRef = useRef(false)
  const playedRef = useRef(false)
  const player = useAudioPlayer(loaded ? audioUrl : null, { updateInterval: 150 })
  const status = useAudioPlayerStatus(player)

  // Pause automatically if another memo starts playing.
  useEffect(() => {
    if (!isActive && status.playing) {
      player.pause()
    }
  }, [isActive, status.playing, player])

  // Start playback as soon as the lazy source finishes loading.
  useEffect(() => {
    if (pendingPlayRef.current && loaded && status.isLoaded) {
      pendingPlayRef.current = false
      player.play()
    }
  }, [loaded, status.isLoaded, player])

  const totalSec = status.duration > 0 ? status.duration : memo.durationMs / 1000
  const currentSec = status.currentTime > 0 ? status.currentTime : 0
  const progress = totalSec > 0 ? Math.min(1, Math.max(0, currentSec / totalSec)) : 0
  const isSent = memo.direction === 'sent'
  const isUnread = !isSent && !memo.listenedAt

  const handlePlayPause = useCallback(async () => {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
    if (status.playing) {
      player.pause()
      return
    }
    onActivate(memo.id)
    if (!playedRef.current) {
      playedRef.current = true
      onFirstPlay?.(memo)
    }
    if (!loaded) {
      setLoaded(true)
      pendingPlayRef.current = true
      return
    }
    if (status.didJustFinish || (totalSec > 0 && currentSec >= totalSec - 0.15)) {
      await player.seekTo(0)
    }
    player.play()
  }, [status.playing, status.didJustFinish, loaded, totalSec, currentSec, player, onActivate, onFirstPlay, memo])

  const handleReplay = useCallback(async () => {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
    onActivate(memo.id)
    if (!loaded) {
      setLoaded(true)
      pendingPlayRef.current = true
      return
    }
    await player.seekTo(0)
    player.play()
  }, [loaded, player, onActivate, memo.id])

  return (
    <View
      style={{
        alignSelf: isSent ? 'flex-end' : 'flex-start',
        width: '86%',
        backgroundColor: isSent ? C.cardHi : C.card,
        borderColor: isUnread ? C.mint : C.border,
        borderWidth: 1,
        borderRadius: 16,
        padding: 12,
        gap: 8,
      }}
    >
      <Row gap={10}>
        <Pressable
          onPress={() => void handlePlayPause()}
          accessibilityLabel={status.playing ? 'Pause voice memo' : 'Play voice memo'}
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: C.mint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {loaded && !status.isLoaded ? (
            <ActivityIndicator size="small" color={C.bgDeep} />
          ) : (
            <Ionicons name={status.playing ? 'pause' : 'play'} size={20} color={C.bgDeep} />
          )}
        </Pressable>
        <View style={{ flex: 1, gap: 6 }}>
          <View
            style={{
              height: 6,
              borderRadius: 999,
              backgroundColor: C.bgDeep,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                height: '100%',
                width: (Math.round(progress * 100) + '%') as `${number}%`,
                backgroundColor: isSent ? C.mint : C.teal,
              }}
            />
          </View>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={12} color={C.text}>
              {status.playing || currentSec > 0
                ? formatDurationMs(currentSec * 1000) + ' / ' + formatDurationMs(memo.durationMs)
                : formatDurationMs(memo.durationMs)}
            </T>
            <T size={11} color={isUnread ? C.mint : C.muted}>
              {isUnread ? 'New · ' : ''}
              {formatExpiryCountdown(memo.expiresAt)}
            </T>
          </Row>
        </View>
        {loaded && (currentSec > 0 || status.didJustFinish) ? (
          <Pressable onPress={() => void handleReplay()} accessibilityLabel="Replay voice memo" style={{ padding: 6 }}>
            <Ionicons name="refresh" size={18} color={C.muted} />
          </Pressable>
        ) : null}
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={11} muted>
          {isSent ? 'You' : memo.senderName || 'Seeker'} · {timeAgo(memo.createdAt)}
        </T>
        {isSent && memo.listenedAt ? (
          <T size={11} color={C.teal}>
            Listened
          </T>
        ) : null}
      </Row>
    </View>
  )
}

/* ------------------------------------ Mandatory preview & replay player */

function PreviewPlayback({
  uri,
  durationMs,
  disabled,
  onDiscard,
  onSend,
  sending,
}: {
  uri: string
  durationMs: number
  disabled?: boolean
  onDiscard: () => void
  onSend: () => void
  sending: boolean
}) {
  const player = useAudioPlayer(uri, { updateInterval: 100 })
  const status = useAudioPlayerStatus(player)
  const totalSec = status.duration > 0 ? status.duration : durationMs / 1000
  const currentSec = status.currentTime > 0 ? status.currentTime : 0
  const progress = totalSec > 0 ? Math.min(1, Math.max(0, currentSec / totalSec)) : 0

  const togglePlay = useCallback(async () => {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
    if (status.playing) {
      player.pause()
      return
    }
    if (status.didJustFinish || (totalSec > 0 && currentSec >= totalSec - 0.15)) {
      await player.seekTo(0)
    }
    player.play()
  }, [status.playing, status.didJustFinish, totalSec, currentSec, player])

  const replayFromStart = useCallback(async () => {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
    await player.seekTo(0)
    player.play()
  }, [player])

  return (
    <View
      style={{
        backgroundColor: C.cardHi,
        borderColor: C.mint,
        borderWidth: 1,
        borderRadius: 16,
        padding: 12,
        gap: 10,
      }}
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={6}>
          <Ionicons name="headset-outline" size={16} color={C.mint} />
          <T bold size={13} color={C.mint}>
            Listen & replay before sending
          </T>
        </Row>
        <T size={12} muted>
          {formatDurationMs(durationMs)}
        </T>
      </Row>

      <Row gap={10}>
        <Pressable
          onPress={() => void togglePlay()}
          disabled={sending}
          accessibilityLabel={status.playing ? 'Pause preview' : 'Play preview'}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: C.mint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={status.playing ? 'pause' : 'play'} size={22} color={C.bgDeep} />
        </Pressable>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ height: 7, borderRadius: 999, backgroundColor: C.bgDeep, overflow: 'hidden' }}>
            <View
              style={{
                height: '100%',
                width: (Math.round(progress * 100) + '%') as `${number}%`,
                backgroundColor: C.mint,
              }}
            />
          </View>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={12} color={C.text}>
              {formatDurationMs(currentSec * 1000)} / {formatDurationMs(durationMs)}
            </T>
            <Pressable onPress={() => void replayFromStart()} disabled={sending}>
              <Row gap={4}>
                <Ionicons name="refresh" size={14} color={C.teal} />
                <T size={12} color={C.teal}>
                  Replay
                </T>
              </Row>
            </Pressable>
          </Row>
        </View>
      </Row>

      <Row gap={8}>
        <View style={{ flex: 1 }}>
          <Btn
            variant="ghost"
            title="Discard"
            icon="trash-outline"
            disabled={sending}
            onPress={() => {
              player.pause()
              onDiscard()
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Btn
            title={sending ? 'Sending…' : 'Send memo'}
            icon="send"
            disabled={sending || disabled}
            onPress={() => {
              player.pause()
              onSend()
            }}
          />
        </View>
      </Row>
    </View>
  )
}

/* --------------------------------------- Recorder + Mandatory Preview Bar */

export function VoiceRecorderBar({
  eligible,
  gateReason,
  sending,
  onSend,
  onBeforeRecord,
}: {
  eligible: boolean
  gateReason: string
  sending: boolean
  onSend: (clip: { uri: string; durationMs: number }) => Promise<void>
  onBeforeRecord?: () => void
}) {
  const recorder = useAudioRecorder(VOICE_RECORDING_OPTIONS)
  const recState = useAudioRecorderState(recorder, 100)
  const [preview, setPreview] = useState<{ uri: string; durationMs: number } | null>(null)
  const [permissionDenied, setPermissionDenied] = useState(false)
  const [recError, setRecError] = useState<string | null>(null)
  const stoppingRef = useRef(false)

  const stopAndPreview = useCallback(
    async (cancel = false) => {
      if (stoppingRef.current) return
      stoppingRef.current = true
      try {
        const elapsed = Math.min(VOICE_MAX_DURATION_MS, Math.max(500, recState.durationMillis || 0))
        await recorder.stop()
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
        const uri = recorder.uri
        if (cancel || !uri) {
          deleteLocalAudio(uri)
          setPreview(null)
          return
        }
        // ALWAYS enter preview & replay state; never auto-send.
        setPreview({ uri, durationMs: elapsed })
      } catch (e) {
        setRecError((e as Error)?.message || 'Could not stop recording')
      } finally {
        stoppingRef.current = false
      }
    },
    [recorder, recState.durationMillis],
  )

  // Auto-stop cleanly at 30 seconds and move to mandatory preview state.
  useEffect(() => {
    if (!recState.isRecording || recState.durationMillis < VOICE_MAX_DURATION_MS) return
    const timer = setTimeout(() => void stopAndPreview(false), 0)
    return () => clearTimeout(timer)
  }, [recState.isRecording, recState.durationMillis, stopAndPreview])

  // Clean up any unsent local preview file on unmount.
  useEffect(() => {
    return () => {
      if (preview?.uri) deleteLocalAudio(preview.uri)
    }
  }, [preview?.uri])

  const startRecording = useCallback(async () => {
    setRecError(null)
    setPermissionDenied(false)
    onBeforeRecord?.()
    try {
      const perm = await requestRecordingPermissionsAsync()
      if (!perm.granted) {
        setPermissionDenied(true)
        return
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
      await recorder.prepareToRecordAsync()
      recorder.record()
    } catch (e) {
      setRecError((e as Error)?.message || 'Could not start microphone recording')
    }
  }, [recorder, onBeforeRecord])

  if (!eligible) {
    return (
      <View
        style={{
          backgroundColor: C.card,
          borderColor: C.warn,
          borderWidth: 1,
          borderRadius: 16,
          padding: 14,
          gap: 6,
        }}
      >
        <Row gap={8}>
          <Ionicons name="lock-closed-outline" size={18} color={C.warn} />
          <T bold size={14} color={C.warn}>
            Verified .skr or Seeker Genesis Token required
          </T>
        </Row>
        <T size={12} muted>
          {gateReason}
        </T>
      </View>
    )
  }

  if (preview) {
    return (
      <PreviewPlayback
        uri={preview.uri}
        durationMs={preview.durationMs}
        sending={sending}
        onDiscard={() => {
          deleteLocalAudio(preview.uri)
          setPreview(null)
        }}
        onSend={() => {
          void onSend(preview)
            .then(() => {
              deleteLocalAudio(preview.uri)
              setPreview(null)
            })
            .catch((e) => setRecError((e as Error)?.message || 'Failed to send voice memo'))
        }}
      />
    )
  }

  if (recState.isRecording) {
    const pct = Math.min(100, Math.round((recState.durationMillis / VOICE_MAX_DURATION_MS) * 100))
    return (
      <View
        style={{
          backgroundColor: C.cardHi,
          borderColor: C.down,
          borderWidth: 1,
          borderRadius: 16,
          padding: 14,
          gap: 10,
        }}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.down }} />
            <T bold size={14} color={C.text}>
              Recording voice memo…
            </T>
          </Row>
          <T bold size={14} color={C.down}>
            {formatDurationMs(recState.durationMillis)} / 0:{VOICE_MAX_DURATION_SEC}
          </T>
        </Row>
        <View style={{ height: 7, borderRadius: 999, backgroundColor: C.bgDeep, overflow: 'hidden' }}>
          <View style={{ height: '100%', width: (pct + '%') as `${number}%`, backgroundColor: C.down }} />
        </View>
        <T size={11} muted>
          Stops automatically at 30s. You will always preview and replay before sending.
        </T>
        <Row gap={8}>
          <View style={{ flex: 1 }}>
            <Btn variant="ghost" title="Cancel" icon="close" onPress={() => void stopAndPreview(true)} />
          </View>
          <View style={{ flex: 1 }}>
            <Btn title="Stop & Preview" icon="stop" onPress={() => void stopAndPreview(false)} />
          </View>
        </Row>
      </View>
    )
  }

  return (
    <View
      style={{
        backgroundColor: C.card,
        borderColor: C.border,
        borderWidth: 1,
        borderRadius: 16,
        padding: 12,
        gap: 8,
      }}
    >
      {permissionDenied ? (
        <View style={{ gap: 6 }}>
          <T size={12} color={C.warn}>
            Microphone access is required to record voice memos. Enable it in Android Settings to continue.
          </T>
          <Btn
            variant="ghost"
            title="Open Settings"
            icon="settings-outline"
            onPress={() => void Linking.openSettings()}
          />
        </View>
      ) : null}
      {recError ? (
        <T size={12} color={C.down}>
          {recError}
        </T>
      ) : null}
      <Btn title="Tap to Record Voice Memo" icon="mic" onPress={() => void startRecording()} />
      <T size={11} muted style={{ textAlign: 'center' }}>
        Up to 30s · Listen & replay before sending · Auto-expires in 48h
      </T>
    </View>
  )
}
