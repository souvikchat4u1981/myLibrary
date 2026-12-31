import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';
import type { StatSlice } from '../services/readingLogService';
import { ELEVATION } from '../theme/tokens';
import { ScalePressable } from './ScalePressable';

export const PIE_PALETTE = ['#3B82F6', '#2DD4BF', '#A855F7', '#F59E0B', '#10B981', '#EC4899'];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeSlice(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

interface Props {
  title: string;
  data: StatSlice[];
  onPress: () => void;
}

export function PieStatCard({ title, data, onPress }: Props) {
  const { theme } = useTheme();
  const top = data.slice(0, 5);
  const total = top.reduce((s, d) => s + d.value, 0);

  let currentAngle = 0;

  return (
    <ScalePressable
      haptic="light"
      scaleTo={0.98}
      onPress={onPress}
      style={[styles.card, ELEVATION.card, { backgroundColor: theme.card, borderColor: theme.border }]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Ionicons name="chevron-forward-circle" size={20} color={theme.textMuted} />
      </View>

      {total === 0 ? (
        <View style={styles.empty}>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>No reading data for this period</Text>
        </View>
      ) : (
        <View style={styles.body}>
          <Svg width={120} height={120} viewBox="0 0 120 120">
            {top.length === 1 ? (
              <Circle cx={60} cy={60} r={54} fill={PIE_PALETTE[0]} />
            ) : (
              top.map((slice, idx) => {
                const sweep = (slice.value / total) * 360;
                const d = describeSlice(60, 60, 54, currentAngle, currentAngle + sweep);
                currentAngle += sweep;
                return (
                  <Path
                    key={`${slice.label}-${idx}`}
                    d={d}
                    fill={PIE_PALETTE[idx % PIE_PALETTE.length]}
                    stroke={theme.card}
                    strokeWidth={2}
                  />
                );
              })
            )}
            <Circle cx={60} cy={60} r={30} fill={theme.card} />
            <SvgText
              x={60}
              y={58}
              textAnchor="middle"
              fill={theme.text}
              fontSize="15"
              fontWeight="800"
            >
              {total > 999 ? `${(total / 1000).toFixed(1)}k` : String(total)}
            </SvgText>
            <SvgText
              x={60}
              y={71}
              textAnchor="middle"
              fill={theme.textMuted}
              fontSize="8.5"
              fontWeight="600"
            >
              total
            </SvgText>
          </Svg>

          <View style={styles.legend}>
            {top.map((slice, idx) => {
              const pct = Math.round((slice.value / total) * 100);
              return (
                <View key={`${slice.label}-${idx}`} style={styles.legendRow}>
                  <View
                    style={[
                      styles.legendBar,
                      { backgroundColor: PIE_PALETTE[idx % PIE_PALETTE.length] },
                    ]}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.legendLabel, { color: theme.text }]} numberOfLines={1}>
                      {slice.label}
                    </Text>
                    <Text style={[styles.legendVal, { color: theme.textMuted }]}>
                      {slice.value} • {pct}%
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 300,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginRight: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: { fontSize: 15, fontWeight: '700', flex: 1 },
  empty: { height: 120, alignItems: 'center', justifyContent: 'center' },
  body: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  legend: { flex: 1, gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendBar: { width: 4, height: 24, borderRadius: 2 },
  legendLabel: { fontSize: 12, fontWeight: '600' },
  legendVal: { fontSize: 11 },
});
