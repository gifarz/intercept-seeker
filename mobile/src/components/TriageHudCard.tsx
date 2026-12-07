import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchSwapTransaction } from '../api/client';
import { WSOL_MINT } from '../config';
import { shortenAddress, signAndSendSwapTransaction } from '../services/wallet';
import { COLORS, RADIUS, SPACING } from '../theme';
import type { TriageReport, WalletSession } from '../types';
import { CoinGeckoAttribution } from './CoinGeckoAttribution';
import { SparklineChart } from './SparklineChart';

interface Props {
  report: TriageReport;
  wallet: WalletSession | null;
  onConnectWallet: () => Promise<WalletSession | null>;
  onSwitchToken: (tokenAddress: string) => void;
  onArmGuard: (report: TriageReport) => Promise<void>;
}

const SWAP_AMOUNTS_SOL = [0.01, 0.05, 0.1] as const;

function fmtUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'N/A';
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

function fmtPrice(val: number): string {
  if (!Number.isFinite(val) || val === 0) return '$0.00';
  if (val >= 1) return `$${val.toFixed(4)}`;
  if (val >= 0.001) return `$${val.toFixed(6)}`;
  return `$${val.toExponential(3)}`;
}

function fmtPct(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

export function TriageHudCard({
  report,
  wallet,
  onConnectWallet,
  onSwitchToken,
  onArmGuard,
}: Props) {
  const [selectedSol, setSelectedSol] = useState<number>(0.01);
  const [swapping, setSwapping] = useState(false);
  const [arming, setArming] = useState(false);
  const [lastTxSig, setLastTxSig] = useState<string | null>(null);
  const [guardArmed, setGuardArmed] = useState(false);

  const verdictStyle =
    report.verdict === 'SAFE'
      ? { color: COLORS.safe, bg: COLORS.safeBg, label: 'SAFE' }
      : report.verdict === 'CAUTION'
        ? { color: COLORS.caution, bg: COLORS.cautionBg, label: 'CAUTION' }
        : { color: COLORS.danger, bg: COLORS.dangerBg, label: 'DANGER' };

  const handleQuickSwap = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      let activeWallet = wallet;
      if (!activeWallet) {
        activeWallet = await onConnectWallet();
        if (!activeWallet) return;
      }

      if (report.tokenAddress === WSOL_MINT) {
        Alert.alert('Same Asset', 'Token is already Wrapped SOL.');
        return;
      }

      setSwapping(true);
      const lamports = Math.round(selectedSol * 1_000_000_000).toString();
      const { swapTransaction } = await fetchSwapTransaction({
        inputMint: WSOL_MINT,
        outputMint: report.tokenAddress,
        amountLamports: lamports,
        userPublicKey: activeWallet.publicKey,
        slippageBps: 200,
      });

      const signature = await signAndSendSwapTransaction({
        swapTransactionBase64: swapTransaction,
        authToken: activeWallet.authToken,
      });

      setLastTxSig(signature);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        'Swap Sent via MWA',
        `Bought $${report.symbol} with ${selectedSol} SOL.\nSignature: ${shortenAddress(signature, 6)}`
      );
    } catch (err) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const msg = err instanceof Error ? err.message : 'Swap failed';
      Alert.alert('Swap Error', msg);
    } finally {
      setSwapping(false);
    }
  };

  const handleArmGuard = async () => {
    try {
      setArming(true);
      await onArmGuard(report);
      setGuardArmed(true);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setArming(false);
    }
  };

  return (
    <View style={styles.card}>
      {/* Intercept Source Tag + Verdict */}
      <View style={styles.topRow}>
        <View style={styles.sourcePill}>
          <Text style={styles.sourceText}>
            INTERCEPTED • {report.parsedFrom.sourceApp.toUpperCase()}
          </Text>
        </View>
        <View style={[styles.verdictPill, { backgroundColor: verdictStyle.bg, borderColor: verdictStyle.color }]}>
          <Text style={[styles.verdictText, { color: verdictStyle.color }]}>
            {verdictStyle.label} • {report.riskScore}/100
          </Text>
        </View>
      </View>

      {/* Token Title & Price */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.symbol}>${report.symbol}</Text>
          <Text style={styles.name} numberOfLines={1}>
            {report.name} • {report.primaryPool.dexName}
          </Text>
          <Text style={styles.caText}>{shortenAddress(report.tokenAddress, 6)}</Text>
        </View>
        <View style={styles.priceBox}>
          <Text style={styles.price}>{fmtPrice(report.priceUsd)}</Text>
          <Text
            style={[
              styles.delta,
              { color: report.priceChange1hPct >= 0 ? COLORS.solanaTeal : COLORS.danger },
            ]}
          >
            1h {fmtPct(report.priceChange1hPct)} • 24h {fmtPct(report.priceChange24hPct)}
          </Text>
        </View>
      </View>

      {/* CLONE SHIELD ALERT */}
      {report.cloneShield.isPotentialClone && report.cloneShield.canonicalPool ? (
        <View style={styles.cloneAlert}>
          <Text style={styles.cloneTitle}>CLONE SHIELD TRIGGERED</Text>
          <Text style={styles.cloneBody}>{report.cloneShield.reason}</Text>
          <Pressable
            style={styles.cloneBtn}
            onPress={() => onSwitchToken(report.cloneShield.canonicalPool!.baseTokenAddress)}
          >
            <Text style={styles.cloneBtnText}>
              Switch to Canonical ${report.symbol} ({fmtUsd(report.cloneShield.canonicalPool.liquidityUsd)} LP)
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* 5m OHLCV Sparkline */}
      <View style={styles.chartBox}>
        <View style={styles.chartHeader}>
          <Text style={styles.sectionLabel}>5M ONCHAIN OHLCV</Text>
          <Text style={styles.chartSub}>
            Vol 1h {fmtUsd(report.volume1hUsd)} • 24h {fmtUsd(report.volume24hUsd)}
          </Text>
        </View>
        <SparklineChart candles={report.sparkline} />
      </View>

      {/* Key Liquidity & Holder Metrics */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>POOL LIQUIDITY</Text>
          <Text style={styles.metricValue}>{fmtUsd(report.liquidityUsd)}</Text>
          <Text style={styles.metricSub}>
            {report.liquidityToFdvPct !== null ? `${report.liquidityToFdvPct}% of FDV` : 'Live Reserve'}
          </Text>
        </View>
        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>FDV / MCAP</Text>
          <Text style={styles.metricValue}>{fmtUsd(report.fdvUsd ?? report.marketCapUsd)}</Text>
          <Text style={styles.metricSub}>
            {report.primaryPool.poolAgeHours !== null
              ? `Pool Age ${report.primaryPool.poolAgeHours < 24 ? `${report.primaryPool.poolAgeHours.toFixed(1)}h` : `${Math.round(report.primaryPool.poolAgeHours / 24)}d`}`
              : 'Solana DEX'}
          </Text>
        </View>
        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>TOP-10 HOLDERS</Text>
          <Text
            style={[
              styles.metricValue,
              report.holders.top10Pct !== null && report.holders.top10Pct >= 45
                ? { color: COLORS.danger }
                : null,
            ]}
          >
            {report.holders.top10Pct !== null ? `${report.holders.top10Pct.toFixed(1)}%` : '—'}
          </Text>
          <Text style={styles.metricSub}>
            {report.holders.count !== null ? `${report.holders.count.toLocaleString()} wallets` : 'Onchain info'}
          </Text>
        </View>
        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>1H ORDERFLOW</Text>
          <Text style={styles.metricValue}>{Math.round(report.buyPressure1hPct)}% Buys</Text>
          <Text style={styles.metricSub}>
            {report.buys1h}B / {report.sells1h}S
          </Text>
        </View>
      </View>

      {/* Slippage / Exit Depth Reality Check */}
      <View style={styles.block}>
        <Text style={styles.sectionLabel}>REAL EXIT DEPTH (EST. SLIPPAGE)</Text>
        <View style={styles.slipRow}>
          {report.slippageTiers.map((tier) => {
            const c =
              tier.severity === 'high'
                ? COLORS.danger
                : tier.severity === 'medium'
                  ? COLORS.caution
                  : COLORS.safe;
            return (
              <View key={tier.tradeUsd} style={styles.slipPill}>
                <Text style={styles.slipSize}>${tier.tradeUsd}</Text>
                <Text style={[styles.slipImpact, { color: c }]}>{tier.priceImpactPct}%</Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* Triage Signals */}
      <View style={styles.block}>
        <Text style={styles.sectionLabel}>TRIAGE SIGNALS</Text>
        {report.signals.map((sig) => {
          const dotColor =
            sig.level === 'danger'
              ? COLORS.danger
              : sig.level === 'warning'
                ? COLORS.caution
                : COLORS.safe;
          return (
            <View key={sig.id} style={styles.signalRow}>
              <View style={[styles.signalDot, { backgroundColor: dotColor }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.signalLabel}>{sig.label}</Text>
                <Text style={styles.signalDetail}>{sig.detail}</Text>
              </View>
            </View>
          );
        })}
      </View>

      {/* 1-Tap MWA Quick Swap */}
      <View style={styles.swapBox}>
        <View style={styles.swapHeader}>
          <Text style={styles.sectionLabel}>1-TAP MWA SWAP (JUPITER)</Text>
          <View style={styles.amountTabs}>
            {SWAP_AMOUNTS_SOL.map((amt) => (
              <Pressable
                key={amt}
                onPress={() => setSelectedSol(amt)}
                style={[styles.amtBtn, selectedSol === amt && styles.amtBtnActive]}
              >
                <Text style={[styles.amtText, selectedSol === amt && styles.amtTextActive]}>
                  {amt} SOL
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable
            onPress={handleQuickSwap}
            disabled={swapping}
            style={[styles.primaryAction, swapping && { opacity: 0.65 }]}
          >
            {swapping ? (
              <ActivityIndicator color={COLORS.bg} size="small" />
            ) : (
              <Text style={styles.primaryActionText}>
                {wallet ? `Buy ${selectedSol} SOL` : `Connect & Buy ${selectedSol} SOL`}
              </Text>
            )}
          </Pressable>

          <Pressable
            onPress={handleArmGuard}
            disabled={arming}
            style={[styles.guardAction, guardArmed && styles.guardActionArmed]}
          >
            <Text style={[styles.guardActionText, guardArmed && { color: COLORS.solanaTeal }]}>
              {guardArmed ? 'LP Guard Armed' : 'Arm LP Guard'}
            </Text>
          </Pressable>
        </View>

        {lastTxSig ? (
          <Pressable
            onPress={() => Linking.openURL(`https://solscan.io/tx/${lastTxSig}`)}
            style={styles.txReceipt}
          >
            <Text style={styles.txReceiptText}>
              Confirmed on Solana • View on Solscan ({shortenAddress(lastTxSig, 6)}) →
            </Text>
          </Pressable>
        ) : null}
      </View>

      <CoinGeckoAttribution apiMode={report.apiMode} compact />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sourcePill: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sourceText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  verdictPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  verdictText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  symbol: {
    color: COLORS.textPrimary,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  name: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  caText: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 3,
    fontFamily: 'monospace',
  },
  priceBox: {
    alignItems: 'flex-end',
  },
  price: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  delta: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 3,
  },
  cloneAlert: {
    backgroundColor: COLORS.dangerBg,
    borderColor: COLORS.danger,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 6,
  },
  cloneTitle: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  cloneBody: {
    color: COLORS.textPrimary,
    fontSize: 12,
    lineHeight: 17,
  },
  cloneBtn: {
    marginTop: 4,
    backgroundColor: COLORS.danger,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  cloneBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  chartBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm,
    gap: 6,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chartSub: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  sectionLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricTile: {
    width: '48.5%',
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: RADIUS.md,
    padding: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  metricLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  metricValue: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  metricSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  block: {
    gap: 8,
  },
  slipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  slipPill: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: RADIUS.sm,
    paddingVertical: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  slipSize: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  slipImpact: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  signalRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    backgroundColor: COLORS.surfaceElevated,
    padding: 10,
    borderRadius: RADIUS.sm,
  },
  signalDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
  },
  signalLabel: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  signalDetail: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  swapBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderGlow,
    padding: SPACING.md,
    gap: 10,
  },
  swapHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amountTabs: {
    flexDirection: 'row',
    gap: 6,
  },
  amtBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  amtBtnActive: {
    borderColor: COLORS.solanaTeal,
    backgroundColor: 'rgba(20, 241, 149, 0.14)',
  },
  amtText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  amtTextActive: {
    color: COLORS.solanaTeal,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryAction: {
    flex: 1.4,
    backgroundColor: COLORS.solanaTeal,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionText: {
    color: '#06110D',
    fontSize: 14,
    fontWeight: '900',
  },
  guardAction: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guardActionArmed: {
    borderColor: COLORS.solanaTeal,
    backgroundColor: 'rgba(20, 241, 149, 0.1)',
  },
  guardActionText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  txReceipt: {
    paddingTop: 4,
    alignItems: 'center',
  },
  txReceiptText: {
    color: COLORS.solanaTeal,
    fontSize: 12,
    fontWeight: '700',
  },
});
