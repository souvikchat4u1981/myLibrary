import * as Haptics from 'expo-haptics';
import React, { useRef } from 'react';
import {
  Animated,
  Insets,
  Pressable,
  StyleProp,
  ViewStyle,
} from 'react-native';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: 'light' | 'medium' | 'none';
  hitSlop?: Insets;
  children: React.ReactNode;
}

export function ScalePressable({
  onPress,
  onLongPress,
  disabled,
  style,
  scaleTo = 0.97,
  haptic = 'none',
  hitSlop,
  children,
}: Props) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      tension: 320,
      friction: 20,
      useNativeDriver: true,
    }).start();
  };

  const handlePress = () => {
    if (haptic === 'light') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } else if (haptic === 'medium') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    onPress?.();
  };

  return (
    <AnimatedPressable
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={handlePress}
      onLongPress={onLongPress}
      onPressIn={() => animateTo(scaleTo)}
      onPressOut={() => animateTo(1)}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}
