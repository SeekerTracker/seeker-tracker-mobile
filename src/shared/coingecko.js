// Shared CoinGecko response normalizers, used by the Cloudflare Worker (worker/) and by the app's
// keyless fallback. Plain JS so both the Worker bundler and Metro can import it.

export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const ATTRIBUTION = {
  text: 'Data provided by CoinGecko',
  url: 'https://www.coingecko.com/',
  // CoinGecko's attribution guide asks for this wording next to on-chain (GeckoTerminal) data.
  onchainText: 'On-chain data powered by GeckoTerminal',
  onchainUrl: 'https://www.geckoterminal.com/',
}

/** Public (keyless) URL for a CoinGecko v3 path. Onchain paths are served publicly by GeckoTerminal, CoinGecko's onchain API. */
// GeckoTerminal asks API clients to pin a version via the Accept header.
export const GT_ACCEPT = 'application/json;version=20230302'

export function publicCoingeckoUrl(path) {
  if (path.startsWith('/onchain/')) return 'https://api.geckoterminal.com/api/v2' + path.slice('/onchain'.length)
  return 'https://api.coingecko.com/api/v3' + path
}

export const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v))

export function indexIncluded(included = []) {
  const map = new Map()
  for (const item of included) {
    if (item.type === 'token') {
      const a = item.attributes
      map.set(item.id, {
        address: a.address,
        name: a.name,
        symbol: a.symbol,
        image: a.image_url && !String(a.image_url).includes('missing') ? a.image_url : null,
      })
    }
  }
  return map
}

export function normalizePool(pool, tokens) {
  const a = pool.attributes
  const rel = pool.relationships || {}
  const baseId = rel.base_token?.data?.id
  const quoteId = rel.quote_token?.data?.id
  const tx = a.transactions?.h24 || {}
  return {
    address: a.address,
    name: a.name,
    dex: rel.dex?.data?.id || null,
    baseToken: tokens.get(baseId) || { address: baseId?.replace(/^solana_/, ''), symbol: a.name?.split(' / ')[0] },
    quoteToken: tokens.get(quoteId) || { address: quoteId?.replace(/^solana_/, ''), symbol: a.name?.split(' / ')[1] },
    priceUsd: num(a.base_token_price_usd),
    priceInQuote: num(a.base_token_price_quote_token),
    quotePriceUsd: num(a.quote_token_price_usd),
    liquidityUsd: num(a.reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    change1h: num(a.price_change_percentage?.h1),
    change24h: num(a.price_change_percentage?.h24),
    buys24h: tx.buys ?? null,
    sells24h: tx.sells ?? null,
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    createdAt: a.pool_created_at || null,
    url: `https://www.geckoterminal.com/solana/pools/${a.address}`,
  }
}

export function normalizePools(payload) {
  const tokens = indexIncluded(payload?.included)
  return (payload?.data || []).map((p) => normalizePool(p, tokens))
}

export function normalizeOnchainToken(payload) {
  const a = payload.data.attributes
  return {
    address: a.address,
    name: a.name,
    symbol: a.symbol,
    decimals: a.decimals,
    image: a.image_url && !String(a.image_url).includes('missing') ? a.image_url : null,
    coingeckoId: a.coingecko_coin_id || null,
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    liquidityUsd: num(a.total_reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
  }
}

export function normalizeCoinMarket(coin) {
  const md = coin.market_data || {}
  return {
    change24h: num(md.price_change_percentage_24h),
    change7d: num(md.price_change_percentage_7d),
    ath: num(md.ath?.usd),
    rank: coin.market_cap_rank ?? null,
    sparkline7d: (md.sparkline_7d?.price || []).filter((_, i, arr) => i % 4 === 0 || i === arr.length - 1),
    image: coin.image?.large || null,
    coingeckoUrl: `https://www.coingecko.com/en/coins/${coin.id}`,
  }
}

export function normalizeOhlcv(payload, pool, timeframe) {
  const list = payload?.data?.attributes?.ohlcv_list || []
  return {
    pool,
    timeframe,
    candles: list.map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v })).sort((x, y) => x.t - y.t),
  }
}

