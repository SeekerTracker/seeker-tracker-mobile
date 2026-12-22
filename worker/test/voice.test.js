import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  VOICE_MAX_BYTES,
  VOICE_MAX_DURATION_MS,
  VOICE_RETENTION_MS,
  buildPushPayload,
  createVoice,
  decodeBase64Audio,
  normalizeContentType,
  threadKeyFor,
  validateDurationMs,
} from '../src/voice.js'

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const ALICE = '891jQv1f37LKKs4fjxE2N6Di2qWmXesN9gGvzv7WjdfV'
const BOB = '9NfRYn3wv9G2WzcCd7zFrw18iKEVq3QxKGRXjm8mffac'
const CAROL = 'So11111111111111111111111111111111111111112'

function makeFakeEnv() {
  const memos = new Map()
  const tokens = new Map()
  const r2 = new Map()

  const db = {
    prepare(sql) {
      return {
        args: [],
        bind(...args) {
          this.args = args
          return this
        },
        async all() {
          if (sql.includes('FROM voice_memos') && sql.includes('sender = ? OR recipient = ?')) {
            const [a, b, now] = this.args
            const rows = [...memos.values()]
              .filter((r) => (r.sender === a || r.recipient === b) && r.expires_at > now)
              .sort((x, y) => y.created_at - x.created_at)
            return { results: rows }
          }
          if (sql.includes('FROM voice_memos') && sql.includes('thread_key = ?')) {
            const [key, now] = this.args
            const rows = [...memos.values()]
              .filter((r) => r.thread_key === key && r.expires_at > now)
              .sort((x, y) => x.created_at - y.created_at)
            return { results: rows }
          }
          if (sql.includes('FROM voice_memos') && sql.includes('listened_at IS NULL')) {
            const [recipient, now] = this.args
            const rows = [...memos.values()]
              .filter((r) => r.recipient === recipient && !r.listened_at && r.expires_at > now)
              .sort((x, y) => y.created_at - x.created_at)
            return { results: rows }
          }
          if (sql.includes('SELECT id, r2_key FROM voice_memos WHERE expires_at <=')) {
            const [now] = this.args
            const rows = [...memos.values()]
              .filter((r) => r.expires_at <= now)
              .map((r) => ({ id: r.id, r2_key: r.r2_key }))
            return { results: rows }
          }
          if (sql.includes('FROM push_tokens WHERE wallet = ?')) {
            const [wallet] = this.args
            const rows = [...tokens.values()]
              .filter((t) => t.wallet === wallet)
              .map((t) => ({ expo_push_token: t.expo_push_token }))
            return { results: rows }
          }
          return { results: [] }
        },
        async first() {
          if (sql.includes('FROM voice_memos WHERE id = ?')) {
            return memos.get(this.args[0]) || null
          }
          return null
        },
        async run() {
          if (sql.startsWith('INSERT INTO voice_memos')) {
            const [
              id,
              thread_key,
              sender,
              recipient,
              sender_name,
              recipient_name,
              r2_key,
              content_type,
              byte_size,
              duration_ms,
              created_at,
              expires_at,
            ] = this.args
            memos.set(id, {
              id,
              thread_key,
              sender,
              recipient,
              sender_name,
              recipient_name,
              r2_key,
              content_type,
              byte_size,
              duration_ms,
              created_at,
              expires_at,
              listened_at: null,
            })
          } else if (sql.startsWith('UPDATE voice_memos SET listened_at = ?')) {
            const [ts, id] = this.args
            const row = memos.get(id)
            if (row) row.listened_at = ts
          } else if (sql.startsWith('DELETE FROM voice_memos WHERE id IN')) {
            for (const id of this.args) memos.delete(id)
          } else if (sql.startsWith('INSERT INTO push_tokens')) {
            const [wallet, expo_push_token, platform, updated_at] = this.args
            tokens.set(wallet + ':' + expo_push_token, { wallet, expo_push_token, platform, updated_at })
          } else if (sql.startsWith('DELETE FROM push_tokens')) {
            const [wallet, expo_push_token] = this.args
            tokens.delete(wallet + ':' + expo_push_token)
          }
          return { success: true }
        },
      }
    },
  }

  const bucket = {
    async put(key, bytes, meta) {
      r2.set(key, { bytes: new Uint8Array(bytes), meta })
    },
    async get(key) {
      const hit = r2.get(key)
      if (!hit) return null
      return { body: hit.bytes, size: hit.bytes.byteLength }
    },
    async delete(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) r2.delete(k)
    },
  }

  return { env: { VOICE_DB: db, VOICE_BUCKET: bucket }, memos, tokens, r2 }
}

test('pure helpers enforce 30s limit, audio types, thread key symmetry, and push payload', () => {
  assert.equal(threadKeyFor(ALICE, BOB), threadKeyFor(BOB, ALICE))
  assert.equal(validateDurationMs(0), null)
  assert.equal(validateDurationMs(-5), null)
  assert.equal(validateDurationMs(14_500), 14_500)
  assert.equal(validateDurationMs(30_400), VOICE_MAX_DURATION_MS)
  assert.equal(validateDurationMs(32_000), null)
  assert.equal(normalizeContentType('audio/mp4; codecs=mp4a.40.2'), 'audio/mp4')
  assert.equal(normalizeContentType('audio/m4a'), 'audio/m4a')
  assert.equal(normalizeContentType('text/plain'), null)
  assert.equal(decodeBase64Audio('not!!valid!!base64'), null)

  const push = buildPushPayload({
    recipientToken: 'ExponentPushToken[abc123456789]',
    sender: ALICE,
    senderName: 'sal.skr',
    memoId: 'memo-1',
    durationMs: 14_200,
  })
  assert.equal(push.title, 'New voice memo from sal.skr (14s)')
  assert.equal(push.data.url, '/seekers/messages?peer=' + encodeURIComponent(ALICE))
})

