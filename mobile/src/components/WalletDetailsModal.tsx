import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { shortenAddress } from '../services/wallet';
import { COLORS, RADIUS, SHADOWS } from '../theme';
import type { WalletSession } from '../types';
import { BrandLogo } from './BrandLogo';
import { SpringPressable } from './Motion';

interface Props {
  visible: boolean;
  wallet: WalletSession | null;
  onClose: () => void;
  onViewPortfolio: (address: string) => void;
  onDisconnect: () => void;
}

export function WalletDetailsModal({
  visible,
  wallet,
  onClose,
  onViewPortfolio,
  onDisconnect,
}: Props) {
  const [copied, setCopied] = useState(false);

  if (!wallet) return null;

  const handleCopy = async () => {
    await Clipboard.setStringAsync(wallet.publicKey);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.sheet}>
          <View style={styles.handle} />

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <BrandLogo size={40} />
              <View>
                <View style={styles.statusRow}>
                  <View style={styles.liveDot} />
                  <Text style={styles.statusText}>Connected · Solana Mainnet</Text>
                </View>
                <Text style={styles.walletLabel}>{wallet.label}</Text>
              </View>
            </View>

            <SpringPressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </SpringPressable>
          </View>

          {/* Balance Hero */}
          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>AVAILABLE BALANCE</Text>
            <Text style={styles.balanceValue}>
              {wallet.solBalance !== null ? `${wallet.solBalance.toFixed(4)} SOL` : '— SOL'}
            </Text>
          </View>

          {/* Address Row */}
          <View style={styles.addressCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.addrLabel}>WALLET ADDRESS</Text>
              <Text style={styles.addrValue} numberOfLines={1}>
                {shortenAddress(wallet.publicKey, 10)}
              </Text>
            </View>
            <SpringPressable style={styles.copyBtn} onPress={handleCopy}>
              <Text style={[styles.copyText, copied && { color: COLORS.safe }]}>
                {copied ? 'Copied ✓' : 'Copy'}
              </Text>
            </SpringPressable>
          </View>

          {/* Primary Thumb-Zone Actions */}
          <View style={styles.actions}>
            <SpringPressable
              style={styles.primaryBtn}
              onPress={() => {
                onClose();
                onViewPortfolio(wallet.publicKey);
              }}
            >
              <Text style={styles.primaryBtnText}>
                View My CoinGecko Portfolio &amp; PnL →
              </Text>
            </SpringPressable>

            <View style={styles.secondaryRow}>
              <SpringPressable
                style={styles.explorerBtn}
                onPress={() =>
                  Linking.openURL(`https://solscan.io/account/${wallet.publicKey}`)
                }
              >
                <Text style={styles.explorerText}>Open Solscan ↗</Text>
              </SpringPressable>

              <SpringPressable
                style={styles.disconnectBtn}
                onPress={() => {
                  onClose();
                  onDisconnect();
                }}
              >
                <Text style={styles.disconnectText}>Disconnect</Text>
              </SpringPressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(34, 31, 29, 0.42)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 36,
    gap: 16,
    ...SHADOWS.floating,
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.borderStrong,
    alignSelf: 'center',
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.safe,
  },
  statusText: {
    color: COLORS.safe,
    fontSize: 11,
    fontWeight: '800',
  },
  walletLabel: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: COLORS.textSecondary,
    fontSize: 16,
    fontWeight: '800',
  },
  balanceCard: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  balanceLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  balanceValue: {
    color: COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
  },
  addressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  addrLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  addrValue: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginTop: 3,
  },
  copyBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  actions: {
    gap: 12,
    marginTop: 4,
  },
  primaryBtn: {
    minHeight: 54,
    backgroundColor: COLORS.tangerine,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    ...SHADOWS.card,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 12,
  },
  explorerBtn: {
    flex: 1,
    minHeight: 48,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  explorerText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  disconnectBtn: {
    flex: 1,
    minHeight: 48,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disconnectText: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '900',
  },
});
