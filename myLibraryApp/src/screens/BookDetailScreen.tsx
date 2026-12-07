import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FireworksOverlay } from '../components/FireworksOverlay';
import { StarRatingInput } from '../components/StarRatingInput';
import { useTheme } from '../context/ThemeContext';
import {
  attachSoftCopy,
  deleteBook,
  deleteSoftCopy,
  getBookById,
  moveWishlistToLibrary,
  updateReadingProgress,
} from '../services/bookService';
import { addBorrow } from '../services/borrowService';
import {
  addBookNote,
  addReadingLog,
  deleteBookNote,
  getBookCompletedInfo,
  getBookNotes,
  updateBookProgressAndRating,
  updateBookPublisherAndPages,
} from '../services/readingLogService';
import type { Book, BookNote, ReadingStatus } from '../types/library';
import { getBookCoverUri } from '../utils/mediaPaths';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatOrdinal(n: number): string {
  if (n <= 0) return 'First reading';
  const m = n % 100;
  if (m >= 11 && m <= 13) return `${n}th reading`;
  if (n % 10 === 1) return `${n}st reading`;
  if (n % 10 === 2) return `${n}nd reading`;
  if (n % 10 === 3) return `${n}rd reading`;
  return `${n}th reading`;
}

export function BookDetailScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const bookId: number = route.params.bookId;

  const [book, setBook] = useState<Book | null>(null);
  const [busy, setBusy] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);

  useEffect(() => {
    setImgFailed(false);
  }, [book?.image]);

  const [borrowModal, setBorrowModal] = useState(false);
  const [borrower, setBorrower] = useState('');
  const [borrowComment, setBorrowComment] = useState('');

  const [bookNotes, setBookNotes] = useState<BookNote[]>([]);
  const [progressModal, setProgressModal] = useState(false);
  const [curPageInput, setCurPageInput] = useState('');
  const [totPageInput, setTotPageInput] = useState('');
  const [pendingLogStatus, setPendingLogStatus] = useState<Exclude<ReadingStatus, 'unread'> | null>(null);
  const [metaPublisher, setMetaPublisher] = useState('');
  const [metaTotalPages, setMetaTotalPages] = useState('');
  const [reviewInput, setReviewInput] = useState('');

  const [noteModal, setNoteModal] = useState(false);
  const [noteType, setNoteType] = useState<'quote' | 'note'>('quote');
  const [noteText, setNoteText] = useState('');
  const [notePage, setNotePage] = useState('');
  const [showFireworks, setShowFireworks] = useState(false);

  const loadBook = useCallback(async () => {
    const [data, notes, compInfo] = await Promise.all([
      getBookById(bookId),
      getBookNotes(bookId),
      getBookCompletedInfo(bookId),
    ]);
    setBook(data);
    setBookNotes(notes);
    setCompletedCount(compInfo.count);
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      loadBook();
    }, [loadBook])
  );

  if (!book) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const handleAttach = async () => {
    try {
      setBusy(true);
      const res = await attachSoftCopy(book.book_id);
      if (res.attached) {
        Alert.alert('Attached', `${res.fileName} (${res.fileType?.toUpperCase()}) saved offline.`);
        await loadBook();
      }
    } catch (e: any) {
      Alert.alert('Error', e?.message ?? 'Could not attach file.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSoftCopy = () => {
    Alert.alert(
      'Delete Soft Copy',
      `Remove "${book.digital_file_name}" from device storage? Your book record will stay.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete File',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            await deleteSoftCopy(book.book_id);
            await loadBook();
            setBusy(false);
          },
        },
      ]
    );
  };

  const commitStatusChange = async (status: ReadingStatus, totalPagesOverride?: number) => {
    setBook((prev) => (prev ? { ...prev, reading_status: status } : prev));
    await updateReadingProgress(book.book_id, book.reading_progress ?? '', status);
    if (status !== 'unread') {
      const labelMap: Record<Exclude<ReadingStatus, 'unread'>, string> = {
        reading: 'Reading',
        completed: 'Completed',
        paused: 'Paused',
        gave_up: 'Gave Up',
      };
      const totalPg = totalPagesOverride ?? (book.total_pages || 0);
      await addReadingLog({
        book_id: book.book_id,
        status: labelMap[status],
        pages_read: status === 'completed' && totalPg > 0 ? totalPg : 0,
      });
    }
    if (status === 'completed') setShowFireworks(true);
    loadBook();
  };

  const handleStatusChange = async (status: ReadingStatus) => {
    if (status === book.reading_status) return;
    if (status !== 'unread' && (!book.publication?.trim() || !book.total_pages || book.total_pages <= 0)) {
      setMetaPublisher(book.publication?.trim() ?? '');
      setMetaTotalPages(book.total_pages && book.total_pages > 0 ? String(book.total_pages) : '');
      setPendingLogStatus(status);
      return;
    }
    await commitStatusChange(status);
  };

  const handleBorrowSave = async () => {
    if (!borrower.trim()) return;
    await addBorrow({
      book_id: book.book_id,
      borrow_by: borrower.trim(),
      comment: borrowComment.trim() || undefined,
    });
    setBorrower('');
    setBorrowComment('');
    setBorrowModal(false);
    loadBook();
  };

  const handleDeleteBook = () => {
    Alert.alert('Delete Book', `Permanently delete "${book.book_name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteBook(book.book_id);
          navigation.goBack();
        },
      },
    ]);
  };

  const coverUri = getBookCoverUri(book.image);
  const shelfPath = book.parent_shelf_name
    ? `${book.parent_shelf_name} › ${book.shelf_name || ''}`
    : book.shelf_name || 'Unassigned';

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: 28 + insets.bottom }}
      >
        {/* Curved Hero Header */}
        <View style={styles.heroOuter}>
          <View
            style={[
              styles.heroBg,
              { backgroundColor: theme.primary, paddingTop: 10 + insets.top },
            ]}
          >
            {/* Top Nav Row */}
            <View style={styles.heroNavRow}>
              <TouchableOpacity onPress={() => navigation.goBack()} style={styles.heroIconBtn}>
                <Ionicons name="arrow-back" size={22} color="#FFF" />
              </TouchableOpacity>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  onPress={() => navigation.navigate('BookForm', { bookId: book.book_id })}
                  style={styles.heroIconBtn}
                >
                  <Ionicons name="create-outline" size={20} color="#FFF" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setBorrowModal(true)} style={styles.heroIconBtn}>
                  <Ionicons name="people-outline" size={20} color="#FFF" />
                </TouchableOpacity>
                <TouchableOpacity onPress={handleDeleteBook} style={styles.heroIconBtn}>
                  <Ionicons name="trash-outline" size={20} color="#FFF" />
                </TouchableOpacity>
              </View>
            </View>

            <Text style={styles.heroTitle} numberOfLines={2}>
              {book.book_name}
            </Text>
            {book.book_name_in_english ? (
              <Text style={styles.heroEngTitle} numberOfLines={1}>
                {book.book_name_in_english}
              </Text>
            ) : null}

            <View style={styles.heroBodyRow}>
              <View style={{ width: 112 }} />
              <View style={{ flex: 1, paddingTop: 4 }}>
                <Text style={styles.heroAuthor} numberOfLines={2}>
                  {book.author || 'Unknown Author'}
                </Text>
                {book.publication ? (
                  <Text style={styles.heroMeta} numberOfLines={1}>
                    {book.publication}
                  </Text>
                ) : null}
                <Text style={styles.heroMeta}>
                  {completedCount > 0 ? formatOrdinal(completedCount) : 'First reading'}
                </Text>
              </View>
            </View>
          </View>

          {/* Overlapping Cover on Left */}
          <View style={[styles.coverFloat, { backgroundColor: theme.cardAlt, borderColor: theme.card }]}>
            {coverUri && !imgFailed ? (
              <Image
                source={{ uri: coverUri }}
                onError={() => setImgFailed(true)}
                resizeMode="cover"
                style={{ width: '100%', height: '100%' }}
              />
            ) : (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primaryLight }}>
                <Ionicons name="book-outline" size={36} color={theme.primary} />
              </View>
            )}
          </View>

          {/* Overlapping Quick Action Pill on Right */}
          <View style={[styles.quickPill, { backgroundColor: theme.card, borderColor: theme.border }]}>
            {book.digital_file_uri ? (
              <TouchableOpacity
                onPress={() => navigation.navigate('BookReader', { bookId: book.book_id })}
                style={styles.quickPillBtn}
              >
                <Ionicons name="book-outline" size={22} color={theme.primary} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => navigation.navigate('MainTabs', { screen: 'Activity' })}
                style={styles.quickPillBtn}
              >
                <Ionicons name="stopwatch-outline" size={22} color={theme.primary} />
              </TouchableOpacity>
            )}
            <View style={[styles.quickDivider, { backgroundColor: theme.border }]} />
            <TouchableOpacity onPress={() => setNoteModal(true)} style={styles.quickPillBtn}>
              <Ionicons name="document-text-outline" size={22} color={theme.primary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Horizontal Info Tiles */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tilesRow}
        >
          <InfoTile
            icon="happy-outline"
            label="Ownership"
            value={(book.ownership_status || 'owned').toUpperCase()}
            theme={theme}
          />
          <InfoTile
            icon="book-outline"
            label="Book type"
            value={book.format || 'Paperback'}
            theme={theme}
          />
          {book.publication ? (
            <InfoTile icon="business-outline" label="Publisher" value={book.publication} theme={theme} />
          ) : null}
          {book.language ? (
            <InfoTile icon="language-outline" label="Language" value={book.language} theme={theme} />
          ) : null}
          {book.genere ? (
            <InfoTile icon="pricetag-outline" label="Genre" value={book.genere} theme={theme} />
          ) : null}
          {book.price ? (
            <InfoTile icon="cash-outline" label="Price" value={`₹${book.price}`} theme={theme} />
          ) : null}
          {book.publishing_year ? (
            <InfoTile icon="calendar-outline" label="Year" value={book.publishing_year} theme={theme} />
          ) : null}
          {book.isbn ? (
            <InfoTile icon="barcode-outline" label="ISBN" value={book.isbn} theme={theme} />
          ) : null}
        </ScrollView>

        <View style={{ paddingHorizontal: 16 }}>
          {book.is_wishlist ? (
            <TouchableOpacity
              onPress={async () => {
                await moveWishlistToLibrary(book.book_id);
                loadBook();
              }}
              style={[styles.primaryBtn, { backgroundColor: theme.success, marginBottom: 12 }]}
            >
              <Ionicons name="checkmark-circle-outline" size={18} color="#FFF" />
              <Text style={styles.btnText}>Purchased — Move to Library</Text>
            </TouchableOpacity>
          ) : null}

          {/* Collapsible Description */}
          {book.description ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setDescExpanded((e) => !e)}
              style={{ marginBottom: 14 }}
            >
              <View style={styles.descHeader}>
                <Text style={[styles.descTitle, { color: theme.textMuted }]}>Description</Text>
                <View style={[styles.descLine, { backgroundColor: theme.border }]} />
                <Ionicons
                  name={descExpanded ? 'chevron-up-circle' : 'chevron-down-circle'}
                  size={20}
                  color={theme.textMuted}
                />
              </View>
              <HtmlDescription
                html={book.description}
                theme={theme}
                numberOfLines={descExpanded ? undefined : 2}
              />
            </TouchableOpacity>
          ) : null}

          {/* Shelf & Tags Quick Rows */}
          <View style={styles.metaList}>
            <View style={styles.metaListRow}>
              <Ionicons name="folder-outline" size={18} color={theme.textMuted} />
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600', flex: 1 }}>
                {shelfPath}
              </Text>
            </View>
            {book.tags ? (
              <View style={styles.metaListRow}>
                <Ionicons name="pricetags-outline" size={18} color={theme.textMuted} />
                <Text style={{ color: theme.textMuted, fontSize: 13, flex: 1 }}>{book.tags}</Text>
              </View>
            ) : null}
            {book.series_name ? (
              <View style={styles.metaListRow}>
                <Ionicons name="albums-outline" size={18} color={theme.textMuted} />
                <Text style={{ color: theme.textMuted, fontSize: 13, flex: 1 }}>
                  {book.series_name}
                  {book.series_volume ? ` #${book.series_volume}` : ''}
                  {book.series_total ? ` of ${book.series_total}` : ''}
                </Text>
              </View>
            ) : null}
            {book.translator ? (
              <View style={styles.metaListRow}>
                <Ionicons name="person-outline" size={18} color={theme.textMuted} />
                <Text style={{ color: theme.textMuted, fontSize: 13, flex: 1 }}>
                  Translator: {book.translator}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Bookmark Progress Card */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setCurPageInput(String(book.current_page ?? 0));
              setTotPageInput(String(book.total_pages ?? 0));
              setReviewInput(book.review ?? '');
              setProgressModal(true);
            }}
            style={[styles.bookmarkCard, { backgroundColor: theme.card, borderColor: theme.border }]}
          >
            <View style={styles.bookmarkStrip} />
            <Ionicons name="bookmark" size={28} color="#FACC15" style={styles.bookmarkRibbon} />
            <View style={{ alignItems: 'center', paddingTop: 10 }}>
              <Text style={{ color: theme.text, fontSize: 22, fontWeight: '800' }}>
                p. {book.current_page ?? 0}{' '}
                <Text style={{ color: theme.textMuted, fontSize: 14, fontWeight: '600' }}>
                  / {book.total_pages ?? 0} ✎
                </Text>
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }}>
                Tap to change progress
              </Text>
            </View>
          </TouchableOpacity>

          {/* Reading Status & Rating */}
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>Reading Status</Text>
              {book.last_reading_date ? (
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  Date: {book.last_reading_date.slice(0, 10)}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  { key: 'unread', label: 'To Read' },
                  { key: 'reading', label: 'Reading' },
                  { key: 'completed', label: 'Completed' },
                  { key: 'paused', label: 'Paused' },
                  { key: 'gave_up', label: 'Gave Up' },
                ] as { key: ReadingStatus; label: string }[]
              ).map((st) => {
                const active = book.reading_status === st.key;
                return (
                  <TouchableOpacity
                    key={st.key}
                    onPress={() => handleStatusChange(st.key)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 8,
                      borderWidth: 1,
                      backgroundColor: active ? theme.primary : theme.cardAlt,
                      borderColor: active ? theme.primary : theme.border,
                    }}
                  >
                    <Text style={{ color: active ? '#FFF' : theme.text, fontWeight: '600', fontSize: 12 }}>
                      {st.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 }}>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginRight: 4 }}>Rating:</Text>
              <StarRatingInput
                value={book.rating ?? 0}
                size={34}
                onChange={async (val) => {
                  setBook((prev) => (prev ? { ...prev, rating: val } : prev));
                  await updateBookProgressAndRating(
                    book.book_id,
                    book.current_page ?? 0,
                    book.total_pages ?? 0,
                    val,
                    book.review ?? null
                  );
                }}
              />
            </View>
          </View>

          {/* Soft Copy & Reader */}
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Soft Copy & Reader</Text>

            {book.digital_file_uri ? (
              <View>
                <View style={[styles.fileBox, { backgroundColor: theme.cardAlt }]}>
                  <Ionicons name="document-text-outline" size={22} color={theme.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.fileName, { color: theme.text }]} numberOfLines={1}>
                      {book.digital_file_name}
                    </Text>
                    <Text style={[styles.fileMeta, { color: theme.textMuted }]}>
                      {book.digital_file_type?.toUpperCase()} • {formatBytes(book.digital_file_size)}
                    </Text>
                  </View>
                </View>

                <View style={styles.rowGap}>
                  <TouchableOpacity
                    onPress={() => navigation.navigate('BookReader', { bookId: book.book_id })}
                    style={[styles.primaryBtn, { backgroundColor: theme.primary, flex: 1 }]}
                  >
                    <Ionicons name="book-outline" size={18} color="#FFF" />
                    <Text style={styles.btnText}>
                      Read {book.digital_file_type?.toUpperCase()}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleDeleteSoftCopy}
                    disabled={busy}
                    style={[styles.outlineBtn, { borderColor: theme.danger }]}
                  >
                    <Ionicons name="trash-outline" size={18} color={theme.danger} />
                    <Text style={{ color: theme.danger, fontWeight: '600', fontSize: 13 }}>
                      Delete File
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View>
                {book.digital_file_name ? (
                  <Text style={[styles.fileMeta, { color: theme.warning, marginBottom: 8 }]}>
                    Web filename recorded: {book.digital_file_name} (attach file on this phone to read offline)
                  </Text>
                ) : (
                  <Text style={[styles.fileMeta, { color: theme.textMuted, marginBottom: 8 }]}>
                    No PDF or EPUB attached yet.
                  </Text>
                )}
                <TouchableOpacity
                  onPress={handleAttach}
                  disabled={busy}
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                >
                  <Ionicons name="cloud-upload-outline" size={18} color="#FFF" />
                  <Text style={styles.btnText}>Attach PDF / EPUB</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Quotes & Notes */}
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>
                Quotes & Notes ({bookNotes.length})
              </Text>
              <TouchableOpacity onPress={() => setNoteModal(true)}>
                <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 13 }}>+ Add</Text>
              </TouchableOpacity>
            </View>
            {bookNotes.length === 0 ? (
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>No quotes or notes saved yet.</Text>
            ) : (
              bookNotes.map((n) => (
                <View key={n.note_id} style={{ paddingVertical: 8, borderTopWidth: 0.5, borderColor: theme.border, flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.primary, fontSize: 10, fontWeight: '700' }}>
                      {n.note_type.toUpperCase()} {n.page_number ? `• p. ${n.page_number}` : ''}
                    </Text>
                    <Text style={{ color: theme.text, fontSize: 13, marginTop: 2 }}>{n.content}</Text>
                  </View>
                  <TouchableOpacity onPress={() => deleteBookNote(n.note_id).then(loadBook)}>
                    <Ionicons name="trash-outline" size={16} color={theme.danger} />
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        </View>
      </ScrollView>

      {/* Borrow Modal */}
      <Modal visible={borrowModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Lend "{book.book_name}"</Text>
            <TextInput
              value={borrower}
              onChangeText={setBorrower}
              placeholder="Borrower name"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <TextInput
              value={borrowComment}
              onChangeText={setBorrowComment}
              placeholder="Note / return date (optional)"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 10 }]}
            />
            <View style={[styles.rowGap, { justifyContent: 'flex-end', marginTop: 16 }]}>
              <TouchableOpacity onPress={() => setBorrowModal(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleBorrowSave}
                style={[styles.primaryBtn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={styles.btnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Page Progress & Review Modal */}
      <Modal visible={progressModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Update Reading Progress</Text>
            <TextInput
              value={curPageInput}
              onChangeText={setCurPageInput}
              keyboardType="numeric"
              placeholder="Current page"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <TextInput
              value={totPageInput}
              onChangeText={setTotPageInput}
              keyboardType="numeric"
              placeholder="Total pages"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 10 }]}
            />
            <TextInput
              value={reviewInput}
              onChangeText={setReviewInput}
              multiline
              placeholder="Short review (optional)"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 10, minHeight: 70 }]}
            />
            <View style={[styles.rowGap, { justifyContent: 'flex-end', marginTop: 16 }]}>
              <TouchableOpacity onPress={() => setProgressModal(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  await updateBookProgressAndRating(
                    book.book_id,
                    parseInt(curPageInput, 10) || 0,
                    parseInt(totPageInput, 10) || 0,
                    book.rating ?? 0,
                    reviewInput.trim() || null
                  );
                  setProgressModal(false);
                  loadBook();
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={styles.btnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Quote / Note Modal */}
      <Modal visible={noteModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Add Quote or Note</Text>
            <View style={[styles.rowGap, { marginBottom: 10 }]}>
              {(['quote', 'note'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  onPress={() => setNoteType(t)}
                  style={[
                    styles.statusChip,
                    { backgroundColor: noteType === t ? theme.primary : theme.cardAlt, borderColor: noteType === t ? theme.primary : theme.border },
                  ]}
                >
                  <Text style={{ color: noteType === t ? '#FFF' : theme.text, fontWeight: '600', fontSize: 12 }}>
                    {t === 'quote' ? 'Quote' : 'Note'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              value={notePage}
              onChangeText={setNotePage}
              keyboardType="numeric"
              placeholder="Page number (optional)"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
            />
            <TextInput
              value={noteText}
              onChangeText={setNoteText}
              multiline
              placeholder="Write quote or note..."
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, minHeight: 80 }]}
            />
            <View style={[styles.rowGap, { justifyContent: 'flex-end', marginTop: 16 }]}>
              <TouchableOpacity onPress={() => setNoteModal(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  if (!noteText.trim()) return;
                  await addBookNote({
                    book_id: book.book_id,
                    note_type: noteType,
                    content: noteText.trim(),
                    page_number: parseInt(notePage, 10) || null,
                  });
                  setNoteText('');
                  setNotePage('');
                  setNoteModal(false);
                  loadBook();
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={styles.btnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      {/* Mandatory Publisher & Pages Modal for Reading Log */}
      <Modal visible={pendingLogStatus !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 6 }]}>
              Publisher & Pages Required
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 12 }}>
              Please enter the publisher and total page count before logging this book.
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 4 }}>Publisher *</Text>
            <TextInput
              value={metaPublisher}
              onChangeText={setMetaPublisher}
              placeholder="Enter publisher name"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { color: theme.text, borderColor: !metaPublisher.trim() ? theme.warning : theme.border, marginBottom: 10 },
              ]}
            />
            <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 4 }}>Total Pages *</Text>
            <TextInput
              value={metaTotalPages}
              onChangeText={setMetaTotalPages}
              keyboardType="numeric"
              placeholder="e.g. 240"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  color: theme.text,
                  borderColor: (parseInt(metaTotalPages, 10) || 0) <= 0 ? theme.warning : theme.border,
                  marginBottom: 14,
                },
              ]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity onPress={() => setPendingLogStatus(null)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  const pub = metaPublisher.trim();
                  const tot = parseInt(metaTotalPages, 10) || 0;
                  if (!pub) {
                    Alert.alert('Publisher Required', 'Please enter the publisher name.');
                    return;
                  }
                  if (tot <= 0) {
                    Alert.alert('Page Number Required', 'Please enter the total page count.');
                    return;
                  }
                  const targetStatus = pendingLogStatus!;
                  setPendingLogStatus(null);
                  await updateBookPublisherAndPages(book.book_id, pub, tot);
                  await commitStatusChange(targetStatus, tot);
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={styles.btnText}>Save & Log</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <FireworksOverlay visible={showFireworks} onFinish={() => setShowFireworks(false)} />
    </View>
  );
}

