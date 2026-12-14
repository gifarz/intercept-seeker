import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { shortenAddress } from '../services/wallet';
import { RADIUS, SHADOWS } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import type { WalletSession } from '../types';
import { BrandLogo } from './BrandLogo';
import { SpringPressable } from './Motion';

interface Props {
  visible: boolean;
  wallet: WalletSession | null;
  onClose: () => void;
  onViewPortfolio: (address: string) => void;
  onRefreshBalance?: () => Promise<void>;
  onDisconnect: () => void;
}

export function WalletDetailsModal({
  visible,
  wallet,
  onClose,
  onViewPortfolio,
  onRefreshBalance,
  onDisconnect,
}: Props) {
  const { colors } = useTheme();
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  if (!wallet) return null;

  const handleRefresh = async () => {
    if (!onRefreshBalance || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshBalance();
      await Haptics.selectionAsync();
    } finally {
      setRefreshing(false);
    }
  };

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

        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />

          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <BrandLogo size={40} />
              <View>
                <View style={styles.statusRow}>
                  <View style={[styles.liveDot, { backgroundColor: colors.safe }]} />
                  <Text style={[styles.statusText, { color: colors.safe }]}>
                    Connected · Solana Mainnet
                  </Text>
                </View>
                <Text style={[styles.walletLabel, { color: colors.textPrimary }]}>
                  {wallet.label}
                </Text>
              </View>
            </View>

            <SpringPressable
              style={[styles.closeBtn, { backgroundColor: colors.surfaceSoft }]}
              onPress={onClose}
            >
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
            </SpringPressable>
          </View>

          <View
            style={[
              styles.balanceCard,
              { backgroundColor: colors.bg, borderColor: colors.border },
            ]}
          >
            <View style={styles.balanceHeaderRow}>
              <Text style={[styles.balanceLabel, { color: colors.textMuted }]}>
                AVAILABLE BALANCE
              </Text>
              {onRefreshBalance ? (
                <SpringPressable
                  onPress={handleRefresh}
                  style={[
                    styles.refreshPill,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  {refreshing ? (
                    <ActivityIndicator size="small" color={colors.tangerine} />
                  ) : (
                    <Text style={[styles.refreshText, { color: colors.tangerine }]}>
                      ↻ Refresh
                    </Text>
                  )}
                </SpringPressable>
              ) : null}
            </View>
            <Text style={[styles.balanceValue, { color: colors.textPrimary }]}>
              {wallet.solBalance !== null ? `${wallet.solBalance.toFixed(4)} SOL` : '— SOL'}
            </Text>
          </View>

          <View
            style={[
              styles.addressCard,
              { backgroundColor: colors.bg, borderColor: colors.border },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.addrLabel, { color: colors.textMuted }]}>
                WALLET ADDRESS
              </Text>
              <Text
                style={[styles.addrValue, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {shortenAddress(wallet.publicKey, 10)}
              </Text>
            </View>
            <SpringPressable
              style={[
                styles.copyBtn,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              onPress={handleCopy}
            >
              <Text
                style={[
                  styles.copyText,
                  { color: copied ? colors.safe : colors.textPrimary },
                ]}
              >
                {copied ? 'Copied ✓' : 'Copy'}
              </Text>
            </SpringPressable>
          </View>

          <View style={styles.actions}>
            <SpringPressable
              style={[styles.primaryBtn, { backgroundColor: colors.tangerine }]}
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
                style={[styles.explorerBtn, { backgroundColor: colors.surfaceSoft }]}
                onPress={() =>
                  Linking.openURL(`https://solscan.io/account/${wallet.publicKey}`)
                }
              >
                <Text style={[styles.explorerText, { color: colors.textPrimary }]}>
                  Open Solscan ↗
                </Text>
              </SpringPressable>

              <SpringPressable
                style={[styles.disconnectBtn, { backgroundColor: colors.dangerBg }]}
                onPress={() => {
                  onClose();
                  onDisconnect();
                }}
              >
                <Text style={[styles.disconnectText, { color: colors.danger }]}>
                  Disconnect
                </Text>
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
    backgroundColor: 'rgba(15, 13, 12, 0.56)',
    justifyContent: 'flex-end',
  },
  sheet: {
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
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
  },
  walletLabel: {
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 16,
    fontWeight: '800',
  },
  balanceCard: {
    borderRadius: RADIUS.lg,
    padding: 20,
    borderWidth: 1,
    gap: 4,
  },
  balanceHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  refreshPill: {
    minHeight: 32,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshText: {
    fontSize: 11,
    fontWeight: '800',
  },
  balanceLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  balanceValue: {
    fontSize: 28,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
  },
  addressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
  },
  addrLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  addrValue: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginTop: 3,
  },
  copyBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyText: {
    fontSize: 12,
    fontWeight: '800',
  },
  actions: {
    gap: 12,
    marginTop: 4,
  },
  primaryBtn: {
    minHeight: 54,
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
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  explorerText: {
    fontSize: 13,
    fontWeight: '800',
  },
  disconnectBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disconnectText: {
    fontSize: 13,
    fontWeight: '900',
  },
});
