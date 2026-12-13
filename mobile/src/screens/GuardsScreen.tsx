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
import { RADIUS, SHADOWS, SPACING } from '../theme';
import { useTheme } from '../theme/ThemeContext';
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
  const { colors } = useTheme();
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
      style={[styles.scroll, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <FadeSlideIn delay={0}>
        <View
          style={[
            styles.heroCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Liquidity Guards
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Sleep easy. We watch CoinGecko pool reserves and alert you if LP drops &gt;20% or hits +50%.
            </Text>
          </View>
          <SpringPressable
            style={[
              styles.checkBtn,
              { backgroundColor: colors.textPrimary },
              (checking || guards.length === 0) && { opacity: 0.45 },
            ]}
            onPress={handleCheckAll}
            disabled={checking || guards.length === 0}
          >
            {checking ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <Text style={[styles.checkBtnText, { color: colors.textInverse }]}>
                Refresh
              </Text>
            )}
          </SpringPressable>
        </View>
      </FadeSlideIn>

      {guards.length === 0 ? (
        <FadeSlideIn delay={80}>
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <BreathingOrb
              size={78}
              color={colors.lavender}
              ringColor={colors.lavenderSoft}
              mood="calm"
            />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No guards armed yet
            </Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Inspect any Solana token on the HUD tab and tap "Arm Guard" to watch its live pool health.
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
              ? { color: colors.danger, bg: colors.dangerBg, label: 'LP ALERT' }
              : g.status === 'TRIGGERED_TP'
                ? { color: colors.safe, bg: colors.safeBg, label: 'PROFIT HIT' }
                : { color: colors.geckoLime, bg: colors.geckoSoft, label: 'WATCHING' };

          return (
            <FadeSlideIn key={g.id} delay={index * 60}>
              <View
                style={[
                  styles.guardCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.guardTop}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <TokenAvatar uri={g.imageUrl} symbol={g.symbol} size={40} />
                    <View>
                      <Text style={[styles.guardSymbol, { color: colors.textPrimary }]}>
                        ${g.symbol}
                      </Text>
                      <Text style={[styles.guardName, { color: colors.textSecondary }]}>
                        {g.name}
                      </Text>
                    </View>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.statusText, { color: badge.color }]}>
                      {badge.label}
                    </Text>
                  </View>
                </View>

                <View style={[styles.metricsBand, { backgroundColor: colors.bg }]}>
                  <Text style={[styles.metricLine, { color: colors.textPrimary }]}>
                    LP {fmtUsd(g.initialLiquidityUsd)} → {fmtUsd(g.lastLiquidityUsd)} ({lpDelta >= 0 ? '+' : ''}
                    {lpDelta.toFixed(1)}%)
                  </Text>
                  <Text style={[styles.metricSub, { color: colors.textSecondary }]}>
                    Triggers at -{g.lpDropAlertPct}% LP drain or +{g.takeProfitPct}% gain
                  </Text>
                </View>

                <View style={styles.btnRow}>
                  <SpringPressable
                    style={[styles.openBtn, { backgroundColor: colors.tangerine }]}
                    onPress={() => onInspectToken(g.tokenAddress)}
                  >
                    <Text style={styles.openBtnText}>Open HUD</Text>
                  </SpringPressable>
                  <SpringPressable
                    style={[styles.simBtn, { backgroundColor: colors.surfaceSoft }]}
                    onPress={() =>
                      sendGuardAlertNotification({
                        symbol: g.symbol,
                        tokenAddress: g.tokenAddress,
                        reason: 'LP_DROP',
                        deltaPct: -24.5,
                      })
                    }
                  >
                    <Text style={[styles.simBtnText, { color: colors.textPrimary }]}>
                      Test Alert
                    </Text>
                  </SpringPressable>
                  <SpringPressable
                    style={[styles.delBtn, { backgroundColor: colors.dangerBg }]}
                    onPress={() => onRemoveGuard(g.id)}
                  >
                    <Text style={[styles.delBtnText, { color: colors.danger }]}>
                      Remove
                    </Text>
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
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  checkBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  emptyCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: 10,
    ...SHADOWS.card,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '900',
    marginTop: 4,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  guardCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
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
    fontSize: 20,
    fontWeight: '900',
  },
  guardName: {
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
    borderRadius: RADIUS.md,
    padding: 12,
    gap: 3,
  },
  metricLine: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metricSub: {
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
    borderRadius: RADIUS.pill,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  simBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  delBtn: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  delBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
