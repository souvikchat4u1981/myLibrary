import { Platform, ViewStyle } from 'react-native';

export const SPACING = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const RADIUS = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  hero: 26,
  pill: 999,
} as const;

export const TYPOGRAPHY = {
  heroTitle: { fontSize: 24, lineHeight: 30, fontWeight: '800' as const },
  heroSub: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  sectionTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700' as const },
  cardTitle: { fontSize: 14, lineHeight: 19, fontWeight: '700' as const },
  body: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  caption: { fontSize: 11, lineHeight: 15, fontWeight: '500' as const },
  badge: { fontSize: 10, lineHeight: 14, fontWeight: '700' as const },
  kpiValue: { fontSize: 22, lineHeight: 28, fontWeight: '800' as const },
} as const;

export const ELEVATION: Record<'none' | 'card' | 'floating' | 'modal', ViewStyle> = {
  none: { elevation: 0, shadowOpacity: 0 },
  card: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOpacity: 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
    },
    default: { elevation: 2 },
  }) as ViewStyle,
  floating: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOpacity: 0.16,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
    },
    default: { elevation: 6 },
  }) as ViewStyle,
  modal: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOpacity: 0.22,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 8 },
    },
    default: { elevation: 12 },
  }) as ViewStyle,
};

export const TOUCH = {
  minTarget: 44,
  hitSlop: { top: 10, bottom: 10, left: 10, right: 10 },
} as const;
