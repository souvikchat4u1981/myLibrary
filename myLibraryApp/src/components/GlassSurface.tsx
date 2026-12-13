import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../context/ThemeContext';

interface GlassProps {
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  borderRadius?: number;
  children: React.ReactNode;
}

export function GlassSurface({
  style,
  intensity,
  borderRadius = 14,
  children,
}: GlassProps) {
  const { isDark } = useTheme();
  const blurAmount = intensity ?? (isDark ? 38 : 65);

  return (
    <View
      style={[
        {
          borderRadius,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.75)',
          backgroundColor: isDark ? 'rgba(30,41,59,0.72)' : 'rgba(255,255,255,0.78)',
        },
        style,
      ]}
    >
      {Platform.OS === 'ios' ? (
        <BlurView
          intensity={blurAmount}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <LinearGradient
        colors={
          isDark
            ? ['rgba(255,255,255,0.08)', 'rgba(255,255,255,0.0)']
            : ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0.08)']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}

interface GlossyHeroProps {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export function GlossyHeroBanner({ style, children }: GlossyHeroProps) {
  const { theme } = useTheme();
  return (
    <View style={[{ backgroundColor: theme.primary, overflow: 'hidden' }, style]}>
      <LinearGradient
        colors={[
          'rgba(255,255,255,0.24)',
          'rgba(255,255,255,0.04)',
          'rgba(15,23,42,0.16)',
        ]}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}
