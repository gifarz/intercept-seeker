import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { checkGuardsLive } from '../api/client';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { FadeSlideIn, SpringPressable } from '../components/Motion';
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
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

function fmtPrice(val: number): string {
  if (!Number.isFinite(val) || val === 0) return '$0.00';
  if (val >= 1) return `$${val.toFixed(4)}`;
  if (val >= 0.01) return `$${val.toFixed(5)}`;
  if (val >= 0.0001) return `$${val.toFixed(6)}`;
  const fixed = val.toFixed(8).replace(/0+$/, '');
  return `$${fixed}`;
}

function fmtSymbol(sym: string): string {
  return `$${sym.replace(/^\$+/, '')}`;
}

function fmtCheckedAt(iso: string | null): string {
  if (!iso) return 'Not checked yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function GuardsScreen({
  guards,
  onUpdateGuards,
  onRemoveGuard,
  onInspectToken,
}: Props) {
  const { colors } = useTheme();
  const [checking, setChecking] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasAutoChecked = useRef(false);
  const guardsRef = useRef(guards);
  guardsRef.current = guards;

  const handleCheckAll = useCallback(
    async (isPullRefresh = false) => {
      const current = guardsRef.current;
      if (current.length === 0) return;

      if (isPullRefresh) setRefreshing(true);
      else setChecking(true);

      try {
        const { results, checkedAt } = await checkGuardsLive(current);
        const byAddr = new Map(results.map((r) => [r.tokenAddress, r]));

        const updated = await Promise.all(
          current.map(async (g) => {
            const live = byAddr.get(g.tokenAddress);
            if (!live) return g;

            let status: LiquidityGuard['status'] = g.status;
            if (live.triggerReason === null) {
              status = 'ARMED';
            } else if (live.triggerReason === 'LP_DROP') {
              if (g.status !== 'TRIGGERED_LP') {
                await sendGuardAlertNotification({
                  symbol: g.symbol.replace(/^\$+/, ''),
                  tokenAddress: g.tokenAddress,
                  reason: 'LP_DROP',
                  deltaPct: live.lpChangePct,
                });
              }
              status = 'TRIGGERED_LP';
            } else if (live.triggerReason === 'TAKE_PROFIT') {
              if (g.status !== 'TRIGGERED_TP') {
                await sendGuardAlertNotification({
                  symbol: g.symbol.replace(/^\$+/, ''),
                  tokenAddress: g.tokenAddress,
                  reason: 'TAKE_PROFIT',
                  deltaPct: live.priceChangePct,
                });
              }
              status = 'TRIGGERED_TP';
            }

            return {
              ...g,
              lastLiquidityUsd: live.currentLiquidityUsd,
              lastPriceUsd: live.currentPriceUsd,
              lastCheckedAt: checkedAt,
              status,
            };
          })
        );

        await onUpdateGuards(updated);
        if (isPullRefresh) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
      } finally {
        setChecking(false);
        setRefreshing(false);
      }
    },
    [onUpdateGuards]
  );

  // Auto-refresh live LP & price the moment the user opens the Guards tab
  useEffect(() => {
    if (!hasAutoChecked.current && guards.length > 0) {
      hasAutoChecked.current = true;
      handleCheckAll(false);
    }
  }, [guards.length, handleCheckAll]);

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => handleCheckAll(true)}
          tintColor={colors.tangerine}
        />
      }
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
              Live CoinGecko pool reserves &amp; price tracking. Alerts at -{guards[0]?.lpDropAlertPct ?? 20}% LP or +{guards[0]?.takeProfitPct ?? 50}% price.
            </Text>
          </View>
          <SpringPressable
            style={[
              styles.checkBtn,
              { backgroundColor: colors.textPrimary },
              (checking || guards.length === 0) && { opacity: 0.55 },
            ]}
            onPress={() => handleCheckAll(false)}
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
            <View
              style={[
                styles.emptyEmblem,
                { backgroundColor: colors.surfaceSoft, borderColor: colors.border },
              ]}
            >
              <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M12 2.8L19.2 5.6V11.3C19.2 15.9 16.1 19.6 12 21.2C7.9 19.6 4.8 15.9 4.8 11.3V5.6L12 2.8Z"
                  stroke={colors.textPrimary}
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                />
                <Path
                  d="M9.2 12.1L11.2 14.1L15.1 10.2"
                  stroke={colors.tangerine}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </View>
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
          const priceDelta =
            g.initialPriceUsd > 0
              ? ((g.lastPriceUsd - g.initialPriceUsd) / g.initialPriceUsd) * 100
              : 0;

          const badge =
            g.status === 'TRIGGERED_LP'
              ? { color: colors.danger, bg: colors.dangerBg, label: 'LP ALERT' }
              : g.status === 'TRIGGERED_TP'
                ? { color: colors.safe, bg: colors.safeBg, label: 'PROFIT HIT' }
                : { color: colors.safe, bg: colors.surfaceSoft, label: 'WATCHING' };

          return (
            <FadeSlideIn key={g.id} delay={index * 60}>
              <View
                style={[
                  styles.guardCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.guardTop}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <TokenAvatar uri={g.imageUrl} symbol={g.symbol} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.guardSymbol, { color: colors.textPrimary }]}>
                        {fmtSymbol(g.symbol)}
                      </Text>
                      <Text
                        style={[styles.guardName, { color: colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        {g.name} · Updated {fmtCheckedAt(g.lastCheckedAt)}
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
                  <View style={styles.metricRow}>
                    <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
                      Pool LP
                    </Text>
                    <Text style={[styles.metricLine, { color: colors.textPrimary }]}>
                      {fmtUsd(g.initialLiquidityUsd)} → {fmtUsd(g.lastLiquidityUsd)}{' '}
                      <Text
                        style={{
                          color: lpDelta >= 0 ? colors.safe : colors.danger,
                        }}
                      >
                        ({lpDelta >= 0 ? '+' : ''}
                        {lpDelta.toFixed(2)}%)
                      </Text>
                    </Text>
                  </View>

                  <View style={styles.metricRow}>
                    <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
                      Price
                    </Text>
                    <Text style={[styles.metricLine, { color: colors.textPrimary }]}>
                      {fmtPrice(g.initialPriceUsd)} → {fmtPrice(g.lastPriceUsd)}{' '}
                      <Text
                        style={{
                          color: priceDelta >= 0 ? colors.safe : colors.danger,
                        }}
                      >
                        ({priceDelta >= 0 ? '+' : ''}
                        {priceDelta.toFixed(2)}%)
                      </Text>
                    </Text>
                  </View>

                  <Text style={[styles.metricSub, { color: colors.textMuted }]}>
                    Alert triggers at -{g.lpDropAlertPct}% LP drain or +{g.takeProfitPct}% price gain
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
                        symbol: g.symbol.replace(/^\$+/, ''),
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

      <CoinGeckoAttribution apiMode="coingecko-analyst" />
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
    minWidth: 78,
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
  emptyEmblem: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    gap: 8,
  },
  guardSymbol: {
    fontSize: 20,
    fontWeight: '900',
  },
  guardName: {
    fontSize: 11,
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
    gap: 6,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  metricLine: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metricSub: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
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
