import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Intercept',
  slug: 'intercept-seeker',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'intercept',
  userInterfaceStyle: 'dark',
  // Keep New Architecture disabled for rock-solid Android compatibility with
  // @solana-mobile/mobile-wallet-adapter-protocol-web3js on CI APK builds.
  newArchEnabled: false,
  icon: './assets/icon.png',
  splash: {
    image: './assets/splash.png',
    resizeMode: 'contain',
    backgroundColor: '#070A0F',
  },
  android: {
    package: 'com.intercept.seeker',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#070A0F',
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
        color: '#8DC63F',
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
