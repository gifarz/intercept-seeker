import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { RADIUS, SPACING } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import type { ApiMode } from '../types';

export function CoinGeckoMark({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <Circle cx="16" cy="16" r="15" fill="#8DC63F" />
      <Circle cx="16" cy="16" r="12.2" fill="#A6D957" />
      <Path
        d="M10.5 18.2C10.5 13.6 14 10.4 18.6 10.6C21.6 10.7 23.6 12.6 23.6 15.1C23.6 17.4 21.8 18.8 19.5 19.1C17.8 19.3 16.9 20.3 16.9 21.9C16.9 22.8 15.8 23.4 14.5 23.2C12 22.7 10.5 20.8 10.5 18.2Z"
        fill="#FFFFFF"
      />
      <Circle cx="19.3" cy="14.2" r="1.7" fill="#3B6E14" />
      <Circle cx="19.8" cy="13.7" r="0.55" fill="#FFFFFF" />
      <Path
        d="M17.2 17.2C18.6 17.6 20.1 17.4 21.2 16.7"
        stroke="#5EAE32"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </Svg>
  );
}

interface Props {
  apiMode?: ApiMode;
  compact?: boolean;
}

export function CoinGeckoAttribution({ apiMode, compact = false }: Props) {
  const { colors, isDark } = useTheme();

  const modeLabel =
    apiMode === 'coingecko-analyst'
      ? 'Analyst API'
      : apiMode === 'coingecko-demo'
        ? 'Demo API'
        : 'Onchain Live';

  return (
    <View
      style={[
        styles.container,
        compact && styles.compact,
        {
          backgroundColor: colors.geckoSoft,
          borderColor: isDark ? '#2B4423' : '#D2EBC4',
        },
      ]}
    >
      <Text style={[styles.prefix, { color: isDark ? '#A6D98B' : '#466D26' }]}>
        Data by
      </Text>
      <View style={styles.brandGroup}>
        <CoinGeckoMark size={compact ? 17 : 19} />
        <Text style={[styles.label, { color: isDark ? '#C7F0AA' : '#2B5B0E' }]}>
          CoinGecko API
        </Text>
      </View>
      {apiMode ? (
        <View style={[styles.badge, { backgroundColor: colors.surface }]}>
          <Text style={[styles.badgeText, { color: colors.geckoLime }]}>{modeLabel}</Text>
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
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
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
  prefix: {
    fontSize: 12,
    fontWeight: '600',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  label: {
    fontSize: 12,
    fontWeight: '800',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    marginLeft: 2,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
});
