import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { GlassSurface, GlossyHeroBanner } from '../components/GlassSurface';
import { ScalePressable } from '../components/ScalePressable';
import { useTheme } from '../context/ThemeContext';
import { ELEVATION } from '../theme/tokens';
import { searchBooks } from '../services/bookService';
import { deleteShelf, getShelves, saveShelf, ShelfSortBy } from '../services/shelfService';
import type { Book, BookShelf } from '../types/library';
import { getBookCoverUri, getShelfImageUri } from '../utils/mediaPaths';

const SORT_OPTIONS: { key: ShelfSortBy; label: string }[] = [
  { key: 'natural', label: 'Order (1, 2, 10)' },
  { key: 'name', label: 'Name (A-Z)' },
  { key: 'books_desc', label: 'Most Books' },
  { key: 'id', label: 'Created Order' },
];

const SHELF_PAGE_SIZE = 25;

export function ShelvesScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  const [breadcrumbs, setBreadcrumbs] = useState<{ id: number; name: string }[]>([
    { id: 0, name: 'All Shelves' },
  ]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<ShelfSortBy>('natural');
  const [allShelves, setAllShelves] = useState<BookShelf[]>([]);
  const [shelfLimit, setShelfLimit] = useState(SHELF_PAGE_SIZE);
  const [books, setBooks] = useState<Book[]>([]);
  const [booksTotal, setBooksTotal] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [shelfName, setShelfName] = useState('');
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
  const [refreshing, setRefreshing] = useState(false);

  const currentParentId = breadcrumbs[breadcrumbs.length - 1].id;
  const flatListRef = useRef<FlatList<BookShelf>>(null);
  const loadingMoreRef = useRef(false);
  const scrollOffsetsRef = useRef<Record<number, number>>({});
  const shelfLimitsByParentRef = useRef<Record<number, number>>({});
  const pendingScrollRestoreRef = useRef<number | null>(null);
  const booksCountRef = useRef(SHELF_PAGE_SIZE);
  const skipNextFocusRef = useRef(true);

  const loadData = useCallback(
    async (preservePagination = false, restoreScroll = false) => {
      const shouldLoadBooks = currentParentId > 0 && searchQuery.trim().length === 0;
      const limit = preservePagination ? Math.max(SHELF_PAGE_SIZE, booksCountRef.current) : SHELF_PAGE_SIZE;

      const [childShelves, booksRes] = await Promise.all([
        getShelves(currentParentId, searchQuery, sortBy),
        shouldLoadBooks ? searchBooks({ shelfId: currentParentId }, limit, 0) : Promise.resolve(null),
      ]);

      setAllShelves(childShelves);
      const savedLimit = shelfLimitsByParentRef.current[currentParentId] ?? SHELF_PAGE_SIZE;
      const targetLimit = preservePagination || restoreScroll ? savedLimit : SHELF_PAGE_SIZE;
      shelfLimitsByParentRef.current[currentParentId] = targetLimit;
      setShelfLimit(targetLimit);

      if (booksRes) {
        booksCountRef.current = booksRes.items.length;
        setBooks(booksRes.items);
        setBooksTotal(booksRes.total);
      } else {
        booksCountRef.current = SHELF_PAGE_SIZE;
        setBooks([]);
        setBooksTotal(0);
      }

      if (restoreScroll) {
        const savedOffset = scrollOffsetsRef.current[currentParentId] ?? 0;
        pendingScrollRestoreRef.current = savedOffset > 0 ? savedOffset : null;
        if (savedOffset > 0) {
          setTimeout(() => {
            if (pendingScrollRestoreRef.current !== null) {
              flatListRef.current?.scrollToOffset({
                offset: pendingScrollRestoreRef.current,
                animated: false,
              });
              pendingScrollRestoreRef.current = null;
            }
          }, 120);
        }
      }
    },
    [currentParentId, searchQuery, sortBy]
  );

  const loadMoreShelvesOrBooks = useCallback(async () => {
    if (shelfLimit < allShelves.length) {
      setShelfLimit((prev) => {
        const next = prev + SHELF_PAGE_SIZE;
        shelfLimitsByParentRef.current[currentParentId] = next;
        return next;
      });
      return;
    }
    if (currentParentId > 0 && books.length < booksTotal && !loadingMoreRef.current) {
      loadingMoreRef.current = true;
      try {
        const res = await searchBooks({ shelfId: currentParentId }, SHELF_PAGE_SIZE, books.length);
        setBooks((prev) => {
          const seen = new Set(prev.map((x) => x.book_id));
          const merged = [...prev, ...res.items.filter((x) => !seen.has(x.book_id))];
          booksCountRef.current = merged.length;
          return merged;
        });
      } finally {
        loadingMoreRef.current = false;
      }
    }
  }, [shelfLimit, allShelves.length, currentParentId, books.length, booksTotal]);

  const shelves = allShelves.slice(0, shelfLimit);

  useEffect(() => {
    skipNextFocusRef.current = true;
    loadData(false, true);
  }, [currentParentId, searchQuery, sortBy, loadData]);

  useFocusEffect(
    useCallback(() => {
      if (skipNextFocusRef.current) {
        skipNextFocusRef.current = false;
      } else {
        loadData(true, false);
      }

      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (breadcrumbs.length > 1) {
          setBreadcrumbs((prev) => prev.slice(0, prev.length - 1));
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [currentParentId, searchQuery, sortBy, loadData, breadcrumbs.length])
  );

  const openShelf = (shelf: BookShelf) => {
    setSearchQuery('');
    setBreadcrumbs((prev) =>
      prev.some((b) => b.id === shelf.shelf_id)
        ? prev
        : [...prev, { id: shelf.shelf_id, name: shelf.shelf_name }]
    );
  };

  const handleAddShelf = async () => {
    if (!shelfName.trim()) return;
    await saveShelf({ shelf_name: shelfName.trim(), parent_shelf_id: currentParentId });
    setShelfName('');
    setModalOpen(false);
    loadData();
  };

  const handleDeleteShelf = (shelf: BookShelf) => {
    Alert.alert('Delete Shelf', `Delete "${shelf.shelf_name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteShelf(shelf.shelf_id);
          loadData();
        },
      },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Curved Hero Banner */}
      <GlossyHeroBanner style={[styles.heroBanner, { paddingTop: 14 + insets.top, height: 130 + insets.top }]}>
        <View style={styles.heroTopRow}>
          <View>
            <Text style={styles.heroTitle}>Shelves</Text>
            <Text style={styles.heroSub}>
              {allShelves.length} shelves in {breadcrumbs[breadcrumbs.length - 1].name}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setViewMode((v) => (v === 'list' ? 'grid' : 'list'))}
            style={styles.heroIconBtn}
          >
            <Ionicons
              name={viewMode === 'list' ? 'grid-outline' : 'list-outline'}
              size={20}
              color="#FFF"
            />
          </TouchableOpacity>
        </View>

        <GlassSurface borderRadius={12} style={[styles.searchRow, { borderColor: 'transparent' }]}>
          <Ionicons name="search" size={18} color={theme.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search shelf or author folder..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={theme.textMuted} />
            </TouchableOpacity>
          ) : null}
        </GlassSurface>
      </GlossyHeroBanner>

      {/* Sort Chips */}
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortRow}>
          {SORT_OPTIONS.map((opt) => {
            const active = sortBy === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                onPress={() => setSortBy(opt.key)}
                style={[
                  styles.sortChip,
                  {
                    backgroundColor: active ? theme.primary : theme.card,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={{ color: active ? '#FFF' : theme.text, fontSize: 12, fontWeight: '600' }}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Breadcrumb bar */}
      {searchQuery.trim().length === 0 ? (
        <View style={[styles.crumbBar, { borderColor: theme.border, backgroundColor: theme.card }]}>
          {breadcrumbs.map((b, idx) => (
            <TouchableOpacity
              key={`${b.id}-${idx}`}
              onPress={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
              style={styles.crumbItem}
            >
              {idx > 0 ? <Ionicons name="chevron-forward" size={14} color={theme.textMuted} /> : null}
              <Text
                style={[
                  styles.crumbText,
                  { color: idx === breadcrumbs.length - 1 ? theme.primary : theme.textMuted },
                ]}
              >
                {b.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      <FlatList
        ref={flatListRef}
        key={viewMode}
        data={shelves}
        numColumns={viewMode === 'grid' ? 2 : 1}
        columnWrapperStyle={viewMode === 'grid' ? { gap: 10, paddingHorizontal: 14 } : undefined}
        keyExtractor={(item) => `shelf-${item.shelf_id}`}
        initialNumToRender={15}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        scrollEventThrottle={100}
        onContentSizeChange={(_, contentHeight) => {
          if (pendingScrollRestoreRef.current !== null && contentHeight >= pendingScrollRestoreRef.current) {
            const target = pendingScrollRestoreRef.current;
            pendingScrollRestoreRef.current = null;
            flatListRef.current?.scrollToOffset({ offset: target, animated: false });
          }
        }}
        onScroll={(e) => {
          scrollOffsetsRef.current[currentParentId] = e.nativeEvent.contentOffset.y;
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadData(false, false);
              setRefreshing(false);
            }}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
        onEndReached={loadMoreShelvesOrBooks}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => {
          const sampleCovers = (item.sample_images ? item.sample_images.split('|') : [])
            .map((img) => getBookCoverUri(img))
            .filter((u): u is string => Boolean(u))
            .slice(0, 3);
          const imgUri = getShelfImageUri(item.shelf_image);
          const showImg = Boolean(imgUri && !failedImages[item.shelf_id]);

          if (viewMode === 'grid') {
            return (
              <ScalePressable
                onPress={() => openShelf(item)}
                onLongPress={() => handleDeleteShelf(item)}
                haptic="light"
                style={[styles.shelfGridCard, ELEVATION.card, { backgroundColor: theme.card, borderColor: theme.border }]}
              >
                {sampleCovers.length > 0 ? (
                  <View style={[styles.shelfGridImg, { backgroundColor: theme.cardAlt, justifyContent: 'center', alignItems: 'center' }]}>
                    <View style={styles.gridStackBox}>
                      {sampleCovers.map((uri, sIdx) => (
                        <Image
                          key={`${item.shelf_id}-grid-${sIdx}`}
                          source={{ uri }}
                          style={[
                            styles.gridStackCover,
                            {
                              left: sIdx * 16,
                              top: sIdx * 4,
                              zIndex: sIdx + 1,
                              borderColor: theme.card,
                            },
                          ]}
                        />
                      ))}
                    </View>
                  </View>
                ) : showImg ? (
                  <Image
                    source={{ uri: imgUri! }}
                    onError={() => setFailedImages((prev) => ({ ...prev, [item.shelf_id]: true }))}
                    style={[styles.shelfGridImg, { backgroundColor: theme.cardAlt }]}
                  />
                ) : (
                  <View style={[styles.shelfGridImg, { backgroundColor: theme.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
                    <Ionicons name="folder-open-outline" size={32} color={theme.primary} />
                  </View>
                )}
                <Text style={[styles.shelfTitle, { color: theme.text, marginTop: 8 }]} numberOfLines={2}>
                  {item.shelf_name}
                </Text>
                <Text style={[styles.shelfMeta, { color: theme.textMuted }]}>
                  {item.book_count ?? 0} books • {item.child_count ?? 0} sub
                </Text>
              </ScalePressable>
            );
          }
          return (
            <ScalePressable
              onPress={() => openShelf(item)}
              onLongPress={() => handleDeleteShelf(item)}
              haptic="light"
              style={[styles.shelfCard, ELEVATION.card, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              {sampleCovers.length > 0 ? (
                <View style={styles.listStackBox}>
                  {sampleCovers.map((uri, sIdx) => (
                    <Image
                      key={`${item.shelf_id}-list-${sIdx}`}
                      source={{ uri }}
                      style={[
                        styles.listStackCover,
                        {
                          left: sIdx * 7,
                          top: sIdx * 3,
                          zIndex: sIdx + 1,
                          borderColor: theme.card,
                        },
                      ]}
                    />
                  ))}
                </View>
              ) : showImg ? (
                <Image
                  source={{ uri: imgUri! }}
                  onError={() => setFailedImages((prev) => ({ ...prev, [item.shelf_id]: true }))}
                  style={[styles.shelfIcon, { backgroundColor: theme.cardAlt }]}
                />
              ) : (
                <View style={[styles.shelfIcon, { backgroundColor: theme.primaryLight }]}>
                  <Ionicons name="folder-open-outline" size={22} color={theme.primary} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={[styles.shelfTitle, { color: theme.text }]}>{item.shelf_name}</Text>
                <Text style={[styles.shelfMeta, { color: theme.textMuted }]}>
                  {item.child_count ?? 0} sub-shelves • {item.book_count ?? 0} books
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
            </ScalePressable>
          );
        }}
        ListFooterComponent={
          books.length > 0 ? (
            <View style={{ marginTop: 12 }}>
              <Text style={[styles.booksHeader, { color: theme.textMuted }]}>
                Books in {breadcrumbs[breadcrumbs.length - 1].name} ({books.length} / {booksTotal})
              </Text>
              {books.map((book) => (
                <BookCard
                  key={book.book_id}
                  book={book}
                  onPress={(id) => navigation.navigate('BookDetail', { bookId: id })}
                  onReadPress={
                    book.digital_file_uri || book.cloud_file_url
                      ? (id) => navigation.navigate('BookReader', { bookId: id })
                      : undefined
                  }
                />
              ))}
              {books.length < booksTotal ? (
                <TouchableOpacity
                  onPress={loadMoreShelvesOrBooks}
                  style={{ alignItems: 'center', paddingVertical: 12 }}
                >
                  <Text style={{ color: theme.primary, fontWeight: '700' }}>Load More Books</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          books.length === 0 ? (
            <View style={{ alignItems: 'center', marginTop: 48, gap: 8, paddingHorizontal: 24 }}>
              <Ionicons name="folder-open-outline" size={44} color={theme.textMuted} />
              <Text style={{ color: theme.textMuted, fontSize: 14, textAlign: 'center' }}>
                {searchQuery.trim()
                  ? `No shelves matching "${searchQuery.trim()}".`
                  : 'No sub-shelves or books here yet.'}
              </Text>
            </View>
          ) : undefined
        }
        contentContainerStyle={{ paddingVertical: 10, paddingBottom: 90 + insets.bottom }}
      />

      {currentParentId > 0 ? (
        <TouchableOpacity
          onPress={() => navigation.navigate('BookForm', { shelfId: currentParentId })}
          style={[styles.fab, { bottom: 146 + insets.bottom, backgroundColor: theme.success }]}
        >
          <Ionicons name="add" size={26} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        onPress={() => setModalOpen(true)}
        style={[styles.fab, { bottom: 78 + insets.bottom, backgroundColor: theme.primary }]}
      >
        <Ionicons name="folder-open" size={22} color="#FFFFFF" />
      </TouchableOpacity>

      <Modal visible={modalOpen} transparent animationType="fade">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>New Shelf</Text>
            <TextInput
              value={shelfName}
              onChangeText={setShelfName}
              placeholder="Shelf or Author folder name"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setModalOpen(false)} style={styles.btn}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleAddShelf}
                style={[styles.btn, { backgroundColor: theme.primary, borderRadius: 8 }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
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
  sortRow: { paddingHorizontal: 14, paddingVertical: 8, gap: 8 },
  sortChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16, borderWidth: 1 },
  crumbBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 4,
  },
  crumbItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  crumbText: { fontSize: 13, fontWeight: '600' },
  shelfCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 14,
    marginBottom: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  shelfIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shelfGridCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
  },
  shelfGridImg: {
    width: '100%',
    height: 115,
    borderRadius: 8,
    overflow: 'hidden',
  },
  gridStackBox: {
    width: 100,
    height: 96,
    position: 'relative',
  },
  gridStackCover: {
    position: 'absolute',
    width: 64,
    height: 88,
    borderRadius: 6,
    borderWidth: 1.5,
  },
  listStackBox: {
    width: 48,
    height: 50,
    position: 'relative',
  },
  listStackCover: {
    position: 'absolute',
    width: 32,
    height: 44,
    borderRadius: 5,
    borderWidth: 1,
  },
  shelfTitle: { fontSize: 15, fontWeight: '700' },
  shelfMeta: { fontSize: 12, marginTop: 2 },
  booksHeader: { fontSize: 13, fontWeight: '700', marginHorizontal: 16, marginBottom: 8 },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 20,
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { borderRadius: 14, padding: 18 },
  modalTitle: { fontSize: 17, fontWeight: '700', marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16 },
  btn: { paddingHorizontal: 16, paddingVertical: 10 },
});
