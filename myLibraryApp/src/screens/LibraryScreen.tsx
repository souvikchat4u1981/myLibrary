import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BookCard } from '../components/BookCard';
import { useTheme } from '../context/ThemeContext';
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
  const [scannerVisible, setScannerVisible] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  const loadBooks = useCallback(
    async (reset = true, customFilters?: BookFilters, customQuery?: string) => {
      const activeFilters = { ...(customFilters ?? filters), query: customQuery ?? query };
      if (reset) setLoading(true);
      else setLoadingMore(true);

      try {
        const offset = reset ? 0 : books.length;
        const res = await searchBooks(activeFilters, PAGE_SIZE, offset);
        setTotal(res.total);
        setBooks((prev) => (reset ? res.items : [...prev, ...res.items]));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [filters, query, books.length]
  );

  useFocusEffect(
    useCallback(() => {
      loadBooks(true);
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
      {/* Search Bar */}
      <View style={[styles.searchRow, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Ionicons name="search" size={20} color={theme.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search Bengali/English name, author, ISBN, shelf..."
          placeholderTextColor={theme.textMuted}
          style={[styles.searchInput, { color: theme.text }]}
          returnKeyType="search"
        />
        {query.length > 0 ? (
          <TouchableOpacity onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={20} color={theme.textMuted} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={openScanner} style={styles.iconBtn}>
          <Ionicons name="barcode-outline" size={22} color={theme.primary} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setFilterModalVisible(true)} style={styles.iconBtn}>
          <Ionicons name="options-outline" size={22} color={theme.primary} />
        </TouchableOpacity>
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
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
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

      {/* Floating Add Button */}
      <TouchableOpacity
        onPress={() => navigation.navigate('BookForm', {})}
        style={[styles.fab, { backgroundColor: theme.primary }]}
      >
        <Ionicons name="add" size={28} color="#FFFFFF" />
      </TouchableOpacity>

      {/* Advanced Filter & Sort Modal */}
      <Modal visible={filterModalVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Sort & Filter</Text>
              <TouchableOpacity onPress={() => setFilterModalVisible(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>Sort By</Text>
              <View style={styles.wrapChips}>
                {[
                  { key: 'recent', label: 'Recently Added' },
                  { key: 'name', label: 'Book Name (A-Z)' },
                  { key: 'author', label: 'Author (A-Z)' },
                  { key: 'price_desc', label: 'Price (High-Low)' },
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
          <TouchableOpacity
            onPress={() => setScannerVisible(false)}
            style={styles.closeScannerBtn}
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
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    height: 46,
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
});
