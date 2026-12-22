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
import { Row, T } from './ui'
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

  // One tap anywhere on the bubble plays, pauses, or replays from the start when finished.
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

  const showProgress = status.playing || currentSec > 0

  return (
    <Pressable
      onPress={() => void handlePlayPause()}
      accessibilityRole="button"
      accessibilityLabel={status.playing ? 'Pause voice memo' : 'Play voice memo'}
      style={({ pressed }) => ({
        alignSelf: isSent ? 'flex-end' : 'flex-start',
        width: '82%',
        backgroundColor: isSent ? C.cardHi : C.card,
        borderColor: isUnread ? C.mint : isSent ? C.cardHi : C.border,
        borderWidth: 1,
        borderRadius: 18,
        paddingVertical: 10,
        paddingHorizontal: 12,
        gap: 5,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Row gap={10}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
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
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ height: 5, borderRadius: 999, backgroundColor: C.bgDeep, overflow: 'hidden' }}>
            <View
              style={{
                height: '100%',
                width: (Math.round(progress * 100) + '%') as string,
                backgroundColor: isSent ? C.mint : C.teal,
              }}
            />
          </View>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={12} color={C.text}>
              {showProgress
                ? formatDurationMs(currentSec * 1000) + ' / ' + formatDurationMs(memo.durationMs)
                : formatDurationMs(memo.durationMs)}
            </T>
            <Row gap={4}>
              {isUnread ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.mint }} /> : null}
              <T size={11} muted>
                {timeAgo(memo.createdAt)}
              </T>
              {isSent && memo.listenedAt ? <Ionicons name="checkmark-done" size={13} color={C.teal} /> : null}
            </Row>
          </Row>
        </View>
      </Row>
      <T size={10} color={C.faint} style={{ alignSelf: 'flex-end' }}>
        {formatExpiryCountdown(memo.expiresAt)}
      </T>
    </Pressable>
  )
}

/* ------------------------------------ Mandatory preview & replay player */

