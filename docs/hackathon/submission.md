# Submission draft: Seeker Tracker (native Android)

**Track:** Superteam Earn × CoinGecko, "Long Tail: Seeker Mobile Apps with CoinGecko Data"
**Repo:** https://github.com/SeekerTracker/seeker-tracker-mobile (Apache-2.0)
**APK:** https://github.com/SeekerTracker/seeker-tracker-mobile/releases/latest (package `com.seekertracker.mobile`)
**Website:** https://seekertracker.com (existed before the hackathon; the app and its API are new)

## Problem

Seeker owners have no single mobile place to follow their own ecosystem: what launched on the DApp Store today,
how SKR and the long tail of Seeker-adjacent tokens are trading, who owns which .skr ID, how SKR staking is doing, and
what their own Seeker wallet holds. That information is spread across explorers, DEX screeners and the DApp Store.

## User

Solana Seeker owners, especially Seeker Genesis Token holders who stake SKR, try new DApp Store apps and trade
small-cap Solana tokens from their phone.

## What it does

- **Pulse:** SKR price, chart, market cap, liquidity, 24h volume and 7d change, plus a feed of new DApp Store launches.
- **New DApps:** the DApp Store catalog tracked by seekertracker.com, newest first, with a New Today chip (right after All, count included; uses `firstSeenAt` and the phone's calendar day), categories (Top Picks first), a developer filter, and app details.
- Token pages (from Pulse, the portfolio, or an alert) show a close-price chart (15m/1h/1d) for the top pool,
  liquidity, volume, market cap and FDV.
- **Alerts:** token price or liquidity alerts, SKR ±3/5/10/20% move alerts and new-launch alerts, as notifications from a
  background task (about every 15 minutes) or on demand.
- **Home-screen widget:** "SKR Pulse" shows the SKR price, 24h change and the newest DApps.
- **Wallet:** Seeker Connect, with Mobile Wallet Adapter as a fallback. Sign In With Solana is verified server-side
  along with a Seeker Genesis Token check. Also: a portfolio priced with CoinGecko, your SKR stake read onchain
  (staked, deposited, rewards, unstaking) and a shareable Seeker ID card.
- **Seekers:** .skr lookup and a directory of 120k+ IDs, network activity from the seekertracker.com scanner, and SKR
  staking stats read onchain (total staked, stakers, trailing APY, guardian pools).
- **Onchain messages:** a 0-SOL transfer plus a memo tagged `[seekertracker]`, sent to a .skr name. Each Genesis
  Token gets 3 free messages per UTC day; after that the app and its API require 100,000 $TRACKER. There's an inbox
  with .skr names resolved.
- **Seeker Tracker Pro:** a one-time 1,000 SKR payment (SPL transfer to the pinned sal.skr owner wallet, with a
  `seekertracker-pro:<wallet>` memo) unlocks unlimited messages (replacing the 3-a-day and 100,000 $TRACKER gates) and CSV
  export to email for every list. The Worker verifies the finalized transaction onchain (payer, amount, destination,
  memo, one redemption per signature) and stores Pro per wallet; Restore rescans wallet history. The destination is
  pinned in config, not re-resolved. The pinned destination wallet is always Pro (`OWNER_PRO_WALLETS`, `reason: "owner"`), with no payment and no KV record; the app blocks paying to your own wallet. Verifier tested with unit tests and real mainnet transfers; a real 1,000 SKR
  payment is not yet tested.
- **Buy SKR:** Jupiter quote and swap signed in the connected wallet. Not yet tested with a real mainnet swap.

## How CoinGecko is used

All market data comes from CoinGecko's onchain (GeckoTerminal) API for the `solana` network. With a key the Worker also
uses `/coins/{id}`; keyless, 7-day change and the sparkline are derived from pool OHLCV:

- `/onchain/networks/solana/tokens/{mint}` and `/tokens/{mint}/pools`: token pages and SKR.
- `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}`: charts.
- `/onchain/search/pools`: unverified token matches on a DApp detail page.
- `/onchain/networks/solana/tokens/multi/{mints}`: portfolio pricing (up to 30 mints per call).

A Cloudflare Worker calls CoinGecko, so no API key ships in the APK. It keeps a KV cache with a last-good fallback.
Setting `COINGECKO_API_KEY` (pro or demo) switches the Worker to the keyed API with no other change. Until a key is
set, the Worker uses only the GeckoTerminal public API, which CoinGecko documents as a small shared per-IP quota
(~5 calls/min); Cloudflare's shared egress IPs often hit it, so the Worker retries, caches longer, and refreshes a
rotating subset of items on its 5-minute cron (each roughly every 15-20 minutes). Where upstream still refuses, the
Worker serves its last good copy and the app calls the same public endpoint directly from the phone. Screens show
"Data provided by CoinGecko" and "On-chain data powered by GeckoTerminal". Not affiliated with or endorsed by CoinGecko.

## How Solana Mobile is used

- **Seeker Connect** (`@solana-mobile/seeker-connect-react-native`) is the primary connect, sign-in and transaction
  flow, with **Mobile Wallet Adapter** as the fallback.
- **Seeker Genesis Token** (`@solana-mobile/skr-genesis-token`): verification after Sign In With Solana and the
  per-token message quota.
- **.skr domains** (`@solana-mobile/skr-domain`): name resolution for lookups, messages and the ID card.
- **SKR staking program:** stake accounts and the staking config are read onchain.
- **Android App Links:** `seekertracker.com/.well-known/assetlinks.json` matches the release signing certificate,
  ready for the Solana DApp Store.

## Built since 1 Dec 2026

The repository's first commit is dated 5 Dec 2026. Everything in the app and its Worker API was built during the
hackathon: releases v1.0.0 → v1.3.1, all tested on a physical Seeker. The seekertracker.com website and its data
(DApp catalog, .skr index, activity scanner) existed before and are used as data sources.

## Links

- Demo video: _(add link)_
- Latest APK: https://github.com/SeekerTracker/seeker-tracker-mobile/releases/latest
- Judge checklist: docs/hackathon/judge-checklist.md
