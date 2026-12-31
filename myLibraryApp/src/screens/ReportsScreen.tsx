import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { ELEVATION, TOUCH } from '../theme/tokens';
import { GlossyHeroBanner } from '../components/GlassSurface';
import { ScalePressable } from '../components/ScalePressable';
import {
  AnnualRewindData,
  BreakdownDimension,
  BreakdownRow,
  DashboardSummary,
  exportReportAsCsv,
  exportReportAsPdf,
  getAnnualRewind,
  getBreakdownReport,
  getDashboardSummary,
  getMonthlyReadingTrends,
  getMonthlySpendReport,
} from '../services/reportService';

const DIMENSIONS: { key: BreakdownDimension | 'spend' | 'trends'; label: string }[] = [
  { key: 'author', label: 'Author' },
  { key: 'shelf', label: 'Shelf' },
  { key: 'genere', label: 'Genre' },
  { key: 'language', label: 'Language' },
  { key: 'publication', label: 'Publisher' },
  { key: 'translator', label: 'Translator' },
  { key: 'series_name', label: 'Series' },
  { key: 'year', label: 'Year' },
  { key: 'trends', label: 'Reading Trends' },
  { key: 'spend', label: 'Monthly Spend' },
];

export function ReportsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [rewindYear, setRewindYear] = useState(() => new Date().getFullYear());
  const [rewind, setRewind] = useState<AnnualRewindData | null>(null);
  const [dimension, setDimension] = useState<BreakdownDimension | 'spend' | 'trends'>('author');
  const [rows, setRows] = useState<BreakdownRow[]>([]);
  const [visibleCount, setVisibleCount] = useState(25);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setVisibleCount(25);
    try {
      const [sum, rw] = await Promise.all([getDashboardSummary(), getAnnualRewind(rewindYear)]);
      setSummary(sum);
      setRewind(rw);
      if (dimension === 'spend') {
        const spend = await getMonthlySpendReport();
        setRows(
          spend.map((m) => ({
            label: m.month,
            bookCount: m.books,
            totalValue: m.spend,
            softCopyCount: 0,
          }))
        );
      } else if (dimension === 'trends') {
        const tr = await getMonthlyReadingTrends();
        setRows(
          tr.map((m) => ({
            label: `${m.month} (${m.sessions} sessions • ${m.minutes} min)`,
            bookCount: m.pages,
            totalValue: 0,
            softCopyCount: 0,
          }))
        );
      } else {
        setRows(await getBreakdownReport(dimension));
      }
    } finally {
      setLoading(false);
    }
  }, [dimension, rewindYear]);

  useFocusEffect(
    useCallback(() => {
      loadReports();
    }, [loadReports])
  );

  const maxCount =
    dimension === 'spend'
      ? Math.max(1, ...rows.map((r) => r.totalValue))
      : Math.max(1, ...rows.map((r) => r.bookCount));
  const softMb = summary ? (summary.totalSoftCopyBytes / (1024 * 1024)).toFixed(1) : '0';

  const handleExportPdf = () => {
    const title = `Library Report by ${dimension.toUpperCase()}`;
    const countCol = dimension === 'trends' ? 'Pages' : 'Books';
    exportReportAsPdf(
      title,
      ['Name', countCol, 'Soft Copies', 'Total Value (₹)'],
      rows.map((r) => [r.label, r.bookCount, r.softCopyCount, r.totalValue.toFixed(0)])
    );
  };

  const handleExportCsv = () => {
    const countCol = dimension === 'trends' ? 'Pages' : 'Books';
    exportReportAsCsv(
      `library_${dimension}_report`,
      ['Name', countCol, 'Soft Copies', 'Total Value (INR)'],
      rows.map((r) => [r.label, r.bookCount, r.softCopyCount, r.totalValue.toFixed(2)])
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <GlossyHeroBanner style={[styles.heroBanner, { paddingTop: 14 + insets.top, height: 130 + insets.top }]}>
        <Text style={styles.heroTitle}>Reports & Analytics</Text>
        <Text style={styles.heroSub}>Library overview, reading trends & PDF/CSV exports</Text>
      </GlossyHeroBanner>
      <ScrollView
        style={[styles.container, { marginTop: -48, zIndex: 2 }]}
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 110 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadReports}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
      {summary ? (
        <View style={styles.grid}>
          <KpiCard label="Total Books" value={String(summary.totalBooks)} sub={`${summary.totalCopies} copies`} theme={theme} />
          <KpiCard label="Library Value" value={`₹${Math.round(summary.totalValue).toLocaleString()}`} sub={`${summary.wishlistCount} in wishlist`} theme={theme} />
          <KpiCard label="Soft Copies" value={String(summary.softCopyCount)} sub={`PDF: ${summary.pdfCount} • EPUB: ${summary.epubCount} (${softMb} MB)`} theme={theme} />
          <KpiCard label="Reading & Loans" value={`${summary.completedCount} done`} sub={`${summary.readingCount} reading • ${summary.activeBorrows} lent`} theme={theme} />
        </View>
      ) : null}

      {rewind ? (
        <View style={[styles.rewindCard, { backgroundColor: theme.primaryLight, borderColor: theme.primary }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 13 }}>
              {rewind.year} ANNUAL REWIND
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity onPress={() => setRewindYear((y) => y - 1)} hitSlop={TOUCH.hitSlop}>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 14 }}>‹ {rewindYear - 1}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setRewindYear((y) => y + 1)} hitSlop={TOUCH.hitSlop}>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 14 }}>{rewindYear + 1} ›</Text>
              </TouchableOpacity>
            </View>
          </View>
          <Text style={{ color: theme.text, fontSize: 13, marginTop: 4 }}>
            {rewind.booksCompleted} books completed • {rewind.totalPages} pages • {rewind.totalHours} hrs
            {rewind.avgRating > 0 ? ` • ★ ${rewind.avgRating}` : ''}
          </Text>
          {(rewind.topAuthor || rewind.topGenre) ? (
            <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
              {rewind.topAuthor ? `Top Author: ${rewind.topAuthor}` : ''}
              {rewind.topAuthor && rewind.topGenre ? ' • ' : ''}
              {rewind.topGenre ? `Top Genre: ${rewind.topGenre}` : ''}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Breakdown Dimension Selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
        {DIMENSIONS.map((d) => {
          const active = dimension === d.key;
          return (
            <TouchableOpacity
              key={d.key}
              onPress={() => setDimension(d.key)}
              style={[
                styles.tab,
                {
                  backgroundColor: active ? theme.primary : theme.card,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ color: active ? '#FFF' : theme.text, fontWeight: '600', fontSize: 12 }}>
                {d.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Export Buttons */}
      <View style={styles.exportRow}>
        <ScalePressable haptic="light" onPress={handleExportPdf} style={[styles.exportBtn, { backgroundColor: theme.primaryLight }]}>
          <Ionicons name="document-outline" size={16} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>Export PDF</Text>
        </ScalePressable>
        <ScalePressable haptic="light" onPress={handleExportCsv} style={[styles.exportBtn, { backgroundColor: theme.successLight }]}>
          <Ionicons name="grid-outline" size={16} color={theme.success} />
          <Text style={{ color: theme.success, fontWeight: '700', fontSize: 12 }}>Export CSV</Text>
        </ScalePressable>
      </View>

      {/* Report Rows */}
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        {loading ? (
          <ActivityIndicator color={theme.primary} style={{ margin: 20 }} />
        ) : rows.length === 0 ? (
          <Text style={{ color: theme.textMuted, textAlign: 'center', padding: 20 }}>No data yet.</Text>
        ) : (
          <>
            {rows.slice(0, visibleCount).map((row, idx) => {
              const barValue = dimension === 'spend' ? row.totalValue : row.bookCount;
              const unitLabel = dimension === 'trends' ? 'pages' : row.bookCount === 1 ? 'book' : 'books';
              const rankBg =
                idx === 0
                  ? '#FEF3C7'
                  : idx === 1
                    ? '#E2E8F0'
                    : idx === 2
                      ? '#FFEDD5'
                      : theme.cardAlt;
              const rankColor =
                idx === 0
                  ? '#B45309'
                  : idx === 1
                    ? '#475569'
                    : idx === 2
                      ? '#C2410C'
                      : theme.textMuted;
              return (
                <View key={`${row.label}-${idx}`} style={[styles.barRow, { borderColor: theme.border }]}>
                  <View style={styles.barHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, marginRight: 8 }}>
                      <View
                        style={{
                          minWidth: 22,
                          height: 20,
                          borderRadius: 6,
                          paddingHorizontal: 5,
                          backgroundColor: rankBg,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '800', color: rankColor }}>
                          {idx + 1}
                        </Text>
                      </View>
                      <Text style={[styles.barLabel, { color: theme.text, marginRight: 0 }]} numberOfLines={1}>
                        {row.label}
                      </Text>
                    </View>
                    <Text style={[styles.barVal, { color: theme.textMuted }]}>
                      {row.bookCount} {unitLabel} {row.totalValue > 0 ? `• ₹${Math.round(row.totalValue).toLocaleString()}` : ''}
                    </Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: theme.cardAlt }]}>
                    <View
                      style={[
                        styles.fill,
                        { backgroundColor: theme.primary, width: `${Math.max(4, (barValue / maxCount) * 100)}%` },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
            {visibleCount < rows.length ? (
              <TouchableOpacity
                onPress={() => setVisibleCount((c) => c + 30)}
                style={{ alignItems: 'center', paddingVertical: 12 }}
              >
                <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 13 }}>
                  Show More ({visibleCount} / {rows.length})
                </Text>
              </TouchableOpacity>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
    </View>
  );
}

function KpiCard({ label, value, sub, theme }: { label: string; value: string; sub: string; theme: any }) {
  return (
    <View style={[styles.kpiCard, ELEVATION.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.kpiValue, { color: theme.text }]}>{value}</Text>
      <Text style={[styles.kpiSub, { color: theme.textMuted }]} numberOfLines={1}>{sub}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heroBanner: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    zIndex: 0,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  kpiCard: { width: '48.5%', borderWidth: 1, borderRadius: 12, padding: 12 },
  kpiLabel: { fontSize: 11, fontWeight: '600' },
  kpiValue: { fontSize: 20, fontWeight: '800', marginTop: 4 },
  kpiSub: { fontSize: 11, marginTop: 2 },
  rewindCard: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12 },
  tabRow: { gap: 8, paddingVertical: 6 },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, borderWidth: 1 },
  exportRow: { flexDirection: 'row', gap: 10, marginVertical: 10 },
  exportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  card: { borderWidth: 1, borderRadius: 12, padding: 12 },
  barRow: { paddingVertical: 8, borderBottomWidth: 0.5 },
  barHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  barLabel: { fontSize: 13, fontWeight: '600', flex: 1, marginRight: 8 },
  barVal: { fontSize: 12 },
  track: { height: 7, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4 },
});
