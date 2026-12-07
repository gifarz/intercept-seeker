import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchTriageReport } from '../api/client';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { BreathingOrb, FadeSlideIn, SpringPressable } from '../components/Motion';
import { TokenAvatar } from '../components/TokenAvatar';
import { sendGuardAlertNotification } from '../services/guard';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme';
import type { LiquidityGuard } from '../types';

interface Props {
  guards: LiquidityGuard[];
  onUpdateGuards: (next: LiquidityGuard[]) => Promise<void>;
  onRemoveGuard: (id: string) => Promise<void>;
  onInspectToken: (tokenAddress: string) => void;
}

function fmtUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export function GuardsScreen({
  guards,
  onUpdateGuards,
  onRemoveGuard,
  onInspectToken,
}: Props) {
  const [checking, setChecking] = useState(false);

  const handleCheckAll = async () => {
    if (guards.length === 0) return;
    setChecking(true);
    try {
      const updated = await Promise.all(
        guards.map(async (g) => {
          try {
            const report = await fetchTriageReport(g.tokenAddress);
            const lpDeltaPct =
              g.initialLiquidityUsd > 0
                ? ((report.liquidityUsd - g.initialLiquidityUsd) / g.initialLiquidityUsd) * 100
                : 0;
            const priceDeltaPct =
              g.initialPriceUsd > 0
                ? ((report.priceUsd - g.initialPriceUsd) / g.initialPriceUsd) * 100
                : 0;

            let status = g.status;
            if (lpDeltaPct <= -g.lpDropAlertPct) {
              status = 'TRIGGERED_LP';
              await sendGuardAlertNotification({
                symbol: g.symbol,
                tokenAddress: g.tokenAddress,
                reason: 'LP_DROP',
                deltaPct: lpDeltaPct,
              });
            } else if (priceDeltaPct >= g.takeProfitPct) {
              status = 'TRIGGERED_TP';
              await sendGuardAlertNotification({
                symbol: g.symbol,
                tokenAddress: g.tokenAddress,
                reason: 'TAKE_PROFIT',
                deltaPct: priceDeltaPct,
              });
            }

            return {
              ...g,
              lastLiquidityUsd: report.liquidityUsd,
              lastPriceUsd: report.priceUsd,
              lastCheckedAt: new Date().toISOString(),
              status,
            };
          } catch {
            return g;
          }
        })
      );
      await onUpdateGuards(updated);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setChecking(false);
    }
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <FadeSlideIn delay={0}>
        <View style={styles.heroCard}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.title}>Liquidity Guards</Text>
            <Text style={styles.subtitle}>
              Sleep easy. We watch CoinGecko pool reserves and alert you if LP drops &gt;20% or hits +50%.
            </Text>
          </View>
          <SpringPressable
            style={[styles.checkBtn, (checking || guards.length === 0) && { opacity: 0.45 }]}
            onPress={handleCheckAll}
            disabled={checking || guards.length === 0}
          >
            {checking ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.checkBtnText}>Refresh</Text>
            )}
          </SpringPressable>
        </View>
      </FadeSlideIn>

      {guards.length === 0 ? (
        <FadeSlideIn delay={80}>
          <View style={styles.emptyCard}>
            <BreathingOrb size={78} color={COLORS.lavender} ringColor={COLORS.lavenderSoft} mood="calm" />
            <Text style={styles.emptyTitle}>No guards armed yet</Text>
            <Text style={styles.emptySub}>
              Inspect any Solana token on the Intercept tab and tap "Arm Guard" to watch its live pool health.
            </Text>
          </View>
        </FadeSlideIn>
      ) : (
        guards.map((g, index) => {
          const lpDelta =
            g.initialLiquidityUsd > 0
              ? ((g.lastLiquidityUsd - g.initialLiquidityUsd) / g.initialLiquidityUsd) * 100
              : 0;
          const badge =
            g.status === 'TRIGGERED_LP'
              ? { color: COLORS.danger, bg: COLORS.dangerBg, label: 'LP ALERT' }
              : g.status === 'TRIGGERED_TP'
                ? { color: COLORS.safe, bg: COLORS.safeBg, label: 'PROFIT HIT' }
                : { color: COLORS.geckoLime, bg: COLORS.geckoSoft, label: 'WATCHING' };

          return (
            <FadeSlideIn key={g.id} delay={index * 60}>
              <View style={styles.guardCard}>
                <View style={styles.guardTop}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <TokenAvatar uri={g.imageUrl} symbol={g.symbol} size={40} />
                    <View>
                      <Text style={styles.guardSymbol}>${g.symbol}</Text>
                      <Text style={styles.guardName}>{g.name}</Text>
                    </View>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.statusText, { color: badge.color }]}>
                      {badge.label}
                    </Text>
                  </View>
                </View>

                <View style={styles.metricsBand}>
                  <Text style={styles.metricLine}>
                    LP {fmtUsd(g.initialLiquidityUsd)} → {fmtUsd(g.lastLiquidityUsd)} ({lpDelta >= 0 ? '+' : ''}
                    {lpDelta.toFixed(1)}%)
                  </Text>
                  <Text style={styles.metricSub}>
                    Triggers at -{g.lpDropAlertPct}% LP drain or +{g.takeProfitPct}% gain
                  </Text>
                </View>

                <View style={styles.btnRow}>
                  <SpringPressable
                    style={styles.openBtn}
                    onPress={() => onInspectToken(g.tokenAddress)}
                  >
                    <Text style={styles.openBtnText}>Open HUD</Text>
                  </SpringPressable>
                  <SpringPressable
                    style={styles.simBtn}
                    onPress={() =>
                      sendGuardAlertNotification({
                        symbol: g.symbol,
                        tokenAddress: g.tokenAddress,
                        reason: 'LP_DROP',
                        deltaPct: -24.5,
                      })
                    }
                  >
                    <Text style={styles.simBtnText}>Test Alert</Text>
                  </SpringPressable>
                  <SpringPressable style={styles.delBtn} onPress={() => onRemoveGuard(g.id)}>
                    <Text style={styles.delBtnText}>Remove</Text>
                  </SpringPressable>
                </View>
              </View>
            </FadeSlideIn>
          );
        })
      )}

      <CoinGeckoAttribution />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    padding: SPACING.md,
    gap: 14,
    paddingBottom: 112,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  checkBtn: {
    backgroundColor: COLORS.textPrimary,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
  },
  checkBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: 10,
    ...SHADOWS.card,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '900',
    marginTop: 4,
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  guardCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: 12,
    ...SHADOWS.card,
  },
  guardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  guardSymbol: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '900',
  },
  guardName: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  statusPill: {
    borderRadius: RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '900',
  },
  metricsBand: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    padding: 12,
    gap: 3,
  },
  metricLine: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  metricSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  openBtn: {
    flex: 1,
    minHeight: 46,
    backgroundColor: COLORS.tangerine,
    borderRadius: RADIUS.pill,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  simBtn: {
    flex: 1,
    minHeight: 46,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.pill,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  simBtnText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  delBtn: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.dangerBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  delBtnText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '800',
  },
});
