import { File } from 'expo-file-system'
import { AudioQuality, IOSOutputFormat, type RecordingOptions } from 'expo-audio'

export const VOICE_MAX_DURATION_SEC = 30
export const VOICE_MAX_DURATION_MS = VOICE_MAX_DURATION_SEC * 1000

/**
 * Compressed mono AAC/M4A voice preset (~48 kbps).
 * A full 30-second voice memo is ~180 KB, crisp for speech and well within the 1 MB server cap.
 */
export const VOICE_RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 24000,
  numberOfChannels: 1,
  bitRate: 48000,
  android: {
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 48000,
  },
}

export function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return mins + ':' + (secs < 10 ? '0' : '') + secs
}

export function formatDurationShort(ms: number): string {
  const secs = Math.max(1, Math.round(ms / 1000))
  return secs + 's'
}

export function formatExpiryCountdown(expiresAtIso: string, nowMs = Date.now()): string {
  const leftMs = Date.parse(expiresAtIso) - nowMs
  if (!Number.isFinite(leftMs) || leftMs <= 0) return 'Expired'
  const totalMins = Math.floor(leftMs / 60_000)
  if (totalMins < 1) return '<1m left'
  if (totalMins < 60) return totalMins + 'm left'
  const hours = Math.floor(totalMins / 60)
  const mins = totalMins % 60
  if (hours < 6 && mins > 0) return hours + 'h ' + mins + 'm left'
  return hours + 'h left'
}

export async function readAudioAsBase64(uri: string): Promise<string> {
  const file = new File(uri)
  return file.base64()
}

export function deleteLocalAudio(uri: string | null | undefined): void {
  if (!uri) return
  try {
    const file = new File(uri)
    if (file.exists) file.delete()
  } catch {
    // ignore cleanup failures
  }
}
