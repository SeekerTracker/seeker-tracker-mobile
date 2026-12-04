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
  updatedOn: string | null
  firstSeenAt: string | null
  url: string
}

export interface LaunchesPayload {
  total: number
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
}
