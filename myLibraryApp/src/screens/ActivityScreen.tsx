import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FireworksOverlay } from '../components/FireworksOverlay';
import { GlassSurface, GlossyHeroBanner } from '../components/GlassSurface';
import { PIE_PALETTE, PieStatCard } from '../components/PieStatCard';
import { ScalePressable } from '../components/ScalePressable';
import { StarRatingDisplay, StarRatingInput } from '../components/StarRatingInput';
import { useTheme } from '../context/ThemeContext';
import { ELEVATION, RADIUS, TOUCH } from '../theme/tokens';
import { searchBooks } from '../services/bookService';
import { addBorrow, deleteBorrow, getBorrows, markBorrowReturned, updateBorrow } from '../services/borrowService';
import {
  addBookNote,
  addReadingLog,
  addToReadBook,
  CalendarCoverDisplay,
  deleteBookNote,
  deleteReadingLog,
  DetailedReadingStats,
  getActiveTimerState,
  getBookCompletedInfo,
  getBookNotes,
  getCalendarCoverDisplay,
  getDetailedReadingStats,
  getRandomBookNote,
  getReadingLogs,
  getReadingStats,
  getTimerSessions,
  getToReadList,
  ReadingStats,
  saveActiveTimerState,
  setDailyPagesGoal,
  setYearlyReadingGoal,
  StatBookDetail,
  StatSlice,
  updateBookPublisherAndPages,
  updateReadingLog,
} from '../services/readingLogService';
import { exportReportAsPdf } from '../services/reportService';
import type { Book, BookNote, BorrowRecord, ReadingLogEntry } from '../types/library';
import { QuoteCardTheme, scanTextFromBookPage, shareAestheticQuoteCard } from '../utils/quoteAndOcr';
import { getBookCoverUri } from '../utils/mediaPaths';
import { getLocalDateString } from '../utils/dateUtils';