test('end-to-end voice memo send, push dispatch, audio auth, listened, and 48h expiry purge', async () => {
  const { env, memos, r2 } = makeFakeEnv()
  const pushCalls = []
  const voice = createVoice({
    HttpError,
    CORS: {},
    rpcUrl: () => 'http://invalid',
    withSolanaRpc: async () => [],
    assertAddress: (a) => a,
    isPro: async () => false,
    seeker: {
      async sessionAddress(_env, req) {
        const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
        if (!tok) throw new HttpError(401, 'Unauthorized')
        return tok
      },
      async resolveName(_env, raw) {
        if (raw === 'bob.skr') return { name: 'bob.skr', owner: BOB }
        return null
      },
      async idsByOwner(_env, _ctx, addr) {
        if (addr === ALICE) return { owner: ALICE, ids: [{ name: 'sal.skr', rank: 1 }] }
        if (addr === BOB) return { owner: BOB, ids: [{ name: 'bob.skr', rank: 2 }] }
        return { owner: addr, ids: [] }
      },
    },
    fetchImpl: async (url, init) => {
      pushCalls.push({ url, body: JSON.parse(init.body) })
      return new Response(JSON.stringify({ data: [{ status: 'ok' }] }), { status: 200 })
    },
  })

  // Bob registers Expo push token
  const regReq = new Request('https://api.test/v1/voice/push-token', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + BOB, 'content-type': 'application/json' },
    body: JSON.stringify({ token: 'ExponentPushToken[bobDeviceToken123]', platform: 'android' }),
  })
  const regRes = await voice.route(regReq, env, {}, '/v1/voice/push-token', new URL(regReq.url))
  assert.equal(regRes.ok, true)

  // Carol (no .skr, no SGT) is blocked from sending
  const sampleAudio = btoa('A'.repeat(200))
  const carolReq = new Request('https://api.test/v1/voice/memos', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + CAROL, 'content-type': 'application/json' },
    body: JSON.stringify({ to: 'bob.skr', durationMs: 5000, contentType: 'audio/mp4', audioBase64: sampleAudio }),
  })
  await assert.rejects(() => voice.route(carolReq, env, {}, '/v1/voice/memos', new URL(carolReq.url)), { status: 403 })

  // Alice (sal.skr) sends a 14s voice memo to bob.skr
  const sendReq = new Request('https://api.test/v1/voice/memos', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + ALICE, 'content-type': 'application/json' },
    body: JSON.stringify({ to: 'bob.skr', durationMs: 14_000, contentType: 'audio/mp4', audioBase64: sampleAudio }),
  })
  const created = await voice.route(sendReq, env, {}, '/v1/voice/memos', new URL(sendReq.url))
  assert.equal(created.memo.sender, ALICE)
  assert.equal(created.memo.recipient, BOB)
  assert.equal(created.memo.durationMs, 14_000)
  assert.equal(r2.size, 1)
  assert.equal(pushCalls.length, 1)
  assert.equal(pushCalls[0].body[0].title, 'New voice memo from sal.skr (14s)')

  // Carol cannot download Alice<->Bob audio
  const audioPath = '/v1/voice/memos/' + created.memo.id + '/audio'
  const carolAudio = new Request('https://api.test' + audioPath, {
    headers: { authorization: 'Bearer ' + CAROL },
  })
  await assert.rejects(() => voice.route(carolAudio, env, {}, audioPath, new URL(carolAudio.url)), { status: 403 })

  // Bob can stream audio via query token or Bearer header
  const bobAudio = new Request('https://api.test' + audioPath + '?token=' + BOB)
  const audioRes = await voice.route(bobAudio, env, {}, audioPath, new URL(bobAudio.url))
  assert.equal(audioRes.status, 200)
  assert.equal(audioRes.headers.get('content-type'), 'audio/mp4')

  // Bob sees 1 unread thread, marks listened
  const threadsReq = new Request('https://api.test/v1/voice/threads', {
    headers: { authorization: 'Bearer ' + BOB },
  })
  const threads = await voice.route(threadsReq, env, {}, '/v1/voice/threads', new URL(threadsReq.url))
  assert.equal(threads.threads.length, 1)
  assert.equal(threads.threads[0].unreadCount, 1)

  const listenPath = '/v1/voice/memos/' + created.memo.id + '/listened'
  const listenReq = new Request('https://api.test' + listenPath, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + BOB },
  })
  const listened = await voice.route(listenReq, env, {}, listenPath, new URL(listenReq.url))
  assert.ok(listened.listenedAt)

  // Fast-forward past 48h -> purge removes D1 row and R2 object
  const future = Date.now() + VOICE_RETENTION_MS + 1000
  const purged = await voice.purgeExpired(env, future)
  assert.equal(purged.deleted, 1)
  assert.equal(memos.size, 0)
  assert.equal(r2.size, 0)
  assert.ok(VOICE_MAX_BYTES === 1024 * 1024)
})
