import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ATTRIBUTION_TEXT } from '../config';
import { COLORS, RADIUS, SPACING } from '../theme';
import type { ApiMode } from '../types';

interface Props {
  apiMode?: ApiMode;
  compact?: boolean;
}

export function CoinGeckoAttribution({ apiMode, compact = false }: Props) {
  const modeLabel =
    apiMode === 'coingecko-analyst'
      ? 'Analyst API'
      : apiMode === 'coingecko-demo'
        ? 'Demo API'
        : 'Onchain Live';

  return (
    <View style={[styles.container, compact && styles.compact]}>
      <View style={styles.dot} />
      <Text style={styles.label}>{ATTRIBUTION_TEXT}</Text>
      {apiMode ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{modeLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(141, 198, 63, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(141, 198, 63, 0.25)',
    alignSelf: 'center',
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  compact: {
    marginTop: SPACING.xs,
    marginBottom: 0,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.geckoLime,
  },
  label: {
    color: COLORS.geckoLime,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  badge: {
    backgroundColor: 'rgba(20, 241, 149, 0.14)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  badgeText: {
    color: COLORS.solanaTeal,
    fontSize: 10,
    fontWeight: '700',
  },
});