export const tokenPaths = (mint) => ({
  token: `/onchain/networks/solana/tokens/${mint}`,
  pools: `/onchain/networks/solana/tokens/${mint}/pools?include=base_token,quote_token&page=1`,
})
export const coinPath = (id) =>
  `/coins/${id}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=true`
export const ohlcvPath = (pool, tf) =>
  `/onchain/networks/solana/pools/${pool}/ohlcv/${tf}?aggregate=${tf === 'minute' ? 15 : 1}&limit=96&currency=usd`
/** 7 days of 4h candles for a pool: GeckoTerminal-only replacement for /coins/{id} sparkline and 7d change. */
export const sparklinePath = (pool) =>
  `/onchain/networks/solana/pools/${pool}/ohlcv/hour?aggregate=4&limit=42&currency=usd`
export const poolListPath = (kind) =>
  `/onchain/networks/solana/${kind === 'new' ? 'new_pools' : 'trending_pools'}?include=base_token,quote_token&page=1`
export const searchPath = (q) =>
  `/onchain/search/pools?query=${encodeURIComponent(q)}&network=solana&include=base_token,quote_token&page=1`

/** Market block built only from GeckoTerminal data: 24h change from the top pool, 7d change and sparkline from OHLCV. */
export function marketFromOnchain(pools, ohlcvPayload, coingeckoId) {
  const market = { change24h: pools[0]?.change24h ?? null }
  const list = (ohlcvPayload?.data?.attributes?.ohlcv_list || []).slice().sort((a, b) => a[0] - b[0])
  if (list.length >= 2) {
    const first = list[0][1]
    const last = list[list.length - 1][4]
    if (first > 0) market.change7d = ((last - first) / first) * 100
    market.sparkline7d = list.map((c) => c[4])
  }
  if (coingeckoId) market.coingeckoUrl = `https://www.coingecko.com/en/coins/${coingeckoId}`
  return market
}

/**
 * Builds the full token payload (token + market + pools) from a fetcher.
 * `fetcher(path)` returns parsed JSON for a CoinGecko v3 path (`/onchain/...` or `/coins/...`).
 * With `coins: false` (no API key) only GeckoTerminal onchain paths are used: the market block is derived from
 * the top pool and its OHLCV instead of /coins/{id}.
 */
export async function buildTokenPayload(fetcher, mint, { coins = true, sparkline = true } = {}) {
  const p = tokenPaths(mint)
  const [tokenRes, poolsRes] = await Promise.all([fetcher(p.token), fetcher(p.pools)])
  const token = normalizeOnchainToken(tokenRes)
  let market = null
  if (coins && token.coingeckoId) {
    try {
      market = normalizeCoinMarket(await fetcher(coinPath(token.coingeckoId)))
    } catch {
      market = null
    }
  }
  const pools = normalizePools(poolsRes)
  if (!market) {
    let spark = null
    if (pools[0] && sparkline) {
      try {
        spark = await fetcher(sparklinePath(pools[0].address))
      } catch {
        spark = null
      }
    }
    market = marketFromOnchain(pools, spark, token.coingeckoId)
  }
  return { token, market, pools, updatedAt: new Date().toISOString() }
}

/** CoinGecko onchain multi-token lookup (up to 30 addresses per call on the keyless API). */
export const multiTokensPath = (mints) => `/onchain/networks/solana/tokens/multi/${mints.join(',')}`

export function normalizeMultiTokens(payload) {
  const out = {}
  for (const item of payload?.data || []) {
    const a = item.attributes || {}
    out[a.address] = {
      address: a.address,
      name: a.name,
      symbol: a.symbol,
      decimals: a.decimals ?? null,
      image: a.image_url && !String(a.image_url).includes('missing') ? a.image_url : null,
      priceUsd: num(a.price_usd),
      coingeckoId: a.coingecko_coin_id || null,
    }
  }
  return out
}