type ActivityTab = 'calendar' | 'toread' | 'stats' | 'timer' | 'notes' | 'borrows';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function formatOrdinalRead(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th Read`;
  switch (n % 10) {
    case 1:
      return `${n}st Read`;
    case 2:
      return `${n}nd Read`;
    case 3:
      return `${n}rd Read`;
    default:
      return `${n}th Read`;
  }
}

function formatDuration(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function ActivityScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [tab, setTab] = useState<ActivityTab>('calendar');
  const [statsScope, setStatsScope] = useState<'month' | 'year'>('month');
  const [detailedStats, setDetailedStats] = useState<DetailedReadingStats | null>(null);
  const [statDetailModal, setStatDetailModal] = useState<{
    title: string;
    items: StatSlice[];
    unit?: 'pages' | 'books';
    history?: StatBookDetail[];
  } | null>(null);
  const [expandedStatKeys, setExpandedStatKeys] = useState<Record<string, boolean>>({});
  const [allStatsExpanded, setAllStatsExpanded] = useState(false);

  const openStatDetails = (payload: {
    title: string;
    items: StatSlice[];
    unit?: 'pages' | 'books';
    history?: StatBookDetail[];
  }) => {
    setExpandedStatKeys({});
    setAllStatsExpanded(false);
    setStatDetailModal(payload);
  };

  // Calendar & Logs state
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateString());
  const [logViewScope, setLogViewScope] = useState<'day' | 'month' | 'year'>('day');
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [logs, setLogs] = useState<ReadingLogEntry[]>([]);
  const [yearLogs, setYearLogs] = useState<ReadingLogEntry[]>([]);
  const [toReadList, setToReadList] = useState<ReadingLogEntry[]>([]);
  const [stats, setStats] = useState<ReadingStats | null>(null);
  const [randomNote, setRandomNote] = useState<BookNote | null>(null);
  const [notes, setNotes] = useState<BookNote[]>([]);
  const [borrows, setBorrows] = useState<BorrowRecord[]>([]);
  const [calendarCoverMode, setCalendarCoverMode] = useState<CalendarCoverDisplay>('both');

  // Timer state (wall-clock persisted so lock screen doesn't pause it)
  const [timerBook, setTimerBook] = useState<Book | null>(null);
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [startPage, setStartPage] = useState('');
  const [endPage, setEndPage] = useState('');
  const [timerSessions, setTimerSessions] = useState<ReadingLogEntry[]>([]);
  const [timerSessionScope, setTimerSessionScope] = useState<'today' | 'month' | 'year' | 'all'>('month');
  const [timerSessionQuery, setTimerSessionQuery] = useState('');
  const timerStartedAtRef = useRef<number | null>(null);
  const accumulatedSecRef = useRef<number>(0);

  // Shared modals
  const [bookPickerMode, setBookPickerMode] = useState<'log' | 'timer' | 'note' | 'borrow' | 'toread' | null>(null);
  const [bookQuery, setBookQuery] = useState('');
  const [bookResults, setBookResults] = useState<Book[]>([]);

  const [borrowModalOpen, setBorrowModalOpen] = useState(false);
  const [editingBorrowId, setEditingBorrowId] = useState<number | null>(null);
  const [borrowBook, setBorrowBook] = useState<Book | null>(null);
  const [borrowBookName, setBorrowBookName] = useState('');
  const [borrowBy, setBorrowBy] = useState('');
  const [borrowDate, setBorrowDate] = useState(() => getLocalDateString());
  const [returnDate, setReturnDate] = useState('');
  const [borrowReturned, setBorrowReturned] = useState(false);
  const [borrowComment, setBorrowComment] = useState('');

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingLogId, setEditingLogId] = useState<number | null>(null);
  const [logBook, setLogBook] = useState<Book | null>(null);
  const [logBookId, setLogBookId] = useState<number | null>(null);
  const [logBookName, setLogBookName] = useState('');
  const [logPublisher, setLogPublisher] = useState('');
  const [logTotalPages, setLogTotalPages] = useState('');
  const [logDate, setLogDate] = useState(() => getLocalDateString());
  const [logStatus, setLogStatus] = useState<'To Read' | 'Reading' | 'Completed' | 'On Hold' | 'Gave Up'>('Reading');
  const [pagesRead, setPagesRead] = useState('');
  const [logNotes, setLogNotes] = useState('');
  const [logRating, setLogRating] = useState(0);
  const [prevReadInfo, setPrevReadInfo] = useState<{ count: number; lastDate: string | null } | null>(null);

  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteBook, setNoteBook] = useState<Book | null>(null);
  const [noteType, setNoteType] = useState<'quote' | 'note'>('quote');
  const [noteContent, setNoteContent] = useState('');
  const [notePage, setNotePage] = useState('');

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalInput, setGoalInput] = useState('24');
  const [dailyGoalInput, setDailyGoalInput] = useState('30');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrLang, setOcrLang] = useState<'ben' | 'eng'>('ben');
  const [shareNoteItem, setShareNoteItem] = useState<BookNote | null>(null);
  const [showFireworks, setShowFireworks] = useState(false);

  const monthPrefix = `${monthCursor.getFullYear()}-${String(monthCursor.getMonth() + 1).padStart(2, '0')}`;
  const yearPrefix = String(monthCursor.getFullYear());

  const loadAll = useCallback(async () => {
    const prevDate = new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1);
    const prevMonthPrefix = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const prevYearPrefix = String(monthCursor.getFullYear() - 1);
    const daysInCurMonth = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0).getDate();
    const daysInCurYear = monthCursor.getFullYear() % 4 === 0 ? 366 : 365;

    const [mLogs, yLogs, trList, tSessions, st, rnd, allNotes, br, det, coverMode] = await Promise.all([
      getReadingLogs(monthPrefix),
      getReadingLogs(yearPrefix),
      getToReadList(),
      getTimerSessions(),
      getReadingStats(),
      getRandomBookNote(),
      getBookNotes(),
      getBorrows(false),
      getDetailedReadingStats(
        statsScope === 'month' ? monthPrefix : yearPrefix,
        statsScope === 'month' ? prevMonthPrefix : prevYearPrefix,
        statsScope === 'month' ? daysInCurMonth : daysInCurYear
      ),
      getCalendarCoverDisplay(),
    ]);
    setLogs(mLogs);
    setYearLogs(yLogs);
    setToReadList(trList);
    setTimerSessions(tSessions);
    setStats(st);
    setRandomNote(rnd);
    setNotes(allNotes);
    setBorrows(br);
    setDetailedStats(det);
    setCalendarCoverMode(coverMode);
  }, [monthPrefix, yearPrefix, monthCursor, statsScope]);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  // Restore active timer if app was locked or restarted while reading
  useEffect(() => {
    getActiveTimerState().then((saved) => {
      if (!saved) return;
      setTimerBook({
        book_id: saved.bookId,
        book_name: saved.bookName,
        total_pages: saved.totalPages,
      } as Book);
      setStartPage(saved.startPage);
      accumulatedSecRef.current = saved.accumulatedSec || 0;
      if (saved.running && saved.startedAtMs) {
        timerStartedAtRef.current = saved.startedAtMs;
        const total = saved.accumulatedSec + Math.max(0, Math.floor((Date.now() - saved.startedAtMs) / 1000));
        setElapsedSec(total);
        setTimerRunning(true);
      } else {
        timerStartedAtRef.current = null;
        setElapsedSec(saved.accumulatedSec || 0);
        setTimerRunning(false);
      }
    });
  }, []);

  const syncWallClockTimer = useCallback(() => {
    if (!timerRunning || !timerStartedAtRef.current) return;
    const total =
      accumulatedSecRef.current +
      Math.max(0, Math.floor((Date.now() - timerStartedAtRef.current) / 1000));
    setElapsedSec(total);
  }, [timerRunning]);

  useEffect(() => {
    if (!timerRunning) return;
    syncWallClockTimer();
    const id = setInterval(syncWallClockTimer, 500);
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') syncWallClockTimer();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [timerRunning, syncWallClockTimer]);

  const persistTimer = (
    running: boolean,
    accumSec: number,
    startedAtMs: number | null,
    bookOverride?: Book | null,
    spOverride?: string
  ) => {
    const b = bookOverride !== undefined ? bookOverride : timerBook;
    if (!b) return;
    saveActiveTimerState({
      bookId: b.book_id,
      bookName: b.book_name,
      totalPages: b.total_pages ?? 0,
      startedAtMs,
      accumulatedSec: accumSec,
      startPage: spOverride ?? startPage,
      running,
    });
  };

  const handleToggleTimer = () => {
    if (timerRunning) {
      const nowElapsed = timerStartedAtRef.current
        ? accumulatedSecRef.current + Math.max(0, Math.floor((Date.now() - timerStartedAtRef.current) / 1000))
        : elapsedSec;
      accumulatedSecRef.current = nowElapsed;
      timerStartedAtRef.current = null;
      setElapsedSec(nowElapsed);
      setTimerRunning(false);
      persistTimer(false, nowElapsed, null);
    } else {
      const now = Date.now();
      timerStartedAtRef.current = now;
      setTimerRunning(true);
      persistTimer(true, accumulatedSecRef.current, now);
    }
  };

  const handleResetTimer = () => {
    setTimerRunning(false);
    timerStartedAtRef.current = null;
    accumulatedSecRef.current = 0;
    setElapsedSec(0);
    saveActiveTimerState(null);
  };

  const openBookPicker = async (mode: 'log' | 'timer' | 'note' | 'borrow' | 'toread') => {
    setBookPickerMode(mode);
    setBookQuery('');
    const res = await searchBooks({}, 25, 0);
    setBookResults(res.items);
  };

  const handleBookPickSearch = async (text: string) => {
    setBookQuery(text);
    const res = await searchBooks({ query: text }, 25, 0);
    setBookResults(res.items);
  };

  const handleBookSelected = async (book: Book) => {
    const mode = bookPickerMode;
    setBookPickerMode(null);
    if (mode === 'timer') {
      setTimerBook(book);
      setStartPage(book.current_page ? String(book.current_page) : '0');
    } else if (mode === 'log') {
      const info = await getBookCompletedInfo(book.book_id);
      setPrevReadInfo(info.count > 0 ? info : null);
      setEditingLogId(null);
      setLogBook(book);
      setLogBookId(book.book_id);
      setLogBookName(book.book_name);
      setLogPublisher(book.publication?.trim() ?? '');
      setLogTotalPages(book.total_pages && book.total_pages > 0 ? String(book.total_pages) : '');
      setLogDate(selectedDate);
      setLogStatus('Reading');
      setPagesRead('');
      setLogNotes('');
      setLogRating(book.rating ?? 0);
      setLogModalOpen(true);
    } else if (mode === 'toread') {
      await addToReadBook(book.book_id);
      loadAll();
    } else if (mode === 'note') {
      setNoteBook(book);
      setNoteModalOpen(true);
    } else if (mode === 'borrow') {
      setEditingBorrowId(null);
      setBorrowBook(book);
      setBorrowBookName(book.book_name);
      setBorrowBy('');
      setBorrowDate(getLocalDateString());
      setReturnDate('');
      setBorrowReturned(false);
      setBorrowComment('');
      setBorrowModalOpen(true);
    }
  };

  const openEditBorrow = (item: BorrowRecord) => {
    setEditingBorrowId(item.borrow_id);
    setBorrowBook(null);
    setBorrowBookName(item.book_name || `Book #${item.book_id}`);
    setBorrowBy(item.borrow_by);
    setBorrowDate(item.borrow_date?.slice(0, 10) || '');
    setReturnDate(item.return_date?.slice(0, 10) || '');
    setBorrowReturned(Boolean(item.is_return));
    setBorrowComment(item.comment ?? '');
    setBorrowModalOpen(true);
  };

  const handleSaveBorrow = async () => {
    if (!borrowBy.trim()) {
      Alert.alert('Required', 'Borrower name is required.');
      return;
    }
    if (editingBorrowId) {
      await updateBorrow(editingBorrowId, {
        borrow_by: borrowBy.trim(),
        borrow_date: borrowDate.trim() || null,
        return_date: returnDate.trim() || null,
        is_return: borrowReturned ? 1 : 0,
        comment: borrowComment.trim() || null,
      });
    } else if (borrowBook) {
      await addBorrow({
        book_id: borrowBook.book_id,
        borrow_by: borrowBy.trim(),
        borrow_date: borrowDate.trim() || undefined,
        return_date: returnDate.trim() || undefined,
        comment: borrowComment.trim() || undefined,
      });
    }
    setBorrowModalOpen(false);
    setEditingBorrowId(null);
    loadAll();
  };

  const openEditLog = (entry: ReadingLogEntry) => {
    setPrevReadInfo(null);
    setEditingLogId(entry.reading_id);
    setLogBook(null);
    setLogBookId(entry.book_id);
    setLogBookName(entry.book_name || `Book #${entry.book_id}`);
    setLogPublisher(entry.publication?.trim() ?? '');
    setLogTotalPages(entry.total_pages && entry.total_pages > 0 ? String(entry.total_pages) : '');
    setLogDate((entry.reading_date || new Date().toISOString()).slice(0, 10));
    const st = entry.status?.toLowerCase() ?? '';
    setLogStatus(
      st.includes('complet')
        ? 'Completed'
        : st.includes('gave')
          ? 'Gave Up'
          : st.includes('hold') || st.includes('paus')
            ? 'On Hold'
            : st === 'unread' || st.includes('to read')
              ? 'To Read'
              : 'Reading'
    );
    setPagesRead(entry.pages_read ? String(entry.pages_read) : '');
    setLogNotes(entry.notes ?? '');
    setLogRating(entry.rating ?? 0);
    setLogModalOpen(true);
  };

  const handleSaveLog = async () => {
    const cleanDate = logDate.trim() || selectedDate;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      Alert.alert('Invalid Date', 'Use YYYY-MM-DD format (e.g. 2026-12-06).');
      return;
    }
    const cleanPublisher = logPublisher.trim();
    if (!cleanPublisher) {
      Alert.alert('Publisher Required', 'Please enter the publisher name for this book.');
      return;
    }
    const totalPg = parseInt(logTotalPages, 10) || 0;
    if (totalPg <= 0) {
      Alert.alert('Page Number Required', 'Please enter the total page count of this book.');
      return;
    }
    if (logBookId) {
      await updateBookPublisherAndPages(logBookId, cleanPublisher, totalPg);
    }
    const parsedPagesRead = parseInt(pagesRead, 10) || 0;
    const effectivePagesRead =
      parsedPagesRead > 0 ? parsedPagesRead : logStatus === 'Completed' ? totalPg : 0;

    if (editingLogId) {
      await updateReadingLog(editingLogId, {
        reading_date: cleanDate,
        status: logStatus,
        pages_read: effectivePagesRead,
        notes: logNotes.trim() || null,
        rating: logRating,
      });
    } else if (logBook) {
      await addReadingLog({
        book_id: logBook.book_id,
        reading_date: cleanDate,
        status: logStatus,
        pages_read: effectivePagesRead,
        notes: logNotes.trim() || undefined,
        rating: logRating,
      });
    }
    setLogModalOpen(false);
    setEditingLogId(null);
    setPagesRead('');
    setLogNotes('');
    if (logStatus === 'Completed') {
      setShowFireworks(true);
    }
    loadAll();
  };

  const handleFinishTimer = async () => {
    if (!timerBook) {
      Alert.alert('Select Book', 'Choose a book before saving the timer session.');
      return;
    }
    const finalElapsed =
      timerRunning && timerStartedAtRef.current
        ? accumulatedSecRef.current + Math.max(0, Math.floor((Date.now() - timerStartedAtRef.current) / 1000))
        : elapsedSec;
    setTimerRunning(false);
    timerStartedAtRef.current = null;
    accumulatedSecRef.current = 0;
    await saveActiveTimerState(null);

    const sp = parseInt(startPage, 10) || 0;
    const ep = parseInt(endPage, 10) || sp;
    const pages = Math.max(0, ep - sp);
    const finished = Boolean(timerBook.total_pages && ep >= timerBook.total_pages);

    await addReadingLog({
      book_id: timerBook.book_id,
      status: finished ? 'Completed' : 'Reading',
      pages_read: pages,
      duration_seconds: Math.max(1, finalElapsed),
      start_page: sp,
      end_page: ep,
    });

    const mins = Math.max(1, Math.round(finalElapsed / 60));
    const speed = finalElapsed > 60 && pages > 0 ? Math.round((pages / finalElapsed) * 3600) : 0;
    Alert.alert(
      'Session Saved',
      `${pages} pages in ${mins} min${speed > 0 ? ` (${speed} pages/hr)` : ''}.`
    );
    setElapsedSec(0);
    setEndPage('');
    if (finished) setShowFireworks(true);
    loadAll();
  };

  const handleSaveNote = async () => {
    if (!noteBook || !noteContent.trim()) return;
    await addBookNote({
      book_id: noteBook.book_id,
      note_type: noteType,
      content: noteContent.trim(),
      page_number: parseInt(notePage, 10) || null,
    });
    setNoteModalOpen(false);
    setNoteContent('');
    setNotePage('');
    loadAll();
  };

  // Build calendar grid for monthCursor
  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstDayOfWeek).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const logsByDate: Record<string, ReadingLogEntry[]> = {};
  for (const l of logs) {
    const d = l.reading_date?.slice(0, 10);
    if (!d) continue;
    if (!logsByDate[d]) logsByDate[d] = [];
    logsByDate[d].push(l);
  }
  const dayLogs = logsByDate[selectedDate] ?? [];
  const rawDisplayedLogs =
    logViewScope === 'year' ? yearLogs : logViewScope === 'month' ? logs : dayLogs;
  const logSearchLower = logSearchQuery.trim().toLowerCase();
  const displayedLogs = logSearchLower
    ? rawDisplayedLogs.filter(
        (l) =>
          (l.book_name ?? '').toLowerCase().includes(logSearchLower) ||
          (l.author ?? '').toLowerCase().includes(logSearchLower) ||
          (l.status ?? '').toLowerCase().includes(logSearchLower) ||
          (l.notes ?? '').toLowerCase().includes(logSearchLower) ||
          (l.reading_date ?? '').includes(logSearchLower)
      )
    : rawDisplayedLogs;

  const handleExportLogsPdf = async (scope: 'month' | 'year') => {
    const label = scope === 'month' ? monthPrefix : String(year);
    const data = scope === 'month' ? logs : await getReadingLogs(String(year));
    if (data.length === 0) {
      Alert.alert('No Data', `No reading logs found for ${label}.`);
      return;
    }
    await exportReportAsPdf(
      `Reading Log (${label})`,
      ['Date', 'Book', 'Author', 'Status', 'Pages', 'Time (min)', 'Rating', 'Notes'],
      data.map((l) => [
        l.reading_date?.slice(0, 10) ?? '',
        l.book_name ?? `Book #${l.book_id}`,
        l.author ?? '',
        l.status ?? '',
        l.pages_read ?? 0,
        l.duration_seconds ? Math.max(1, Math.round(l.duration_seconds / 60)) : 0,
        l.rating ? `${l.rating}/5` : '',
        l.notes ?? '',
      ])
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: theme.bg }]}
    >
      {/* Curved Header Banner */}
      <GlossyHeroBanner
        style={[
          styles.heroBanner,
          { paddingTop: 14 + insets.top, height: 130 + insets.top },
        ]}
      >
        <Text style={styles.heroTitle}>Reading & Activity</Text>
        <Text style={styles.heroSub}>
          {stats
            ? `${stats.streakDays}d streak • ${stats.completedThisYear}/${stats.yearlyGoal} books this year`
            : 'Track your daily reading, quotes & borrows'}
        </Text>
      </GlossyHeroBanner>

      {/* Floating Top Tabs */}
      <GlassSurface
        borderRadius={14}
        style={[
          styles.tabs,
          {
            marginHorizontal: 14,
            marginTop: -44,
            elevation: 4,
            zIndex: 2,
          },
        ]}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
          {[
            { key: 'calendar', label: 'Calendar' },
            { key: 'toread', label: `To Read (${toReadList.length})` },
            { key: 'stats', label: 'Stats' },
            { key: 'timer', label: 'Timer' },
            { key: 'notes', label: 'Quotes' },
            { key: 'borrows', label: 'Borrows' },
          ].map((t) => (
            <ScalePressable
              key={t.key}
              haptic="light"
              onPress={() => setTab(t.key as ActivityTab)}
              style={[
                styles.tab,
                { paddingHorizontal: 12 },
                tab === t.key && { borderBottomColor: theme.primary, borderBottomWidth: 2 },
              ]}
            >
              <Text style={{ color: tab === t.key ? theme.primary : theme.textMuted, fontWeight: '700', fontSize: 13 }}>
                {t.label}
              </Text>
            </ScalePressable>
          ))}
        </ScrollView>
      </GlassSurface>

      {tab === 'calendar' ? (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 90 + insets.bottom }}>
          {/* Reading Stats & Goal Banner */}
          {stats ? (
            <View style={[styles.statsCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={styles.statsRow}>
                <StatPill icon="flame-outline" value={`${stats.streakDays}d`} label="Streak" color={theme.warning} theme={theme} />
                <StatPill icon="time-outline" value={`${Math.floor(stats.totalMinutes / 60)}h ${stats.totalMinutes % 60}m`} label="Read Time" color={theme.primary} theme={theme} />
                <StatPill icon="document-text-outline" value={String(stats.totalPages)} label="Pages" color={theme.success} theme={theme} />
                <TouchableOpacity
                  onPress={() => {
                    setGoalInput(String(stats.yearlyGoal));
                    setDailyGoalInput(String(stats.dailyPagesGoal));
                    setGoalModalOpen(true);
                  }}
                  style={{ alignItems: 'center', flex: 1 }}
                >
                  <Ionicons name="trophy-outline" size={18} color={theme.primary} />
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, marginTop: 2 }}>
                    {stats.completedThisYear}/{stats.yearlyGoal}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 10 }}>Year Goal</Text>
                </TouchableOpacity>
              </View>
              <View style={{ marginTop: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    Today: {stats.todayPages} / {stats.dailyPagesGoal} pages
                  </Text>
                  <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '700' }}>
                    {Math.min(100, Math.round((stats.todayPages / Math.max(1, stats.dailyPagesGoal)) * 100))}%
                  </Text>
                </View>
                <View style={{ height: 5, borderRadius: 3, backgroundColor: theme.cardAlt, overflow: 'hidden' }}>
                  <View
                    style={{
                      height: 5,
                      backgroundColor: theme.success,
                      width: `${Math.min(100, Math.round((stats.todayPages / Math.max(1, stats.dailyPagesGoal)) * 100))}%`,
                    }}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {/* Random Quote / Note Reflection */}
          {randomNote ? (
            <View style={[styles.quoteCard, { backgroundColor: theme.primaryLight, borderColor: theme.primary }]}>
              <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '700', marginBottom: 4 }}>
                {randomNote.note_type === 'quote' ? 'QUOTE MEMORY' : 'NOTE MEMORY'} • {randomNote.book_name}
              </Text>
              <Text style={{ color: theme.text, fontSize: 13, fontStyle: 'italic' }}>
                "{randomNote.content}"
              </Text>
            </View>
          ) : null}

          {/* Month Header */}
          <View style={[styles.calCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.monthHeader}>
              <TouchableOpacity
                onPress={() => setMonthCursor(new Date(year, month - 1, 1))}
                hitSlop={TOUCH.hitSlop}
                style={{ padding: 6 }}
              >
                <Ionicons name="chevron-back" size={20} color={theme.text} />
              </TouchableOpacity>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15 }}>
                {monthCursor.toLocaleString('default', { month: 'long', year: 'numeric' })}
              </Text>
              <TouchableOpacity
                onPress={() => setMonthCursor(new Date(year, month + 1, 1))}
                hitSlop={TOUCH.hitSlop}
                style={{ padding: 6 }}
              >
                <Ionicons name="chevron-forward" size={20} color={theme.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAYS.map((w, i) => (
                <Text key={i} style={[styles.weekCell, { color: theme.textMuted }]}>
                  {w}
                </Text>
              ))}
            </View>

            <View style={styles.calGrid}>
              {cells.map((day, idx) => {
                if (!day) return <View key={`empty-${idx}`} style={styles.dayCell} />;
                const dateStr = `${monthPrefix}-${String(day).padStart(2, '0')}`;
                const entries = logsByDate[dateStr] ?? [];
                const thumbEntries = entries.filter((e) => {
                  if (calendarCoverMode === 'both') return true;
                  const st = (e.status ?? '').toLowerCase();
                  const isComplete = st.includes('complet') || st.includes('finish');
                  if (calendarCoverMode === 'complete') return isComplete;
                  return !isComplete && (st.includes('read') || st.includes('start') || !st);
                });
                const uniqueEntries = thumbEntries.filter(
                  (e, i, arr) => arr.findIndex((x) => x.book_id === e.book_id) === i
                );
                const isSelected = dateStr === selectedDate;
                const stackItems = uniqueEntries.slice(0, 3);

                return (
                  <TouchableOpacity
                    key={dateStr}
                    onPress={() => {
                      setSelectedDate(dateStr);
                      setLogViewScope('day');
                    }}
                    style={[
                      styles.dayCell,
                      isSelected && { borderColor: theme.primary, borderWidth: 1.5, borderRadius: 8 },
                    ]}
                  >
                    <Text style={{ color: isSelected ? theme.primary : theme.text, fontSize: 11, fontWeight: '600' }}>
                      {day}
                    </Text>
                    {uniqueEntries.length === 1 ? (
                      uniqueEntries[0].image && getBookCoverUri(uniqueEntries[0].image) ? (
                        <Image
                          key={`single-${uniqueEntries[0].book_id}`}
                          source={{ uri: getBookCoverUri(uniqueEntries[0].image)! }}
                          style={styles.calSingleThumb}
                        />
                      ) : (
                        <View style={[styles.calDot, { backgroundColor: theme.primary }]} />
                      )
                    ) : stackItems.length > 1 ? (
                      <View key={`${dateStr}-stack-${uniqueEntries.length}`} style={styles.calStackWrap}>
                        {stackItems.map((entry, sIdx) => {
                          const uri = entry.image ? getBookCoverUri(entry.image) : null;
                          const offsetLeft = sIdx * 8;
                          const offsetTop = sIdx * 4;
                          return uri ? (
                            <Image
                              key={entry.book_id}
                              source={{ uri }}
                              style={[
                                styles.calStackThumb,
                                {
                                  left: offsetLeft,
                                  top: offsetTop,
                                  zIndex: sIdx + 1,
                                  borderColor: theme.card,
                                },
                              ]}
                            />
                          ) : (
                            <View
                              key={entry.book_id}
                              style={[
                                styles.calStackThumb,
                                {
                                  left: offsetLeft,
                                  top: offsetTop,
                                  zIndex: sIdx + 1,
                                  borderColor: theme.card,
                                  backgroundColor: sIdx % 2 === 0 ? theme.primary : theme.warning,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                },
                              ]}
                            >
                              <Ionicons name="book" size={11} color="#FFF" />
                            </View>
                          );
                        })}
                        <View style={[styles.calCountBadge, { backgroundColor: theme.primary }]}>
                          <Text style={styles.calCountText}>{uniqueEntries.length}</Text>
                        </View>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Scope Toggle & Export Buttons */}
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
            <TouchableOpacity
              onPress={() => setLogViewScope('day')}
              style={[
                styles.statusChip,
                {
                  backgroundColor: logViewScope === 'day' ? theme.primary : theme.card,
                  borderColor: logViewScope === 'day' ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ color: logViewScope === 'day' ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                {selectedDate.slice(5)} ({dayLogs.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setLogViewScope('month')}
              style={[
                styles.statusChip,
                {
                  backgroundColor: logViewScope === 'month' ? theme.primary : theme.card,
                  borderColor: logViewScope === 'month' ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ color: logViewScope === 'month' ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                Month ({logs.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setLogViewScope('year')}
              style={[
                styles.statusChip,
                {
                  backgroundColor: logViewScope === 'year' ? theme.primary : theme.card,
                  borderColor: logViewScope === 'year' ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ color: logViewScope === 'year' ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                {year} ({yearLogs.length})
              </Text>
            </TouchableOpacity>
          </View>

          {logViewScope === 'year' ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingHorizontal: 4 }}>
              <TouchableOpacity
                onPress={() => setMonthCursor(new Date(year - 1, month, 1))}
                style={[styles.smallBtn, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>‹ {year - 1}</Text>
              </TouchableOpacity>
              <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 14 }}>Year: {year}</Text>
              <TouchableOpacity
                onPress={() => setMonthCursor(new Date(year + 1, month, 1))}
                style={[styles.smallBtn, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>{year + 1} ›</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            <TouchableOpacity
              onPress={() => handleExportLogsPdf('month')}
              style={[styles.smallBtn, { flex: 1, backgroundColor: theme.primaryLight, alignItems: 'center' }]}
            >
              <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '700' }}>Export Month PDF</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleExportLogsPdf('year')}
              style={[styles.smallBtn, { flex: 1, backgroundColor: theme.successLight, alignItems: 'center' }]}
            >
              <Text style={{ color: theme.success, fontSize: 12, fontWeight: '700' }}>Export {year} PDF</Text>
            </TouchableOpacity>
          </View>

          {/* Selected Date, Month, or Year Sessions */}
          <View style={styles.dayHeaderRow}>
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
              {logViewScope === 'year'
                ? `Logs in ${year} (${displayedLogs.length})`
                : logViewScope === 'month'
                  ? `Logs in ${monthPrefix} (${displayedLogs.length})`
                  : `Logs on ${selectedDate} (${displayedLogs.length})`}
            </Text>
            <TouchableOpacity
              onPress={() => openBookPicker('log')}
              style={[styles.smallBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '700' }}>+ Log</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.logSearchRow, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Ionicons name="search" size={16} color={theme.textMuted} />
            <TextInput
              value={logSearchQuery}
              onChangeText={setLogSearchQuery}
              placeholder="Search logs by book, author, status, notes..."
              placeholderTextColor={theme.textMuted}
              style={{ flex: 1, fontSize: 13, color: theme.text, paddingVertical: 6 }}
            />
            {logSearchQuery.length > 0 ? (
              <TouchableOpacity onPress={() => setLogSearchQuery('')}>
                <Ionicons name="close-circle" size={16} color={theme.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          {displayedLogs.map((item) => {
            const coverUri = item.image ? getBookCoverUri(item.image) : null;
            return (
              <View key={item.reading_id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                {coverUri ? (
                  <Image
                    source={{ uri: coverUri }}
                    style={[styles.logThumb, { backgroundColor: theme.cardAlt }]}
                  />
                ) : (
                  <View style={[styles.logThumb, { backgroundColor: theme.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
                    <Ionicons name="book-outline" size={20} color={theme.primary} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={[styles.title, { color: theme.text }]}>{item.book_name || `Book #${item.book_id}`}</Text>
                    {item.read_number ? (
                      <View style={[styles.pill, { backgroundColor: theme.primaryLight, paddingVertical: 2, paddingHorizontal: 6 }]}>
                        <Text style={{ color: theme.primary, fontSize: 10, fontWeight: '700' }}>
                          {formatOrdinalRead(item.read_number)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    {item.status} • {item.reading_date?.slice(0, 10)}
                    {item.pages_read > 0 ? ` • ${item.pages_read} pages` : ''}
                    {item.duration_seconds > 0 ? ` • ${Math.max(1, Math.round(item.duration_seconds / 60))} min` : ''}
                  </Text>
                  {item.notes ? <Text style={[styles.meta, { color: theme.text }]}>{item.notes}</Text> : null}
                  {item.status?.toLowerCase().includes('complet') || (item.rating ?? 0) > 0 ? (
                    <View style={{ marginTop: 4 }}>
                      <StarRatingDisplay value={item.rating ?? 0} size={13} />
                    </View>
                  ) : null}
                </View>
                <TouchableOpacity onPress={() => openEditLog(item)} hitSlop={TOUCH.hitSlop} style={{ padding: 4 }}>
                  <Ionicons name="create-outline" size={18} color={theme.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert(
                      'Delete Log',
                      `Delete this reading log for "${item.book_name || `Book #${item.book_id}`}"?`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: async () => {
                            setLogs((prev) => prev.filter((l) => l.reading_id !== item.reading_id));
                            await deleteReadingLog(item.reading_id);
                            await loadAll();
                          },
                        },
                      ]
                    )
                  }
                  hitSlop={TOUCH.hitSlop}
                  style={{ padding: 4 }}
                >
                  <Ionicons name="trash-outline" size={18} color={theme.danger} />
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {tab === 'toread' ? (
        <FlatList
          data={toReadList}
          keyExtractor={(item) => String(item.reading_id)}
          contentContainerStyle={{ padding: 14, paddingBottom: 110 + insets.bottom }}
          ListHeaderComponent={
            <TouchableOpacity
              onPress={() => openBookPicker('toread')}
              style={[styles.saveBtn, { backgroundColor: theme.primary, marginBottom: 14, flexDirection: 'row', justifyContent: 'center', gap: 8 }]}
            >
              <Ionicons name="bookmark-outline" size={18} color="#FFF" />
              <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}>Add Book to To Read</Text>
            </TouchableOpacity>
          }
          renderItem={({ item }) => {
            const uri = item.image ? getBookCoverUri(item.image) : null;
            return (
              <TouchableOpacity
                onPress={() => navigation.navigate('BookDetail', { bookId: item.book_id })}
                style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}
              >
                {uri ? (
                  <Image source={{ uri }} style={[styles.logThumb, { backgroundColor: theme.cardAlt }]} />
                ) : (
                  <View style={[styles.logThumb, { backgroundColor: theme.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
                    <Ionicons name="book" size={20} color={theme.primary} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }} numberOfLines={2}>
                    {item.book_name ?? `Book #${item.book_id}`}
                  </Text>
                  {item.author ? (
                    <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
                      {item.author}
                      {item.publication ? ` • ${item.publication}` : ''}
                    </Text>
                  ) : null}
                  {item.total_pages ? (
                    <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
                      {item.total_pages} pages
                    </Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  onPress={async () => {
                    await updateReadingLog(item.reading_id, {
                      reading_date: getLocalDateString(),
                      status: 'Reading',
                      pages_read: 0,
                      notes: item.notes ?? null,
                    });
                    loadAll();
                  }}
                  style={[styles.smallBtn, { backgroundColor: theme.primaryLight, marginRight: 4 }]}
                >
                  <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 11 }}>Start</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert('Remove', 'Remove from To Read list?', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Remove',
                        style: 'destructive',
                        onPress: async () => {
                          await deleteReadingLog(item.reading_id);
                          loadAll();
                        },
                      },
                    ])
                  }
                  style={{ padding: 6 }}
                >
                  <Ionicons name="trash-outline" size={18} color={theme.danger} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
              No books in your To Read list yet.
            </Text>
          }
        />
      ) : null}

      {tab === 'stats' && detailedStats ? (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 90 + insets.bottom }}>
          {/* Period Switcher */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity
                onPress={() =>
                  setMonthCursor(
                    statsScope === 'month'
                      ? new Date(year, month - 1, 1)
                      : new Date(year - 1, month, 1)
                  )
                }
                style={{ padding: 6 }}
              >
                <Ionicons name="chevron-back" size={20} color={theme.text} />
              </TouchableOpacity>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15 }}>
                {statsScope === 'month'
                  ? monthCursor.toLocaleString('default', { month: 'long', year: 'numeric' })
                  : String(year)}
              </Text>
              <TouchableOpacity
                onPress={() =>
                  setMonthCursor(
                    statsScope === 'month'
                      ? new Date(year, month + 1, 1)
                      : new Date(year + 1, month, 1)
                  )
                }
                style={{ padding: 6 }}
              >
                <Ionicons name="chevron-forward" size={20} color={theme.text} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['month', 'year'] as const).map((sc) => (
                <TouchableOpacity
                  key={sc}
                  onPress={() => setStatsScope(sc)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: statsScope === sc ? theme.primary : theme.card,
                      borderWidth: 1,
                      borderColor: statsScope === sc ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: statsScope === sc ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                    {sc === 'month' ? 'Month' : 'Year'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* How much you read */}
          <Text style={[styles.statSectionTitle, { color: theme.textMuted }]}>How much you read (tap for history)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() =>
                openStatDetails({
                  title: 'Reading History',
                  items: [],
                  history: detailedStats.history,
                })
              }
              style={[styles.statMetricCard, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>Pages read</Text>
              <Text style={{ color: theme.primary, fontSize: 22, fontWeight: '800', marginTop: 4 }}>
                {detailedStats.pagesRead} pages
              </Text>
              <Text style={{ color: detailedStats.pagesDiffVsPrev >= 0 ? theme.success : theme.warning, fontSize: 11, fontWeight: '600', marginTop: 4 }}>
                {detailedStats.pagesDiffVsPrev >= 0 ? '▲' : '▼'} {Math.abs(detailedStats.pagesDiffVsPrev)} pages vs last {statsScope}
              </Text>
            </TouchableOpacity>

            <View style={[styles.statMetricCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>Reading time</Text>
              <Text style={{ color: theme.primary, fontSize: 22, fontWeight: '800', marginTop: 4 }}>
                {detailedStats.durationSeconds >= 3600
                  ? `${Math.floor(detailedStats.durationSeconds / 3600)}h ${Math.round((detailedStats.durationSeconds % 3600) / 60)}m`
                  : detailedStats.durationSeconds >= 60
                    ? `${Math.round(detailedStats.durationSeconds / 60)}m`
                    : `${detailedStats.durationSeconds}s`}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 4 }}>Timer sessions</Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() =>
                openStatDetails({
                  title: 'Reading History',
                  items: [],
                  history: detailedStats.history,
                })
              }
              style={[styles.statMetricCard, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>Reading days</Text>
              <Text style={{ color: theme.primary, fontSize: 20, fontWeight: '800', marginTop: 4 }}>
                {detailedStats.activeDays} / {detailedStats.totalDaysInPeriod} days
              </Text>
            </TouchableOpacity>

            <View style={[styles.statMetricCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>Daily average</Text>
              <Text style={{ color: theme.primary, fontSize: 20, fontWeight: '800', marginTop: 4 }}>
                {detailedStats.dailyAverage} pages
              </Text>
            </View>
          </View>

          {/* What you read (Pie Charts) */}
          <Text style={[styles.statSectionTitle, { color: theme.textMuted }]}>What you read (tap for details)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 18 }}>
            <PieStatCard
              title="Pages read"
              data={detailedStats.byBook}
              onPress={() => openStatDetails({ title: 'Pages read by Book', items: detailedStats.byBook, unit: 'pages' })}
            />
            <PieStatCard
              title="Statistics by author"
              data={detailedStats.byAuthor}
              onPress={() => openStatDetails({ title: 'Books by Author', items: detailedStats.byAuthor, unit: 'books' })}
            />
            <PieStatCard
              title="Statistics by publisher"
              data={detailedStats.byPublisher}
              onPress={() => openStatDetails({ title: 'Books by Publisher', items: detailedStats.byPublisher, unit: 'books' })}
            />
            <PieStatCard
              title="Statistics by genre"
              data={detailedStats.byGenre}
              onPress={() => openStatDetails({ title: 'Books by Genre', items: detailedStats.byGenre, unit: 'books' })}
            />
          </ScrollView>

          {/* Books read */}
          <Text style={[styles.statSectionTitle, { color: theme.textMuted }]}>Books read</Text>
          {detailedStats.finishedBooks.length > 0 ? (
            <View style={{ marginBottom: 14 }}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13, marginBottom: 8 }}>
                Finished ({detailedStats.finishedBooks.length})
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {detailedStats.finishedBooks.map((b) => {
                  const uri = b.image ? getBookCoverUri(b.image) : null;
                  return (
                    <TouchableOpacity
                      key={`fin-${b.book_id}`}
                      onPress={() => navigation.navigate('BookDetail', { bookId: b.book_id })}
                      style={{ width: 82, marginRight: 10 }}
                    >
                      {uri ? (
                        <Image source={{ uri }} style={[styles.statBookCover, { backgroundColor: theme.cardAlt }]} />
                      ) : (
                        <View style={[styles.statBookCover, { backgroundColor: theme.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
                          <Ionicons name="book" size={26} color={theme.primary} />
                        </View>
                      )}
                      <Text style={{ color: theme.text, fontSize: 11, fontWeight: '600', marginTop: 4 }} numberOfLines={2}>
                        {b.book_name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {detailedStats.readingBooks.length > 0 ? (
            <View>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13, marginBottom: 8 }}>
                Reading ({detailedStats.readingBooks.length})
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {detailedStats.readingBooks.map((b) => {
                  const uri = b.image ? getBookCoverUri(b.image) : null;
                  return (
                    <TouchableOpacity
                      key={`read-${b.book_id}`}
                      onPress={() => navigation.navigate('BookDetail', { bookId: b.book_id })}
                      style={{ width: 82, marginRight: 10 }}
                    >
                      {uri ? (
                        <Image source={{ uri }} style={[styles.statBookCover, { backgroundColor: theme.cardAlt }]} />
                      ) : (
                        <View style={[styles.statBookCover, { backgroundColor: theme.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
                          <Ionicons name="book-outline" size={26} color={theme.primary} />
                        </View>
                      )}
                      <Text style={{ color: theme.text, fontSize: 11, fontWeight: '600', marginTop: 4 }} numberOfLines={2}>
                        {b.book_name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
        </ScrollView>
      ) : null}

      {tab === 'timer' ? (() => {
        const todayStr = getLocalDateString();
        const curMonthStr = todayStr.slice(0, 7);
        const curYearStr = todayStr.slice(0, 4);
        const tq = timerSessionQuery.trim().toLowerCase();
        const filteredSessions = timerSessions.filter((s) => {
          const d = (s.reading_date || '').slice(0, 10);
          if (timerSessionScope === 'today' && d !== todayStr) return false;
          if (timerSessionScope === 'month' && !d.startsWith(curMonthStr)) return false;
          if (timerSessionScope === 'year' && !d.startsWith(curYearStr)) return false;
          if (!tq) return true;
          return (
            (s.book_name ?? '').toLowerCase().includes(tq) ||
            (s.author ?? '').toLowerCase().includes(tq) ||
            d.includes(tq)
          );
        });
        const totalFilteredSec = filteredSessions.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
        const totalFilteredPages = filteredSessions.reduce((acc, s) => acc + (s.pages_read || 0), 0);

        return (
          <FlatList
            data={filteredSessions}
            keyExtractor={(s) => `ts-${s.reading_id}`}
            contentContainerStyle={{ padding: 14, paddingBottom: 110 + insets.bottom }}
            initialNumToRender={15}
            maxToRenderPerBatch={15}
            windowSize={5}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <View>
                <View style={[styles.timerCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <TouchableOpacity
                    onPress={() => openBookPicker('timer')}
                    style={[styles.selectBookBtn, { backgroundColor: theme.primaryLight, borderColor: theme.primary }]}
                  >
                    <Ionicons name="book-outline" size={18} color={theme.primary} />
                    <Text style={{ color: theme.primary, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                      {timerBook ? timerBook.book_name : 'Tap to Select Book'}
                    </Text>
                  </TouchableOpacity>

                  <Text style={[styles.clockText, { color: theme.text }]}>{formatDuration(elapsedSec)}</Text>

                  <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
                    <TouchableOpacity
                      onPress={handleToggleTimer}
                      style={[styles.saveBtn, { flex: 1, backgroundColor: timerRunning ? theme.warning : theme.primary }]}
                    >
                      <Text style={{ color: '#FFF', fontWeight: '700' }}>
                        {timerRunning ? 'Pause' : elapsedSec > 0 ? 'Resume' : 'Start Reading'}
                      </Text>
                    </TouchableOpacity>
                    {elapsedSec > 0 ? (
                      <TouchableOpacity
                        onPress={handleResetTimer}
                        style={[styles.outlineBtn, { borderColor: theme.danger }]}
                      >
                        <Text style={{ color: theme.danger, fontWeight: '700' }}>Reset</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  {timerRunning ? (
                    <Text style={{ color: theme.textMuted, fontSize: 11, textAlign: 'center', marginTop: 8 }}>
                      Timer keeps running accurately even when your screen locks.
                    </Text>
                  ) : null}

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.label, { color: theme.textMuted }]}>Start Page</Text>
                      <TextInput
                        value={startPage}
                        onChangeText={setStartPage}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor={theme.textMuted}
                        style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.label, { color: theme.textMuted }]}>End Page</Text>
                      <TextInput
                        value={endPage}
                        onChangeText={setEndPage}
                        keyboardType="numeric"
                        placeholder="e.g. 42"
                        placeholderTextColor={theme.textMuted}
                        style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                      />
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={handleFinishTimer}
                    style={[styles.saveBtn, { backgroundColor: theme.success, marginTop: 16 }]}
                  >
                    <Text style={{ color: '#FFF', fontWeight: '700' }}>Finish & Save Session</Text>
                  </TouchableOpacity>
                </View>

                {/* Timer Sessions Filter & Search Header */}
                <View style={{ marginTop: 18, marginBottom: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <Text style={[styles.statSectionTitle, { color: theme.textMuted, marginBottom: 0 }]}>
                      Timer Sessions ({filteredSessions.length})
                    </Text>
                    <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '700' }}>
                      {Math.round(totalFilteredSec / 60)}m • {totalFilteredPages}p
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                    {(
                      [
                        { key: 'today', label: 'Today' },
                        { key: 'month', label: 'This Month' },
                        { key: 'year', label: 'This Year' },
                        { key: 'all', label: 'All' },
                      ] as const
                    ).map((sc) => {
                      const active = timerSessionScope === sc.key;
                      return (
                        <TouchableOpacity
                          key={sc.key}
                          onPress={() => setTimerSessionScope(sc.key)}
                          style={[
                            styles.pill,
                            {
                              backgroundColor: active ? theme.primary : theme.card,
                              borderWidth: 1,
                              borderColor: active ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ color: active ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                            {sc.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.card,
                      borderRadius: RADIUS.sm,
                      paddingHorizontal: 10,
                    }}
                  >
                    <Ionicons name="search" size={16} color={theme.textMuted} />
                    <TextInput
                      value={timerSessionQuery}
                      onChangeText={setTimerSessionQuery}
                      placeholder="Filter by book name or date (YYYY-MM-DD)..."
                      placeholderTextColor={theme.textMuted}
                      style={{ flex: 1, color: theme.text, fontSize: 13, paddingVertical: 8, paddingHorizontal: 8 }}
                    />
                    {timerSessionQuery.length > 0 ? (
                      <TouchableOpacity onPress={() => setTimerSessionQuery('')} hitSlop={TOUCH.hitSlop}>
                        <Ionicons name="close-circle" size={18} color={theme.textMuted} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              </View>
            }
            renderItem={({ item: s }) => {
              const dur = s.duration_seconds || 0;
              const speed = dur > 60 && s.pages_read > 0 ? Math.round((s.pages_read / dur) * 3600) : 0;
              return (
                <ScalePressable
                  haptic="light"
                  onPress={() => navigation.navigate('BookDetail', { bookId: s.book_id })}
                  style={[styles.card, ELEVATION.card, { backgroundColor: theme.card, borderColor: theme.border, borderRadius: RADIUS.md }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>
                      {s.book_name ?? `Book #${s.book_id}`}
                    </Text>
                    <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600', marginTop: 2 }}>
                      {s.reading_date?.slice(0, 10)} • {formatDuration(dur)}
                      {s.pages_read > 0 ? ` • ${s.pages_read}p` : ''}
                      {speed > 0 ? ` (${speed} p/hr)` : ''}
                    </Text>
                    {(s.start_page || s.end_page) ? (
                      <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
                        Pages {s.start_page ?? 0} → {s.end_page ?? 0} • {s.status}
                      </Text>
                    ) : null}
                  </View>
                  <TouchableOpacity
                    hitSlop={TOUCH.hitSlop}
                    onPress={() =>
                      Alert.alert('Delete Session', 'Delete this timer session?', [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => deleteReadingLog(s.reading_id).then(loadAll),
                        },
                      ])
                    }
                    style={{ padding: 6 }}
                  >
                    <Ionicons name="trash-outline" size={18} color={theme.danger} />
                  </TouchableOpacity>
                </ScalePressable>
              );
            }}
            ListEmptyComponent={
              <Text style={{ color: theme.textMuted, fontSize: 12, textAlign: 'center', marginTop: 24 }}>
                No timer sessions match this filter.
              </Text>
            }
          />
        );
      })() : null}

      {tab === 'notes' ? (
        <>
          <FlatList
            data={notes}
            keyExtractor={(item) => String(item.note_id)}
            contentContainerStyle={{ padding: 14, paddingBottom: 110 + insets.bottom }}
            ListHeaderComponent={
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                <TouchableOpacity
                  onPress={() => {
                    if (randomNote) {
                      Alert.alert(
                        `${randomNote.book_name || 'Quote Memory'}`,
                        `"${randomNote.content}"`
                      );
                    }
                  }}
                  style={[styles.memoTile, { backgroundColor: theme.primaryLight, borderColor: theme.primary }]}
                >
                  <Ionicons name="sparkles-outline" size={22} color={theme.primary} />
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13, marginTop: 6 }}>
                    Random Note
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    {randomNote ? 'Tap to recall' : 'No notes yet'}
                  </Text>
                </TouchableOpacity>

                <View style={[styles.memoTile, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <Ionicons name="bookmarks-outline" size={22} color={theme.warning} />
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13, marginTop: 6 }}>
                    Saved Quotes
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>{notes.length} notes & quotes</Text>
                </View>
              </View>
            }
            renderItem={({ item }) => (
              <View style={[styles.quoteItemCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                      {item.book_name || 'My Library'}
                    </Text>
                    {item.author ? (
                      <Text style={{ color: theme.textMuted, fontSize: 11 }} numberOfLines={1}>
                        {item.author}
                      </Text>
                    ) : null}
                  </View>
                  <View
                    style={[
                      styles.pill,
                      { backgroundColor: item.note_type === 'quote' ? theme.primaryLight : theme.cardAlt },
                    ]}
                  >
                    <Text style={{ color: item.note_type === 'quote' ? theme.primary : theme.textMuted, fontSize: 10, fontWeight: '700' }}>
                      {item.note_type === 'quote' ? 'QUOTE' : 'NOTE'}
                      {item.page_number ? ` • p.${item.page_number}` : ''}
                    </Text>
                  </View>
                </View>

                <Text style={{ color: theme.text, fontSize: 14, lineHeight: 20 }}>
                  {item.content}
                </Text>

                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 14, marginTop: 10, paddingTop: 8, borderTopWidth: 0.5, borderColor: theme.border }}>
                  <TouchableOpacity onPress={() => setShareNoteItem(item)}>
                    <Ionicons name="share-social-outline" size={18} color={theme.primary} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => deleteBookNote(item.note_id).then(loadAll)}>
                    <Ionicons name="trash-outline" size={18} color={theme.danger} />
                  </TouchableOpacity>
                </View>
              </View>
            )}
            ListEmptyComponent={
              <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
                Save your favorite quotes and reading notes here.
              </Text>
            }
          />
          <TouchableOpacity onPress={() => openBookPicker('note')} style={[styles.fab, { bottom: 78 + insets.bottom, backgroundColor: theme.primary }]}>
            <Ionicons name="add" size={28} color="#FFF" />
          </TouchableOpacity>
        </>
      ) : null}

      {tab === 'borrows' ? (
        <>
          <FlatList
            data={borrows}
            keyExtractor={(item) => String(item.borrow_id)}
            contentContainerStyle={{ padding: 14, paddingBottom: 110 + insets.bottom }}
            renderItem={({ item }) => (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.title, { color: theme.text }]}>{item.book_name || `Book #${item.book_id}`}</Text>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    Borrowed by: {item.borrow_by} • {item.borrow_date?.slice(0, 10) || ''}
                  </Text>
                  {item.comment ? <Text style={[styles.meta, { color: theme.textMuted }]}>{item.comment}</Text> : null}
                </View>
                {item.is_return ? (
                  <View style={[styles.pill, { backgroundColor: theme.successLight }]}>
                    <Text style={{ color: theme.success, fontSize: 11, fontWeight: '700' }}>Returned</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => markBorrowReturned(item.borrow_id).then(loadAll)}
                    style={[styles.pill, { backgroundColor: theme.primary }]}
                  >
                    <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '700' }}>Return</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => openEditBorrow(item)} style={{ padding: 4 }}>
                  <Ionicons name="create-outline" size={18} color={theme.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert('Delete Record', 'Remove this borrow record?', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => deleteBorrow(item.borrow_id).then(loadAll),
                      },
                    ])
                  }
                  style={{ padding: 4 }}
                >
                  <Ionicons name="trash-outline" size={18} color={theme.danger} />
                </TouchableOpacity>
              </View>
            )}
            ListEmptyComponent={
              <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>No borrow records.</Text>
            }
          />
          <TouchableOpacity onPress={() => openBookPicker('borrow')} style={[styles.fab, { bottom: 78 + insets.bottom, backgroundColor: theme.primary }]}>
            <Ionicons name="add" size={28} color="#FFF" />
          </TouchableOpacity>
        </>
      ) : null}

      {/* Shared Book Picker Modal */}
      <Modal visible={bookPickerMode !== null} animationType="slide">
        <View style={[styles.container, { backgroundColor: theme.bg, padding: 16, paddingTop: 16 + insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.modalHeader}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>Select Book</Text>
            <TouchableOpacity onPress={() => setBookPickerMode(null)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>
          <TextInput
            value={bookQuery}
            onChangeText={handleBookPickSearch}
            placeholder="Search book..."
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
          />
          <FlatList
            data={bookResults}
            keyExtractor={(item) => String(item.book_id)}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => handleBookSelected(item)}
                style={[styles.bookPickRow, { borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '600' }}>{item.book_name}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>{item.author || 'Unknown Author'}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>

      {/* Log Reading Modal */}
      <Modal visible={logModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.title, { color: theme.text, marginBottom: 10 }]}>
              {editingLogId ? 'Edit Log: ' : 'Log: '}{logBookName}
            </Text>
            {prevReadInfo && prevReadInfo.count > 0 ? (
              <View style={{ backgroundColor: theme.warningLight, borderRadius: 8, padding: 8, marginBottom: 10 }}>
                <Text style={{ color: theme.warning, fontSize: 12, fontWeight: '600' }}>
                  Already read {prevReadInfo.count} time{prevReadInfo.count > 1 ? 's' : ''}
                  {prevReadInfo.lastDate ? ` (last: ${prevReadInfo.lastDate.slice(0, 10)})` : ''}.
                  {' '}Completing again will log as {formatOrdinalRead(prevReadInfo.count + 1)}.
                </Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              {(['Reading', 'Completed', 'On Hold', 'Gave Up'] as const).map((st) => {
                const active = logStatus === st;
                return (
                  <TouchableOpacity
                    key={st}
                    onPress={() => {
                      setLogStatus(st);
                      if (st === 'Completed' && !pagesRead.trim() && logTotalPages.trim()) {
                        setPagesRead(logTotalPages.trim());
                      }
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 8,
                      borderWidth: 1,
                      backgroundColor: active ? theme.primary : theme.cardAlt,
                      borderColor: active ? theme.primary : theme.border,
                    }}
                  >
                    <Text style={{ color: active ? '#FFF' : theme.text, fontWeight: '600', fontSize: 12 }}>{st}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
              <View style={{ flex: 1.4 }}>
                <Text style={[styles.label, { color: theme.textMuted }]}>Publisher *</Text>
                <TextInput
                  value={logPublisher}
                  onChangeText={setLogPublisher}
                  placeholder="Enter publisher"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.input,
                    {
                      color: theme.text,
                      borderColor: !logPublisher.trim() ? theme.warning : theme.border,
                    },
                  ]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textMuted }]}>Total Pages *</Text>
                <TextInput
                  value={logTotalPages}
                  onChangeText={setLogTotalPages}
                  keyboardType="numeric"
                  placeholder="e.g. 240"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.input,
                    {
                      color: theme.text,
                      borderColor: (parseInt(logTotalPages, 10) || 0) <= 0 ? theme.warning : theme.border,
                    },
                  ]}
                />
              </View>
            </View>
            <Text style={[styles.label, { color: theme.textMuted }]}>Date (YYYY-MM-DD)</Text>
            <TextInput
              value={logDate}
              onChangeText={setLogDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
            />
            {logStatus === 'Completed' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                <Text style={{ color: theme.textMuted, fontSize: 12, marginRight: 4 }}>Rating:</Text>
                <StarRatingInput value={logRating} onChange={setLogRating} size={34} />
              </View>
            ) : null}
            <TextInput
              value={pagesRead}
              onChangeText={setPagesRead}
              keyboardType="numeric"
              placeholder="Pages read"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
            />
            <TextInput
              value={logNotes}
              onChangeText={setLogNotes}
              multiline
              placeholder="Notes (optional)"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, minHeight: 70, marginBottom: 14 }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity onPress={() => setLogModalOpen(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSaveLog} style={[styles.smallBtn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}>
                <Text style={{ color: '#FFF', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add Quote / Note Modal */}
      <Modal visible={noteModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.title, { color: theme.text, marginBottom: 10 }]}>
              {noteBook?.book_name}
            </Text>
            <View style={styles.statusRow}>
              {(['quote', 'note'] as const).map((t) => {
                const active = noteType === t;
                return (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setNoteType(t)}
                    style={[
                      styles.statusChip,
                      { backgroundColor: active ? theme.primary : theme.cardAlt, borderColor: active ? theme.primary : theme.border },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFF' : theme.text, fontWeight: '600', fontSize: 12 }}>
                      {t === 'quote' ? 'Quote' : 'Note'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              value={notePage}
              onChangeText={setNotePage}
              keyboardType="numeric"
              placeholder="Page number (optional)"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10, alignItems: 'center' }}>
              <TouchableOpacity
                onPress={() => setOcrLang('ben')}
                style={[
                  styles.statusChip,
                  { backgroundColor: ocrLang === 'ben' ? theme.primary : theme.cardAlt, borderColor: ocrLang === 'ben' ? theme.primary : theme.border },
                ]}
              >
                <Text style={{ color: ocrLang === 'ben' ? '#FFF' : theme.text, fontSize: 12, fontWeight: '600' }}>
                  Bengali OCR
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setOcrLang('eng')}
                style={[
                  styles.statusChip,
                  { backgroundColor: ocrLang === 'eng' ? theme.primary : theme.cardAlt, borderColor: ocrLang === 'eng' ? theme.primary : theme.border },
                ]}
              >
                <Text style={{ color: ocrLang === 'eng' ? '#FFF' : theme.text, fontSize: 12, fontWeight: '600' }}>
                  English OCR
                </Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              disabled={ocrLoading}
              onPress={async () => {
                try {
                  setOcrLoading(true);
                  const scanned = await scanTextFromBookPage(ocrLang);
                  if (scanned) setNoteContent((prev) => (prev ? `${prev}\n${scanned}` : scanned));
                } catch (e: any) {
                  Alert.alert('OCR Scan', e?.message ?? 'Failed to scan text.');
                } finally {
                  setOcrLoading(false);
                }
              }}
              style={[styles.selectBookBtn, { backgroundColor: theme.primaryLight, borderColor: theme.primary, marginBottom: 10 }]}
            >
              <Ionicons name="camera-outline" size={18} color={theme.primary} />
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>
                {ocrLoading ? 'Scanning page text...' : `Scan Page (${ocrLang === 'ben' ? 'Bengali' : 'English'} OCR)`}
              </Text>
            </TouchableOpacity>
            <TextInput
              value={noteContent}
              onChangeText={setNoteContent}
              multiline
              placeholder="Write quote or note..."
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, minHeight: 90, marginBottom: 14 }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity onPress={() => setNoteModalOpen(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSaveNote} style={[styles.smallBtn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}>
                <Text style={{ color: '#FFF', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add / Edit Borrow Modal */}
      <Modal visible={borrowModalOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.title, { color: theme.text, marginBottom: 10 }]}>
              {editingBorrowId ? 'Edit Borrow: ' : 'Lend: '}{borrowBookName}
            </Text>
            <Text style={[styles.label, { color: theme.textMuted }]}>Borrower Name *</Text>
            <TextInput
              value={borrowBy}
              onChangeText={setBorrowBy}
              placeholder="Who borrowed it?"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textMuted }]}>Borrow Date</Text>
                <TextInput
                  value={borrowDate}
                  onChangeText={setBorrowDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textMuted }]}>Return Date</Text>
                <TextInput
                  value={returnDate}
                  onChangeText={setReturnDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                />
              </View>
            </View>
            {editingBorrowId ? (
              <View style={[styles.statusRow, { marginBottom: 10 }]}>
                <TouchableOpacity
                  onPress={() => setBorrowReturned(false)}
                  style={[
                    styles.statusChip,
                    { backgroundColor: !borrowReturned ? theme.primary : theme.cardAlt, borderColor: !borrowReturned ? theme.primary : theme.border },
                  ]}
                >
                  <Text style={{ color: !borrowReturned ? '#FFF' : theme.text, fontWeight: '600', fontSize: 12 }}>Active</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setBorrowReturned(true)}
                  style={[
                    styles.statusChip,
                    { backgroundColor: borrowReturned ? theme.success : theme.cardAlt, borderColor: borrowReturned ? theme.success : theme.border },
                  ]}
                >
                  <Text style={{ color: borrowReturned ? '#FFF' : theme.text, fontWeight: '600', fontSize: 12 }}>Returned</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            <TextInput
              value={borrowComment}
              onChangeText={setBorrowComment}
              multiline
              placeholder="Comment / note (optional)"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, minHeight: 64, marginBottom: 14 }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity onPress={() => setBorrowModalOpen(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSaveBorrow} style={[styles.smallBtn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}>
                <Text style={{ color: '#FFF', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Quote Share Theme Modal */}
      <Modal visible={shareNoteItem !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.title, { color: theme.text, marginBottom: 10 }]}>Share Quote Card</Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 12 }} numberOfLines={3}>
              "{shareNoteItem?.content}"
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  { key: 'indigo', label: 'Royal Indigo', bg: '#4F46E5', fg: '#FFF' },
                  { key: 'paper', label: 'Warm Paper', bg: '#F5ECD7', fg: '#292524' },
                  { key: 'slate', label: 'Midnight', bg: '#0F172A', fg: '#F8FAFC' },
                  { key: 'emerald', label: 'Emerald', bg: '#065F46', fg: '#ECFDF5' },
                ] as { key: QuoteCardTheme; label: string; bg: string; fg: string }[]
              ).map((t) => (
                <TouchableOpacity
                  key={t.key}
                  onPress={async () => {
                    if (!shareNoteItem) return;
                    const item = shareNoteItem;
                    setShareNoteItem(null);
                    await shareAestheticQuoteCard(
                      item.content,
                      item.book_name || 'My Library',
                      item.author,
                      t.key
                    );
                  }}
                  style={{
                    width: '48%',
                    backgroundColor: t.bg,
                    paddingVertical: 14,
                    borderRadius: 10,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: t.fg, fontWeight: '700', fontSize: 12 }}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity onPress={() => setShareNoteItem(null)} style={{ marginTop: 14, alignItems: 'center' }}>
              <Text style={{ color: theme.textMuted }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Yearly & Daily Goal Modal */}
      <Modal visible={goalModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.title, { color: theme.text, marginBottom: 10 }]}>Reading Goals</Text>
            <Text style={[styles.label, { color: theme.textMuted }]}>Yearly Book Goal</Text>
            <TextInput
              value={goalInput}
              onChangeText={setGoalInput}
              keyboardType="numeric"
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
            />
            <Text style={[styles.label, { color: theme.textMuted }]}>Daily Pages Goal</Text>
            <TextInput
              value={dailyGoalInput}
              onChangeText={setDailyGoalInput}
              keyboardType="numeric"
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 14 }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity onPress={() => setGoalModalOpen(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  const g = parseInt(goalInput, 10);
                  const dg = parseInt(dailyGoalInput, 10);
                  if (g > 0) await setYearlyReadingGoal(g);
                  if (dg > 0) await setDailyPagesGoal(dg);
                  setGoalModalOpen(false);
                  loadAll();
                }}
                style={[styles.smallBtn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      {/* Stat Breakdown Details Modal (Curved Hero Header + Modern Cards + Expand/Compress) */}
      <Modal visible={statDetailModal !== null} animationType="slide" onRequestClose={() => setStatDetailModal(null)}>
        <View style={[styles.container, { backgroundColor: theme.bg, paddingBottom: insets.bottom }]}>
          <GlossyHeroBanner
            style={[
              styles.heroBanner,
              {
                paddingTop: insets.top + 4,
                paddingBottom: 16,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              },
            ]}
          >
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.heroTitle} numberOfLines={1}>
                {statDetailModal?.title}
              </Text>
              <Text style={styles.heroSub}>
                {statDetailModal?.history
                  ? `${statDetailModal.history.length} reading entries`
                  : `${statDetailModal?.items?.length ?? 0} categories • Tap any card to expand`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {!statDetailModal?.history && (statDetailModal?.items?.length ?? 0) > 0 ? (
                <TouchableOpacity
                  onPress={() => {
                    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                    const next = !allStatsExpanded;
                    setAllStatsExpanded(next);
                    const map: Record<string, boolean> = {};
                    if (next) {
                      (statDetailModal?.items ?? []).forEach((it, idx) => {
                        map[`${it.label}-${idx}`] = true;
                      });
                    }
                    setExpandedStatKeys(map);
                  }}
                  hitSlop={TOUCH.hitSlop}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: RADIUS.pill,
                    backgroundColor: 'rgba(255,255,255,0.2)',
                  }}
                >
                  <Ionicons
                    name={allStatsExpanded ? 'contract-outline' : 'expand-outline'}
                    size={14}
                    color="#FFFFFF"
                  />
                  <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                    {allStatsExpanded ? 'Compress' : 'Expand'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => setStatDetailModal(null)}
                hitSlop={TOUCH.hitSlop}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: 'rgba(255,255,255,0.2)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </GlossyHeroBanner>
          <View style={{ flex: 1, paddingHorizontal: 14, paddingTop: 12 }}>
          {statDetailModal?.history ? (
            <FlatList
              data={statDetailModal.history}
              keyExtractor={(item, i) => `hist-${item.book_id}-${item.reading_date}-${i}`}
              renderItem={({ item }) => (
                <ScalePressable
                  haptic="light"
                  onPress={() => {
                    setStatDetailModal(null);
                    navigation.navigate('BookDetail', { bookId: item.book_id });
                  }}
                  style={[styles.card, ELEVATION.card, { backgroundColor: theme.card, borderColor: theme.border, borderRadius: RADIUS.md }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                      {item.book_name}
                    </Text>
                    {item.author ? (
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>{item.author}</Text>
                    ) : null}
                    <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600', marginTop: 3 }}>
                      {item.reading_date} • {item.status}
                      {item.pages_read > 0 ? ` • ${item.pages_read} pages` : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
                </ScalePressable>
              )}
              ListEmptyComponent={
                <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
                  No reading history for this period.
                </Text>
              }
            />
          ) : (
            <FlatList
              data={statDetailModal?.items ?? []}
              keyExtractor={(item, i) => `${item.label}-${i}`}
              renderItem={({ item, index }) => {
                const totalVal = Math.max(
                  1,
                  (statDetailModal?.items ?? []).reduce((s, x) => s + x.value, 0)
                );
                const pct = Math.round((item.value / totalVal) * 100);
                const sliceColor = PIE_PALETTE[index % PIE_PALETTE.length];
                const unitLabel = statDetailModal?.unit ?? '';
                const rowKey = `${item.label}-${index}`;
                const hasBooks = Boolean(item.books && item.books.length > 0);
                const isExpanded = Boolean(expandedStatKeys[rowKey]);
                return (
                  <View
                    style={[
                      styles.card,
                      ELEVATION.card,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                        borderRadius: RADIUS.md,
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        gap: 8,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => {
                        if (hasBooks) {
                          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                          setExpandedStatKeys((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }));
                        } else if (item.book_id) {
                          setStatDetailModal(null);
                          navigation.navigate('BookDetail', { bookId: item.book_id });
                        }
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                    >
                      <View
                        style={{
                          width: 6,
                          height: 32,
                          borderRadius: 3,
                          backgroundColor: sliceColor,
                        }}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                          {item.label}
                        </Text>
                        <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 1 }}>
                          {item.value} {unitLabel} • {pct}%
                          {hasBooks ? ` • ${item.books!.length} ${item.books!.length === 1 ? 'log' : 'logs'}` : ''}
                        </Text>
                      </View>
                      {hasBooks ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {item.book_id ? (
                            <TouchableOpacity
                              hitSlop={TOUCH.hitSlop}
                              onPress={() => {
                                setStatDetailModal(null);
                                navigation.navigate('BookDetail', { bookId: item.book_id });
                              }}
                              style={{ padding: 4 }}
                            >
                              <Ionicons name="open-outline" size={16} color={theme.primary} />
                            </TouchableOpacity>
                          ) : null}
                          <Ionicons
                            name={isExpanded ? 'chevron-up' : 'chevron-down'}
                            size={18}
                            color={theme.textMuted}
                          />
                        </View>
                      ) : item.book_id ? (
                        <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
                      ) : null}
                    </TouchableOpacity>

                    {/* Proportional Bar */}
                    <View
                      style={{
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: theme.cardAlt,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          width: `${Math.max(4, pct)}%`,
                          height: '100%',
                          borderRadius: 3,
                          backgroundColor: sliceColor,
                        }}
                      />
                    </View>

                    {/* Expandable Books & Dates Breakdown */}
                    {isExpanded && hasBooks ? (
                      <View style={{ paddingTop: 6, borderTopWidth: 1, borderTopColor: theme.border, gap: 6 }}>
                        {item.books!.map((bk, bIdx) => (
                          <ScalePressable
                            key={`${bk.book_id}-${bk.reading_date}-${bIdx}`}
                            haptic="light"
                            onPress={() => {
                              setStatDetailModal(null);
                              navigation.navigate('BookDetail', { bookId: bk.book_id });
                            }}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              paddingVertical: 6,
                              paddingHorizontal: 8,
                              borderRadius: RADIUS.sm,
                              backgroundColor: theme.cardAlt,
                            }}
                          >
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              {!item.book_id ? (
                                <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>
                                  {bk.book_name}
                                </Text>
                              ) : null}
                              <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                                {bk.reading_date} • {bk.status}
                                {bk.pages_read > 0 ? ` • ${bk.pages_read}p` : ''}
                              </Text>
                            </View>
                            <Ionicons name="chevron-forward" size={15} color={theme.textMuted} />
                          </ScalePressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              }}
              ListEmptyComponent={
                <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
                  No data for this period.
                </Text>
              }
            />
          )}
          </View>
        </View>
      </Modal>

      <FireworksOverlay visible={showFireworks} onFinish={() => setShowFireworks(false)} />
    </KeyboardAvoidingView>
  );
}

function StatPill({ icon, value, label, color, theme }: any) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, marginTop: 2 }}>{value}</Text>
      <Text style={{ color: theme.textMuted, fontSize: 10 }}>{label}</Text>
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
  statSectionTitle: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  statMetricCard: { width: '48.5%', borderWidth: 1, borderRadius: 14, padding: 14 },
  statBookCover: { width: 82, height: 116, borderRadius: 8 },
  memoTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  quoteItemCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  tabs: { flexDirection: 'row', borderBottomWidth: 1 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  statsCard: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  quoteCard: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  calCard: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12 },
  monthHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekCell: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '700' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.28%', height: 76, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 4 },
  calSingleThumb: { width: 32, height: 44, borderRadius: 4, marginTop: 3 },
  calDot: { width: 8, height: 8, borderRadius: 4, marginTop: 10 },
  calStackWrap: { width: 46, height: 50, marginTop: 3, position: 'relative' },
  calStackThumb: {
    position: 'absolute',
    width: 28,
    height: 38,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  logSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    marginBottom: 10,
  },
  calCountBadge: {
    position: 'absolute',
    right: -4,
    bottom: -2,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    zIndex: 10,
  },
  calCountText: { color: '#FFF', fontSize: 9, fontWeight: '800' },
  dayHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  title: { fontSize: 14, fontWeight: '700' },
  logThumb: { width: 38, height: 50, borderRadius: 6 },
  meta: { fontSize: 12, marginTop: 2 },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  timerCard: { borderWidth: 1, borderRadius: 14, padding: 16 },
  selectBookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  clockText: { fontSize: 44, fontWeight: '800', textAlign: 'center', marginTop: 20 },
  outlineBtn: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10, borderWidth: 1, justifyContent: 'center' },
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
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: 14, padding: 18 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  bookPickRow: { paddingVertical: 12, borderBottomWidth: 1 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  statusRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  statusChip: { flex: 1, paddingVertical: 9, borderRadius: 8, borderWidth: 1, alignItems: 'center' },
  saveBtn: { paddingVertical: 13, borderRadius: 10, alignItems: 'center' },
});
