import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchRadarPools } from '../api/client';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { COLORS, RADIUS, SPACING } from '../theme';
import type { PoolSummary, RadarRecipeId, RadarResponse } from '../types';

interface Props {
  onSelectToken: (tokenAddress: string) => void;
}

const RECIPES: Array<{ id: RadarRecipeId; label: string }> = [
  { id: 'fresh_organic', label: 'Fresh <24h' },
  { id: 'high_liq_movers', label: 'Deep Movers' },
  { id: 'dip_reversals', label: 'Dip Reversals' },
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
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => load(recipe, true)}
          tintColor={COLORS.geckoLime}
        />
      }
    >
      <View style={styles.header}>
        <Text style={styles.title}>Megafilter Radar</Text>
        <Text style={styles.subtitle}>
          Tap any Solana long-tail pool to launch instant Clone Shield & Exit Depth triage.
        </Text>
      </View>

      <View style={styles.tabsRow}>
        {RECIPES.map((r) => (
          <Pressable
            key={r.id}
            onPress={() => setRecipe(r.id)}
            style={[styles.recipeTab, recipe === r.id && styles.recipeTabActive]}
          >
            <Text style={[styles.recipeText, recipe === r.id && styles.recipeTextActive]}>
              {r.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.geckoLime} />
          <Text style={styles.centerText}>Querying CoinGecko Solana pools…</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {(data?.pools ?? []).map((pool) => {
            const isUp = pool.priceChange24hPct >= 0;
            return (
              <Pressable
                key={pool.poolAddress}
                style={styles.poolRow}
                onPress={() => handleTapPool(pool)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.pairText}>{pool.pairName}</Text>
                  <Text style={styles.dexText}>
                    {pool.dexName} • LP {fmtUsd(pool.liquidityUsd)} • 24h Vol {fmtUsd(pool.volume24hUsd)}
                  </Text>
                </View>
                <View style={styles.rightCol}>
                  <Text style={[styles.pctText, { color: isUp ? COLORS.solanaTeal : COLORS.danger }]}>
                    {isUp ? '+' : ''}
                    {pool.priceChange24hPct.toFixed(1)}%
                  </Text>
                  <Text style={styles.triageHint}>Triage →</Text>
                </View>
              </Pressable>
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
    gap: SPACING.md,
    paddingBottom: 36,
  },
  header: {
    gap: 4,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '900',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  recipeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  recipeTabActive: {
    borderColor: COLORS.geckoLime,
    backgroundColor: 'rgba(141, 198, 63, 0.14)',
  },
  recipeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  recipeTextActive: {
    color: COLORS.geckoLime,
  },
  centerBox: {
    padding: SPACING.xl,
    alignItems: 'center',
    gap: 10,
  },
  centerText: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  list: {
    gap: 10,
  },
  poolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  pairText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  dexText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 3,
  },
  rightCol: {
    alignItems: 'flex-end',
  },
  pctText: {
    fontSize: 14,
    fontWeight: '800',
  },
  triageHint: {
    color: COLORS.geckoLime,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 3,
  },
});
