import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as {
  apiBaseUrl?: string;
  solanaRpcUrl?: string;
};

export const API_BASE_URL = (extra.apiBaseUrl ?? '').replace(/\/+$/, '');
export const SOLANA_RPC_URL =
  extra.solanaRpcUrl || 'https://api.mainnet-beta.solana.com';

export const WSOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

export const APP_IDENTITY = {
  name: 'Intercept',
  uri: 'https://intercept-seeker.app',
  icon: 'favicon.ico',
};

export const ATTRIBUTION_TEXT = 'Data by CoinGecko API';

export const QUICK_PRESETS = [
  {
    label: '$BONK',
    input: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    hint: 'Canonical SPL',
    imageUrl: 'https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587',
  },
  {
    label: '$WIF',
    input: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    hint: 'Meme Liquidity',
    imageUrl: 'https://coin-images.coingecko.com/coins/images/33566/large/dogwifhat.jpg?1702499428',
  },
  {
    label: '$JUP',
    input: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    hint: 'DeFi Bluechip',
    imageUrl: 'https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489',
  },
  {
    label: '$POPCAT',
    input: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
    hint: 'Long-Tail Check',
    imageUrl: 'https://coin-images.coingecko.com/coins/images/33760/large/image.jpg?1702964227',
  },
] as const;
