import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { shortenAddress } from '../services/wallet';
import { RADIUS, SHADOWS } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import type { WalletSession } from '../types';
import { SpringPressable } from './Motion';

interface Props {
  wallet: WalletSession | null;
  connecting: boolean;
  onConnect: () => void;
  onOpenDetails: () => void;
}

export function WalletPill({ wallet, connecting, onConnect, onOpenDetails }: Props) {
  const { colors } = useTheme();

  if (connecting) {
    return (
      <View
        style={[
          styles.pill,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <ActivityIndicator size="small" color={colors.tangerine} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]} numberOfLines={1}>
          Connecting…
        </Text>
      </View>
    );
  }

  if (wallet) {
    const label =
      wallet.solBalance !== null
        ? `${wallet.solBalance.toFixed(2)} SOL`
        : shortenAddress(wallet.publicKey, 3);
    return (
      <SpringPressable
        onPress={onOpenDetails}
        hitSlop={6}
        style={[
          styles.pill,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderStrong,
          },
        ]}
      >
        <View style={[styles.liveDot, { backgroundColor: colors.safe }]} />
        <Text style={[styles.addrText, { color: colors.textPrimary }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.chevron, { color: colors.textMuted }]}>▾</Text>
      </SpringPressable>
    );
  }

  return (
    <SpringPressable
      onPress={onConnect}
      hitSlop={6}
      style={[
        styles.pill,
        {
          backgroundColor: colors.textPrimary,
          borderColor: colors.textPrimary,
        },
      ]}
    >
      <Text style={[styles.connectText, { color: colors.textInverse }]} numberOfLines={1}>
        Connect Wallet
      </Text>
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: '700',
  },
  addrText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  chevron: {
    fontSize: 10,
    fontWeight: '900',
  },
  connectText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
