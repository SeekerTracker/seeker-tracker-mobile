// One wallet surface for the app: Seeker Connect first (straight to the Seeker's own wallet), with
// the template's Mobile Wallet Adapter connection as the fallback for other Android phones and
// emulators (e.g. Solana Mobile's Fake Wallet).
import {
  SeekerConnect,
  type StoredAuthorization,
  type WalletAvailability,
} from '@solana-mobile/seeker-connect-react-native'
import { address as toAddress, getBase58Decoder, getTransactionEncoder, type Transaction } from '@solana/kit'
import { type Account, type SignInPayload, useMobileWallet } from '@wallet-ui/react-native-kit'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'

export const APP_IDENTITY = { name: 'Seeker Tracker', uri: 'https://seekertracker.com', icon: 'favicon.ico' }

export type WalletMode = 'seeker' | 'mwa'

export interface AppSignInResult {
  address: string
  signedMessage: Uint8Array
  signature: Uint8Array
}

interface AppWallet {
  account: Account | null
  address: string | null
  mode: WalletMode | null
  /** 'certified' on a Seeker; null until checked or when the native module is missing. */
  seekerAvailability: WalletAvailability | null
  connectSeeker: () => Promise<string>
  connectMwa: () => Promise<string>
  /** Connects with the preferred method when not connected yet. */
  ensureConnected: () => Promise<string>
  disconnect: () => Promise<void>
  signIn: (payload: SignInPayload) => Promise<AppSignInResult>
  /** Signs and submits a compiled transaction; resolves the base58 signature. */
  signAndSend: (tx: Transaction, minContextSlot: bigint) => Promise<string>
}

const Ctx = createContext<AppWallet | null>(null)

let configured: Promise<boolean> | null = null
function configureSeekerConnect() {
  if (!configured) {
    configured = SeekerConnect.configure({ identity: APP_IDENTITY, chain: 'solana:mainnet' })
      .then(() => true)
      .catch(() => false)
  }
  return configured
}

function seekerAccount(auth: StoredAuthorization): Account {
  const a = auth.accounts[0]
  return {
    address: toAddress(a.address),
    label: a.label ?? 'Seeker wallet',
    publicKey: a.publicKey,
  } as unknown as Account
}

export function AppWalletProvider({ children }: { children: ReactNode }) {
  const mwa = useMobileWallet()
  const [seekerAuth, setSeekerAuth] = useState<StoredAuthorization | null>(null)
  const [seekerAvailability, setAvailability] = useState<WalletAvailability | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      if (!(await configureSeekerConnect())) return
      const [availability, restored] = await Promise.all([
        SeekerConnect.walletAvailability().catch(() => null),
        SeekerConnect.restore().catch(() => null),
      ])
      if (!alive) return
      setAvailability(availability)
      if (restored?.accounts?.length) setSeekerAuth(restored)
    })()
    return () => {
      alive = false
    }
  }, [])

  const mode: WalletMode | null = seekerAuth ? 'seeker' : mwa.account ? 'mwa' : null
  const account = seekerAuth ? seekerAccount(seekerAuth) : (mwa.account ?? null)
  const address = account ? account.address.toString() : null

  const connectSeeker = useCallback(async () => {
    if (!(await configureSeekerConnect())) throw new Error('Seeker Connect is not available in this build')
    const auth = await SeekerConnect.connect()
    setSeekerAuth(auth)
    return auth.accounts[0].address
  }, [])

  const connectMwa = useCallback(async () => {
    const a = await mwa.connect()
    return a.address.toString()
  }, [mwa])

  const ensureConnected = useCallback(async () => {
    if (address) return address
    return seekerAvailability === 'certified' ? connectSeeker() : connectMwa()
  }, [address, seekerAvailability, connectSeeker, connectMwa])

  const disconnect = useCallback(async () => {
    if (seekerAuth) {
      await SeekerConnect.disconnect().catch(() => undefined)
      setSeekerAuth(null)
    }
    if (mwa.account) await mwa.disconnect()
  }, [seekerAuth, mwa])

  const signIn = useCallback(
    async (payload: SignInPayload): Promise<AppSignInResult> => {
      if (seekerAuth || (!mwa.account && seekerAvailability === 'certified')) {
        const { uri: _uri, ...rest } = payload as SignInPayload & { uri?: string }
        // Seeker Connect fills in the identity URI itself; domain stays seekertracker.com.
        const res = await SeekerConnect.signIn({
          ...rest,
          resources: rest.resources ? [...rest.resources] : undefined,
          uri: APP_IDENTITY.uri,
        })
        const restored = await SeekerConnect.restore().catch(() => null)
        if (restored) setSeekerAuth(restored)
        return { address: res.address, signedMessage: res.signedMessage, signature: res.signature }
      }
      const res = await mwa.signIn(payload)
      return {
        address: res.account.address.toString(),
        signedMessage: new Uint8Array(res.signedMessage),
        signature: new Uint8Array(res.signature),
      }
    },
    [seekerAuth, mwa, seekerAvailability],
  )

  const signAndSend = useCallback(
    async (tx: Transaction, minContextSlot: bigint) => {
      if (seekerAuth) {
        const bytes = new Uint8Array(getTransactionEncoder().encode(tx))
        const [sig] = await SeekerConnect.signAndSendTransactions([bytes], { minContextSlot: Number(minContextSlot) })
        return getBase58Decoder().decode(sig)
      }
      if (!mwa.account) await mwa.connect()
      const sig = await mwa.signAndSendTransaction(tx, minContextSlot)
      return getBase58Decoder().decode(sig)
    },
    [seekerAuth, mwa],
  )

  const value = useMemo<AppWallet>(
    () => ({
      account,
      address,
      mode,
      seekerAvailability,
      connectSeeker,
      connectMwa,
      ensureConnected,
      disconnect,
      signIn,
      signAndSend,
    }),
    [
      account,
      address,
      mode,
      seekerAvailability,
      connectSeeker,
      connectMwa,
      ensureConnected,
      disconnect,
      signIn,
      signAndSend,
    ],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAppWallet() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAppWallet must be used inside AppWalletProvider')
  return v
}
