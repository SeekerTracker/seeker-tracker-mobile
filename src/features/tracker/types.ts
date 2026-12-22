export interface TokenRef {
  address: string
  name?: string
  symbol?: string
  image?: string | null
}

export interface Pool {
  address: string
  name: string
  dex: string | null
  baseToken: TokenRef
  quoteToken: TokenRef
  priceUsd: number | null
  priceInQuote: number | null
  quotePriceUsd: number | null
  liquidityUsd: number | null
  volume24hUsd: number | null
  change1h: number | null
  change24h: number | null
  buys24h: number | null
  sells24h: number | null
  fdvUsd: number | null
  marketCapUsd: number | null
  createdAt: string | null
  url: string
}

export interface OnchainToken {
  address: string
  name: string
  symbol: string
  decimals: number
  image: string | null
  coingeckoId: string | null
  priceUsd: number | null
  fdvUsd: number | null
  marketCapUsd: number | null
  liquidityUsd: number | null
  volume24hUsd: number | null
}

export interface Market {
  change24h: number | null
  change7d?: number | null
  ath?: number | null
  rank?: number | null
  sparkline7d?: number[]
  image?: string | null
  coingeckoUrl?: string
}

export interface TokenPayload {
  token: OnchainToken
  market: Market | null
  pools: Pool[]
  updatedAt: string
  /** Set by the Worker when it serves its last good copy because CoinGecko failed. */
  stale?: boolean
  cachedAt?: string
  /** Set by the app: 'worker' (fresh), 'direct' (keyless CoinGecko from the phone) or 'stale'. */
  source?: 'worker' | 'direct' | 'stale'
}

export interface Candle {
  t: number
  o: number
  h: number
  l: number
  c: number
  v: number
}

export interface LaunchApp {
  package: string
  name: string
  subtitle: string
  description: string
  icon: string | null
  category: string | null
  publisher: string | null
  website: string | null
  twitter: string | null
  rating: number | null
  reviews: number
  version: string | null
  /** APK download size in bytes; null/undefined when unknown. */
  apkSize?: number | null
  updatedOn: string | null
  firstSeenAt: string | null
  url: string
}

export interface PublisherCount {
  name: string
  count: number
}

export interface LaunchesPayload {
  total: number
  /** Apps matching the current search/category/publisher (before the page limit). */
  matched?: number
  categoryCounts?: Record<string, number>
  /** Developers (`publisher` from the catalog), sorted by app count descending. */
  publishers?: PublisherCount[]
  lastSyncAt: string | null
  categories: string[]
  apps: LaunchApp[]
}

export interface WalletPayload {
  address: string
  sol: number
  skr: number
  skrUsd: number | null
  skrPriceUsd: number | null
  seekerGenesisToken: boolean | null
  sgtMints: string[]
  cluster: string
}

export interface VerifyPayload {
  verified: boolean
  errors: string[]
  address: string
  seekerGenesisToken: boolean | null
  sgtMints: string[]
  skr: number | null
  session?: string | null
}

export interface SeekerIdRow {
  name: string
  owner: string
  rank: number | null
  createdAt: string | null
}

export interface SeekerDirectory {
  page: number
  pageSize: number
  total: number | null
  totalPages: number | null
  totalIds: number | null
  ids: SeekerIdRow[]
}

export interface UserStake {
  address: string
  staked: number
  deposited: number
  rewards: number
  unstaking: number
  positions: { account: string; guardianPool: string; staked: number; unstaking: number; unstakeAt: number | null }[]
}

export interface SeekerIdProfile {
  name: string
  owner: string
  rank: number | null
  createdAt: string | null
  wallet: WalletPayload | null
  stake: UserStake | null
}

export interface StakeOverview {
  totalStaked: number
  stakers: number | null
  sharePrice: number
  minStake: number
  cooldownHours: number
  apy: number | null
  apyMethod: string
  guardians: { pool: string; guardian: string; staked: number; commissionPct: number; active: boolean }[]
  updatedAt: string
}

export interface NetworkStats {
  dailyActive: number | null
  weeklyActive: number | null
  monthlyActive: number | null
  activeAsOf: string | null
  activeHistory: { date: string; das: number; was: number; mas: number }[]
  activeDefinition: string
  totalIds: number | null
  newIdsToday: number | null
  newIdsThisWeek: number | null
  newIdsHistory: { label: string; count: number }[]
  source: string
}

export interface Balances {
  address: string
  sol: number
  tokens: { mint: string; amount: number; decimals: number }[]
}

export interface PricedToken {
  address: string
  name: string
  symbol: string
  decimals: number | null
  image: string | null
  priceUsd: number | null
  coingeckoId: string | null
}

export interface MessageQuota {
  day: string
  resetsAt: string
  seekerGenesisTokens: { mint: string; used: number; left: number }[]
  freePerSgtPerDay: number
  freeLeft: number
  tracker: { mint: string; balance: number; required: number; eligible: boolean }
  canSend: boolean
  pro?: boolean
  rule: string
}

export interface MessageClaim {
  allowed: boolean
  via: 'free' | 'tracker' | 'pro'
  freeLeft: number
  recipient: string
  recipientName: string | null
  memoTag: string
}

export interface InboxMessage {
  signature: string
  from: string | null
  to: string | null
  direction: 'sent' | 'received'
  fromName?: string | null
  toName?: string | null
  text: string
  blockTime: string | null
}

export interface ProConfig {
  price: number
  priceBaseUnits: string
  mint: string
  decimals: number
  destination: string | null
  destinationName: string
  reference: string | null
  memoPrefix: string
  pinned: boolean
  note: string
}

export interface ProStatus {
  address: string
  pro: boolean
  /** 'owner' for wallets in OWNER_PRO_WALLETS / the pinned destination; 'payment' after a verified unlock. */
  reason?: 'owner' | 'payment' | string
  since?: string
  signature?: string
  amountSkr?: number
  restored?: boolean
  scanned?: number
  candidates?: number
}

export interface VoiceEligibility {
  address: string
  eligible: boolean
  unlimited: boolean
  hasSgt: boolean
  sgtCount: number
  hasSkr: boolean
  skrName: string | null
  skrNames: string[]
  pro: boolean
  maxDurationSec: number
  retentionHours: number
  reason: string
}

export interface VoiceMemo {
  id: string
  threadKey: string
  sender: string
  recipient: string
  senderName: string | null
  recipientName: string | null
  direction: 'sent' | 'received'
  contentType: string
  byteSize: number
  durationMs: number
  createdAt: string
  expiresAt: string
  listenedAt: string | null
  audioPath: string
}

export interface VoiceThreadSummary {
  peer: string
  peerName: string | null
  lastMemo: VoiceMemo
  unreadCount: number
  memoCount: number
}

export interface VoiceThreadsPayload {
  address: string
  threads: VoiceThreadSummary[]
  maxDurationSec: number
  retentionHours: number
  updatedAt: string
}

export interface VoiceThreadPayload {
  address: string
  peer: string
  peerName: string | null
  memos: VoiceMemo[]
  maxDurationSec: number
  retentionHours: number
  updatedAt: string
}

export interface VoiceUnreadPayload {
  address: string
  unread: VoiceMemo[]
  updatedAt: string
}
