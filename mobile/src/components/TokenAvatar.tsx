import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme';

interface Props {
  uri: string | null | undefined;
  symbol: string;
  size?: number;
}

const FALLBACK_BG = [
  '#FFE9D6',
  '#E6F7EF',
  '#EAF2FF',
  '#F1EEFF',
  '#FFF4D4',
];

function pickColor(symbol: string): string {
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) % FALLBACK_BG.length;
  }
  return FALLBACK_BG[Math.abs(hash) % FALLBACK_BG.length];
}

export function TokenAvatar({ uri, symbol, size = 44 }: Props) {
  const [failed, setFailed] = useState(false);

  const validUri =
    uri &&
    !failed &&
    uri.startsWith('http') &&
    !uri.includes('missing.png');

  if (validUri) {
    return (
      <View
        style={[
          styles.frame,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
      >
        <Image
          source={{ uri }}
          style={{ width: size - 2, height: size - 2, borderRadius: (size - 2) / 2 }}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: pickColor(symbol || 'T'),
        },
      ]}
    >
      <Text
        style={[
          styles.fallbackText,
          { fontSize: Math.max(11, Math.round(size * 0.34)) },
        ]}
      >
        {(symbol || '??').replace(/^\$/, '').slice(0, 2).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(38, 35, 33, 0.06)',
  },
  fallbackText: {
    color: COLORS.textPrimary,
    fontWeight: '900',
  },
});
