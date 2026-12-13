import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';

interface Props {
  visible: boolean;
  isScrolling: boolean;
  onPress: () => void;
  initialBottom?: number;
}

const BTN_WIDTH = 78;
const BTN_HEIGHT = 42;
const EDGE_MARGIN = 14;

export function FloatingScrollTopButton({
  visible,
  isScrolling,
  onPress,
  initialBottom = 92,
}: Props) {
  const { theme, isDark } = useTheme();
  const { width: screenW, height: screenH } = Dimensions.get('window');

  // Position relative to top-left
  const defaultX = EDGE_MARGIN;
  const defaultY = Math.max(120, screenH - initialBottom - BTN_HEIGHT);

  const pan = useRef(new Animated.ValueXY({ x: defaultX, y: defaultY })).current;
  const posRef = useRef({ x: defaultX, y: defaultY });
  const scaleAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  useEffect(() => {
    const shouldShow = visible && !isScrolling;
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: shouldShow ? 1 : 0.4,
        tension: 260,
        friction: 18,
        useNativeDriver: false,
      }),
      Animated.timing(opacityAnim, {
        toValue: shouldShow ? 1 : 0,
        duration: shouldShow ? 200 : 140,
        useNativeDriver: false,
      }),
    ]).start();
  }, [visible, isScrolling, scaleAnim, opacityAnim]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pan.setOffset({ x: posRef.current.x, y: posRef.current.y });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: false,
      }),
      onPanResponderRelease: (_, gesture) => {
        pan.flattenOffset();
        const movedDist = Math.hypot(gesture.dx, gesture.dy);
        if (movedDist < 6) {
          onPressRef.current();
          return;
        }
        const curX = posRef.current.x + gesture.dx;
        const curY = posRef.current.y + gesture.dy;

        // Snap to nearest left/right edge like Android floating bubble
        const snapX =
          curX + BTN_WIDTH / 2 < screenW / 2
            ? EDGE_MARGIN
            : screenW - BTN_WIDTH - EDGE_MARGIN;
        const clampedY = Math.max(80, Math.min(screenH - 110, curY));

        posRef.current = { x: snapX, y: clampedY };
        Animated.spring(pan, {
          toValue: { x: snapX, y: clampedY },
          tension: 220,
          friction: 20,
          useNativeDriver: false,
        }).start();
      },
    })
  ).current;

  return (
    <Animated.View
      pointerEvents={visible && !isScrolling ? 'auto' : 'none'}
      {...panResponder.panHandlers}
      style={[
        styles.pill,
        {
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.65)' : 'rgba(255, 255, 255, 0.72)',
          borderColor: theme.primary,
          overflow: 'hidden',
          transform: [
            { translateX: pan.x },
            { translateY: pan.y },
            { scale: scaleAnim },
          ],
          opacity: opacityAnim,
        },
      ]}
    >
      {Platform.OS === 'ios' ? (
        <BlurView
          intensity={isDark ? 35 : 60}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name="arrow-up" size={16} color={theme.primary} />
        <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 12 }}>Top</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BTN_WIDTH,
    height: BTN_HEIGHT,
    borderRadius: 21,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    zIndex: 50,
  },
});
