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
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme';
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
  if (val >= 0.01) return `$${val.toFixed(5)}`;
  if (val >= 0.0001) return `$${val.toFixed(6)}`;
  const fixed = val.toFixed(9).replace(/0+$/, '');
  return `$${fixed}`;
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
  onInspectWallet,
  onArmGuard,
}: Props) {
  const [selectedSol, setSelectedSol] = useState<number>(0.01);
  const [swapping, setSwapping] = useState(false);
  const [arming, setArming] = useState(false);
  const [lastTxSig, setLastTxSig] = useState<string | null>(null);
  const [guardArmed, setGuardArmed] = useState(false);

  const verdictMeta =
    report.verdict === 'SAFE'
      ? {
          color: COLORS.safe,
          bg: COLORS.safeBg,
          track: '#CBEFD9',
          headline: 'Steady & Liquid',
          label: 'SAFE',
        }
      : report.verdict === 'CAUTION'
        ? {
            color: COLORS.caution,
            bg: COLORS.cautionBg,
            track: '#FCE0A6',
            headline: 'Pause & Check Signals',
            label: 'CAUTION',
          }
        : {
            color: COLORS.danger,
            bg: COLORS.dangerBg,
            track: '#F9C6C7',
            headline: 'High Risk Detected',
            label: 'DANGER',
          };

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
    <View style={styles.stack}>
      {/* HERO VERDICT CARD */}
      <FadeSlideIn delay={0}>
        <View style={styles.heroCard}>
          <View style={styles.topPills}>
            <View style={styles.sourcePill}>
              <Text style={styles.sourceText}>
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
                  <Text style={styles.symbol} numberOfLines={1}>
                    ${report.symbol}
                  </Text>
                  <Text style={styles.name} numberOfLines={1}>
                    {report.name} · {report.primaryPool.dexName}
                  </Text>
                </View>
              </View>
              <Text style={styles.price}>{fmtPrice(report.priceUsd)}</Text>
              <View style={styles.deltaRow}>
                <View
                  style={[
                    styles.deltaPill,
                    {
                      backgroundColor:
                        report.priceChange1hPct >= 0 ? COLORS.safeBg : COLORS.dangerBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.deltaText,
                      {
                        color:
                          report.priceChange1hPct >= 0 ? COLORS.safe : COLORS.danger,
                      },
                    ]}
                  >
                    1h {fmtPct(report.priceChange1hPct)}
                  </Text>
                </View>
                <View style={[styles.deltaPill, { backgroundColor: COLORS.surfaceSoft }]}>
                  <Text style={[styles.deltaText, { color: COLORS.textSecondary }]}>
                    24h {fmtPct(report.priceChange24hPct)}
                  </Text>
                </View>
              </View>
            </View>

            {/* Animated Risk Score Ring */}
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
                <Text style={styles.ringCaption}>score</Text>
              </View>
            </View>
          </View>

          {/* CLONE SHIELD CALLOUT */}
          {report.cloneShield.isPotentialClone && report.cloneShield.canonicalPool ? (
            <View style={styles.cloneCard}>
              <Text style={styles.cloneTitle}>Clone Shield Alert</Text>
              <Text style={styles.cloneBody}>{report.cloneShield.reason}</Text>
              <SpringPressable
                style={styles.cloneBtn}
                onPress={() => onSwitchToken(report.cloneShield.canonicalPool!.baseTokenAddress)}
              >
                <Text style={styles.cloneBtnText}>
                  Switch to Canonical ${report.symbol} ({fmtUsd(report.cloneShield.canonicalPool.liquidityUsd)} LP)
                </Text>
              </SpringPressable>
            </View>
          ) : null}

          {/* 5m Sparkline */}
          <View style={styles.chartSection}>
            <View style={styles.chartHeader}>
              <Text style={styles.sectionKicker}>5-Minute Pulse</Text>
              <Text style={styles.chartMeta}>
                Vol 1h {fmtUsd(report.volume1hUsd)} · 24h {fmtUsd(report.volume24hUsd)}
              </Text>
            </View>
            <SparklineChart candles={report.sparkline} />
          </View>
        </View>
      </FadeSlideIn>

      {/* SOFT METRIC TILES */}
      <FadeSlideIn delay={80}>
        <View style={styles.metricsGrid}>
          <View style={[styles.metricCard, { backgroundColor: COLORS.geckoSoft }]}>
            <Text style={styles.metricLabel}>Pool Liquidity</Text>
            <Text style={styles.metricValue}>{fmtUsd(report.liquidityUsd)}</Text>
            <Text style={styles.metricSub}>
              {report.liquidityToFdvPct !== null
                ? `${report.liquidityToFdvPct}% of FDV`
                : 'Active DEX reserve'}
            </Text>
          </View>

          <View style={[styles.metricCard, { backgroundColor: COLORS.skySoft }]}>
            <Text style={styles.metricLabel}>Valuation (FDV)</Text>
            <Text style={styles.metricValue}>{fmtUsd(report.fdvUsd ?? report.marketCapUsd)}</Text>
            <Text style={styles.metricSub}>
              {report.primaryPool.poolAgeHours !== null
                ? `Age ${report.primaryPool.poolAgeHours < 24 ? `${report.primaryPool.poolAgeHours.toFixed(1)}h` : `${Math.round(report.primaryPool.poolAgeHours / 24)}d`}`
                : 'Solana Onchain'}
            </Text>
          </View>

          <View style={[styles.metricCard, { backgroundColor: COLORS.sunSoft }]}>
            <Text style={styles.metricLabel}>Top-10 Holders</Text>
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
              {report.holders.count !== null
                ? `${report.holders.count.toLocaleString()} wallets`
                : 'Supply share'}
            </Text>
          </View>

          <View style={[styles.metricCard, { backgroundColor: COLORS.lavenderSoft }]}>
            <Text style={styles.metricLabel}>1h Orderflow</Text>
            <Text style={styles.metricValue}>{Math.round(report.buyPressure1hPct)}% Buys</Text>
            <View style={styles.flowBarTrack}>
              <View
                style={[
                  styles.flowBarFill,
                  { width: `${Math.max(8, Math.min(92, report.buyPressure1hPct))}%` },
                ]}
              />
            </View>
            <Text style={styles.metricSub}>
              {report.buys1h} buys · {report.sells1h} sells
            </Text>
          </View>
        </View>
      </FadeSlideIn>

      {/* EXIT DEPTH + SIGNALS CARD */}
      <FadeSlideIn delay={150}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Exit Depth Simulator</Text>
          <Text style={styles.cardSub}>Estimated price impact if you sell right now</Text>
          <View style={styles.slipRow}>
            {report.slippageTiers.map((tier) => {
              const palette =
                tier.severity === 'high'
                  ? { color: COLORS.danger, bg: COLORS.dangerBg }
                  : tier.severity === 'medium'
                    ? { color: COLORS.caution, bg: COLORS.cautionBg }
                    : { color: COLORS.safe, bg: COLORS.safeBg };
              return (
                <View key={tier.tradeUsd} style={[styles.slipTile, { backgroundColor: palette.bg }]}>
                  <Text style={styles.slipSize}>${tier.tradeUsd}</Text>
                  <Text style={[styles.slipImpact, { color: palette.color }]}>
                    {tier.priceImpactPct}%
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={styles.divider} />

          <Text style={styles.cardTitle}>What We Found</Text>
          <View style={styles.signalsList}>
            {report.signals.map((sig) => {
              const dot =
                sig.level === 'danger'
                  ? COLORS.danger
                  : sig.level === 'warning'
                    ? COLORS.caution
                    : COLORS.safe;
              return (
                <View key={sig.id} style={styles.signalRow}>
                  <View style={[styles.signalDot, { backgroundColor: dot }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.signalLabel}>{sig.label}</Text>
                    <Text style={styles.signalDetail}>{sig.detail}</Text>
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
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Recent Pool Whales</Text>
            <Text style={styles.cardSub}>
              Tap any active trader to inspect their CoinGecko Solana Wallet PnL
            </Text>
            <View style={styles.signalsList}>
              {report.recentWhales.slice(0, 3).map((w) => {
                const isBuy = w.kind === 'buy';
                return (
                  <SpringPressable
                    key={`${w.walletAddress}_${w.txHash}`}
                    style={styles.whaleRow}
                    onPress={() => onInspectWallet(w.walletAddress)}
                  >
                    <View
                      style={[
                        styles.whaleBadge,
                        { backgroundColor: isBuy ? COLORS.safeBg : COLORS.dangerBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.whaleBadgeText,
                          { color: isBuy ? COLORS.safe : COLORS.danger },
                        ]}
                      >
                        {isBuy ? 'BUY' : 'SELL'}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.signalLabel}>
                        {shortenAddress(w.walletAddress, 5)}
                      </Text>
                      <Text style={styles.signalDetail}>
                        {fmtUsd(w.volumeUsd)} swap on {report.primaryPool.dexName}
                      </Text>
                    </View>
                    <Text style={styles.whaleLink}>PnL →</Text>
                  </SpringPressable>
                );
              })}
            </View>
          </View>
        </FadeSlideIn>
      ) : null}

      {/* 1-TAP MWA ACTION CARD */}
      <FadeSlideIn delay={220}>
        <View style={[styles.card, styles.actionCard]}>
          <View style={styles.swapTop}>
            <View>
              <Text style={styles.cardTitle}>Quick Action</Text>
              <Text style={styles.cardSub}>Sign safely via Solana Mobile Wallet</Text>
            </View>
            <View style={styles.amountGroup}>
              {SWAP_AMOUNTS_SOL.map((amt) => {
                const active = selectedSol === amt;
                return (
                  <SpringPressable
                    key={amt}
                    onPress={() => setSelectedSol(amt)}
                    style={[styles.amtPill, active && styles.amtPillActive]}
                  >
                    <Text style={[styles.amtText, active && styles.amtTextActive]}>
                      {amt}
                    </Text>
                  </SpringPressable>
                );
              })}
            </View>
          </View>

          <View style={styles.ctaRow}>
            <SpringPressable
              onPress={handleQuickSwap}
              disabled={swapping}
              style={[styles.primaryCta, swapping && { opacity: 0.65 }]}
            >
              {swapping ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.primaryCtaText}>
                  {wallet ? `Swap ${selectedSol} SOL` : `Connect & Swap ${selectedSol} SOL`}
                </Text>
              )}
            </SpringPressable>

            <SpringPressable
              onPress={handleArmGuard}
              disabled={arming}
              style={[styles.guardCta, guardArmed && styles.guardCtaArmed]}
            >
              <Text style={[styles.guardCtaText, guardArmed && { color: COLORS.safe }]}>
                {guardArmed ? 'Guarded ✓' : 'Arm Guard'}
              </Text>
            </SpringPressable>
          </View>

          {lastTxSig ? (
            <SpringPressable
              onPress={() => Linking.openURL(`https://solscan.io/tx/${lastTxSig}`)}
              style={styles.txReceipt}
            >
              <Text style={styles.txReceiptText}>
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
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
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
    backgroundColor: COLORS.surfaceSoft,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  sourceText: {
    color: COLORS.textSecondary,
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
    color: COLORS.textPrimary,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  name: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  price: {
    color: COLORS.textPrimary,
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
  },
  ringCaption: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  cloneCard: {
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 8,
  },
  cloneTitle: {
    color: COLORS.danger,
    fontSize: 14,
    fontWeight: '900',
  },
  cloneBody: {
    color: COLORS.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  cloneBtn: {
    backgroundColor: COLORS.danger,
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
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  chartMeta: {
    color: COLORS.textMuted,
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
    padding: 16,
    gap: 4,
  },
  metricLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  metricValue: {
    color: COLORS.textPrimary,
    fontSize: 19,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
    marginTop: 2,
  },
  metricSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  flowBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(123, 97, 255, 0.18)',
    overflow: 'hidden',
    marginVertical: 4,
  },
  flowBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: COLORS.lavender,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
    ...SHADOWS.card,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  cardSub: {
    color: COLORS.textSecondary,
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
    color: COLORS.textSecondary,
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
    backgroundColor: COLORS.border,
    marginVertical: 6,
  },
  signalsList: {
    gap: 10,
  },
  signalRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    backgroundColor: COLORS.bg,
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
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  signalDetail: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  whaleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bg,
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
    color: COLORS.lavender,
    fontSize: 12,
    fontWeight: '900',
  },
  actionCard: {
    backgroundColor: COLORS.surfaceTint,
    borderColor: '#F7DFC6',
  },
  swapTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  amountGroup: {
    flexDirection: 'row',
    gap: 10,
  },
  amtPill: {
    minHeight: 44,
    minWidth: 48,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amtPillActive: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  amtText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  amtTextActive: {
    color: '#FFFFFF',
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  primaryCta: {
    flex: 1.55,
    minHeight: 50,
    backgroundColor: COLORS.tangerine,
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
  guardCta: {
    flex: 1,
    minHeight: 50,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guardCtaArmed: {
    backgroundColor: COLORS.safeBg,
    borderColor: '#BEEAD5',
  },
  guardCtaText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  txReceipt: {
    backgroundColor: COLORS.safeBg,
    borderRadius: RADIUS.pill,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  txReceiptText: {
    color: COLORS.safe,
    fontSize: 12,
    fontWeight: '800',
  },
});
