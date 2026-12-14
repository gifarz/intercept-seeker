import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Intercept',
  slug: 'intercept-seeker',
  version: '1.5.5',
  orientation: 'portrait',
  scheme: 'intercept',
  userInterfaceStyle: 'automatic',
  // Keep New Architecture disabled for rock-solid Android compatibility with
  // @solana-mobile/mobile-wallet-adapter-protocol-web3js on CI APK builds.
  newArchEnabled: false,
  icon: './assets/icon.png',
  splash: {
    image: './assets/splash.png',
    resizeMode: 'contain',
    backgroundColor: '#F8F8F7',
  },
  android: {
    package: 'com.intercept.seeker',
    versionCode: 12,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#F8F8F7',
    },
    permissions: [
      'android.permission.INTERNET',
      'android.permission.VIBRATE',
      'android.permission.POST_NOTIFICATIONS',
    ],
  },
  plugins: [
    [
      'expo-share-intent',
      {
        disableIOS: true,
        androidIntentFilters: ['text/*'],
      },
    ],
    [
      'expo-notifications',
      {
        color: '#EA580C',
      },
    ],
  ],
  extra: {
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? '',
    solanaRpcUrl:
      process.env.EXPO_PUBLIC_SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com',
  },
};

export default config;
