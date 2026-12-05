# Judge test checklist

Works on any Android 7+ phone or emulator. A Solana Seeker is needed for Seeker Connect and Genesis Token features;
on an emulator, use Solana Mobile's Fake Wallet (Mobile Wallet Adapter) instead.

**Install**

- [ ] Download `seeker-tracker-v*.apk` from https://github.com/SeekerTracker/seeker-tracker-mobile/releases/latest and install it.
      If v1.0.0 is installed, uninstall it first.
- [ ] Optional: check the signature with `apksigner verify --print-certs`. The SHA-256 should be
      `11:68:0E:1E:10:EF:4B:97:C6:D2:5C:6B:FD:81:FF:A6:9C:01:68:9D:98:DE:7E:C8:9C:3C:1F:D3:09:30:3F:9F`, matching
      https://seekertracker.com/.well-known/assetlinks.json.

**CoinGecko data (no wallet needed)**

- [ ] Pulse shows the SKR price, chart, market cap, liquidity, volume and "Data provided by CoinGecko" and "On-chain data powered by GeckoTerminal".
- [ ] Pulse shows SKR pools; Details opens the SKR token page; the 15m / 1h / 1d chart switches.
- [ ] A token page shows candles; 15m, 1h and 1d switch.
- [ ] API health and cache freshness: https://seeker-tracker-mobile-api.gm-4e8.workers.dev/v1/health
      (`coingeckoSource` is `public` and `upstream` is `geckoterminal-public` until a key is set; some items may show `stale` or
      load direct from the phone when the keyless quota is exhausted).
- [ ] Seekers tab: totals card (IDs registered/listed, active Seekers with as-of date, SKR stakers) and a result count when filtering
      the directory. New DApps: catalog total, New Today chip right after All (count, this phone's calendar day, `firstSeenAt`), Top Picks first among category chips, per-category counts, developer filter, "Showing N of M" when searching or filtering.

**Seeker data (no wallet needed)**

- [ ] Seekers: the network card, SKR staking (total staked, stakers, APY) and the directory load.
- [ ] Look up a name such as `itkris` (opens the ID page); a name that doesn't exist shows "not found".
- [ ] "Share Seeker ID card" opens the Android share sheet with an image.

**Alerts and widget**

- [ ] On any token page, set Alert me → Price → Above → a value below the current price, then Save (allow notifications).
- [ ] Alerts → Check now: a notification appears. Remove the alert afterwards.
- [ ] Add the "SKR Pulse" widget from the launcher's widget picker; it shows the SKR price and new DApps.

**Wallet (Seeker or Fake Wallet)**

- [ ] Wallet → Connect with Seeker (or "Use another wallet (Mobile Wallet Adapter)") and approve.
- [ ] The Seeker profile shows SKR/SOL balances; on a Seeker with a Genesis Token, the ✓ badge.
- [ ] Sign in with Solana: shows "Signed in with Solana · session active".
- [ ] Portfolio lists tokens priced by CoinGecko; My SKR stake appears if the wallet stakes SKR.
- [ ] Seekers → Messages shows the free quota (3/day per Genesis Token) and the inbox with .skr names.
      Sending is a real mainnet transaction (about 0.00005 SOL fee), so only send if you want to.

**Seeker Tracker Pro (optional, costs 1,000 SKR)**

- [ ] Wallet → Seeker Tracker Pro shows price (1,000 SKR), the pinned destination (sal.skr, 891jQv…WdfV), benefits and Restore. On the sal.skr owner wallet it shows “✓ Active (owner)” and does not offer payment.
- [ ] Without Pro, any list's Export button shows a lock and "Unlock Pro, 1,000 SKR" and opens the Pro screen.
- [ ] Tap "Unlock Pro, 1,000 SKR" → Confirm shows destination, amount and memo; your wallet asks for approval. Only approve if
      you want to pay 1,000 SKR. After the payment finalizes the Worker verifies it and Pro turns on.
- [ ] With Pro: Messages show "unlimited"; every Export button opens your mail app with a CSV attached.
- [ ] Restore purchase on a wallet that already paid re-enables Pro.
- [ ] Worker: `GET /v1/pro/config`, `GET /v1/pro/<wallet>`.

**Not covered by our own testing**

- A real Jupiter swap from "Buy SKR" (quote and transaction building only).
- The widget's automatic 30-minute refresh over a long period.
