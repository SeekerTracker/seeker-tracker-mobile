# Seeker Tracker: native Android app

**The Seeker DApp Store, Seeker IDs and long-tail Solana tokens, in your pocket.** Seeker Tracker is a native Android
app (Expo / React Native, package `com.seekertracker.mobile`) for Solana Seeker owners. It uses the data behind
[seekertracker.com](https://seekertracker.com) and token data from **CoinGecko's onchain API (GeckoTerminal)**.

**Download the APK:** [latest release (v1.3.1)](https://github.com/SeekerTracker/seeker-tracker-mobile/releases/latest).
Upgrading from v1.0.0? Uninstall it first, because v1.0.0 was signed with a different key.

**Hackathon pack:** [demo script and shot list](docs/hackathon/demo-script.md) ·
[submission text](docs/hackathon/submission.md) · [judge test checklist](docs/hackathon/judge-checklist.md)

### On a Solana Seeker (v1.1.x, 5 Dec 2026)

| Seekers                                         | Staking & directory                                                     | Seeker ID + card                                    | Seeker Connect                                                |
| ----------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------- |
| ![Seekers](docs/screenshots/device/seekers.png) | ![Staking and directory](docs/screenshots/device/staking-directory.png) | ![Seeker ID](docs/screenshots/device/seeker-id.png) | ![Seeker Connect](docs/screenshots/device/seeker-connect.png) |

| Alerts                                        | Alert notifications                                        | Home-screen widget                                      |
| --------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------- |
| ![Alerts](docs/screenshots/device/alerts.png) | ![Notifications](docs/screenshots/device/notification.png) | ![SKR Pulse widget](docs/screenshots/device/widget.png) |

### Emulator (v1.0.0, Android 15, Fake Wallet)

| Pulse                                | Wallet                                 | Swap                               |
| ------------------------------------ | -------------------------------------- | ---------------------------------- |
| ![Pulse](docs/screenshots/pulse.png) | ![Wallet](docs/screenshots/wallet.png) | ![Swap](docs/screenshots/swap.png) |

## Built during the hackathon (from 1 Dec 2026)

This app was built for the Superteam Earn × CoinGecko track
[“Long Tail: Seeker Mobile Apps with CoinGecko Data”](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data/).
The repository's first commit is dated 5 Dec 2026. It was scaffolded with `npx solana-mobile@latest create` from the
official **expo-kit-wallet** template. seekertracker.com (the website) existed before the hackathon. This app, its
Cloudflare Worker API, and everything listed below were built during it.

## What it does

Five tabs:

- **Pulse:** SKR price, 24h and 7d change, 7-day sparkline, market cap, liquidity and volume (CoinGecko), the newest
  Seeker DApp Store launches, and up to three SKR pools.
- **New DApps:** the Seeker DApp Store catalog (via seekertracker.com), newest first, with search (including developer
  names), category chips (a New Today chip right after All, then Top Picks first), a developer filter, and a detail page per app. New Today uses `firstSeenAt` (when seekertracker.com first listed the app) and this phone's calendar day. CoinGecko pools that match
  the app's name are shown as unverified matches.
- Token pages (opened from Pulse, the portfolio, or an alert — there is no Markets tab) show price, a close-price chart
  (15m, 1h or 1d), liquidity, volume, market cap, FDV, pools, and local price or liquidity alerts.
- **Seekers:**
  - **Seeker ID lookup:** type a `.skr` name to see its owner (resolved onchain), rank, SOL and SKR balances, SKR
    staked and Genesis Token status.
  - **Directory:** browse all Seeker IDs (newest, oldest or A–Z), with paging and filtering.
  - **Seeker network:** daily, weekly and monthly active Seekers from the Seeker Tracker activity scanner, always shown
    with its "as of" date, plus total IDs and new IDs per day.
  - **SKR staking:** total SKR staked and the guardian list (read onchain from the SKR staking program), the staker
    count, and an estimated APY. The APY is past share-price growth, annualised, not a promise.
  - **Messages:** see below.
- **Wallet:** "Connect with Seeker" (Seeker Connect), with Mobile Wallet Adapter as the fallback. Once connected it
  shows:
  - the Seeker profile card, with Sign In With Solana verified by the Worker
  - a **portfolio** of every token in the wallet, priced with CoinGecko onchain data
  - **my SKR stake** (staked, rewards earned, deposited, unstaking)
  - a **shareable Seeker ID card** (PNG through the Android share sheet)
  - links to Messages and Activity
- **Alerts:** toggles for new-launch and SKR-move notifications, per-token alerts, a "Check now" button, the cluster
  picker and the wallet tools from the template.

Also included:

- **Onchain messages to a `.skr`.** A message is a memo transaction from your wallet to the `.skr` owner's wallet: a
  0-SOL transfer, so it shows in their history, plus the memo text. You only pay the network fee. The inbox lists
  Seeker Tracker messages from the wallet's recent history.
  - **Gate (enforced by the Worker for messages sent through this app):** you must be signed in with Solana. You get
    3 free messages per Seeker Genesis Token per UTC day. After that the sender must hold at least 100,000
    $TRACKER (mint `ehipS3kn9GUSnEMgtB9RxCNBVfH5gTNRVxNtqFTBAGS`).
  - Memos are public, and any other wallet can send a memo directly. The gate only applies inside Seeker Tracker.
- **Seeker Tracker Pro (one-time 1,000 SKR).** Wallet → Seeker Tracker Pro. Pay 1,000 SKR once (an SPL `transferChecked`
  of the SKR mint) to the wallet that owned `sal.skr` when Pro was built (`891jQv1f37LKKs4fjxE2N6Di2qWmXesN9gGvzv7WjdfV`,
  resolved once through `/v1/id/sal` and **pinned in the Worker config**, never re-resolved at payment time, so a domain
  transfer can't redirect funds). The phone builds the transfer, shows the destination, amount and memo, and your wallet
  (Seeker Connect / MWA) signs it. The memo is `seekertracker-pro:<your wallet>`. The app will not offer a payment if
  the connected wallet is the destination (you cannot pay Pro to your own wallet). The pinned destination wallet itself
  is always Pro (`OWNER_PRO_WALLETS` in Worker config, returned as `reason: "owner"`); this is not a KV record and does
  not require a payment.
  - **Verification:** `POST /v1/pro/verify {signature}` accepts a payment only if the transaction is _finalized_,
    succeeded, was signed by the paying wallet, moved >= 1,000 SKR from that wallet to the pinned destination (read from
    the transaction's token balances), and has the memo. Each signature redeems once; Pro status is stored per wallet in
    Workers KV (`GET /v1/pro/:address`, or `reason: "owner"` for the destination wallet). A malformed or wrong-length signature on `/v1/pro/verify` returns HTTP 400. **Restore** (`POST /v1/pro/restore {address}`) rescans the wallet's history for a
    qualifying payment, so a reinstall doesn't lose Pro.
  - **Pro unlocks:** unlimited messages (the Worker skips the 3-a-day Genesis limit and the 100,000 $TRACKER gate for Pro
    wallets) and **Export to email**: every list (messages, portfolio, Seeker IDs and search results, DApps including
    developer-filtered results, SKR staking guardians and your stake/rewards) is written to a local CSV and opened in the
    phone's mail app with the file attached and a prefilled subject (no server-side email). Non-Pro users see a lock with
    "Unlock Pro, 1,000 SKR".
  - **Tested:** verifier logic is unit-tested (`node --test worker/test/pro.test.js`) and was run against real mainnet
    SKR transfers to the pinned wallet. On v1.3.0 the connected wallet was the destination itself (1.72 SKR, not enough
    to pay, and a self-payment is rejected). v1.3.1 grants that wallet Pro automatically as owner. A real 1,000 SKR
    payment from a different wallet has not been made (needs the owner's approval on the phone). Export opened Gmail's
    compose intent with a content attachment; the Seeker has no mail account, so the CSV in a compose window was not
    confirmed.
- **Jupiter swap:** SOL to any token, signed via Seeker Connect or MWA.
- **Local notifications** for new DApp launches and alerts, plus a **background check** every 15 minutes (Android
  WorkManager via `expo-background-task`).
- **SKR Pulse home-screen widget:** SKR price and the latest launches.

## How CoinGecko API is used

All token data comes from CoinGecko's onchain API (GeckoTerminal). Onchain endpoints use network `solana`. Without an API key only the GeckoTerminal public API (`api.geckoterminal.com/api/v2`) is used; the `/coins/{id}` endpoint is used only when a key is set.

| Feature            | CoinGecko endpoint                                                                                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SKR / token header | `/onchain/networks/solana/tokens/{mint}` and the pool list (24h change). 7-day change and sparkline come from the top pool's 4-hour OHLCV (`/ohlcv/hour?aggregate=4&limit=42`); with a key, `/coins/{id}` is used instead |
| Token pools        | `/onchain/networks/solana/tokens/{mint}/pools`                                                                                                                                                                            |
| Price chart        | `/onchain/networks/solana/pools/{pool}/ohlcv/{minute\|hour\|day}`                                                                                                                                                         |
| Pool search        | `/onchain/search/pools?network=solana` (unverified matches on a DApp's detail page)                                                                                                                                       |
| Portfolio pricing  | `/onchain/networks/solana/tokens/multi/{mints}` (30 per call)                                                                                                                                                             |
| Widget             | the token payload above (Worker), falling back to `/onchain/networks/solana/tokens/{SKR}/pools` from the phone                                                                                                            |

- **Normal path:** the app calls the Seeker Tracker Mobile API (a Cloudflare Worker in `worker/`), which caches
  responses in Workers KV and serves the last good value marked `stale` if the upstream errors.
  - **With `COINGECKO_API_KEY`** (Analyst/Pro, or Demo with `COINGECKO_API_PLAN=demo`) the Worker uses the keyed API and
    takes over automatically; the cron refreshes everything every 5 minutes.
  - **Without a key** the Worker uses only the GeckoTerminal public API. CoinGecko documents that keyless pool as
    roughly 5 calls/min per shared IP and not suited to scheduled polling, and Cloudflare Workers share egress IPs, so
    some upstream calls get HTTP 429 whatever headers are sent (tested). The Worker therefore retries 429s, caches for
    longer, rotates its `*/5` cron through three steps per tick (SKR, its sparkline, charts, trending, new pools, a demo search; the DApp
    catalog every tick), so each item is refreshed roughly every 15-20 minutes when upstream allows. Items that have never been cached,
    or arbitrary searches and portfolio price lookups, can answer 429 `fallback: "direct-public"` until upstream
    cooperates. `/v1/health` shows `upstream`, cache ages and the last cron result.
- **Fresh data first:** if the Worker's copy is more than 10 minutes old, the app fetches the same public GeckoTerminal
  endpoint from the phone (its own IP, so a separate quota). Alerts never fire on cached prices, and SKR move alerts
  re-baseline when the data source changes. No API key is ever shipped in the APK.
- Attribution: "Data provided by CoinGecko" and "On-chain data powered by GeckoTerminal", linked to coingecko.com and
  geckoterminal.com, appear wherever this data is shown, including the widget. This project is not affiliated with or
  endorsed by CoinGecko.

## How Solana Mobile is used

- **Template:** scaffolded from the Solana Mobile `expo-kit-wallet` template.
- **Seeker Connect** (`@solana-mobile/seeker-connect-react-native`): the primary "Connect with Seeker" button,
  identity `https://seekertracker.com`. It goes straight to the Seeker's own wallet. Sign-in, message sending and swaps
  use it when connected this way.
- **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`): the fallback connection for other Android phones and
  emulators (e.g. Fake Wallet), and the wallet tools.
- **Sign In With Solana:** the Worker verifies the Ed25519 signature (domain `seekertracker.com`) and then issues a
  24-hour session that is used for messaging.
- **Seeker Genesis Token** (`@solana-mobile/skr-genesis-token`): checked server-side for the Genesis badge and for the
  daily free-message allowance.
- **.skr domains** (`@solana-mobile/skr-domain`): forward resolution onchain, for lookups and message recipients.
- **SKR:** price and pools, swaps into SKR, and staking data read from the SKR staking program
  (`SKRskrmtL83pcL4YqLWt6iPefDqwXQWHSw9S9vz94BZ`).
- **DApp Store readiness:** release builds are signed with an upload key (kept outside the repo), and
  `https://seekertracker.com/.well-known/assetlinks.json` declares the app's certificate.

## Architecture

```
Android app (Expo)  ──►  Seeker Tracker Mobile API (Cloudflare Worker, worker/)
   │                       ├─ CoinGecko (key held here, KV cache + last-good fallback)
   │                       ├─ seekertracker.com public API (DApp catalog, Seeker IDs, activity, stakers)
   │                       ├─ Solana RPC (balances, Genesis Token, .skr, SKR staking, memos)
   │                       ├─ Jupiter (swap quotes / transactions)
   │                       └─ Workers KV (cache, daily free-message counters)
   └─ keyless CoinGecko public onchain API (only when the Worker reports a rate limit)
```

The Worker lists its endpoints at `/v1/health`.

## Setup

Requirements: Node 20+, JDK 17, Android SDK (compileSdk 36), or EAS.

```bash
git clone https://github.com/SeekerTracker/seeker-tracker-mobile && cd seeker-tracker-mobile
npm install
cp .env.example .env               # optional: point EXPO_PUBLIC_API_URL at your own Worker
npx expo prebuild -p android
npm run android                    # dev build on a device/emulator
cd android && ./gradlew assembleRelease   # APK: android/app/build/outputs/apk/release/
```

**Release signing:** set `SEEKER_TRACKER_UPLOAD_STORE_FILE`, `SEEKER_TRACKER_UPLOAD_STORE_PASSWORD`,
`SEEKER_TRACKER_UPLOAD_KEY_ALIAS` and `SEEKER_TRACKER_UPLOAD_KEY_PASSWORD` in `~/.gradle/gradle.properties` (or as
`ORG_GRADLE_PROJECT_*` env vars). `plugins/with-release-signing.js` wires them in at prebuild. Without them, release
builds use the debug key.

**Worker:**

```bash
cd worker && npm install
npx wrangler kv namespace create CACHE      # put the id in wrangler.toml
npx wrangler secret put SESSION_SECRET      # random string; signs sign-in sessions (required for messages)
npx wrangler secret put COINGECKO_API_KEY   # optional (Analyst/Pro; set COINGECKO_API_PLAN=demo for Demo)
npx wrangler secret put SOLANA_RPC_URL      # mainnet RPC that allows getProgramAccounts (staking, .skr)
npx wrangler deploy
```

See `.env.example` and `worker/.dev.vars.example`. Neither contains real keys.

**Testing without a Seeker:** install Solana Mobile's
[fakewallet](https://github.com/solana-mobile/mobile-wallet-adapter/tree/main/android/fakewallet) on the same
emulator, then use **Use another wallet (Mobile Wallet Adapter)** on the Wallet tab. Seeker Connect only completes on a
certified device such as the Seeker.

## License

Apache-2.0. See [LICENSE](LICENSE).
