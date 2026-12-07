import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';

const GOLD = '#FACC15';

function RoundedStar({ fill, size }: { fill: number; size: number }) {
  const { theme } = useTheme();
  const clamped = Math.max(0, Math.min(1, fill));
  const emptyColor = theme.dark ? '#475569' : '#CBD5E1';

  return (
    <View
      pointerEvents="none"
      style={{ width: size, height: size, position: 'relative', justifyContent: 'center', alignItems: 'center' }}
    >
      <Ionicons name="star" size={size} color={emptyColor} />
      {clamped > 0 ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: size * clamped,
            height: size,
            overflow: 'hidden',
          }}
        >
          <Ionicons name="star" size={size} color={GOLD} />
        </View>
      ) : null}
    </View>
  );
}

export function StarRatingDisplay({ value, size = 15 }: { value: number; size?: number }) {
  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((star) => (
        <RoundedStar key={star} fill={value - (star - 1)} size={size} />
      ))}
    </View>
  );
}

interface Props {
  value: number;
  onChange: (rating: number) => void;
  size?: number;
  showInput?: boolean;
}

export function StarRatingInput({ value, onChange, size = 36, showInput = false }: Props) {
  const { theme } = useTheme();
  const [text, setText] = useState(value > 0 ? String(value) : '');
  const pillRef = useRef<any>(null);
  const pillMetricsRef = useRef({ pageX: 0, width: size * 5 + 32 });
  const lastEmittedRef = useRef(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setText(value > 0 ? String(value) : '');
    lastEmittedRef.current = value;
  }, [value]);

  const measurePill = () => {
    pillRef.current?.measureInWindow((x: number, _y: number, width: number) => {
      if (width > 0) {
        pillMetricsRef.current = { pageX: x, width };
      }
    });
  };

  const updateFromPageX = (pageX: number) => {
    const { pageX: startX, width } = pillMetricsRef.current;
    const pad = 8;
    const innerWidth = Math.max(1, width - pad * 2);
    const relX = Math.max(0, Math.min(innerWidth, pageX - startX - pad));
    const stepped = Math.round((relX / innerWidth) * 10) / 2;
    const finalVal = Math.max(0.5, Math.min(5, stepped));
    if (finalVal !== lastEmittedRef.current) {
      lastEmittedRef.current = finalVal;
      setText(String(finalVal));
      onChangeRef.current(finalVal);
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const px = evt.nativeEvent.pageX;
        pillRef.current?.measureInWindow((x: number, _y: number, width: number) => {
          if (width > 0) pillMetricsRef.current = { pageX: x, width };
          updateFromPageX(px);
        });
      },
      onPanResponderMove: (evt) => {
        updateFromPageX(evt.nativeEvent.pageX);
      },
    })
  ).current;

  const handleTextChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setText(cleaned);
    if (!cleaned) {
      onChange(0);
      return;
    }
    const parsed = parseFloat(cleaned);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.min(5, Math.max(0, Math.round(parsed * 100) / 100));
      lastEmittedRef.current = clamped;
      onChange(clamped);
    }
  };

  return (
    <View style={styles.row}>
      <View
        ref={pillRef}
        onLayout={measurePill}
        {...panResponder.panHandlers}
        style={styles.starPill}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <RoundedStar key={star} fill={value - (star - 1)} size={size} />
        ))}
      </View>
      {showInput ? (
        <TextInput
          value={text}
          onChangeText={handleTextChange}
          keyboardType="decimal-pad"
          placeholder="0.0"
          placeholderTextColor={theme.textMuted}
          maxLength={4}
          style={[
            styles.numInput,
            { color: theme.text, borderColor: theme.border, backgroundColor: theme.cardAlt },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  starPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  numInput: {
    marginLeft: 8,
    width: 48,
    height: 32,
    borderWidth: 1,
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
    paddingVertical: 2,
  },
});
