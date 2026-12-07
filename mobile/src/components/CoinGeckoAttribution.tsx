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
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.geckoSoft,
    borderWidth: 1,
    borderColor: '#D6ECC9',
    alignSelf: 'center',
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  compact: {
    marginTop: 4,
    marginBottom: 0,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.geckoLime,
  },
  label: {
    color: '#346918',
    fontSize: 12,
    fontWeight: '700',
  },
  badge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  badgeText: {
    color: COLORS.geckoLime,
    fontSize: 10,
    fontWeight: '800',
  },
});
