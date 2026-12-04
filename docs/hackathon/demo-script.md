# Seeker Tracker: 3-minute demo script

Record on a Solana Seeker running the latest release APK
(https://github.com/SeekerTracker/seeker-tracker-mobile/releases/latest), with a wallet holding a Seeker Genesis Token
and a little SOL. Screen-record on the phone (or scrcpy), voice-over live or added afterwards.

Before recording:
- Install the APK. If v1.0.0 is installed, uninstall it first because it was signed with a different key.
- Allow notifications for Seeker Tracker.
- Place the "SKR Pulse" widget on the home screen (long-press home → Widgets → Seeker Tracker).
- Open Markets once so CoinGecko data is warm.
- Don't send a real message or swap on camera unless you intend to; both are real mainnet transactions.

| # | Time | Shot (what is on screen) | Voice-over |
|---|------|--------------------------|------------|
| 1 | 0:00–0:12 | Home screen with the SKR Pulse widget, then tap the app icon | "Seeker Tracker is a native Android app for Seeker owners: the dApp Store, Seeker IDs and long-tail Solana tokens, powered by CoinGecko's onchain data." |
| 2 | 0:12–0:35 | **Pulse** tab: SKR price card, chart, market cap, liquidity, 24h volume, 7d change, "Data provided by CoinGecko"; scroll to "Fresh on the dApp Store" | "SKR price, liquidity and volume come from CoinGecko. Below it is a live feed of new Seeker dApp Store launches from seekertracker.com." |
| 3 | 0:35–1:00 | **Markets**: SKR pools list, then the Trending on Solana and New pools chips, search a token, open a token page, switch the 15m/1h/1d chart | "Markets is the long tail: every pool trading SKR, Solana trending and new pools, and search. Each token page has CoinGecko OHLCV candles for the top pool." |
| 4 | 1:00–1:20 | On the token page under "Alert me", set Price · Above · a value, then Save alert. Go to **Alerts**, tap Check now and pull down the notification shade | "Alerts: price or liquidity alerts on any token, SKR move alerts and new-launch alerts. They run in the background about every 15 minutes, or on demand." |
| 5 | 1:20–1:45 | **Wallet** tab: tap **Connect with Seeker**; the Seed Vault sheet appears; approve | "Wallet connection uses Seeker Connect, with Mobile Wallet Adapter as a fallback for other wallets." |
| 6 | 1:45–2:05 | Seeker profile with the ✓ Seeker Genesis Token badge, SKR and SOL balances, then tap Sign in with Solana; Portfolio priced by CoinGecko; My SKR stake; my Seeker ID card → Share | "Sign In With Solana is verified by our API, which checks the Genesis Token. The portfolio is priced with CoinGecko's multi-token endpoint. My SKR stake is read onchain from the staking program." |
| 7 | 2:05–2:30 | **Seekers** tab: network card, SKR staking (total staked, stakers, trailing APY), look up a .skr name, open its ID page, the directory | "The Seekers tab: network activity, SKR staking stats read onchain, and a lookup and directory for over 120,000 .skr IDs." |
| 8 | 2:30–2:50 | Seekers → **Messages**: quota line "N free left today (3/day per Genesis Token)" and the $TRACKER line; inbox showing .skr names; type a recipient and text, then **stop before tapping Sign & send** (or show an already-sent message on Solscan) | "Onchain messages: a memo transaction to any .skr name. Genesis Token holders get three free messages a day per token; after that the app requires 100,000 $TRACKER." |
| 9 | 2:50–3:00 | Back to the home-screen widget, then the README / GitHub release | "Open source, with no CoinGecko key shipped in the app: a Cloudflare Worker holds the key and caches the data. Thanks!" |

Accuracy notes for the voice-over:
- Network activity comes from the seekertracker.com scanner. It was frozen from 19 Sep to 5 Dec 2026 and is now
  catching up; the card shows its "Active as of" date.
- The message gate (free quota and the $TRACKER requirement) is enforced by the app and its API. The memo program
  itself is permissionless.
- Swap (Buy SKR) uses Jupiter routing and has not been tested with a real mainnet swap.
