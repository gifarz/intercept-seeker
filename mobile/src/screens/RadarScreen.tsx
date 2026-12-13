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
import {
  BreathingOrb,
  FadeSlideIn,
  RadarSkeleton,
  SpringPressable,
} from '../components/Motion';
import { TokenAvatar } from '../components/TokenAvatar';
import { RADIUS, SHADOWS, SPACING } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import type { PoolSummary, RadarRecipeId, RadarResponse } from '../types';

interface Props {
  onSelectToken: (tokenAddress: string) => void;
}

function fmtUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export function RadarScreen({ onSelectToken }: Props) {
  const { colors, isDark } = useTheme();
  const [recipe, setRecipe] = useState<RadarRecipeId>('fresh_organic');
  const [data, setData] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recipes: Array<{
    id: RadarRecipeId;
    label: string;
    tint: string;
    activeText: string;
  }> = [
    {
      id: 'fresh_organic',
      label: 'Fresh <48h',
      tint: colors.tangerineSoft,
      activeText: isDark ? '#FFA56B' : '#B84E0A',
    },
    {
      id: 'high_liq_movers',
      label: 'Deep Movers',
      tint: colors.geckoSoft,
      activeText: isDark ? '#A6E378' : '#346918',
    },
    {
      id: 'dip_reversals',
      label: 'Dip Reversals',
      tint: colors.lavenderSoft,
      activeText: isDark ? '#BDB0FF' : '#4E35CC',
    },
  ];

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
      style={[styles.scroll, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => load(recipe, true)}
          tintColor={colors.tangerine}
        />
      }
    >
      <FadeSlideIn delay={0}>
        <View
          style={[
            styles.heroBanner,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Megafilter Radar
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Curated Solana long-tail pools. Tap any card to run instant Clone Shield triage.
            </Text>
          </View>
          <BreathingOrb
            size={58}
            color={colors.sun}
            ringColor={isDark ? '#3B3014' : '#FFF0B8'}
            mood="happy"
          />
        </View>
      </FadeSlideIn>

      <View style={styles.tabsRow}>
        {recipes.map((r) => {
          const active = recipe === r.id;
          return (
            <SpringPressable
              key={r.id}
              onPress={() => setRecipe(r.id)}
              style={[
                styles.recipePill,
                {
                  backgroundColor: active ? r.tint : colors.surface,
                  borderColor: active ? 'transparent' : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.recipeText,
                  { color: active ? r.activeText : colors.textSecondary },
                ]}
              >
                {r.label}
              </Text>
            </SpringPressable>
          );
        })}
      </View>

      {loading ? (
        <RadarSkeleton />
      ) : error ? (
        <View
          style={[
            styles.loadingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {(data?.pools ?? []).map((pool, index) => {
            const isUp = pool.priceChange24hPct >= 0;
            return (
              <FadeSlideIn key={pool.poolAddress} delay={Math.min(index * 45, 320)}>
                <SpringPressable
                  style={[
                    styles.poolCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                  onPress={() => handleTapPool(pool)}
                >
                  <TokenAvatar uri={pool.imageUrl} symbol={pool.baseSymbol} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pairText, { color: colors.textPrimary }]}>
                      {pool.pairName}
                    </Text>
                    <Text style={[styles.dexText, { color: colors.textSecondary }]}>
                      {pool.dexName} · LP {fmtUsd(pool.liquidityUsd)} · Vol{' '}
                      {fmtUsd(pool.volume24hUsd)}
                    </Text>
                  </View>
                  <View style={styles.rightCol}>
                    <View
                      style={[
                        styles.pctPill,
                        { backgroundColor: isUp ? colors.safeBg : colors.dangerBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pctText,
                          { color: isUp ? colors.safe : colors.danger },
                        ]}
                      >
                        {isUp ? '+' : ''}
                        {pool.priceChange24hPct.toFixed(1)}%
                      </Text>
                    </View>
                    <Text style={[styles.triageHint, { color: colors.tangerine }]}>
                      Inspect →
                    </Text>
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
  tabsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  recipePill: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  loadingCard: {
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  errorText: {
    fontSize: 13,
    textAlign: 'center',
  },
  list: {
    gap: 10,
  },
  poolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: 15,
    gap: 12,
    ...SHADOWS.card,
  },
  pairText: {
    fontSize: 15,
    fontWeight: '900',
  },
  dexText: {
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
    fontVariant: ['tabular-nums'],
  },
  triageHint: {
    fontSize: 11,
    fontWeight: '800',
  },
});
