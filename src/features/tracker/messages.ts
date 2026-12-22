import { getAddMemoInstruction } from '@solana-program/memo'
import {
  AccountRole,
  address as toAddress,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64Decoder,
  getU32Encoder,
  getU64Encoder,
  type Instruction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import type { SolanaClusterId } from '@wallet-ui/react-native-kit'

import { createSignInPayload } from '@/features/wallet/util/create-sign-in-payload'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import type { AppSignInResult } from '@/features/wallet/data-access/app-wallet'

import { getSession, setSession, type WorkerSession } from './alerts-store'
import { api } from './api'
import { API_URL } from './config'

export const MAX_MESSAGE_CHARS = 280
const SYSTEM_PROGRAM = toAddress('11111111111111111111111111111111')

/** System Program transfer. A 0-lamport transfer puts the recipient in the transaction's accounts,
 * so the message shows up in the recipient wallet's history without moving funds. */
function transferIx(from: string, to: string, lamports: bigint): Instruction {
  const data = new Uint8Array(12)
  data.set(getU32Encoder().encode(2), 0)
  data.set(getU64Encoder().encode(lamports), 4)
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: toAddress(from), role: AccountRole.WRITABLE_SIGNER },
      { address: toAddress(to), role: AccountRole.WRITABLE },
    ],
    data,
  }
}

export async function buildTransaction(from: string, instructions: Instruction[]) {
  const res = await fetch(`${API_URL}/v1/rpc`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getLatestBlockhash',
      params: [{ commitment: 'confirmed' }],
    }),
  })
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    throw new Error(`Solana RPC returned an unexpected response (${res.status})`)
  }
  if (!res.ok || data?.error || !data?.result?.value) {
    throw new Error(data?.error?.message || 'Could not fetch a recent blockhash from Solana RPC')
  }
  const { blockhash, lastValidBlockHeight } = data.result.value
  const slot = BigInt(data.result.context.slot)
  const signer = createNoopSigner(toAddress(from))
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash({ blockhash, lastValidBlockHeight: BigInt(lastValidBlockHeight) }, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  )
  return { tx: compileTransaction(message), minContextSlot: slot }
}

export async function buildMemoTransaction(from: string, to: string, memo: string) {
  return buildTransaction(from, [transferIx(from, to, 0n), getAddMemoInstruction({ memo })])
}

/** Sign In With Solana through the connected wallet, verified by the Worker, which returns a session. */
export async function signInAndVerify(opts: {
  address: string
  cluster: SolanaClusterId
  statement: string
  signIn: (payload: ReturnType<typeof createSignInPayload>) => Promise<AppSignInResult>
}) {
  const payload = createSignInPayload({
    account: { address: toAddress(opts.address) } as never,
    cluster: opts.cluster,
    session: createSignInSession(),
    statement: opts.statement,
  })
  const result = await opts.signIn(payload)
  if (result.address !== opts.address) throw new Error('Signed-in account does not match the connected account.')
  const b64 = getBase64Decoder()
  const verify = await api.verify({
    address: opts.address,
    signedMessage: b64.decode(result.signedMessage),
    signature: b64.decode(result.signature),
  })
  if (verify.verified && verify.session) {
    const s: WorkerSession = {
      address: opts.address,
      token: verify.session,
      sgt: verify.seekerGenesisToken,
      issuedAt: new Date().toISOString(),
    }
    setSession(s)
  }
  return verify
}

export { getSession }
