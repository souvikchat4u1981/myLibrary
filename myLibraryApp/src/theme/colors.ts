export type ThemeColorKey =
  | 'indigo'
  | 'blue'
  | 'ocean'
  | 'teal'
  | 'emerald'
  | 'rose'
  | 'amber'
  | 'slate';

export const THEME_COLORS: {
  key: ThemeColorKey;
  label: string;
  primary: string;
  primaryDark: string;
  lightBg: string;
  darkBg: string;
}[] = [
  {
    key: 'indigo',
    label: 'Indigo',
    primary: '#4F46E5',
    primaryDark: '#818CF8',
    lightBg: '#EEF2FF',
    darkBg: '#312E81',
  },
  {
    key: 'blue',
    label: 'Royal Blue',
    primary: '#2563EB',
    primaryDark: '#60A5FA',
    lightBg: '#EFF6FF',
    darkBg: '#1E3A8A',
  },
  {
    key: 'ocean',
    label: 'Ocean Blue',
    primary: '#286291',
    primaryDark: '#38BDF8',
    lightBg: '#E0F2FE',
    darkBg: '#0C4A6E',
  },
  {
    key: 'teal',
    label: 'Teal',
    primary: '#2D8A8A',
    primaryDark: '#4FD1C5',
    lightBg: '#E6FFFA',
    darkBg: '#134E4A',
  },
  {
    key: 'emerald',
    label: 'Emerald',
    primary: '#059669',
    primaryDark: '#34D399',
    lightBg: '#ECFDF5',
    darkBg: '#064E3B',
  },
  {
    key: 'rose',
    label: 'Rose',
    primary: '#E11D48',
    primaryDark: '#FB7185',
    lightBg: '#FFF1F2',
    darkBg: '#881337',
  },
  {
    key: 'amber',
    label: 'Amber',
    primary: '#D97706',
    primaryDark: '#FBBF24',
    lightBg: '#FEF3C7',
    darkBg: '#78350F',
  },
  {
    key: 'slate',
    label: 'Slate',
    primary: '#334155',
    primaryDark: '#94A3B8',
    lightBg: '#F1F5F9',
    darkBg: '#1E293B',
  },
];

export const lightTheme = {
  dark: false,
  bg: '#F8FAFC',
  card: '#FFFFFF',
  cardAlt: '#F1F5F9',
  text: '#0F172A',
  textMuted: '#64748B',
  border: '#E2E8F0',
  primary: '#4F46E5',
  primaryLight: '#EEF2FF',
  success: '#16A34A',
  successLight: '#DCFCE7',
  warning: '#D97706',
  warningLight: '#FEF3C7',
  paused: '#854D0E',
  pausedLight: '#FEF08A',
  danger: '#DC2626',
  dangerLight: '#FEE2E2',
};

export const darkTheme: typeof lightTheme = {
  dark: true,
  bg: '#0F172A',
  card: '#1E293B',
  cardAlt: '#334155',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  border: '#334155',
  primary: '#818CF8',
  primaryLight: '#312E81',
  success: '#4ADE80',
  successLight: '#14532D',
  warning: '#FBBF24',
  warningLight: '#78350F',
  paused: '#FDE047',
  pausedLight: '#713F12',
  danger: '#F87171',
  dangerLight: '#7F1D1D',
};

export type AppTheme = typeof lightTheme;

export function buildTheme(colorKey: ThemeColorKey, isDark: boolean): AppTheme {
  const base = isDark ? darkTheme : lightTheme;
  const palette = THEME_COLORS.find((c) => c.key === colorKey) ?? THEME_COLORS[0];
  return {
    ...base,
    primary: isDark ? palette.primaryDark : palette.primary,
    primaryLight: isDark ? palette.darkBg : palette.lightBg,
  };
}
