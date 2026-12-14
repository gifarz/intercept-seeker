<div align="center">

# Intercept — Seeker Long-Tail Triage HUD

**Share-sheet pre-swap safety triage, CoinGecko Solana Wallet intelligence, Megafilter discovery, and 1-tap Mobile Wallet Adapter execution for Android & Solana Seeker.**

[![Latest APK Release](https://img.shields.io/badge/Android_APK-Latest_Release-EA580C?style=for-the-badge&logo=android&logoColor=white)](https://github.com/gifarz/intercept-seeker/releases/latest)
[![CoinGecko API](https://img.shields.io/badge/Data_by-CoinGecko_Analyst_API-16A34A?style=for-the-badge)](https://docs.coingecko.com/reference/onchain-overview)
[![Solana MWA 2.0](https://img.shields.io/badge/Solana-Mobile_Wallet_Adapter_2.0-111111?style=for-the-badge)](https://solanamobile.com/)
[![Cloudflare Workers](https://img.shields.io/badge/Edge_API-Cloudflare_Workers-F97316?style=for-the-badge&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)

*Built for **Long Tail: Seeker Mobile Apps with CoinGecko Data** on Superteam Earn.*

</div>

---

## App Preview

<div align="center">
<table>
  <tr>
    <td align="center" width="20%">
      <img src="docs/screenshots/01-splash.jpg" alt="Intercept Launch Splash" width="180" /><br />
      <sub><b>Launch &amp; Live SOL Pulse</b></sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/screenshots/02-tour.jpg" alt="Interactive App Tour" width="180" /><br />
      <sub><b>Interactive App Tour</b></sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/screenshots/03-radar.jpg" alt="Megafilter Radar" width="180" /><br />
      <sub><b>Megafilter Radar</b></sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/screenshots/04-wallets.jpg" alt="Smart Money Wallets" width="180" /><br />
      <sub><b>Smart Money Tracker</b></sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/screenshots/05-guards.jpg" alt="Liquidity Guards" width="180" /><br />
      <sub><b>Liquidity Guards</b></sub>
    </td>
  </tr>
</table>
</div>

---

## Why Intercept?

Mobile Solana traders discover long-tail tokens inside Telegram, Discord, and X, then waste minutes switching apps to verify whether a contract address is a vampire copycat, how thin exit liquidity really is, or who holds supply. Intercept eliminates that context switch:

1. **Android Share-Sheet & Smart Clipboard Interception** — Highlight any CA, `$TICKER`, DexScreener, Pump.fun, Birdeye, Solscan, or GeckoTerminal link in any app and tap **Share → Intercept** (or tap the auto-detected clipboard banner).
2. **CoinGecko Onchain 3-Point Triage Engine**:
   - **Clone Shield**: Cross-checks competing Solana pools for the same symbol via `/onchain/search/pools` to expose vampire copycats and let you 1-tap switch to the canonical pool.
   - **Exit Depth & Slippage Reality Check**: Computes constant-product price impact for `$10 / $50 / $250 / $1,000` exits against live pool reserves alongside a 5m OHLCV sparkline and Top-10 holder concentration.
   - **Risk Verdict (`SAFE` / `CAUTION` / `DANGER`)** with tactile Seeker haptic feedback.
3. **Smart Money Solana Wallet Tracker** — Powered by CoinGecko's **Solana Wallet API** (`/balances`, `/pnl`, `/trades`), letting you inspect verified Alpha DEX traders, active pool whales, or any Solana wallet's holdings and realized PnL.
4. **CoinGecko Megafilter Radar** — Curated Solana discovery feeds (*Fresh <48h*, *Deep Movers*, *Dip Reversals*) powered by `/onchain/pools/megafilter`.
5. **1-Tap Solana Mobile Wallet Adapter (MWA 2.0) + Helius RPC Relay** — Sign transactions locally via `signTransactions` and relay + confirm directly through Jupiter + Cloudflare Worker (`POST /api/swap/send`) with dynamic slippage, preflight validation, and capped high-priority fees. *(Tested & verified with **Phantom**, **Solflare**, and **Seed Vault** on Android.)*
6. **Native Liquidity & Take-Profit Guards** — Watch pool reserves and live price deltas (`-20% LP` / `+50% price`) with native Android alerts.

---

## CoinGecko API Endpoints Used

| Endpoint | Role in Intercept |
| :--- | :--- |
| `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Core token metadata, price, FDV, and top Solana DEX pools |
| `GET /onchain/networks/solana/tokens/{address}/info` | Holder count, `holders.distribution_percentage.top_10`, and GT score |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/minute` | 5-minute OHLCV candlestick sparkline chart |
| `GET /onchain/networks/solana/pools/{address}/trades` | Recent pool whales bridged straight into Smart Money profiles |
| `GET /onchain/search/pools?query={symbol}&network=solana` | Clone Shield cross-pool comparison & `$TICKER` resolution |
| `GET /onchain/pools/megafilter` | Curated long-tail Solana Radar recipes (Analyst API) |
| `GET /onchain/wallets/{address}/balances?networks=solana` | Live SOL/SPL holdings & USD portfolio valuation (Analyst API) |
| `GET /onchain/wallets/{address}/pnl?networks=solana` | Realized/unrealized PnL, win rate, and per-token trader stats (Analyst API) |
| `GET /onchain/networks/solana/wallets/{address}/trades` | Live Solana DEX swap history for any tracked wallet (Analyst API) |

---

## Architecture

- [`worker/`](worker/) — Cloudflare Worker edge proxy that keeps `COINGECKO_API_KEY` and `SOLANA_RPC_URL` strictly server-side (never bundled into the APK), runs the Triage Engine, builds Jupiter Swap transactions, and relays signed transactions via Helius/Solana RPC.
- [`mobile/`](mobile/) — Expo (React Native + TypeScript) Android app with `expo-share-intent`, `@solana-mobile/mobile-wallet-adapter-protocol-web3js`, `expo-notifications`, `expo-haptics`, and `react-native-svg`.
- [`.github/workflows/build-android-apk.yml`](.github/workflows/build-android-apk.yml) — Cloud CI workflow building standalone installable Android APKs.

---

## Quick Start

### 1. Configure Secrets (Never Commit `.env`)
Copy `.env.example` to `.env` (and `worker/.dev.vars.example` to `worker/.dev.vars`) for local development.

### 2. Deploy the Cloudflare Worker
```bash
cd worker
npm install
npx wrangler secret put COINGECKO_API_KEY
npx wrangler secret put SOLANA_RPC_URL   # optional: Helius mainnet RPC for fast swap relay
npx wrangler deploy
```

### 3. Build Standalone Android APK in the Cloud
Push to `main` and trigger **Actions → Build Intercept Android APK** (with `EXPO_PUBLIC_API_BASE_URL` set to your Worker URL). Download the APK artifact or install from [GitHub Releases](https://github.com/gifarz/intercept-seeker/releases/latest).

---

<div align="center">
<sub><b>Data by CoinGecko API</b></sub>
</div>
