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
  const { colors, isDark } = useTheme();

  if (connecting) {
    return (
      <View
        style={[
          styles.pill,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <ActivityIndicator size="small" color={colors.tangerine} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Connecting…
        </Text>
      </View>
    );
  }

  if (wallet) {
    return (
      <SpringPressable
        onPress={onOpenDetails}
        style={[
          styles.pill,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderStrong,
          },
        ]}
      >
        <View style={[styles.liveDot, { backgroundColor: colors.safe }]} />
        <Text style={[styles.addrText, { color: colors.textPrimary }]}>
          {shortenAddress(wallet.publicKey, 3)}
        </Text>
        {wallet.solBalance !== null ? (
          <View style={[styles.balBadge, { backgroundColor: colors.surfaceSoft }]}>
            <Text style={[styles.balText, { color: colors.textPrimary }]}>
              {wallet.solBalance.toFixed(2)} SOL
            </Text>
          </View>
        ) : null}
        <Text style={[styles.chevron, { color: colors.textMuted }]}>▾</Text>
      </SpringPressable>
    );
  }

  return (
    <SpringPressable
      onPress={onConnect}
      style={[
        styles.pill,
        {
          backgroundColor: colors.textPrimary,
          borderColor: colors.textPrimary,
        },
      ]}
    >
      <Text style={[styles.connectText, { color: colors.textInverse }]}>
        Connect Wallet
      </Text>
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: '700',
  },
  addrText: {
    fontSize: 12,
    fontWeight: '800',
  },
  balBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  balText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  chevron: {
    fontSize: 11,
    fontWeight: '900',
  },
  connectText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
