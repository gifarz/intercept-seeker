const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Required for @solana-mobile/mobile-wallet-adapter-protocol v2.3+ subpath exports (e.g. /encoding)
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
