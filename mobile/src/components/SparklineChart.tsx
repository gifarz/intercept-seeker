import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { RADIUS } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import type { OhlcvCandle } from '../types';

interface Props {
  candles: OhlcvCandle[];
  width?: number;
  height?: number;
}

export function SparklineChart({ candles, width = 300, height = 84 }: Props) {
  const { colors } = useTheme();

  if (!candles || candles.length < 2) {
    return (
      <View style={[styles.empty, { height, backgroundColor: colors.surfaceSoft }]}>
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>
          Not enough 5m candles yet for this pool
        </Text>
      </View>
    );
  }

  const closes = candles.map((c) => c.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const range = max - min || max * 0.01 || 1;

  const isUp = closes[closes.length - 1] >= closes[0];
  const strokeColor = isUp ? colors.safe : colors.danger;
  const padY = 8;
  const innerH = height - padY * 2;

  const points = closes.map((val, idx) => {
    const x = (idx / (closes.length - 1)) * width;
    const y = padY + innerH - ((val - min) / range) * innerH;
    return { x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${width.toFixed(1)} ${height} L 0 ${height} Z`;

  return (
    <View style={styles.wrap}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="sparkWarmFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={strokeColor} stopOpacity={0.25} />
            <Stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
          </LinearGradient>
        </Defs>
        <Path d={areaPath} fill="url(#sparkWarmFill)" />
        <Path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: RADIUS.md,
  },
  empty: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: RADIUS.md,
  },
  emptyText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
