import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

interface Props {
  uri: string | null | undefined;
  symbol: string;
  size?: number;
}

const LIGHT_FALLBACK = ['#FFE9D6', '#E6F7EF', '#EAF2FF', '#F1EEFF', '#FFF4D4'];
const DARK_FALLBACK = ['#332318', '#173126', '#19263A', '#26203D', '#322915'];

function pickColor(symbol: string, isDark: boolean): string {
  const palette = isDark ? DARK_FALLBACK : LIGHT_FALLBACK;
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) % palette.length;
  }
  return palette[Math.abs(hash) % palette.length];
}

export function TokenAvatar({ uri, symbol, size = 44 }: Props) {
  const { colors, isDark } = useTheme();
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
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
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
          backgroundColor: pickColor(symbol || 'T', isDark),
          borderColor: colors.border,
        },
      ]}
    >
      <Text
        style={[
          styles.fallbackText,
          {
            color: colors.textPrimary,
            fontSize: Math.max(11, Math.round(size * 0.34)),
          },
        ]}
      >
        {(symbol || '??').replace(/^\$/, '').slice(0, 2).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  fallbackText: {
    fontWeight: '900',
  },
});
