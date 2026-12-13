import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { shortenAddress } from '../services/wallet';
import { COLORS, RADIUS, SHADOWS } from '../theme';
import type { WalletSession } from '../types';
import { SpringPressable } from './Motion';

interface Props {
  wallet: WalletSession | null;
  connecting: boolean;
  onConnect: () => void;
  onOpenDetails: () => void;
}

export function WalletPill({ wallet, connecting, onConnect, onOpenDetails }: Props) {
  if (connecting) {
    return (
      <View style={styles.pill}>
        <ActivityIndicator size="small" color={COLORS.tangerine} />
        <Text style={styles.loadingText}>Connecting…</Text>
      </View>
    );
  }

  if (wallet) {
    return (
      <SpringPressable onPress={onOpenDetails} style={[styles.pill, styles.connected]}>
        <View style={styles.liveDot} />
        <Text style={styles.addrText}>{shortenAddress(wallet.publicKey, 3)}</Text>
        {wallet.solBalance !== null ? (
          <View style={styles.balBadge}>
            <Text style={styles.balText}>{wallet.solBalance.toFixed(2)} SOL</Text>
          </View>
        ) : null}
        <Text style={styles.chevron}>▾</Text>
      </SpringPressable>
    );
  }

  return (
    <SpringPressable onPress={onConnect} style={[styles.pill, styles.connectBtn]}>
      <Text style={styles.connectText}>Connect Wallet</Text>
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
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  connected: {
    backgroundColor: COLORS.safeBg,
    borderColor: '#BEEAD5',
  },
  connectBtn: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.safe,
  },
  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  addrText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  balBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  balText: {
    color: COLORS.safe,
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  chevron: {
    color: COLORS.safe,
    fontSize: 11,
    fontWeight: '900',
  },
  connectText: {
    color: COLORS.textInverse,
    fontSize: 12,
    fontWeight: '800',
  },
});
