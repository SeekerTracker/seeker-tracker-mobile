// Public URL of the Seeker Tracker Mobile API (Cloudflare Worker in ./worker). It holds the CoinGecko key;
// the app never sees it. Override at build time with EXPO_PUBLIC_API_URL.
export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://seeker-tracker-mobile-api.gm-4e8.workers.dev'
).replace(/\/$/, '')
export const SEEKER_TRACKER_URL = 'https://seekertracker.com'
export const COINGECKO_URL = 'https://www.coingecko.com/'
export const GECKOTERMINAL_URL = 'https://www.geckoterminal.com/'
export const SKR_DECIMALS = 6