function PreviewPlayback({
  uri,
  durationMs,
  onDiscard,
  onSend,
  sending,
}: {
  uri: string
  durationMs: number
  onDiscard: () => void
  onSend: () => void
  sending: boolean
}) {
  const player = useAudioPlayer(uri, { updateInterval: 100 })
  const status = useAudioPlayerStatus(player)
  const totalSec = status.duration > 0 ? status.duration : durationMs / 1000
  const currentSec = status.currentTime > 0 ? status.currentTime : 0
  const progress = totalSec > 0 ? Math.min(1, Math.max(0, currentSec / totalSec)) : 0
  const finished = status.didJustFinish || (totalSec > 0 && currentSec >= totalSec - 0.15)

  // Play / pause; once finished, the same button replays from the start.
  const togglePlay = useCallback(async () => {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
    if (status.playing) {
      player.pause()
      return
    }
    if (finished) {
      await player.seekTo(0)
    }
    player.play()
  }, [status.playing, finished, player])

  return (
    <Row gap={10}>
      <Pressable
        onPress={onDiscard}
        disabled={sending}
        accessibilityLabel="Delete and re-record"
        style={({ pressed }) => ({
          width: 48,
          height: 48,
          borderRadius: 24,
          borderWidth: 1,
          borderColor: C.border,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: sending ? 0.45 : pressed ? 0.7 : 1,
        })}
      >
        <Ionicons name="trash-outline" size={21} color={C.down} />
      </Pressable>

      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          height: 56,
          paddingHorizontal: 6,
          borderRadius: 28,
          backgroundColor: C.cardHi,
          borderWidth: 1,
          borderColor: C.mint,
        }}
      >
        <Pressable
          onPress={() => void togglePlay()}
          disabled={sending}
          accessibilityLabel={status.playing ? 'Pause preview' : finished ? 'Replay preview' : 'Play preview'}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: C.mint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={status.playing ? 'pause' : finished ? 'refresh' : 'play'} size={21} color={C.bgDeep} />
        </Pressable>
        <View style={{ flex: 1, gap: 5 }}>
          <View style={{ height: 5, borderRadius: 999, backgroundColor: C.bgDeep, overflow: 'hidden' }}>
            <View
              style={{
                height: '100%',
                width: (Math.round(progress * 100) + '%') as string,
                backgroundColor: C.mint,
              }}
            />
          </View>
          <T size={11} muted>
            {currentSec > 0 || status.playing
              ? formatDurationMs(currentSec * 1000) + ' / ' + formatDurationMs(durationMs)
              : formatDurationMs(durationMs) + ' · Tap to listen'}
          </T>
        </View>
        <View style={{ width: 4 }} />
      </View>

      <Pressable
        onPress={() => {
          player.pause()
          onSend()
        }}
        disabled={sending}
        accessibilityLabel="Send voice memo"
        style={({ pressed }) => ({
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: C.mint,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: sending ? 0.6 : pressed ? 0.8 : 1,
        })}
      >
        {sending ? (
          <ActivityIndicator color={C.bgDeep} />
        ) : (
          <Ionicons name="send" size={23} color={C.bgDeep} style={{ marginLeft: 2 }} />
        )}
      </Pressable>
    </Row>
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
      <Row gap={8} style={{ paddingVertical: 6, justifyContent: 'center' }}>
        <Ionicons name="lock-closed-outline" size={16} color={C.warn} />
        <T size={12} color={C.warn} style={{ flexShrink: 1 }}>
          {gateReason}
        </T>
      </Row>
    )
  }

  const notices = (
    <>
      {permissionDenied ? (
        <Pressable onPress={() => void Linking.openSettings()} style={{ paddingBottom: 6 }}>
          <T size={12} color={C.warn} style={{ textAlign: 'center' }}>
            Microphone access is off. Tap to open Settings.
          </T>
        </Pressable>
      ) : null}
      {recError ? (
        <T size={12} color={C.down} style={{ textAlign: 'center', paddingBottom: 6 }}>
          {recError}
        </T>
      ) : null}
    </>
  )

  if (preview) {
    return (
      <View>
        {notices}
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
      </View>
    )
  }

  if (recState.isRecording) {
    const pct = Math.min(100, Math.round((recState.durationMillis / VOICE_MAX_DURATION_MS) * 100))
    return (
      <View>
        {notices}
        <Row gap={10}>
          <Pressable
            onPress={() => void stopAndPreview(true)}
            accessibilityLabel="Cancel recording"
            style={({ pressed }) => ({
              width: 48,
              height: 48,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: C.border,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Ionicons name="trash-outline" size={21} color={C.down} />
          </Pressable>
          <View
            style={{
              flex: 1,
              height: 56,
              borderRadius: 28,
              backgroundColor: C.cardHi,
              borderWidth: 1,
              borderColor: C.down,
              justifyContent: 'center',
              paddingHorizontal: 16,
              gap: 6,
              overflow: 'hidden',
            }}
          >
            <Row gap={8}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: C.down }} />
              <T bold size={14}>
                {formatDurationMs(recState.durationMillis)}
              </T>
              <T size={12} muted>
                / 0:{VOICE_MAX_DURATION_SEC}
              </T>
            </Row>
            <View style={{ height: 4, borderRadius: 999, backgroundColor: C.bgDeep, overflow: 'hidden' }}>
              <View style={{ height: '100%', width: (pct + '%') as string, backgroundColor: C.down }} />
            </View>
          </View>
          <Pressable
            onPress={() => void stopAndPreview(false)}
            accessibilityLabel="Stop recording and preview"
            style={({ pressed }) => ({
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: C.down,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Ionicons name="stop" size={28} color={C.text} />
          </Pressable>
        </Row>
      </View>
    )
  }

  return (
    <View>
      {notices}
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Pressable
          onPress={() => void startRecording()}
          accessibilityLabel="Record voice memo"
          style={({ pressed }) => ({
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: C.mint,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Ionicons name="mic" size={30} color={C.bgDeep} />
        </Pressable>
        <T size={11} muted>
          Tap to record · up to 30s
        </T>
      </View>
    </View>
  )
}
