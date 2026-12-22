/**
 * 1:1 Voice-Memo-Only Chat for Seeker Tracker.
 *
 * - Access: Verified Seeker Genesis Token (SGT) or .skr domain holders get unlimited voice memos.
 * - Limits: Max 30 seconds per clip, max 1 MB compressed audio.
 * - Retention: Auto-expires 48 hours after creation; expired memos are excluded from all queries
 *   and purged from both D1 and R2 by the scheduled cron + opportunistic cleanup.
 * - Notifications: Expo Push dispatch on new voice memo + lightweight unread endpoint for
 *   background notification polling. No auto-captions / STT.
 */
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { address as toAddress, createSolanaRpc } from '@solana/kit'

export const VOICE_MAX_DURATION_MS = 30_000
export const VOICE_DURATION_JITTER_MS = 1_000
export const VOICE_MAX_BYTES = 1024 * 1024 // 1 MB
export const VOICE_MIN_BYTES = 64
export const VOICE_RETENTION_MS = 48 * 60 * 60 * 1000 // 48 hours
export const VOICE_RETENTION_HOURS = 48

export const ALLOWED_AUDIO_TYPES = new Map([
  ['audio/mp4', 'm4a'],
  ['audio/m4a', 'm4a'],
  ['audio/x-m4a', 'm4a'],
  ['audio/aac', 'aac'],
  ['audio/webm', 'webm'],
  ['audio/ogg', 'ogg'],
  ['audio/3gpp', '3gp'],
  ['audio/mpeg', 'mp3'],
])

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'
const EXPO_TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[^\]]{8,200}\]$/
const BASE58_ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export function threadKeyFor(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

export function normalizeContentType(raw) {
  const base = String(raw || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  return ALLOWED_AUDIO_TYPES.has(base) ? base : null
}

export function validateDurationMs(raw) {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return null
  if (n > VOICE_MAX_DURATION_MS + VOICE_DURATION_JITTER_MS) return null
  return Math.min(VOICE_MAX_DURATION_MS, Math.round(n))
}

export function decodeBase64Audio(raw) {
  const cleaned = String(raw || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '')
  if (!cleaned) return null
  try {
    const bin = atob(cleaned)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

export function formatShortAddr(addr) {
  if (!addr || addr.length < 10) return addr || ''
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`
}

export function buildPushPayload({ recipientToken, sender, senderName, memoId, durationMs }) {
  const secs = Math.max(1, Math.round(durationMs / 1000))
  const label = senderName || formatShortAddr(sender)
  return {
    to: recipientToken,
    sound: 'default',
    channelId: 'voice-memos',
    title: `New voice memo from ${label} (${secs}s)`,
    body: 'Tap to listen · expires in 48h',
    data: {
      type: 'voice_memo',
      memoId,
      sender,
      senderName: senderName || null,
      durationMs,
      url: `/seekers/messages?peer=${encodeURIComponent(sender)}`,
    },
  }
}

function serializeMemo(row, viewer) {
  return {
    id: row.id,
    threadKey: row.thread_key,
    sender: row.sender,
    recipient: row.recipient,
    senderName: row.sender_name || null,
    recipientName: row.recipient_name || null,
    direction: row.sender === viewer ? 'sent' : 'received',
    contentType: row.content_type,
    byteSize: row.byte_size,
    durationMs: row.duration_ms,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
    listenedAt: row.listened_at ? new Date(row.listened_at).toISOString() : null,
    audioPath: `/v1/voice/memos/${row.id}/audio`,
  }
}

export function createVoice({
  HttpError,
  CORS,
  rpcUrl,
  withSolanaRpc,
  assertAddress,
  isPro,
  seeker,
  fetchImpl = fetch,
}) {
  function requireBindings(env) {
    if (!env.VOICE_DB || !env.VOICE_BUCKET) {
      throw new HttpError(503, 'Voice memo storage is not configured')
    }
  }

  async function authFromRequest(env, request, url) {
    // Allow Bearer header OR ?token= query param (for native audio player range requests).
    const authHeader = request.headers.get('authorization')
    if (authHeader) return seeker.sessionAddress(env, request)
    const qToken = url?.searchParams?.get('token')
    if (qToken) {
      const synthetic = new Request(request.url, { headers: { authorization: `Bearer ${qToken}` } })
      return seeker.sessionAddress(env, synthetic)
    }
    throw new HttpError(401, 'Sign in with Solana first')
  }

  async function primarySkrName(env, ctx, addr) {
    const res = await seeker.idsByOwner(env, ctx, addr).catch(() => null)
    const ids = res?.ids || []
    if (!ids.length) return { primary: null, all: [] }
    const sorted = ids.slice().sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
    return { primary: sorted[0]?.name || null, all: sorted.map((x) => x.name) }
  }

  async function checkEligibility(env, ctx, addr) {
    const [pro, sgts, skr] = await Promise.all([
      isPro ? isPro(env, addr).catch(() => false) : false,
      (withSolanaRpc
        ? withSolanaRpc(env, (rpc) => getSeekerGenesisTokens(rpc, toAddress(addr)))
        : getSeekerGenesisTokens(createSolanaRpc(rpcUrl(env)), toAddress(addr))
      ).catch(() => []),
      primarySkrName(env, ctx, addr),
    ])
    const hasSgt = Array.isArray(sgts) && sgts.length > 0
    const hasSkr = skr.all.length > 0
    const eligible = Boolean(hasSgt || hasSkr || pro)
    return {
      address: addr,
      eligible,
      unlimited: eligible,
      hasSgt,
      sgtCount: Array.isArray(sgts) ? sgts.length : 0,
      hasSkr,
      skrName: skr.primary,
      skrNames: skr.all,
      pro: Boolean(pro),
      maxDurationSec: VOICE_MAX_DURATION_MS / 1000,
      retentionHours: VOICE_RETENTION_HOURS,
      reason: eligible
        ? 'Verified .skr / Seeker Genesis Token holder: unlimited 1:1 voice memos (up to 30s, auto-expire after 48h).'
        : 'Voice memos are limited to verified Seeker Genesis Token or .skr domain holders.',
    }
  }

  async function resolvePeer(env, ctx, raw) {
    const trimmed = String(raw || '').trim()
    if (!trimmed) throw new HttpError(400, 'Recipient (.skr name or Solana address) is required')
    if (/\.skr$/i.test(trimmed) || !BASE58_ADDR_RE.test(trimmed)) {
      const r = await seeker.resolveName(env, trimmed)
      if (!r) throw new HttpError(404, `${trimmed} is not a registered .skr name`)
      return { address: r.owner, name: r.name }
    }
    const address = assertAddress(trimmed)
    const skr = await primarySkrName(env, ctx, address)
    return { address, name: skr.primary }
  }

  async function listThreads(env, addr, now = Date.now()) {
    requireBindings(env)
    const { results } = await env.VOICE_DB.prepare(
      `SELECT * FROM voice_memos
       WHERE (sender = ? OR recipient = ?) AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 500`,
    )
      .bind(addr, addr, now)
      .all()

    const byPeer = new Map()
    for (const row of results || []) {
      const peer = row.sender === addr ? row.recipient : row.sender
      const peerName = row.sender === addr ? row.recipient_name : row.sender_name
      const isUnread = row.recipient === addr && !row.listened_at
      const existing = byPeer.get(peer)
      if (!existing) {
        byPeer.set(peer, {
          peer,
          peerName: peerName || null,
          lastMemo: serializeMemo(row, addr),
          unreadCount: isUnread ? 1 : 0,
          memoCount: 1,
        })
      } else {
        if (!existing.peerName && peerName) existing.peerName = peerName
        if (isUnread) existing.unreadCount += 1
        existing.memoCount += 1
      }
    }

    return {
      address: addr,
      threads: [...byPeer.values()],
      maxDurationSec: VOICE_MAX_DURATION_MS / 1000,
      retentionHours: VOICE_RETENTION_HOURS,
      updatedAt: new Date(now).toISOString(),
    }
  }

  async function getThread(env, ctx, addr, rawPeer, now = Date.now()) {
    requireBindings(env)
    const peer = await resolvePeer(env, ctx, rawPeer)
    const key = threadKeyFor(addr, peer.address)
    const { results } = await env.VOICE_DB.prepare(
      `SELECT * FROM voice_memos
       WHERE thread_key = ? AND expires_at > ?
       ORDER BY created_at ASC
       LIMIT 200`,
    )
      .bind(key, now)
      .all()

    return {
      address: addr,
      peer: peer.address,
      peerName: peer.name,
      memos: (results || []).map((row) => serializeMemo(row, addr)),
      maxDurationSec: VOICE_MAX_DURATION_MS / 1000,
      retentionHours: VOICE_RETENTION_HOURS,
      updatedAt: new Date(now).toISOString(),
    }
  }

  async function listUnread(env, addr, now = Date.now()) {
    requireBindings(env)
    const { results } = await env.VOICE_DB.prepare(
      `SELECT * FROM voice_memos
       WHERE recipient = ? AND listened_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 25`,
    )
      .bind(addr, now)
      .all()
    return {
      address: addr,
      unread: (results || []).map((row) => serializeMemo(row, addr)),
      updatedAt: new Date(now).toISOString(),
    }
  }

  async function notifyRecipient(env, { recipient, sender, senderName, memoId, durationMs }) {
    if (!env.VOICE_DB) return
    const { results } = await env.VOICE_DB.prepare('SELECT expo_push_token FROM push_tokens WHERE wallet = ? LIMIT 10')
      .bind(recipient)
      .all()
    const tokens = (results || []).map((r) => r.expo_push_token).filter((t) => EXPO_TOKEN_RE.test(t))
    if (!tokens.length) return

    const messages = tokens.map((recipientToken) =>
      buildPushPayload({ recipientToken, sender, senderName, memoId, durationMs }),
    )
    const res = await fetchImpl(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'accept-encoding': 'gzip, deflate',
        'content-type': 'application/json',
      },
      body: JSON.stringify(messages),
    }).catch(() => null)
    if (!res || !res.ok) return
    const body = await res.json().catch(() => null)
    const tickets = Array.isArray(body?.data) ? body.data : []
    const dead = []
    tickets.forEach((ticket, i) => {
      if (ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered' && tokens[i]) {
        dead.push(tokens[i])
      }
    })
    for (const token of dead) {
      await env.VOICE_DB.prepare('DELETE FROM push_tokens WHERE wallet = ? AND expo_push_token = ?')
        .bind(recipient, token)
        .run()
        .catch(() => {})
    }
  }

  async function createMemo(env, ctx, request, addr, now = Date.now()) {
    requireBindings(env)
    const eligibility = await checkEligibility(env, ctx, addr)
    if (!eligibility.eligible) throw new HttpError(403, eligibility.reason)

    let toRaw = ''
    let durationRaw = 0
    let contentTypeRaw = ''
    let bytes = null

    const reqType = (request.headers.get('content-type') || '').toLowerCase()
    if (reqType.includes('multipart/form-data')) {
      const form = await request.formData().catch(() => null)
      if (!form) throw new HttpError(400, 'Invalid multipart form data')
      toRaw = String(form.get('to') || '')
      durationRaw = form.get('durationMs')
      const file = form.get('audio')
      if (!file || typeof file === 'string') throw new HttpError(400, 'audio file is required')
      contentTypeRaw = String(form.get('contentType') || file.type || 'audio/mp4')
      bytes = new Uint8Array(await file.arrayBuffer())
    } else {
      const body = await request.json().catch(() => null)
      if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid JSON body')
      toRaw = String(body.to || '')
      durationRaw = body.durationMs
      contentTypeRaw = String(body.contentType || 'audio/mp4')
      bytes = decodeBase64Audio(body.audioBase64)
    }

    const durationMs = validateDurationMs(durationRaw)
    if (!durationMs) {
      throw new HttpError(400, `Voice memo duration must be between 1ms and ${VOICE_MAX_DURATION_MS / 1000}s`)
    }
    const contentType = normalizeContentType(contentTypeRaw)
    if (!contentType) throw new HttpError(400, 'Unsupported audio format')
    if (!bytes || bytes.byteLength < VOICE_MIN_BYTES) throw new HttpError(400, 'Voice memo audio is empty or invalid')
    if (bytes.byteLength > VOICE_MAX_BYTES) {
      throw new HttpError(413, `Voice memo exceeds maximum size (${Math.round(VOICE_MAX_BYTES / 1024)} KB)`)
    }

    const peer = await resolvePeer(env, ctx, toRaw)
    if (peer.address === addr) throw new HttpError(400, 'Cannot send a voice memo to yourself')

    const id = crypto.randomUUID()
    const ext = ALLOWED_AUDIO_TYPES.get(contentType) || 'm4a'
    const threadKey = threadKeyFor(addr, peer.address)
    const r2Key = `voice/${threadKey}/${id}.${ext}`
    const expiresAt = now + VOICE_RETENTION_MS

    await env.VOICE_BUCKET.put(r2Key, bytes, {
      httpMetadata: { contentType },
      customMetadata: {
        sender: addr,
        recipient: peer.address,
        expiresAt: String(expiresAt),
      },
    })

    const row = {
      id,
      thread_key: threadKey,
      sender: addr,
      recipient: peer.address,
      sender_name: eligibility.skrName || null,
      recipient_name: peer.name || null,
      r2_key: r2Key,
      content_type: contentType,
      byte_size: bytes.byteLength,
      duration_ms: durationMs,
      created_at: now,
      expires_at: expiresAt,
      listened_at: null,
    }

    try {
      await env.VOICE_DB.prepare(
        `INSERT INTO voice_memos
          (id, thread_key, sender, recipient, sender_name, recipient_name, r2_key, content_type, byte_size, duration_ms, created_at, expires_at, listened_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
        .bind(
          row.id,
          row.thread_key,
          row.sender,
          row.recipient,
          row.sender_name,
          row.recipient_name,
          row.r2_key,
          row.content_type,
          row.byte_size,
          row.duration_ms,
          row.created_at,
          row.expires_at,
        )
        .run()
    } catch (err) {
      await env.VOICE_BUCKET.delete(r2Key).catch(() => {})
      throw err
    }

    const pushPromise = notifyRecipient(env, {
      recipient: peer.address,
      sender: addr,
      senderName: eligibility.skrName,
      memoId: id,
      durationMs,
    }).catch(() => {})
    if (ctx?.waitUntil) ctx.waitUntil(pushPromise)
    else await pushPromise

    return { memo: serializeMemo(row, addr) }
  }

  async function getAudio(env, addr, memoId, now = Date.now()) {
    requireBindings(env)
    const row = await env.VOICE_DB.prepare('SELECT * FROM voice_memos WHERE id = ?').bind(memoId).first()
    if (!row) throw new HttpError(404, 'Voice memo not found')
    if (row.sender !== addr && row.recipient !== addr) throw new HttpError(403, 'Not authorized to access this memo')
    if (row.expires_at <= now) throw new HttpError(410, 'Voice memo has expired')

    const obj = await env.VOICE_BUCKET.get(row.r2_key)
    if (!obj) throw new HttpError(404, 'Voice memo audio not found')

    const headers = new Headers({
      'content-type': row.content_type || 'audio/mp4',
      'content-length': String(obj.size ?? row.byte_size),
      'accept-ranges': 'bytes',
      'cache-control': 'private, no-store',
      ...CORS,
    })
    return new Response(obj.body, { status: 200, headers })
  }

  async function markListened(env, addr, memoId, now = Date.now()) {
    requireBindings(env)
    const row = await env.VOICE_DB.prepare(
      'SELECT id, recipient, listened_at, expires_at FROM voice_memos WHERE id = ?',
    )
      .bind(memoId)
      .first()
    if (!row) throw new HttpError(404, 'Voice memo not found')
    if (row.expires_at <= now) throw new HttpError(410, 'Voice memo has expired')
    if (row.recipient === addr && !row.listened_at) {
      await env.VOICE_DB.prepare('UPDATE voice_memos SET listened_at = ? WHERE id = ?').bind(now, memoId).run()
      return { ok: true, id: memoId, listenedAt: new Date(now).toISOString() }
    }
    return { ok: true, id: memoId, listenedAt: row.listened_at ? new Date(row.listened_at).toISOString() : null }
  }

  async function registerPushToken(env, request, addr, now = Date.now()) {
    requireBindings(env)
    const body = await request.json().catch(() => ({}))
    const token = String(body?.token || '').trim()
    const platform = body?.platform === 'ios' ? 'ios' : 'android'
    if (!EXPO_TOKEN_RE.test(token)) throw new HttpError(400, 'Invalid Expo push token')
    await env.VOICE_DB.prepare(
      `INSERT INTO push_tokens (wallet, expo_push_token, platform, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(wallet, expo_push_token) DO UPDATE SET platform = excluded.platform, updated_at = excluded.updated_at`,
    )
      .bind(addr, token, platform, now)
      .run()
    return { ok: true }
  }

  async function deletePushToken(env, request, addr) {
    requireBindings(env)
    const body = await request.json().catch(() => ({}))
    const token = String(body?.token || '').trim()
    if (!token) throw new HttpError(400, 'token is required')
    await env.VOICE_DB.prepare('DELETE FROM push_tokens WHERE wallet = ? AND expo_push_token = ?')
      .bind(addr, token)
      .run()
    return { ok: true }
  }

  async function purgeExpired(env, now = Date.now()) {
    if (!env.VOICE_DB || !env.VOICE_BUCKET) return { deleted: 0 }
    let deleted = 0
    for (let batch = 0; batch < 5; batch++) {
      const { results } = await env.VOICE_DB.prepare(
        'SELECT id, r2_key FROM voice_memos WHERE expires_at <= ? LIMIT 100',
      )
        .bind(now)
        .all()
      if (!results || results.length === 0) break
      const keys = results.map((r) => r.r2_key).filter(Boolean)
      const ids = results.map((r) => r.id)
      if (keys.length) await env.VOICE_BUCKET.delete(keys).catch(() => {})
      const placeholders = ids.map(() => '?').join(',')
      await env.VOICE_DB.prepare(`DELETE FROM voice_memos WHERE id IN (${placeholders})`)
        .bind(...ids)
        .run()
      deleted += ids.length
      if (results.length < 100) break
    }
    return { deleted }
  }

  return {
    checkEligibility,
    purgeExpired,
    async route(request, env, ctx, path, url) {
      if (!path.startsWith('/v1/voice/')) return undefined
      const m = (re) => path.match(re)
      let match

      if (request.method === 'GET') {
        if (path === '/v1/voice/eligibility') {
          const addr = await authFromRequest(env, request, url)
          return checkEligibility(env, ctx, addr)
        }
        if (path === '/v1/voice/threads') {
          const addr = await authFromRequest(env, request, url)
          return listThreads(env, addr)
        }
        if (path === '/v1/voice/unread') {
          const addr = await authFromRequest(env, request, url)
          return listUnread(env, addr)
        }
        if ((match = m(/^\/v1\/voice\/threads\/([^/]{1,80})$/))) {
          const addr = await authFromRequest(env, request, url)
          return getThread(env, ctx, addr, decodeURIComponent(match[1]))
        }
        if ((match = m(/^\/v1\/voice\/memos\/([a-zA-Z0-9-]{8,64})\/audio$/))) {
          const addr = await authFromRequest(env, request, url)
          return getAudio(env, addr, match[1])
        }
      }

      if (request.method === 'POST') {
        if (path === '/v1/voice/memos') {
          const addr = await authFromRequest(env, request, url)
          return createMemo(env, ctx, request, addr)
        }
        if ((match = m(/^\/v1\/voice\/memos\/([a-zA-Z0-9-]{8,64})\/listened$/))) {
          const addr = await authFromRequest(env, request, url)
          return markListened(env, addr, match[1])
        }
        if (path === '/v1/voice/push-token') {
          const addr = await authFromRequest(env, request, url)
          return registerPushToken(env, request, addr)
        }
      }

      if (request.method === 'DELETE') {
        if (path === '/v1/voice/push-token') {
          const addr = await authFromRequest(env, request, url)
          return deletePushToken(env, request, addr)
        }
      }

      return undefined
    },
  }
}