function InfoTile({ icon, label, value, theme }: { icon: any; label: string; value: string; theme: any }) {
  return (
    <View style={[styles.infoTile, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name={icon} size={13} color={theme.textMuted} />
        <Text style={{ color: theme.textMuted, fontSize: 11 }}>{label}</Text>
      </View>
      <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700', marginTop: 4 }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function decodeEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function HtmlDescription({
  html,
  theme,
  numberOfLines,
}: {
  html: string;
  theme: any;
  numberOfLines?: number;
}) {
  const normalized = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<(p|div|h[1-6]|ul|ol|table|tbody|thead)[^>]*>/gi, '');

  const tokens = normalized.split(/(<\/?(?:b|strong|i|em)>)/gi);
  let bold = false;
  let italic = false;

  return (
    <Text style={[styles.desc, { color: theme.textMuted }]} numberOfLines={numberOfLines}>
      {tokens.map((tok, idx) => {
        const lower = tok.toLowerCase();
        if (lower === '<b>' || lower === '<strong>') {
          bold = true;
          return null;
        }
        if (lower === '</b>' || lower === '</strong>') {
          bold = false;
          return null;
        }
        if (lower === '<i>' || lower === '<em>') {
          italic = true;
          return null;
        }
        if (lower === '</i>' || lower === '</em>') {
          italic = false;
          return null;
        }
        const clean = decodeEntities(tok.replace(/<[^>]+>/g, ''));
        if (!clean) return null;
        return (
          <Text
            key={idx}
            style={{
              fontWeight: bold ? '700' : '400',
              fontStyle: italic ? 'italic' : 'normal',
              color: bold ? theme.text : theme.textMuted,
            }}
          >
            {clean}
          </Text>
        );
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heroOuter: { position: 'relative', marginBottom: 24 },
  heroBg: {
    paddingHorizontal: 16,
    paddingBottom: 38,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  heroIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  heroEngTitle: { color: 'rgba(255,255,255,0.78)', fontSize: 13, marginTop: 2 },
  heroBodyRow: { flexDirection: 'row', gap: 14, marginTop: 12, minHeight: 92 },
  heroAuthor: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  heroMeta: { color: 'rgba(255,255,255,0.82)', fontSize: 12, marginTop: 4 },
  coverFloat: {
    position: 'absolute',
    left: 16,
    bottom: -14,
    width: 104,
    height: 148,
    borderRadius: 10,
    borderWidth: 2,
    overflow: 'hidden',
    elevation: 6,
  },
  quickPill: {
    position: 'absolute',
    right: 16,
    bottom: -18,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 6,
    elevation: 5,
  },
  quickPillBtn: { paddingHorizontal: 14, paddingVertical: 4 },
  quickDivider: { width: 1, height: 22 },
  tilesRow: { paddingHorizontal: 16, paddingVertical: 8, gap: 10, marginBottom: 8 },
  infoTile: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 105,
  },
  descHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  descTitle: { fontSize: 12, fontWeight: '700' },
  descLine: { flex: 1, height: 1 },
  metaList: { gap: 8, marginBottom: 14 },
  metaListRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bookmarkCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 18,
    marginBottom: 12,
    position: 'relative',
    overflow: 'hidden',
  },
  bookmarkStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 5,
    backgroundColor: '#FDE68A',
  },
  bookmarkRibbon: { position: 'absolute', top: -2, left: 16 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  fileBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    marginBottom: 10,
  },
  fileName: { fontSize: 13, fontWeight: '600' },
  fileMeta: { fontSize: 12, marginTop: 2 },
  rowGap: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  btnText: { color: '#FFF', fontWeight: '700', fontSize: 13 },
  statusChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  desc: { fontSize: 13, lineHeight: 19 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderRadius: 14, padding: 18 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
});
