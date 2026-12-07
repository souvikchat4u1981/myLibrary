import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookCard } from '../components/BookCard';
import { FloatingScrollTopButton } from '../components/FloatingScrollTopButton';
import { SkeletonLibrary } from '../components/SkeletonLoader';
import { useTheme } from '../context/ThemeContext';
import { ELEVATION, TOUCH } from '../theme/tokens';
import {
  addSearchHistory,
  clearSearchHistory,
  getDistinctFilterOptions,
  getSearchHistory,
  searchBooks,
} from '../services/bookService';
import type { Book, BookFilters, ReadingStatus } from '../types/library';

const PAGE_SIZE = 40;

export function LibraryScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [permission, requestPermission] = useCameraPermissions();

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<BookFilters>({ sortBy: 'recent' });
  const [books, setBooks] = useState<Book[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [history, setHistory] = useState<string[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const listRef = useRef<FlatList<Book>>(null);
  const scrollStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedCountRef = useRef(PAGE_SIZE);
  const isFirstFocusRef = useRef(true);

  const loadBooks = useCallback(
    async (reset = true, customFilters?: BookFilters, customQuery?: string, silentRefresh = false) => {
      const activeFilters = { ...(customFilters ?? filters), query: customQuery ?? query };
      if (reset && !silentRefresh) setLoading(true);
      else if (!reset) setLoadingMore(true);

      try {
        const fetchLimit = silentRefresh ? Math.max(PAGE_SIZE, loadedCountRef.current) : PAGE_SIZE;
        const offset = reset ? 0 : books.length;
        const res = await searchBooks(activeFilters, fetchLimit, offset);
        setTotal(res.total);
        setBooks((prev) => {
          const next = reset ? res.items : [...prev, ...res.items];
          loadedCountRef.current = next.length;
          return next;
        });
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [filters, query, books.length]
  );

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        loadBooks(true);
      } else {
        loadBooks(true, undefined, undefined, true);
      }
      getSearchHistory().then(setHistory);
      getDistinctFilterOptions().then((opts) => {
        setGenres(opts.genres);
        setLanguages(opts.languages);
      });
    }, [filters, query])
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadBooks(true, filters, query);
      if (query.trim().length >= 2) {
        addSearchHistory(query).then(() => getSearchHistory().then(setHistory));
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, filters]);

  const toggleFilter = (patch: Partial<BookFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) return;
    }
    setScannerVisible(true);
  };

  const handleOpenBook = useCallback(
    (bookId: number) => navigation.navigate('BookDetail', { bookId }),
    [navigation]
  );

  const handleReadBook = useCallback(
    (bookId: number) => navigation.navigate('BookReader', { bookId }),
    [navigation]
  );

  const renderBookItem = useCallback(
    ({ item }: { item: Book }) => (
      <BookCard
        book={item}
        variant={viewMode}
        onPress={handleOpenBook}
        onReadPress={item.digital_file_uri ? handleReadBook : undefined}
      />
    ),
    [handleOpenBook, handleReadBook, viewMode]
  );

  const activeChipStyle = { backgroundColor: theme.primary, borderColor: theme.primary };
  const idleChipStyle = { backgroundColor: theme.card, borderColor: theme.border };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Curved Header Banner */}
      <View
        style={[
          styles.heroBanner,
          { backgroundColor: theme.primary, paddingTop: 14 + insets.top, height: 130 + insets.top },
        ]}
      >
        <View style={styles.heroTopRow}>
          <View>
            <Text style={styles.heroTitle}>My Library</Text>
            <Text style={styles.heroSub}>
              {total} {filters.onlyWishlist ? 'wishlist items' : 'books'} in collection
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity onPress={openScanner} style={styles.heroIconBtn}>
              <Ionicons name="barcode-outline" size={20} color="#FFF" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setFilterModalVisible(true)} style={styles.heroIconBtn}>
              <Ionicons name="options-outline" size={20} color="#FFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Search Bar inside Hero */}
        <View style={[styles.searchRow, { backgroundColor: theme.card, borderColor: 'transparent' }]}>
          <Ionicons name="search" size={18} color={theme.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search book, author, ISBN, shelf, tag..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
            returnKeyType="search"
          />
          {query.length > 0 ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={theme.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Quick Filter Chips */}
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <TouchableOpacity
            onPress={() => toggleFilter({ hasSoftCopy: !filters.hasSoftCopy, fileType: null })}
            style={[styles.chip, filters.hasSoftCopy ? activeChipStyle : idleChipStyle]}
          >
            <Text style={[styles.chipText, { color: filters.hasSoftCopy ? '#FFF' : theme.text }]}>
              Soft Copy
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              toggleFilter({ fileType: filters.fileType === 'pdf' ? null : 'pdf' })
            }
            style={[styles.chip, filters.fileType === 'pdf' ? activeChipStyle : idleChipStyle]}
          >
            <Text
              style={[
                styles.chipText,
                { color: filters.fileType === 'pdf' ? '#FFF' : theme.text },
              ]}
            >
              PDF
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              toggleFilter({ fileType: filters.fileType === 'epub' ? null : 'epub' })
            }
            style={[styles.chip, filters.fileType === 'epub' ? activeChipStyle : idleChipStyle]}
          >
            <Text
              style={[
                styles.chipText,
                { color: filters.fileType === 'epub' ? '#FFF' : theme.text },
              ]}
            >
              EPUB
            </Text>
          </TouchableOpacity>

          {(
            [
              { key: 'reading', label: 'Reading' },
              { key: 'completed', label: 'Completed' },
              { key: 'unread', label: 'To Read' },
              { key: 'paused', label: 'Paused' },
              { key: 'gave_up', label: 'Gave Up' },
            ] as { key: ReadingStatus; label: string }[]
          ).map((st) => {
            const active = filters.readingStatus === st.key;
            return (
              <TouchableOpacity
                key={st.key}
                onPress={() => toggleFilter({ readingStatus: active ? null : st.key })}
                style={[styles.chip, active ? activeChipStyle : idleChipStyle]}
              >
                <Text style={[styles.chipText, { color: active ? '#FFF' : theme.text }]}>
                  {st.label}
                </Text>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            onPress={() => toggleFilter({ onlyBorrowed: !filters.onlyBorrowed })}
            style={[styles.chip, filters.onlyBorrowed ? activeChipStyle : idleChipStyle]}
          >
            <Text style={[styles.chipText, { color: filters.onlyBorrowed ? '#FFF' : theme.text }]}>
              Borrowed
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => toggleFilter({ onlyWishlist: !filters.onlyWishlist })}
            style={[styles.chip, filters.onlyWishlist ? activeChipStyle : idleChipStyle]}
          >
            <Text style={[styles.chipText, { color: filters.onlyWishlist ? '#FFF' : theme.text }]}>
              Wishlist
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Recent Searches when query is empty */}
      {query.length === 0 && history.length > 0 ? (
        <View style={styles.historyWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            <TouchableOpacity
              onPress={() => clearSearchHistory().then(() => setHistory([]))}
              style={[styles.historyChip, { backgroundColor: theme.cardAlt }]}
            >
              <Ionicons name="trash-outline" size={12} color={theme.textMuted} />
            </TouchableOpacity>
            {history.map((item) => (
              <TouchableOpacity
                key={item}
                onPress={() => setQuery(item)}
                style={[styles.historyChip, { backgroundColor: theme.cardAlt }]}
              >
                <Ionicons name="time-outline" size={12} color={theme.textMuted} />
                <Text style={[styles.historyText, { color: theme.textMuted }]}>{item}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Result Count & View Toggle */}
      <View style={styles.countRow}>
        <Text style={[styles.countText, { color: theme.textMuted }]}>
          {total} {filters.onlyWishlist ? 'wishlist items' : 'books'} found
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {(filters.genre || filters.language || filters.hasSoftCopy || filters.fileType || filters.readingStatus || filters.onlyBorrowed || filters.onlyWishlist) ? (
            <TouchableOpacity onPress={() => setFilters({ sortBy: filters.sortBy })}>
              <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }}>Reset</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() => setSortModalVisible(true)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <Ionicons name="swap-vertical-outline" size={16} color={theme.primary} />
            <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }}>
              Sort
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setViewMode((v) => (v === 'list' ? 'grid' : 'list'))}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <Ionicons
              name={viewMode === 'list' ? 'grid-outline' : 'list-outline'}
              size={18}
              color={theme.primary}
            />
            <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }}>
              {viewMode === 'list' ? 'Card' : 'List'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Book List */}
      {loading ? (
        <SkeletonLibrary mode={viewMode} />
      ) : (
        <FlatList
          ref={listRef}
          key={viewMode}
          data={books}
          numColumns={viewMode === 'grid' ? 2 : 1}
          columnWrapperStyle={viewMode === 'grid' ? { gap: 10, paddingHorizontal: 14 } : undefined}
          keyExtractor={(item) => String(item.book_id)}
          renderItem={renderBookItem}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews
          scrollEventThrottle={16}
          onScroll={(e) => {
            const y = e.nativeEvent.contentOffset.y;
            setShowScrollTop(y > 280);
            setIsScrolling(true);
            if (scrollStopTimerRef.current) clearTimeout(scrollStopTimerRef.current);
            scrollStopTimerRef.current = setTimeout(() => setIsScrolling(false), 420);
          }}
          onScrollBeginDrag={() => setIsScrolling(true)}
          onScrollEndDrag={() => {
            if (scrollStopTimerRef.current) clearTimeout(scrollStopTimerRef.current);
            scrollStopTimerRef.current = setTimeout(() => setIsScrolling(false), 350);
          }}
          onMomentumScrollEnd={() => {
            if (scrollStopTimerRef.current) clearTimeout(scrollStopTimerRef.current);
            setIsScrolling(false);
          }}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => loadBooks(true, undefined, undefined, false)}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          onEndReached={() => {
            if (!loadingMore && books.length < total) {
              loadBooks(false);
            }
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color={theme.primary} style={{ margin: 16 }} /> : undefined
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="library-outline" size={48} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                No books match your search.
              </Text>
            </View>
          }
          contentContainerStyle={{ paddingBottom: 90 }}
        />
      )}

      {/* Draggable Auto-Hide Go To Top Button */}
      <FloatingScrollTopButton
        visible={showScrollTop}
        isScrolling={isScrolling}
        onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
      />

      {/* Floating Add Button */}
      <TouchableOpacity
        onPress={() => navigation.navigate('BookForm', {})}
        style={[styles.fab, ELEVATION.floating, { backgroundColor: theme.primary }]}
      >
        <Ionicons name="add" size={28} color="#FFFFFF" />
      </TouchableOpacity>

      {/* Quick Sort Modal */}
      <Modal visible={sortModalVisible} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, paddingBottom: 18 + insets.bottom }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Sort Books</Text>
              <TouchableOpacity onPress={() => setSortModalVisible(false)} hitSlop={TOUCH.hitSlop}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
            {[
              { key: 'recent', label: 'Recently Added', icon: 'time-outline' },
              { key: 'name', label: 'Book Name (A-Z)', icon: 'text-outline' },
              { key: 'name_desc', label: 'Book Name (Z-A)', icon: 'text-outline' },
              { key: 'author', label: 'Author (A-Z)', icon: 'person-outline' },
              { key: 'price_desc', label: 'Price (High-Low)', icon: 'pricetag-outline' },
              { key: 'price_asc', label: 'Price (Low-High)', icon: 'pricetag-outline' },
              { key: 'pages_desc', label: 'Pages (High-Low)', icon: 'book-outline' },
            ].map((opt) => {
              const active = filters.sortBy === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => {
                    toggleFilter({ sortBy: opt.key as BookFilters['sortBy'] });
                    setSortModalVisible(false);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 12,
                    paddingHorizontal: 10,
                    borderRadius: 10,
                    backgroundColor: active ? theme.primaryLight : 'transparent',
                  }}
                >
                  <Ionicons name={opt.icon as any} size={18} color={active ? theme.primary : theme.textMuted} />
                  <Text style={{ flex: 1, color: active ? theme.primary : theme.text, fontWeight: active ? '700' : '500', fontSize: 14 }}>
                    {opt.label}
                  </Text>
                  {active ? <Ionicons name="checkmark-circle" size={18} color={theme.primary} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Modal>

      {/* Advanced Filter & Sort Modal */}
      <Modal visible={filterModalVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, paddingBottom: 18 + insets.bottom }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Sort & Filter</Text>
              <TouchableOpacity onPress={() => setFilterModalVisible(false)} hitSlop={TOUCH.hitSlop}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>Sort By</Text>
              <View style={styles.wrapChips}>
                {[
                  { key: 'recent', label: 'Recently Added' },
                  { key: 'name', label: 'Book Name (A-Z)' },
                  { key: 'name_desc', label: 'Book Name (Z-A)' },
                  { key: 'author', label: 'Author (A-Z)' },
                  { key: 'price_desc', label: 'Price (High-Low)' },
                  { key: 'price_asc', label: 'Price (Low-High)' },
                  { key: 'pages_desc', label: 'Pages (High-Low)' },
                ].map((opt) => {
                  const active = filters.sortBy === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      onPress={() => toggleFilter({ sortBy: opt.key as BookFilters['sortBy'] })}
                      style={[styles.chip, active ? activeChipStyle : idleChipStyle]}
                    >
                      <Text style={[styles.chipText, { color: active ? '#FFF' : theme.text }]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>Language</Text>
              <View style={styles.wrapChips}>
                {languages.map((lang) => {
                  const active = filters.language === lang;
                  return (
                    <TouchableOpacity
                      key={lang}
                      onPress={() => toggleFilter({ language: active ? null : lang })}
                      style={[styles.chip, active ? activeChipStyle : idleChipStyle]}
                    >
                      <Text style={[styles.chipText, { color: active ? '#FFF' : theme.text }]}>
                        {lang}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>Genre</Text>
              <View style={styles.wrapChips}>
                {genres.slice(0, 30).map((g) => {
                  const active = filters.genre === g;
                  return (
                    <TouchableOpacity
                      key={g}
                      onPress={() => toggleFilter({ genre: active ? null : g })}
                      style={[styles.chip, active ? activeChipStyle : idleChipStyle]}
                    >
                      <Text style={[styles.chipText, { color: active ? '#FFF' : theme.text }]}>
                        {g}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            <TouchableOpacity
              onPress={() => setFilterModalVisible(false)}
              style={[styles.applyBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={{ color: '#FFF', fontWeight: '700' }}>Apply</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ISBN Barcode Scanner Modal */}
      <Modal visible={scannerVisible} animationType="slide">
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a'] }}
            onBarcodeScanned={({ data }) => {
              setScannerVisible(false);
              setQuery(data);
            }}
          />
          <View style={styles.scanOverlay} pointerEvents="none">
            <View style={styles.scanBox} />
            <Text style={styles.scanHint}>Align ISBN barcode inside the box</Text>
          </View>
          <TouchableOpacity
            onPress={() => setScannerVisible(false)}
            style={[styles.closeScannerBtn, { bottom: 30 + insets.bottom }]}
          >
            <Text style={{ color: '#FFF', fontWeight: '700' }}>Close Scanner</Text>
          </TouchableOpacity>
        </View>
      </Modal>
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
    elevation: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, marginTop: 2 },
  heroIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    height: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  iconBtn: { padding: 4 },
  chipsRow: { paddingHorizontal: 14, paddingVertical: 8, gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  historyWrap: { marginTop: -2 },
  historyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  historyText: { fontSize: 11 },
  countRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  countText: { fontSize: 12 },
  empty: { alignItems: 'center', marginTop: 60, gap: 10 },
  emptyText: { fontSize: 14 },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: '700' },
  sectionLabel: { fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  wrapChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  applyBtn: {
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  closeScannerBtn: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.75)',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
  },
  scanOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  scanBox: {
    width: 260,
    height: 150,
    borderWidth: 2.5,
    borderColor: '#4ADE80',
    borderRadius: 14,
    backgroundColor: 'transparent',
  },
  scanHint: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 14,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
});
