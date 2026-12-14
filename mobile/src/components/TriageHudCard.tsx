import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchSwapTransaction } from '../api/client';
import { WSOL_MINT } from '../config';
import { shortenAddress, signAndSendSwapTransaction } from '../services/wallet';
import { RADIUS, SHADOWS, SPACING } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import type { TriageReport, WalletSession } from '../types';
import { CoinGeckoAttribution } from './CoinGeckoAttribution';
import { FadeSlideIn, ScoreRing, SpringPressable } from './Motion';
import { SparklineChart } from './SparklineChart';
import { TokenAvatar } from './TokenAvatar';

interface Props {
  report: TriageReport;
  wallet: WalletSession | null;
  onConnectWallet: () => Promise<WalletSession | null>;
  onSwitchToken: (tokenAddress: string) => void;
  onInspectWallet: (walletAddress: string) => void;
  onArmGuard: (report: TriageReport) => Promise<void>;
  onSwapSuccess?: () => void;
}

const SWAP_AMOUNTS_SOL = [0.005, 0.01, 0.05] as const;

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
  if (val >= 0.01) return `$${val.toFixed(5)}`;
  if (val >= 0.0001) return `$${val.toFixed(6)}`;
  const fixed = val.toFixed(9).replace(/0+$/, '');
  return `$${fixed}`;
}

