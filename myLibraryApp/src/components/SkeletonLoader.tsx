import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { RADIUS, SPACING } from '../theme/tokens';

export function SkeletonLibrary({ mode = 'grid' }: { mode?: 'list' | 'grid' }) {
  const { theme } = useTheme();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.9, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  if (mode === 'grid') {
    return (
      <View style={styles.gridWrap}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Animated.View
            key={i}
            style={[
              styles.gridBox,
              { backgroundColor: theme.cardAlt, borderColor: theme.border, opacity: pulse },
            ]}
          />
        ))}
      </View>
    );
  }

  return (
    <View style={{ paddingHorizontal: 14, gap: SPACING.sm }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Animated.View
          key={i}
          style={[
            styles.listBox,
            { backgroundColor: theme.card, borderColor: theme.border, opacity: pulse },
          ]}
        >
          <View style={[styles.avatar, { backgroundColor: theme.cardAlt }]} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={[styles.line, { width: '75%', backgroundColor: theme.cardAlt }]} />
            <View style={[styles.line, { width: '48%', height: 10, backgroundColor: theme.cardAlt }]} />
            <View style={[styles.line, { width: '32%', height: 10, backgroundColor: theme.cardAlt }]} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 4,
  },
  gridBox: {
    width: '48%',
    aspectRatio: 0.68,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  listBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  avatar: {
    width: 56,
    height: 78,
    borderRadius: RADIUS.sm,
  },
  line: {
    height: 14,
    borderRadius: RADIUS.xs,
  },
});
