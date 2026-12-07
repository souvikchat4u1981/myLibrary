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
import { getBookCoverUri } from '../utils/mediaPaths';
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
  getBookNotes,
  updateBookProgressAndRating,
} from '../services/readingLogService';
import type { Book, BookNote, ReadingStatus } from '../types/library';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  const [reviewInput, setReviewInput] = useState('');

  const [noteModal, setNoteModal] = useState(false);
  const [noteType, setNoteType] = useState<'quote' | 'note'>('quote');
  const [noteText, setNoteText] = useState('');
  const [notePage, setNotePage] = useState('');
  const [showFireworks, setShowFireworks] = useState(false);

  const loadBook = useCallback(async () => {
    const [data, notes] = await Promise.all([getBookById(bookId), getBookNotes(bookId)]);
    setBook(data);
    setBookNotes(notes);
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

  const handleStatusChange = async (status: ReadingStatus) => {
    if (status === book.reading_status) return;
    setBook((prev) => (prev ? { ...prev, reading_status: status } : prev));
    await updateReadingProgress(book.book_id, book.reading_progress ?? '', status);
    if (status !== 'unread') {
      const labelMap: Record<Exclude<ReadingStatus, 'unread'>, string> = {
        reading: 'Reading',
        completed: 'Completed',
        paused: 'Paused',
        gave_up: 'Gave Up',
      };
      await addReadingLog({ book_id: book.book_id, status: labelMap[status] });
    }
    if (status === 'completed') setShowFireworks(true);
    loadBook();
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

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
    <ScrollView
      style={[styles.container, { backgroundColor: theme.bg }]}
      contentContainerStyle={{ padding: 16, paddingBottom: 28 + insets.bottom }}
    >
      {/* Header Card */}
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        {coverUri && !imgFailed ? (
          <Image
            source={{ uri: coverUri }}
            onError={() => setImgFailed(true)}
            resizeMode="contain"
            style={{ width: '100%', height: 210, borderRadius: 10, marginBottom: 12 }}
          />
        ) : null}
        <Text style={[styles.title, { color: theme.text }]}>{book.book_name}</Text>
        {book.book_name_in_english ? (
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>{book.book_name_in_english}</Text>
        ) : null}
        <Text style={[styles.author, { color: theme.primary }]}>
          {book.author || 'Unknown Author'}
        </Text>

        {book.is_wishlist ? (
          <TouchableOpacity
            onPress={async () => {
              await moveWishlistToLibrary(book.book_id);
              loadBook();
            }}
            style={[styles.primaryBtn, { backgroundColor: theme.success, marginTop: 12 }]}
          >
            <Ionicons name="checkmark-circle-outline" size={18} color="#FFF" />
            <Text style={styles.btnText}>Purchased — Move to Library</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Soft Copy & Reader Section */}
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

      {/* Reading Status */}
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

        {/* Page Progress Bar & Star Rating */}
        <View style={{ marginTop: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              Progress: {book.current_page ?? 0} / {book.total_pages ?? 0} pages
              {book.total_pages && book.total_pages > 0
                ? ` (${Math.min(100, Math.round(((book.current_page ?? 0) / book.total_pages) * 100))}%)`
                : ''}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setCurPageInput(String(book.current_page ?? 0));
                setTotPageInput(String(book.total_pages ?? 0));
                setReviewInput(book.review ?? '');
                setProgressModal(true);
              }}
            >
              <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '700' }}>Update Pages</Text>
            </TouchableOpacity>
          </View>
          <View style={{ height: 7, borderRadius: 4, backgroundColor: theme.cardAlt, overflow: 'hidden' }}>
            <View
              style={{
                height: 7,
                backgroundColor: theme.primary,
                width: `${
                  book.total_pages && book.total_pages > 0
                    ? Math.min(100, Math.round(((book.current_page ?? 0) / book.total_pages) * 100))
                    : 0
                }%`,
              }}
            />
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 }}>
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

      {/* Book Info */}
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Details</Text>
        <InfoRow label="Parent Shelf" value={book.parent_shelf_name} theme={theme} />
        <InfoRow label="Shelf" value={book.shelf_name || 'Unassigned'} theme={theme} />
        <InfoRow label="Genre" value={book.genere} theme={theme} />
        <InfoRow label="Language" value={book.language} theme={theme} />
        <InfoRow label="Publication" value={book.publication} theme={theme} />
        <InfoRow label="Year" value={book.publishing_year} theme={theme} />
        <InfoRow label="ISBN" value={book.isbn} theme={theme} />
        <InfoRow label="Format" value={book.format} theme={theme} />
        <InfoRow label="Translator" value={book.translator} theme={theme} />
        <InfoRow
          label="Series"
          value={
            book.series_name
              ? `${book.series_name}${book.series_volume ? ` #${book.series_volume}` : ''}${book.series_total ? ` of ${book.series_total}` : ''}`
              : null
          }
          theme={theme}
        />
        <InfoRow label="Tags" value={book.tags} theme={theme} />
        <InfoRow label="Ownership" value={book.ownership_status ? book.ownership_status.toUpperCase() : null} theme={theme} />
        <InfoRow label="Store" value={book.store_location} theme={theme} />
        <InfoRow label="Price" value={book.price ? `₹${book.price}` : null} theme={theme} />
        <InfoRow label="Copies" value={String(book.copy ?? 1)} theme={theme} />
        {book.description ? <HtmlDescription html={book.description} theme={theme} /> : null}
      </View>

      {/* Actions */}
      <View style={styles.rowGap}>
        <TouchableOpacity
          onPress={() => setBorrowModal(true)}
          style={[styles.outlineBtn, { borderColor: theme.primary, flex: 1 }]}
        >
          <Ionicons name="people-outline" size={18} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '600' }}>Lend Book</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => navigation.navigate('BookForm', { bookId: book.book_id })}
          style={[styles.outlineBtn, { borderColor: theme.primary, flex: 1 }]}
        >
          <Ionicons name="create-outline" size={18} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '600' }}>Edit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleDeleteBook}
          style={[styles.outlineBtn, { borderColor: theme.danger }]}
        >
          <Ionicons name="trash-outline" size={18} color={theme.danger} />
        </TouchableOpacity>
      </View>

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
    </ScrollView>
    <FireworksOverlay visible={showFireworks} onFinish={() => setShowFireworks(false)} />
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

function HtmlDescription({ html, theme }: { html: string; theme: any }) {
  const normalized = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<(p|div|h[1-6]|ul|ol|table|tbody|thead)[^>]*>/gi, '');

  const tokens = normalized.split(/(<\/?(?:b|strong|i|em)>)/gi);
  let bold = false;
  let italic = false;

  return (
    <Text style={[styles.desc, { color: theme.textMuted }]}>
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

function InfoRow({ label, value, theme }: { label: string; value?: string | null; theme: any }) {
  if (!value) return null;
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.infoVal, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 12 },
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 14, marginTop: 2 },
  author: { fontSize: 14, fontWeight: '600', marginTop: 6 },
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
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  infoLabel: { fontSize: 13 },
  infoVal: { fontSize: 13, fontWeight: '600', maxWidth: '65%', textAlign: 'right' },
  desc: { fontSize: 13, marginTop: 10, lineHeight: 19 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderRadius: 14, padding: 18 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
});
