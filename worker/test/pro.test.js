import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  evaluateProTransaction,
  PRO_MEMO_PREFIX,
  proConfig,
  ownerWallets,
  isOwnerWallet,
  isProSignature,
} from '../src/pro.js'

const DEST = '891jQv1f37LKKs4fjxE2N6Di2qWmXesN9gGvzv7WjdfV'
const PAYER = 'FeePayer1111111111111111111111111111111111'
const MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const cfg = proConfig({ PRO_DESTINATION: DEST })

const bal = (owner, amount, mint = MINT) => ({ owner, mint, uiTokenAmount: { amount: String(amount), decimals: 6 } })
function tx({ pre, post, memo = `${PRO_MEMO_PREFIX}${PAYER}`, err = null, signer = PAYER } = {}) {
  return {
    meta: { err, preTokenBalances: pre, postTokenBalances: post },
    transaction: {
      signatures: ['sig1'],
      message: {
        accountKeys: [{ pubkey: signer, signer: true }],
        instructions: memo === null ? [] : [{ program: 'spl-memo', parsed: memo }],
      },
    },
  }
}
const good = () =>
  tx({
    pre: [bal(PAYER, 5_000_000_000), bal(DEST, 1_000_000)],
    post: [bal(PAYER, 4_000_000_000), bal(DEST, 1_001_000_000)],
  })

test('accepts exactly 1,000 SKR to the pinned destination with the memo', () => {
  const r = evaluateProTransaction(good(), cfg)
  assert.equal(r.ok, true)
  assert.equal(r.payer, PAYER)
  assert.equal(r.amount, '1000000000')
})

test('accepts more than the price', () => {
  const t = tx({
    pre: [bal(PAYER, 9_000_000_000), bal(DEST, 0)],
    post: [bal(PAYER, 7_000_000_000), bal(DEST, 2_000_000_000)],
  })
  assert.equal(evaluateProTransaction(t, cfg).ok, true)
})

test('rejects 999.999999 SKR', () => {
  const t = tx({
    pre: [bal(PAYER, 5_000_000_000), bal(DEST, 0)],
    post: [bal(PAYER, 4_000_000_001), bal(DEST, 999_999_999)],
  })
  assert.equal(evaluateProTransaction(t, cfg).ok, false)
})

test('rejects a payment to a different wallet (e.g. a re-pointed .skr)', () => {
  const t = tx({
    pre: [bal(PAYER, 5_000_000_000), bal('Other111', 0)],
    post: [bal(PAYER, 4_000_000_000), bal('Other111', 1_000_000_000)],
  })
  assert.equal(evaluateProTransaction(t, cfg).ok, false)
})

test('rejects a different mint', () => {
  const m = 'OtherMint1111111111111111111111111111111111'
  const t = tx({
    pre: [bal(PAYER, 5_000_000_000, m), bal(DEST, 0, m)],
    post: [bal(PAYER, 4_000_000_000, m), bal(DEST, 1_000_000_000, m)],
  })
  assert.equal(evaluateProTransaction(t, cfg).ok, false)
})

test('rejects a failed transaction', () => {
  const t = good()
  t.meta.err = { InstructionError: [0, 'Custom'] }
  assert.equal(evaluateProTransaction(t, cfg).ok, false)
})

test('rejects missing or wrong-payer memo', () => {
  const none = good()
  none.transaction.message.instructions = []
  assert.equal(evaluateProTransaction(none, cfg).ok, false)
  const wrong = good()
  wrong.transaction.message.instructions = [{ program: 'spl-memo', parsed: `${PRO_MEMO_PREFIX}SomeoneElse` }]
  assert.equal(evaluateProTransaction(wrong, cfg).ok, false)
})

test('rejects when funds did not come from the signer (someone else paid)', () => {
  const t = tx({
    pre: [bal('Third111', 5_000_000_000), bal(DEST, 0)],
    post: [bal('Third111', 4_000_000_000), bal(DEST, 1_000_000_000)],
  })
  assert.equal(evaluateProTransaction(t, cfg).ok, false)
})

test('rejects a missing transaction', () => {
  assert.equal(evaluateProTransaction(null, cfg).ok, false)
})

test('the pinned destination and OWNER_PRO_WALLETS are always-Pro owners', () => {
  const env = { PRO_DESTINATION: DEST, OWNER_PRO_WALLETS: `${DEST}, ExtraOwner11111111111111111111111111111` }
  assert.equal(isOwnerWallet(env, DEST), true)
  assert.equal(isOwnerWallet(env, 'ExtraOwner11111111111111111111111111111'), true)
  assert.equal(isOwnerWallet(env, PAYER), false)
  assert.ok(ownerWallets({ PRO_DESTINATION: DEST }).has(DEST))
  assert.equal(isOwnerWallet({ OWNER_PRO_WALLETS: PAYER }, PAYER), true)
  assert.equal(isOwnerWallet({}, PAYER), false)
})

test('isProSignature accepts 86-88 char base58 and rejects empty, short, long, or invalid', () => {
  const mid = '1'.repeat(87)
  assert.equal(isProSignature(mid), true)
  assert.equal(isProSignature('1'.repeat(86)), true)
  assert.equal(isProSignature('1'.repeat(88)), true)
  assert.equal(isProSignature(''), false)
  assert.equal(isProSignature('   '), false)
  assert.equal(isProSignature('1'.repeat(64)), false)
  assert.equal(isProSignature('1'.repeat(100)), false)
  assert.equal(isProSignature('0'.repeat(87)), false)
  assert.equal(isProSignature('O'.repeat(87)), false)
  assert.equal(isProSignature('l'.repeat(87)), false)
})
