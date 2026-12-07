export const COLORS = {
  // Warm Headspace-inspired organic surfaces
  bg: '#FAF6F0',
  surface: '#FFFFFF',
  surfaceSoft: '#F3ECE2',
  surfaceTint: '#FFF4E6',
  border: '#ECE3D7',
  borderStrong: '#DFD3C3',

  // Warm charcoal ink hierarchy (WCAG AA contrast on cream canvas)
  textPrimary: '#221F1D',
  textSecondary: '#544E49',
  textMuted: '#6E665F',
  textInverse: '#FFFFFF',

  // Signature organic accents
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

  // Semantic risk colors (calm, readable, high contrast)
  safe: '#1F9D68',
  safeBg: '#E6F7EF',
  caution: '#D97706',
  cautionBg: '#FEF3DC',
  danger: '#E04347',
  dangerBg: '#FDECEC',
} as const;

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
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
} as const;
