export interface ThemePalette {
  bg: string;
  surface: string;
  surfaceSoft: string;
  surfaceTint: string;
  border: string;
  borderStrong: string;

  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  tangerine: string;
  tangerineSoft: string;
  sun: string;
  sunSoft: string;
  geckoLime: string;
  geckoSoft: string;
  sky: string;
  skySoft: string;
  lavender: string;
  lavenderSoft: string;

  safe: string;
  safeBg: string;
  caution: string;
  cautionBg: string;
  danger: string;
  dangerBg: string;
}

export const LIGHT_COLORS: ThemePalette = {
  bg: '#F8F8F7',
  surface: '#FFFFFF',
  surfaceSoft: '#F2F2F0',
  surfaceTint: '#FFFFFF',
  border: '#E6E6E3',
  borderStrong: '#D4D4CE',

  textPrimary: '#111111',
  textSecondary: '#525252',
  textMuted: '#737373',
  textInverse: '#FFFFFF',

  tangerine: '#EA580C',
  tangerineSoft: '#FFF3EC',
  sun: '#D97706',
  sunSoft: '#F2F2F0',
  geckoLime: '#16A34A',
  geckoSoft: '#F2F2F0',
  sky: '#525252',
  skySoft: '#F2F2F0',
  lavender: '#111111',
  lavenderSoft: '#F2F2F0',

  safe: '#059669',
  safeBg: '#ECFDF5',
  caution: '#D97706',
  cautionBg: '#FFFBEB',
  danger: '#DC2626',
  dangerBg: '#FEF2F2',
};

export const DARK_COLORS: ThemePalette = {
  bg: '#0B0B0C',
  surface: '#141416',
  surfaceSoft: '#1C1C1F',
  surfaceTint: '#141416',
  border: '#252529',
  borderStrong: '#323238',

  textPrimary: '#F5F5F7',
  textSecondary: '#A1A1AA',
  textMuted: '#71717A',
  textInverse: '#0B0B0C',

  tangerine: '#F97316',
  tangerineSoft: '#29170D',
  sun: '#F59E0B',
  sunSoft: '#1C1C1F',
  geckoLime: '#22C55E',
  geckoSoft: '#1C1C1F',
  sky: '#A1A1AA',
  skySoft: '#1C1C1F',
  lavender: '#F5F5F7',
  lavenderSoft: '#1C1C1F',

  safe: '#10B981',
  safeBg: '#0E241C',
  caution: '#F59E0B',
  cautionBg: '#261D0D',
  danger: '#EF4444',
  dangerBg: '#2A1415',
};

// Backwards-compatible default export
export const COLORS = LIGHT_COLORS;

export const RADIUS = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  pill: 999,
} as const;

export const SPACING = {
  xs: 4,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 26,
} as const;

export const SHADOWS = {
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  floating: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 8,
  },
} as const;
