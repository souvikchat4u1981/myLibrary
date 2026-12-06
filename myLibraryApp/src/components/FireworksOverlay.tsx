import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, StyleSheet, Text, View } from 'react-native';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const COLORS = ['#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#EC4899', '#8B5CF6', '#FBBF24'];
const PARTICLE_COUNT = 36;

interface Props {
  visible: boolean;
  onFinish: () => void;
}

export function FireworksOverlay({ visible, onFinish }: Props) {
  const particles = useRef(
    Array.from({ length: PARTICLE_COUNT }, (_, i) => {
      const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (i % 3) * 0.2;
      const speed = 110 + (i % 5) * 45;
      return {
        anim: new Animated.Value(0),
        dx: Math.cos(angle) * speed,
        dy: Math.sin(angle) * speed - 60,
        color: COLORS[i % COLORS.length],
        size: 7 + (i % 4) * 3,
        originX: i % 2 === 0 ? SCREEN_W * 0.3 : SCREEN_W * 0.7,
        originY: i % 2 === 0 ? SCREEN_H * 0.35 : SCREEN_H * 0.42,
      };
    })
  ).current;

  const bannerScale = useRef(new Animated.Value(0.6)).current;
  const bannerOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;

    bannerScale.setValue(0.6);
    bannerOpacity.setValue(0);
    particles.forEach((p) => p.anim.setValue(0));

    const anims = particles.map((p, idx) =>
      Animated.timing(p.anim, {
        toValue: 1,
        duration: 1400 + (idx % 4) * 180,
        useNativeDriver: true,
      })
    );

    Animated.parallel([
      ...anims,
      Animated.sequence([
        Animated.parallel([
          Animated.spring(bannerScale, { toValue: 1, useNativeDriver: true }),
          Animated.timing(bannerOpacity, { toValue: 1, duration: 220, useNativeDriver: true }),
        ]),
        Animated.delay(1300),
        Animated.timing(bannerOpacity, { toValue: 0, duration: 350, useNativeDriver: true }),
      ]),
    ]).start(() => onFinish());
  }, [visible]);

  if (!visible) return null;

  return (
    <View style={styles.overlay} pointerEvents="none">
      {particles.map((p, idx) => {
        const translateX = p.anim.interpolate({
          inputRange: [0, 1],
          outputRange: [0, p.dx],
        });
        const translateY = p.anim.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [0, p.dy * 0.7, p.dy + 140],
        });
        const opacity = p.anim.interpolate({
          inputRange: [0, 0.7, 1],
          outputRange: [1, 1, 0],
        });
        const scale = p.anim.interpolate({
          inputRange: [0, 0.3, 1],
          outputRange: [0.3, 1.2, 0.5],
        });

        return (
          <Animated.View
            key={idx}
            style={{
              position: 'absolute',
              left: p.originX,
              top: p.originY,
              width: p.size,
              height: p.size,
              borderRadius: p.size / 2,
              backgroundColor: p.color,
              opacity,
              transform: [{ translateX }, { translateY }, { scale }],
            }}
          />
        );
      })}

      <Animated.View
        style={[
          styles.banner,
          { opacity: bannerOpacity, transform: [{ scale: bannerScale }] },
        ]}
      >
        <Text style={styles.bannerText}>🎉 Book Completed!</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  banner: {
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 28,
    elevation: 6,
  },
  bannerText: {
    color: '#FBBF24',
    fontSize: 18,
    fontWeight: '800',
  },
});