function fmtPct(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

function fmtSymbol(sym: string): string {
  return `$${sym.replace(/^\$+/, '')}`;
}

export function TriageHudCard({
  report,
  wallet,
  onConnectWallet,
  onSwitchToken,
  onInspectWallet,
  onArmGuard,
  onSwapSuccess,
}: Props) {
  const { colors, isDark } = useTheme();
  const [selectedSol, setSelectedSol] = useState<number>(0.005);
  const [swapping, setSwapping] = useState(false);
  const [swapStep, setSwapStep] = useState<'quoting' | 'building' | 'signing' | 'broadcasting' | null>(null);
  const [arming, setArming] = useState(false);
  const [lastTxSig, setLastTxSig] = useState<string | null>(null);
  const [guardArmed, setGuardArmed] = useState(false);

  const verdictMeta =
    report.verdict === 'SAFE'
      ? {
          color: colors.safe,
          bg: colors.safeBg,
          track: isDark ? '#1B3F2F' : '#CBEFD9',
          headline: 'Steady & Liquid',
          label: 'SAFE',
        }
      : report.verdict === 'CAUTION'
        ? {
            color: colors.caution,
            bg: colors.cautionBg,
            track: isDark ? '#443316' : '#FCE0A6',
            headline: 'Pause & Check Signals',
            label: 'CAUTION',
          }
        : {
            color: colors.danger,
            bg: colors.dangerBg,
            track: isDark ? '#4B1F21' : '#F9C6C7',
            headline: 'High Risk Detected',
            label: 'DANGER',
          };

  const executeSwapFlow = async (activeWallet: WalletSession) => {
    try {
      setSwapping(true);
      setSwapStep('quoting');
      const lamports = Math.round(selectedSol * 1_000_000_000).toString();
      const { swapTransaction, minContextSlot } = await fetchSwapTransaction({
        inputMint: WSOL_MINT,
        outputMint: report.tokenAddress,
        amountLamports: lamports,
        userPublicKey: activeWallet.publicKey,
        slippageBps: 300,
        onStep: (s) => setSwapStep(s),
      });

      const { signature, rpcUsed, elapsedMs } = await signAndSendSwapTransaction({
        swapTransactionBase64: swapTransaction,
        authToken: activeWallet.authToken,
        minContextSlot,
        onStep: (s) => setSwapStep(s),
      });

      setLastTxSig(signature);
      onSwapSuccess?.();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const relayNote =
        rpcUsed && typeof elapsedMs === 'number'
          ? `\nRelay: ${rpcUsed} (${elapsedMs}ms)`
          : rpcUsed
            ? `\nRelay: ${rpcUsed}`
            : '';
      Alert.alert(
        'Swap Sent',
        `Bought $${report.symbol} with ${selectedSol} SOL.\nSignature: ${shortenAddress(signature, 6)}${relayNote}`,
        [
          {
            text: 'View on Solscan',
            onPress: () => Linking.openURL(`https://solscan.io/tx/${signature}`),
          },
          { text: 'Done', style: 'cancel' },
        ]
      );
    } catch (err) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const msg = err instanceof Error ? err.message : 'Swap failed';
      Alert.alert('Swap Error', msg);
    } finally {
      setSwapping(false);
      setSwapStep(null);
    }
  };

  const handleQuickSwap = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    let activeWallet = wallet;
    if (!activeWallet) {
      activeWallet = await onConnectWallet();
      if (!activeWallet) return;
      // Let Android finish tearing down the connect MWA session before starting the swap session
      await new Promise((r) => setTimeout(r, 350));
    }

    if (report.tokenAddress === WSOL_MINT) {
      Alert.alert('Same Asset', 'Token is already Wrapped SOL.');
      return;
    }

    if (
      activeWallet.solBalance !== null &&
      activeWallet.solBalance < selectedSol + 0.0025
    ) {
      Alert.alert(
        'Low SOL for Fees & Rent',
        `Your wallet holds ${activeWallet.solBalance.toFixed(4)} SOL. Swapping ${selectedSol} SOL into an SPL token requires ~0.0025 SOL extra for token account rent and priority fees.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Try Anyway', onPress: () => executeSwapFlow(activeWallet!) },
        ]
      );
      return;
    }

    await executeSwapFlow(activeWallet);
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
    <View style={styles.stack}>
      {/* HERO VERDICT CARD */}
      <FadeSlideIn delay={0}>
        <View
          style={[
            styles.heroCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.topPills}>
            <View style={[styles.sourcePill, { backgroundColor: colors.surfaceSoft }]}>
              <Text style={[styles.sourceText, { color: colors.textSecondary }]}>
                From {report.parsedFrom.sourceApp}
              </Text>
            </View>
            <View style={[styles.verdictChip, { backgroundColor: verdictMeta.bg }]}>
              <Text style={[styles.verdictChipText, { color: verdictMeta.color }]}>
                {verdictMeta.label} • {verdictMeta.headline}
              </Text>
            </View>
          </View>

          <View style={styles.heroBody}>
            <View style={{ flex: 1 }}>
              <View style={styles.tokenTitleRow}>
                <TokenAvatar uri={report.imageUrl} symbol={report.symbol} size={46} />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.symbol, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {fmtSymbol(report.symbol)}
                  </Text>
                  <Text
                    style={[styles.name, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {report.name} · {report.primaryPool.dexName}
                  </Text>
                </View>
              </View>
              <Text style={[styles.price, { color: colors.textPrimary }]}>
                {fmtPrice(report.priceUsd)}
              </Text>
              <View style={styles.deltaRow}>
                <View
                  style={[
                    styles.deltaPill,
                    {
                      backgroundColor:
                        report.priceChange1hPct >= 0 ? colors.safeBg : colors.dangerBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.deltaText,
                      {
                        color:
                          report.priceChange1hPct >= 0 ? colors.safe : colors.danger,
                      },
                    ]}
                  >
                    1h {fmtPct(report.priceChange1hPct)}
                  </Text>
                </View>
                <View style={[styles.deltaPill, { backgroundColor: colors.surfaceSoft }]}>
                  <Text style={[styles.deltaText, { color: colors.textSecondary }]}>
                    24h {fmtPct(report.priceChange24hPct)}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.ringWrap}>
              <ScoreRing
                score={report.riskScore}
                color={verdictMeta.color}
                trackColor={verdictMeta.track}
                size={74}
              />
              <View style={styles.ringCenter}>
                <Text style={[styles.ringScore, { color: verdictMeta.color }]}>
                  {report.riskScore}
                </Text>
                <Text style={[styles.ringCaption, { color: colors.textMuted }]}>score</Text>
              </View>
            </View>
          </View>

          {report.cloneShield.isPotentialClone && report.cloneShield.canonicalPool ? (
            <View style={[styles.cloneCard, { backgroundColor: colors.dangerBg }]}>
              <Text style={[styles.cloneTitle, { color: colors.danger }]}>
                Clone Shield Alert
              </Text>
              <Text style={[styles.cloneBody, { color: colors.textPrimary }]}>
                {report.cloneShield.reason}
              </Text>
              <SpringPressable
                style={[styles.cloneBtn, { backgroundColor: colors.danger }]}
                onPress={() => onSwitchToken(report.cloneShield.canonicalPool!.baseTokenAddress)}
              >
                <Text style={styles.cloneBtnText}>
                  Switch to Canonical ${report.symbol} ({fmtUsd(report.cloneShield.canonicalPool.liquidityUsd)} LP)
                </Text>
              </SpringPressable>
            </View>
          ) : null}

          <View style={styles.chartSection}>
            <View style={styles.chartHeader}>
              <Text style={[styles.sectionKicker, { color: colors.textPrimary }]}>
                5-Minute Pulse
              </Text>
              <Text style={[styles.chartMeta, { color: colors.textMuted }]}>
                Vol 1h {fmtUsd(report.volume1hUsd)} · 24h {fmtUsd(report.volume24hUsd)}
              </Text>
            </View>
            <SparklineChart candles={report.sparkline} />
          </View>
        </View>
      </FadeSlideIn>

      {/* CLEAN MONOCHROME METRIC TILES */}
      <FadeSlideIn delay={80}>
        <View style={styles.metricsGrid}>
          <View
            style={[
              styles.metricCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              Pool Liquidity
            </Text>
            <Text style={[styles.metricValue, { color: colors.textPrimary }]}>
              {fmtUsd(report.liquidityUsd)}
            </Text>
            <Text style={[styles.metricSub, { color: colors.textSecondary }]}>
              {report.liquidityToFdvPct !== null
                ? `${report.liquidityToFdvPct}% of FDV`
                : 'Active DEX reserve'}
            </Text>
          </View>

          <View
            style={[
              styles.metricCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              Valuation (FDV)
            </Text>
            <Text style={[styles.metricValue, { color: colors.textPrimary }]}>
              {fmtUsd(report.fdvUsd ?? report.marketCapUsd)}
            </Text>
            <Text style={[styles.metricSub, { color: colors.textSecondary }]}>
              {report.primaryPool.poolAgeHours !== null
                ? `Age ${report.primaryPool.poolAgeHours < 24 ? `${report.primaryPool.poolAgeHours.toFixed(1)}h` : `${Math.round(report.primaryPool.poolAgeHours / 24)}d`}`
                : 'Solana Onchain'}
            </Text>
          </View>

          <View
            style={[
              styles.metricCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              Top-10 Holders
            </Text>
            <Text
              style={[
                styles.metricValue,
                {
                  color:
                    report.holders.top10Pct !== null && report.holders.top10Pct >= 45
                      ? colors.danger
                      : colors.textPrimary,
                },
              ]}
            >
              {report.holders.top10Pct !== null ? `${report.holders.top10Pct.toFixed(1)}%` : '—'}
            </Text>
            <Text style={[styles.metricSub, { color: colors.textSecondary }]}>
              {report.holders.count !== null
                ? `${report.holders.count.toLocaleString()} wallets`
                : 'Supply share'}
            </Text>
          </View>

          <View
            style={[
              styles.metricCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              1h Orderflow
            </Text>
            <Text style={[styles.metricValue, { color: colors.textPrimary }]}>
              {Math.round(report.buyPressure1hPct)}% Buys
            </Text>
            <View
              style={[
                styles.flowBarTrack,
                { backgroundColor: colors.surfaceSoft },
              ]}
            >
              <View
                style={[
                  styles.flowBarFill,
                  {
                    backgroundColor:
                      report.buyPressure1hPct >= 50 ? colors.safe : colors.danger,
                    width: `${Math.max(8, Math.min(92, report.buyPressure1hPct))}%`,
                  },
                ]}
              />
            </View>
            <Text style={[styles.metricSub, { color: colors.textSecondary }]}>
              {report.buys1h} buys · {report.sells1h} sells
            </Text>
          </View>
        </View>
      </FadeSlideIn>

      {/* EXIT DEPTH + SIGNALS CARD */}
      <FadeSlideIn delay={150}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
            Exit Depth Simulator
          </Text>
          <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
            Estimated price impact if you sell right now
          </Text>
          <View style={styles.slipRow}>
            {report.slippageTiers.map((tier) => {
              const impactColor =
                tier.severity === 'high'
                  ? colors.danger
                  : tier.severity === 'medium'
                    ? colors.caution
                    : colors.safe;
              return (
                <View
                  key={tier.tradeUsd}
                  style={[
                    styles.slipTile,
                    { backgroundColor: colors.surfaceSoft, borderColor: colors.border, borderWidth: 1 },
                  ]}
                >
                  <Text style={[styles.slipSize, { color: colors.textMuted }]}>
                    ${tier.tradeUsd}
                  </Text>
                  <Text style={[styles.slipImpact, { color: impactColor }]}>
                    {tier.priceImpactPct}%
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>What We Found</Text>
          <View style={styles.signalsList}>
            {report.signals.map((sig) => {
              const dot =
                sig.level === 'danger'
                  ? colors.danger
                  : sig.level === 'warning'
                    ? colors.caution
                    : colors.safe;
              return (
                <View
                  key={sig.id}
                  style={[styles.signalRow, { backgroundColor: colors.bg }]}
                >
                  <View style={[styles.signalDot, { backgroundColor: dot }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.signalLabel, { color: colors.textPrimary }]}>
                      {sig.label}
                    </Text>
                    <Text style={[styles.signalDetail, { color: colors.textSecondary }]}>
                      {sig.detail}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </FadeSlideIn>

      {/* RECENT WHALE TRADERS (SMART MONEY BRIDGE) */}
      {report.recentWhales && report.recentWhales.length > 0 ? (
        <FadeSlideIn delay={190}>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              Recent Pool Whales
            </Text>
            <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
              Tap any active trader to inspect their CoinGecko Solana Wallet PnL
            </Text>
            <View style={styles.signalsList}>
              {report.recentWhales.slice(0, 3).map((w) => {
                const isBuy = w.kind === 'buy';
                return (
                  <SpringPressable
                    key={`${w.walletAddress}_${w.txHash}`}
                    style={[styles.whaleRow, { backgroundColor: colors.bg }]}
                    onPress={() => onInspectWallet(w.walletAddress)}
                  >
                    <View
                      style={[
                        styles.whaleBadge,
                        { backgroundColor: isBuy ? colors.safeBg : colors.dangerBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.whaleBadgeText,
                          { color: isBuy ? colors.safe : colors.danger },
                        ]}
                      >
                        {isBuy ? 'BUY' : 'SELL'}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.signalLabel, { color: colors.textPrimary }]}>
                        {shortenAddress(w.walletAddress, 5)}
                      </Text>
                      <Text style={[styles.signalDetail, { color: colors.textSecondary }]}>
                        {fmtUsd(w.volumeUsd)} swap on {report.primaryPool.dexName}
                      </Text>
                    </View>
                    <Text style={[styles.whaleLink, { color: colors.tangerine }]}>
                      PnL →
                    </Text>
                  </SpringPressable>
                );
              })}
            </View>
          </View>
        </FadeSlideIn>
      ) : null}

      {/* 1-TAP MWA ACTION CARD */}
      <FadeSlideIn delay={220}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.swapHeader}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              Quick Action
            </Text>
            <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
              Pick size &amp; sign safely via Solana Mobile Wallet
            </Text>
          </View>

          <View style={styles.amountGroup}>
            {SWAP_AMOUNTS_SOL.map((amt) => {
              const active = selectedSol === amt;
              return (
                <SpringPressable
                  key={amt}
                  onPress={() => setSelectedSol(amt)}
                  style={[
                    styles.amtPill,
                    {
                      backgroundColor: active ? colors.textPrimary : colors.surface,
                      borderColor: active ? colors.textPrimary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.amtText,
                      { color: active ? colors.textInverse : colors.textSecondary },
                    ]}
                  >
                    {amt} SOL
                  </Text>
                </SpringPressable>
              );
            })}
          </View>

          <View style={styles.ctaRow}>
            <SpringPressable
              onPress={handleQuickSwap}
              disabled={swapping}
              style={[
                styles.primaryCta,
                { backgroundColor: colors.tangerine },
                swapping && { opacity: 0.8 },
              ]}
            >
              {swapping ? (
                <View style={styles.swappingRow}>
                  <ActivityIndicator color="#FFFFFF" size="small" />
                  <Text style={styles.primaryCtaText}>
                    {swapStep === 'quoting'
                      ? 'Quoting…'
                      : swapStep === 'building'
                        ? 'Building Tx…'
                        : swapStep === 'signing'
                          ? 'Approve in Wallet…'
                          : swapStep === 'broadcasting'
                            ? 'Sending Tx…'
                            : 'Swapping…'}
                  </Text>
                </View>
              ) : (
                <Text style={styles.primaryCtaText}>
                  {wallet ? `Swap ${selectedSol} SOL` : `Connect & Swap ${selectedSol} SOL`}
                </Text>
              )}
            </SpringPressable>

            <SpringPressable
              onPress={handleArmGuard}
              disabled={arming}
              style={[
                styles.guardCta,
                {
                  backgroundColor: guardArmed ? colors.safeBg : colors.surface,
                  borderColor: guardArmed ? colors.safe : colors.borderStrong,
                },
              ]}
            >
              <Text
                style={[
                  styles.guardCtaText,
                  { color: guardArmed ? colors.safe : colors.textPrimary },
                ]}
              >
                {guardArmed ? 'Guarded ✓' : 'Arm Guard'}
              </Text>
            </SpringPressable>
          </View>

          {lastTxSig ? (
            <SpringPressable
              onPress={() => Linking.openURL(`https://solscan.io/tx/${lastTxSig}`)}
              style={[styles.txReceipt, { backgroundColor: colors.safeBg }]}
            >
              <Text style={[styles.txReceiptText, { color: colors.safe }]}>
                Confirmed on Solana · View receipt ({shortenAddress(lastTxSig, 5)}) →
              </Text>
            </SpringPressable>
          ) : null}

          <CoinGeckoAttribution apiMode={report.apiMode} compact />
        </View>
      </FadeSlideIn>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 14,
  },
  heroCard: {
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    gap: 16,
    ...SHADOWS.card,
  },
  topPills: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  sourcePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  sourceText: {
    fontSize: 11,
    fontWeight: '700',
  },
  verdictChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  verdictChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  heroBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  tokenTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  symbol: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  name: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  price: {
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 10,
    letterSpacing: -0.4,
  },
  deltaRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  deltaPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  deltaText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  ringWrap: {
    width: 74,
    height: 74,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
  },
  ringScore: {
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 22,
    fontVariant: ['tabular-nums'],
  },
  ringCaption: {
    fontSize: 10,
    fontWeight: '700',
  },
  cloneCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 8,
  },
  cloneTitle: {
    fontSize: 14,
    fontWeight: '900',
  },
  cloneBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  cloneBtn: {
    borderRadius: RADIUS.pill,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 2,
  },
  cloneBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  chartSection: {
    gap: 8,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionKicker: {
    fontSize: 13,
    fontWeight: '800',
  },
  chartMeta: {
    fontSize: 11,
    fontWeight: '600',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metricCard: {
    width: '48.4%',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 15,
    gap: 4,
    ...SHADOWS.card,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  metricValue: {
    fontSize: 19,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
    marginTop: 2,
  },
  metricSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  flowBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginVertical: 4,
  },
  flowBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  card: {
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    gap: 10,
    ...SHADOWS.card,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  cardSub: {
    fontSize: 12,
    marginTop: -4,
  },
  slipRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  slipTile: {
    flex: 1,
    borderRadius: RADIUS.md,
    paddingVertical: 11,
    alignItems: 'center',
    gap: 2,
  },
  slipSize: {
    fontSize: 11,
    fontWeight: '700',
  },
  slipImpact: {
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: 1,
    marginVertical: 6,
  },
  signalsList: {
    gap: 10,
  },
  signalRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    padding: 12,
    borderRadius: RADIUS.md,
  },
  signalDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  signalLabel: {
    fontSize: 13,
    fontWeight: '800',
  },
  signalDetail: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  whaleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: RADIUS.md,
    minHeight: 52,
  },
  whaleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  whaleBadgeText: {
    fontSize: 10,
    fontWeight: '900',
  },
  whaleLink: {
    fontSize: 12,
    fontWeight: '900',
  },
  swapHeader: {
    gap: 6,
  },
  amountGroup: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 2,
  },
  amtPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amtText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  primaryCta: {
    flex: 1.55,
    minHeight: 50,
    borderRadius: RADIUS.pill,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.card,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  swappingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  guardCta: {
    flex: 1,
    minHeight: 50,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guardCtaText: {
    fontSize: 13,
    fontWeight: '800',
  },
  txReceipt: {
    borderRadius: RADIUS.pill,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  txReceiptText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
