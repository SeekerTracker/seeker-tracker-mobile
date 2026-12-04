# Seeker Tracker — native Android app

**The Seeker dApp Store and its long-tail tokens, in your pocket.** A native Android app (Expo / React Native) for Solana
Seeker owners. It's built on the data behind [seekertracker.com](https://seekertracker.com), with token data from
**CoinGecko's onchain API**.

> Built from 1 Dec 2026 for the Superteam Earn × CoinGecko track
> [“Long Tail: Seeker Mobile Apps with CoinGecko Data”](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data/).
> Scaffolded with `npx solana-mobile@latest create` using the official **expo-kit-wallet** template
> (templates.solanamobile.com).

**Download the APK:** [Releases → latest](https://github.com/SeekerTracker/seeker-tracker-mobile/releases/latest)

| Pulse | Markets (SKR pools) | Wallet: SIWS verified via MWA | Swap via MWA |
| --- | --- | --- | --- |
| ![Pulse](docs/screenshots/pulse.png) | ![Markets](docs/screenshots/markets.png) | ![Wallet](docs/screenshots/wallet.png) | ![Swap](docs/screenshots/swap.png) |

Screenshots are from the release APK on an Android 15 emulator with Solana Mobile's Fake Wallet. Connect, Sign In With
Solana (verified by the Worker), the SOL→SKR Jupiter swap (signed via MWA) and the launch notifications were all tested
end to end.

## What it does

- **Pulse:** live SKR price, 24h and 7d change, 7-day sparkline, market cap, onchain liquidity and volume. It also shows
  the newest Seeker dApp Store launches and the tokens trading against SKR.
- **New dApps:** a feed of every app on the Seeker dApp Store, newest first, from Seeker Tracker's catalog (1,600+
  apps). It has search and category filters. Each app page links to the dApp Store, the app's website and its X
  account. It also runs a **CoinGecko onchain token search** for the app, clearly labelled as unverified search results.
- **Markets:** all **SKR pools**, including long-tail tokens priced in SKR, plus **trending** and **new** Solana pools
  and onchain search. Token pages show OHLCV charts (15m/1h/1d), liquidity, volume, market cap/FDV and pool lists.
- **Alerts:**
  - local notifications for new dApp launches and SKR moves of ±3/5/10/20%
  - per-token **price or liquidity** alerts above or below a value
  - checks run in the background about every 15 minutes (expo-background-task)
- **Home-screen widget:** “SKR Pulse” shows the SKR price and 24h change plus the latest launches
  (react-native-android-widget).
- **Wallet (Mobile Wallet Adapter):**
  - connect your wallet
  - **Sign In With Solana**, verified server-side, plus a **Seeker Genesis Token** check
  - SKR and SOL balances with USD value
  - **one-tap SOL→SKR (or any token) swap**: a Jupiter route, signed and sent by your wallet over MWA
- Runs on **mainnet** by default. Devnet and testnet can be picked in Settings → Cluster. The Wallet tools (sign
  message, sign-in, memo transaction) work on devnet.

## How CoinGecko API is used

All CoinGecko calls go through a small **Cloudflare Worker** (`worker/`) that we control. The API key is a Worker secret
(`COINGECKO_API_KEY`), so **no key ships in the APK or this repo**.

| App feature | CoinGecko endpoint |
| --- | --- |
| SKR / token header (price, FDV, market cap, liquidity, volume) | `GET /onchain/networks/solana/tokens/{address}` |
| Pools for a token, the SKR pair list | `GET /onchain/networks/solana/tokens/{address}/pools?include=base_token,quote_token` |
| 24h/7d change, 7-day sparkline, rank | `GET /coins/{id}?sparkline=true` (id from `coingecko_coin_id`) |
| Price charts | `GET /onchain/networks/solana/pools/{pool}/ohlcv/{minute|hour|day}` |
| Trending / new pools | `GET /onchain/networks/solana/trending_pools`, `/new_pools` |
| Token search (Markets, dApp pages) | `GET /onchain/search/pools?network=solana` |
| Alerts and widget | the same token endpoints, polled in the background |

The Worker normalises the responses (`src/shared/coingecko.js`, shared with the app) and caches them at the edge for
60–300 seconds. With an Analyst/Pro key it calls `pro-api.coingecko.com`. With no key configured it uses CoinGecko's
keyless public API. Because shared Cloudflare IPs get rate-limited on that public API, the Worker can then tell the app
to call the same **public, keyless** endpoint directly. No key is involved either way.

Every screen that shows CoinGecko data carries **“Data provided by CoinGecko”**, linked to coingecko.com, following the
attribution guide.

## How Solana Mobile is used

- **Template:** `npx solana-mobile@latest create seeker-tracker-mobile -t expo-kit-wallet` (Expo, React Native,
  Solana Kit, `@wallet-ui/react-native-kit`).
- **Mobile Wallet Adapter:**
  - `connect`
  - `signIn` (SIWS, domain `seekertracker.com`), verified with Ed25519 by the Worker's `POST /v1/auth/verify`
  - `signAndSendTransaction` for Jupiter swap transactions
  - `signMessage` and memo transactions in Wallet tools
- **Seeker Genesis Token:** checked with `@solana-mobile/skr-genesis-token` (server-side after SIWS, so it can't be
  spoofed by the client). Holders get a “Verified Seeker” badge and perks.
- **SKR:** SKR balance, price, pools, alerts, the widget and swaps into SKR.
- **dApp Store:** deep links to `solanadappstore://details?id=…` for every launch. The app has a unique package id
  (`com.seekertracker.mobile`), adaptive icons and a release build, ready for `npx solana-mobile release`.

## Architecture

```
Android app (Expo / RN, native)  ──►  Cloudflare Worker  seeker-tracker-mobile-api
   MWA wallet ◄── sign/send            ├─ CoinGecko (pro-api / public)   [COINGECKO_API_KEY secret]
                                       ├─ seekertracker.com dApp catalog
                                       ├─ Jupiter quote / swap tx
                                       ├─ Solana JSON-RPC (allow-listed)  [SOLANA_RPC_URL secret]
                                       └─ SIWS verify + Seeker Genesis Token check
```

Worker: `https://seeker-tracker-mobile-api.gm-4e8.workers.dev`. `GET /v1/health` lists the endpoints.

## Setup

Requirements: Node 20+, JDK 17, Android SDK (or EAS).

```bash
git clone https://github.com/SeekerTracker/seeker-tracker-mobile && cd seeker-tracker-mobile
npm install
cp .env.example .env               # optional: point EXPO_PUBLIC_API_URL at your own Worker
npx expo prebuild -p android
npm run android                    # dev build on a device/emulator
cd android && ./gradlew assembleRelease   # APK: android/app/build/outputs/apk/release/
```

Worker:

```bash
cd worker && npm install
npx wrangler secret put COINGECKO_API_KEY   # optional (Analyst/Pro key; set COINGECKO_API_PLAN=demo for Demo)
npx wrangler secret put SOLANA_RPC_URL      # optional mainnet RPC with token indexes
npx wrangler deploy
```

**Testing with Fake Wallet:** install the Solana Mobile
[fakewallet](https://github.com/solana-mobile/mobile-wallet-adapter/tree/main/android/fakewallet) APK on the same
emulator or device, open Seeker Tracker → Wallet → Connect, then try **Sign in with Solana & verify Seeker**, or Settings →
Wallet tools on devnet.

## License

MIT
