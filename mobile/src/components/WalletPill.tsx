import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { shortenAddress } from '../services/wallet';
import { COLORS, RADIUS } from '../theme';
import type { WalletSession } from '../types';

interface Props {
  wallet: WalletSession | null;
  connecting: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}

export function WalletPill({ wallet, connecting, onConnect, onDisconnect }: Props) {
  if (connecting) {
    return (
      <View style={styles.pill}>
        <ActivityIndicator size="small" color={COLORS.solanaTeal} />
        <Text style={styles.text}>Connecting…</Text>
      </View>
    );
  }

  if (wallet) {
    return (
      <Pressable onPress={onDisconnect} style={[styles.pill, styles.connected]}>
        <View style={styles.liveDot} />
        <Text style={styles.addrText}>{shortenAddress(wallet.publicKey, 3)}</Text>
        {wallet.solBalance !== null ? (
          <Text style={styles.balText}>{wallet.solBalance.toFixed(2)} SOL</Text>
        ) : null}
      </Pressable>
    );
  }

  return (
    <Pressable onPress={onConnect} style={[styles.pill, styles.connectBtn]}>
      <Text style={styles.connectText}>Connect MWA</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceElevated,
  },
  connected: {
    borderColor: 'rgba(20, 241, 149, 0.35)',
    backgroundColor: 'rgba(20, 241, 149, 0.08)',
  },
  connectBtn: {
    borderColor: COLORS.solanaPurple,
    backgroundColor: 'rgba(153, 69, 255, 0.16)',
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.solanaTeal,
  },
  text: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  addrText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  balText: {
    color: COLORS.solanaTeal,
    fontSize: 12,
    fontWeight: '700',
  },
  connectText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
});
