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
  bg: '#FAF6F0',
  surface: '#FFFFFF',
  surfaceSoft: '#F3ECE2',
  surfaceTint: '#FFF4E6',
  border: '#ECE3D7',
  borderStrong: '#DFD3C3',

  textPrimary: '#221F1D',
  textSecondary: '#544E49',
  textMuted: '#6E665F',
  textInverse: '#FFFFFF',

  tangerine: '#F47D31',
  tangerineSoft: '#FFF0E4',
  sun: '#FFC845',
  sunSoft: '#FFF8DF',
  geckoLime: '#5EAE32',
  geckoSoft: '#ECF8E5',
  sky: '#3C82F6',
  skySoft: '#EAF2FF',
  lavender: '#7B61FF',
  lavenderSoft: '#F1EEFF',

  safe: '#1F9D68',
  safeBg: '#E6F7EF',
  caution: '#D97706',
  cautionBg: '#FEF3DC',
  danger: '#E04347',
  dangerBg: '#FDECEC',
};

export const DARK_COLORS: ThemePalette = {
  bg: '#111010',
  surface: '#1C1A19',
  surfaceSoft: '#252220',
  surfaceTint: '#251D17',
  border: '#2E2A27',
  borderStrong: '#3D3733',

  textPrimary: '#F6F2EC',
  textSecondary: '#C2B9B0',
  textMuted: '#9A9087',
  textInverse: '#141210',

  tangerine: '#F47D31',
  tangerineSoft: '#2E1E14',
  sun: '#FFD15C',
  sunSoft: '#2B2413',
  geckoLime: '#7CC948',
  geckoSoft: '#192914',
  sky: '#5E9BFF',
  skySoft: '#162233',
  lavender: '#9B87FF',
  lavenderSoft: '#211C35',

  safe: '#2DD48C',
  safeBg: '#132A20',
  caution: '#FBBF24',
  cautionBg: '#2D2211',
  danger: '#F87171',
  dangerBg: '#2E1617',
};

// Backwards-compatible default export
export const COLORS = LIGHT_COLORS;

export const RADIUS = {
  sm: 12,
  md: 18,
  lg: 24,
  xl: 28,
  pill: 999,
} as const;

export const SPACING = {
  xs: 4,
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
} as const;

export const SHADOWS = {
  card: {
    shadowColor: '#5B4636',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  floating: {
    shadowColor: '#262321',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 8,
  },
} as const;
