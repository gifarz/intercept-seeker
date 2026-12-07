import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchTriageReport } from '../api/client';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { sendGuardAlertNotification } from '../services/guard';
import { COLORS, RADIUS, SPACING } from '../theme';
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
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Liquidity Rug Guards</Text>
          <Text style={styles.subtitle}>
            Alerts you via native Android push if pool LP drains &gt;20% or hits +50% target.
          </Text>
        </View>
        <Pressable
          style={[styles.checkBtn, (checking || guards.length === 0) && { opacity: 0.5 }]}
          onPress={handleCheckAll}
          disabled={checking || guards.length === 0}
        >
          {checking ? (
            <ActivityIndicator size="small" color={COLORS.bg} />
          ) : (
            <Text style={styles.checkBtnText}>Check Live</Text>
          )}
        </Pressable>
      </View>

      {guards.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No Guards Armed Yet</Text>
          <Text style={styles.emptySub}>
            Triage any Solana token on the Intercept tab and tap "Arm LP Guard" to monitor its CoinGecko pool reserves.
          </Text>
        </View>
      ) : (
        guards.map((g) => {
          const lpDelta =
            g.initialLiquidityUsd > 0
              ? ((g.lastLiquidityUsd - g.initialLiquidityUsd) / g.initialLiquidityUsd) * 100
              : 0;
          const badgeColor =
            g.status === 'TRIGGERED_LP'
              ? COLORS.danger
              : g.status === 'TRIGGERED_TP'
                ? COLORS.solanaTeal
                : COLORS.geckoLime;

          return (
            <View key={g.id} style={styles.guardCard}>
              <View style={styles.guardTop}>
                <View>
                  <Text style={styles.guardSymbol}>${g.symbol}</Text>
                  <Text style={styles.guardName}>{g.name}</Text>
                </View>
                <View style={[styles.statusBadge, { borderColor: badgeColor }]}>
                  <Text style={[styles.statusText, { color: badgeColor }]}>{g.status}</Text>
                </View>
              </View>

              <View style={styles.guardMetrics}>
                <Text style={styles.metricLine}>
                  Initial LP: {fmtUsd(g.initialLiquidityUsd)} → Live LP: {fmtUsd(g.lastLiquidityUsd)} ({lpDelta >= 0 ? '+' : ''}
                  {lpDelta.toFixed(1)}%)
                </Text>
                <Text style={styles.metricSub}>
                  Alert triggers: -{g.lpDropAlertPct}% LP drain • +{g.takeProfitPct}% Take-Profit
                </Text>
              </View>

              <View style={styles.btnRow}>
                <Pressable style={styles.openBtn} onPress={() => onInspectToken(g.tokenAddress)}>
                  <Text style={styles.openBtnText}>Open HUD</Text>
                </Pressable>
                <Pressable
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
                  <Text style={styles.simBtnText}>Test Push</Text>
                </Pressable>
                <Pressable style={styles.delBtn} onPress={() => onRemoveGuard(g.id)}>
                  <Text style={styles.delBtnText}>Remove</Text>
                </Pressable>
              </View>
            </View>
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
    gap: SPACING.md,
    paddingBottom: 36,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '900',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  checkBtn: {
    backgroundColor: COLORS.geckoLime,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  checkBtnText: {
    color: '#071005',
    fontSize: 12,
    fontWeight: '900',
  },
  emptyBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  guardCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 10,
  },
  guardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  guardSymbol: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '900',
  },
  guardName: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  statusBadge: {
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  guardMetrics: {
    gap: 3,
  },
  metricLine: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  metricSub: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  openBtn: {
    flex: 1,
    backgroundColor: COLORS.solanaTeal,
    borderRadius: RADIUS.sm,
    paddingVertical: 9,
    alignItems: 'center',
  },
  openBtnText: {
    color: '#06110D',
    fontSize: 12,
    fontWeight: '900',
  },
  simBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingVertical: 9,
    alignItems: 'center',
  },
  simBtnText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  delBtn: {
    paddingHorizontal: 12,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.dangerBg,
    justifyContent: 'center',
  },
  delBtnText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '800',
  },
});
