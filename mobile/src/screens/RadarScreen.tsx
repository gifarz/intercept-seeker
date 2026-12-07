import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchRadarPools } from '../api/client';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { BreathingOrb, FadeSlideIn, SpringPressable } from '../components/Motion';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme';
import type { PoolSummary, RadarRecipeId, RadarResponse } from '../types';

interface Props {
  onSelectToken: (tokenAddress: string) => void;
}

const RECIPES: Array<{ id: RadarRecipeId; label: string; tint: string; activeText: string }> = [
  { id: 'fresh_organic', label: 'Fresh <24h', tint: COLORS.tangerineSoft, activeText: '#B84E0A' },
  { id: 'high_liq_movers', label: 'Deep Movers', tint: COLORS.geckoSoft, activeText: '#346918' },
  { id: 'dip_reversals', label: 'Dip Reversals', tint: COLORS.lavenderSoft, activeText: '#4E35CC' },
];

function fmtUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export function RadarScreen({ onSelectToken }: Props) {
  const [recipe, setRecipe] = useState<RadarRecipeId>('fresh_organic');
  const [data, setData] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (targetRecipe: RadarRecipeId, isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      const res = await fetchRadarPools(targetRecipe);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Radar pools');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load(recipe);
  }, [recipe]);

  const handleTapPool = (pool: PoolSummary) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onSelectToken(pool.baseTokenAddress || pool.poolAddress);
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => load(recipe, true)}
          tintColor={COLORS.tangerine}
        />
      }
    >
      <FadeSlideIn delay={0}>
        <View style={styles.heroBanner}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.title}>Megafilter Radar</Text>
            <Text style={styles.subtitle}>
              Curated Solana long-tail pools. Tap any card to run instant Clone Shield triage.
            </Text>
          </View>
          <BreathingOrb size={58} color={COLORS.sun} ringColor="#FFF0B8" mood="happy" />
        </View>
      </FadeSlideIn>

      <View style={styles.tabsRow}>
        {RECIPES.map((r) => {
          const active = recipe === r.id;
          return (
            <SpringPressable
              key={r.id}
              onPress={() => setRecipe(r.id)}
              style={[
                styles.recipePill,
                active && { backgroundColor: r.tint, borderColor: 'transparent' },
              ]}
            >
              <Text style={[styles.recipeText, active && { color: r.activeText }]}>
                {r.label}
              </Text>
            </SpringPressable>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.loadingCard}>
          <BreathingOrb size={72} color={COLORS.geckoLime} ringColor={COLORS.geckoSoft} scanning />
          <Text style={styles.loadingTitle}>Scanning Solana pools…</Text>
        </View>
      ) : error ? (
        <View style={styles.loadingCard}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {(data?.pools ?? []).map((pool, index) => {
            const isUp = pool.priceChange24hPct >= 0;
            return (
              <FadeSlideIn key={pool.poolAddress} delay={Math.min(index * 45, 320)}>
                <SpringPressable
                  style={styles.poolCard}
                  onPress={() => handleTapPool(pool)}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {pool.baseSymbol.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pairText}>{pool.pairName}</Text>
                    <Text style={styles.dexText}>
                      {pool.dexName} · LP {fmtUsd(pool.liquidityUsd)} · Vol {fmtUsd(pool.volume24hUsd)}
                    </Text>
                  </View>
                  <View style={styles.rightCol}>
                    <View
                      style={[
                        styles.pctPill,
                        { backgroundColor: isUp ? COLORS.safeBg : COLORS.dangerBg },
                      ]}
                    >
                      <Text style={[styles.pctText, { color: isUp ? COLORS.safe : COLORS.danger }]}>
                        {isUp ? '+' : ''}
                        {pool.priceChange24hPct.toFixed(1)}%
                      </Text>
                    </View>
                    <Text style={styles.triageHint}>Inspect →</Text>
                  </View>
                </SpringPressable>
              </FadeSlideIn>
            );
          })}
        </View>
      )}

      <CoinGeckoAttribution apiMode={data?.apiMode} />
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
  heroBanner: {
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
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  recipePill: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  recipeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  loadingCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  loadingTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  list: {
    gap: 10,
  },
  poolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 12,
    ...SHADOWS.card,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '900',
  },
  pairText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '900',
  },
  dexText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 3,
    fontWeight: '600',
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 5,
  },
  pctPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  pctText: {
    fontSize: 12,
    fontWeight: '900',
  },
  triageHint: {
    color: COLORS.tangerine,
    fontSize: 11,
    fontWeight: '800',
  },
});
