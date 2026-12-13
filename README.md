# Intercept — Seeker Long-Tail Triage HUD

> Built for **Long Tail: Seeker Mobile Apps with CoinGecko Data** on Superteam Earn.
> **Data by CoinGecko API**

**Intercept** is an Android / Solana Seeker native mobile app that intercepts Solana contract addresses, `$TICKER` cashtags, and DEX links shared directly from **X, Telegram, Discord, or Chrome** via Android's native **System Share Sheet (`ACTION_SEND`)** — running an instant 3-point CoinGecko Onchain triage before you ever sign a Mobile Wallet Adapter (MWA) swap.

## Why Intercept?

Mobile Solana traders discover long-tail tokens inside Telegram and X, then waste minutes switching apps to check if a CA is a fake vampire clone, how thin the pool liquidity is, or who holds supply.

1. **Android Share-Sheet & Smart Clipboard Interception** — Highlight any CA, `$TICKER`, DexScreener, Pump.fun, Birdeye, Solscan, or GeckoTerminal link in any app -> tap **Share -> Intercept** (or tap the auto-detected Clipboard pill).
2. **CoinGecko Onchain 3-Point Triage Engine**:
   - **Clone Shield**: Cross-checks competing Solana pools for the same symbol via `/onchain/search/pools` to expose vampire copycats and let you 1-tap switch to the canonical pool.
   - **Exit Depth & Slippage Reality Check**: Computes constant-product price impact for `$10 / $50 / $250 / $1,000` exits against live pool reserves + displays 5m OHLCV sparkline (`/ohlcv/minute`) and Top-10 holder concentration (`/tokens/{address}/info`).
   - **Risk Verdict (`SAFE` / `CAUTION` / `DANGER`)** with tactile Seeker haptic feedback.
3. **1-Tap Solana Mobile Wallet Adapter (MWA 2.0) + Jupiter Swap** — Connect Phantom, Solflare, or Seed Vault and execute real mainnet swaps right inside the HUD.
4. **Native Android Liquidity Rug & Take-Profit Guards** — Arm pool-reserve monitoring with native Android push notifications that deep-link straight back to the HUD.
5. **CoinGecko Megafilter Radar** — Curated one-tap Solana discovery recipes (*Fresh <24h*, *Deep Movers*, *Dip Reversals*) powered by `/onchain/pools/megafilter`.

## CoinGecko API Endpoints Used

| Endpoint | Role in Intercept |
| :--- | :--- |
| `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Core token metadata, price, FDV, and top Solana DEX pools |
| `GET /onchain/networks/solana/tokens/{address}/info` | Holder count, `holders.distribution_percentage.top_10`, and GT score |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/minute` | 5-minute OHLCV candlestick sparkline chart |
| `GET /onchain/search/pools?query={symbol}&network=solana` | Clone Shield cross-pool comparison & `$TICKER` resolution |
| `GET /onchain/pools/megafilter` | Curated long-tail Solana Radar recipes (Analyst API) |
| `GET /onchain/wallets/{address}/balances?networks=solana` | Smart Money & Wallet Tracker live SOL/SPL holdings & USD values (Analyst API) |
| `GET /onchain/wallets/{address}/pnl?networks=solana` | Realized/unrealized PnL, win rate, and per-token trader stats (Analyst API) |
| `GET /onchain/networks/solana/wallets/{address}/trades` | Live Solana DEX swap history for any tracked wallet (Analyst API) |

## Architecture

- `worker/` — Cloudflare Worker API proxy that keeps `COINGECKO_API_KEY` strictly server-side (never bundled into the APK), caches CoinGecko Onchain responses at the edge, runs the Triage Engine, and builds Jupiter Swap transactions.
- `mobile/` — Expo (React Native + TypeScript) Android app with `expo-share-intent`, `@solana-mobile/mobile-wallet-adapter-protocol-web3js`, `expo-notifications`, `expo-haptics`, and `react-native-svg`.
- `.github/workflows/build-android-apk.yml` — Zero-local-overhead cloud CI workflow that compiles a standalone installable `app-release.apk`.

## Quick Start

### 1. Configure Environment (Never Commit `.env`)
Copy `.env.example` to `.env` (and `worker/.dev.vars.example` to `worker/.dev.vars`) and paste your CoinGecko Analyst API key:
```bash
COINGECKO_API_KEY=your_analyst_key_here
COINGECKO_API_TIER=pro
```

### 2. Deploy the Cloudflare Worker
```bash
cd worker
npm install
npx wrangler secret put COINGECKO_API_KEY
npx wrangler deploy
```

### 3. Build Standalone Android APK in the Cloud
Push to GitHub and trigger **Actions -> Build Intercept Android APK** (optionally passing your deployed Worker URL). Download `intercept-android-apk` (`app-release.apk`) and install directly on your Android / Solana Seeker phone.

---
*Data by CoinGecko API*
