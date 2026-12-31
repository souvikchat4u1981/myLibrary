import { getDatabase } from '../db/database';
import type { BookNote, ReadingLogEntry } from '../types/library';
import { getLocalDateString } from '../utils/dateUtils';

export interface ReadingStats {
  streakDays: number;
  totalMinutes: number;
  totalPages: number;
  todayPages: number;
  dailyPagesGoal: number;
  completedThisYear: number;
  yearlyGoal: number;
}

const NON_TOREAD_SQL =
  "LOWER(COALESCE(rl.status, '')) NOT LIKE '%to read%' AND LOWER(COALESCE(rl.status, '')) != 'unread'";

export async function getReadingLogs(monthPrefix?: string): Promise<ReadingLogEntry[]> {
  const db = await getDatabase();
  const rows = monthPrefix
    ? await db.getAllAsync<ReadingLogEntry>(
        `SELECT rl.*, b.book_name, b.author, b.publication, b.total_pages, b.image, b.rating
         FROM reading_log rl
         LEFT JOIN books b ON b.book_id = rl.book_id
         WHERE rl.reading_date LIKE ? AND ${NON_TOREAD_SQL} AND COALESCE(rl.duration_seconds, 0) = 0
         ORDER BY rl.reading_date DESC, rl.reading_id DESC`,
        [`${monthPrefix}%`]
      )
    : await db.getAllAsync<ReadingLogEntry>(
        `SELECT rl.*, b.book_name, b.author, b.publication, b.total_pages, b.image, b.rating
         FROM reading_log rl
         LEFT JOIN books b ON b.book_id = rl.book_id
         WHERE ${NON_TOREAD_SQL} AND COALESCE(rl.duration_seconds, 0) = 0
         ORDER BY rl.reading_date DESC, rl.reading_id DESC
         LIMIT 100`
      );

  // Compute 1st Read, 2nd Read, ... for completed entries
  const completedRows = await db.getAllAsync<{ reading_id: number; book_id: number }>(
    `SELECT reading_id, book_id FROM reading_log
     WHERE LOWER(status) LIKE '%complet%' OR LOWER(status) LIKE '%finish%'
     ORDER BY reading_date ASC, reading_id ASC`
  );
  const countByBook: Record<number, number> = {};
  const readNumByLogId: Record<number, number> = {};
  for (const cr of completedRows) {
    countByBook[cr.book_id] = (countByBook[cr.book_id] ?? 0) + 1;
    readNumByLogId[cr.reading_id] = countByBook[cr.book_id];
  }

  return rows.map((r) => ({
    ...r,
    read_number: readNumByLogId[r.reading_id],
  }));
}

export async function getTimerSessions(): Promise<ReadingLogEntry[]> {
  const db = await getDatabase();
  return db.getAllAsync<ReadingLogEntry>(
    `SELECT rl.*, b.book_name, b.author, b.publication, b.total_pages, b.image, b.rating
     FROM reading_log rl
     JOIN books b ON b.book_id = rl.book_id
     WHERE COALESCE(rl.duration_seconds, 0) > 0
     ORDER BY rl.reading_date DESC, rl.reading_id DESC`
  );
}

export interface PersistedTimerState {
  bookId: number;
  bookName: string;
  totalPages: number;
  startedAtMs: number | null;
  accumulatedSec: number;
  startPage: string;
  running: boolean;
}

export async function getActiveTimerState(): Promise<PersistedTimerState | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ config_value: string }>(
    "SELECT config_value FROM configurations WHERE config_name = 'active_timer_state' LIMIT 1"
  );
  if (!row?.config_value) return null;
  try {
    return JSON.parse(row.config_value) as PersistedTimerState;
  } catch {
    return null;
  }
}

export async function saveActiveTimerState(state: PersistedTimerState | null): Promise<void> {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ config_id: number }>(
    "SELECT config_id FROM configurations WHERE config_name = 'active_timer_state' LIMIT 1"
  );
  const val = state ? JSON.stringify(state) : '';
  if (existing) {
    await db.runAsync('UPDATE configurations SET config_value = ? WHERE config_id = ?', [
      val,
      existing.config_id,
    ]);
  } else if (state) {
    await db.runAsync(
      "INSERT INTO configurations (config_name, config_value) VALUES ('active_timer_state', ?)",
      [val]
    );
  }
}

export async function getToReadList(): Promise<ReadingLogEntry[]> {
  const db = await getDatabase();
  return db.getAllAsync<ReadingLogEntry>(
    `SELECT rl.*, b.book_name, b.author, b.publication, b.total_pages, b.image, b.rating
     FROM reading_log rl
     JOIN books b ON b.book_id = rl.book_id
     WHERE LOWER(COALESCE(rl.status, '')) LIKE '%to read%' OR LOWER(COALESCE(rl.status, '')) = 'unread'
     ORDER BY rl.reading_id DESC`
  );
}

export async function addToReadBook(bookId: number): Promise<void> {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ reading_id: number }>(
    `SELECT reading_id FROM reading_log
     WHERE book_id = ? AND (LOWER(COALESCE(status, '')) LIKE '%to read%' OR LOWER(COALESCE(status, '')) = 'unread')
     LIMIT 1`,
    [bookId]
  );
  if (!existing) {
    await db.runAsync(
      `INSERT INTO reading_log (book_id, reading_date, status, pages_read, duration_seconds, start_page, end_page)
       VALUES (?, '', 'To Read', 0, 0, 0, 0)`,
      [bookId]
    );
  }
  await db.runAsync(
    "UPDATE books SET reading_status = 'unread', updated_at = datetime('now') WHERE book_id = ?",
    [bookId]
  );
}

export async function getBookCompletedInfo(
  bookId: number
): Promise<{ count: number; lastDate: string | null }> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ cnt: number; lastDate: string | null }>(
    `SELECT COUNT(*) as cnt, MAX(reading_date) as lastDate
     FROM reading_log
     WHERE book_id = ? AND (LOWER(status) LIKE '%complet%' OR LOWER(status) LIKE '%finish%')`,
    [bookId]
  );
  return { count: row?.cnt ?? 0, lastDate: row?.lastDate ?? null };
}

export async function addReadingLog(entry: {
  book_id: number;
  reading_date?: string;
  status: string;
  notes?: string;
  pages_read?: number;
  duration_seconds?: number;
  start_page?: number;
  end_page?: number;
  rating?: number;
}): Promise<number> {
  const db = await getDatabase();
  const pages =
    entry.pages_read ??
    (entry.end_page && entry.start_page !== undefined
      ? Math.max(0, entry.end_page - entry.start_page)
      : 0);

  const res = await db.runAsync(
    `INSERT INTO reading_log (book_id, reading_date, status, notes, pages_read, duration_seconds, start_page, end_page)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.book_id,
      entry.reading_date ?? getLocalDateString(),
      entry.status,
      entry.notes ?? null,
      pages,
      entry.duration_seconds ?? 0,
      entry.start_page ?? 0,
      entry.end_page ?? 0,
    ]
  );

  const normalized = entry.status.toLowerCase();
  const mappedStatus =
    normalized.includes('complet') || normalized.includes('finish')
      ? 'completed'
      : normalized.includes('hold') || normalized.includes('paus')
        ? 'paused'
        : normalized.includes('gave')
          ? 'gave_up'
          : normalized === 'unread' || normalized.includes('to read')
            ? 'unread'
            : normalized.includes('read')
              ? 'reading'
              : null;

  if (mappedStatus && entry.end_page && entry.end_page > 0) {
    await db.runAsync(
      "UPDATE books SET reading_status = ?, current_page = ?, updated_at = datetime('now') WHERE book_id = ?",
      [mappedStatus, entry.end_page, entry.book_id]
    );
  } else if (mappedStatus) {
    await db.runAsync(
      "UPDATE books SET reading_status = ?, updated_at = datetime('now') WHERE book_id = ?",
      [mappedStatus, entry.book_id]
    );
  } else if (entry.end_page && entry.end_page > 0) {
    await db.runAsync(
      "UPDATE books SET current_page = ?, updated_at = datetime('now') WHERE book_id = ?",
      [entry.end_page, entry.book_id]
    );
  }

  if (entry.rating !== undefined && entry.rating > 0) {
    await db.runAsync(
      "UPDATE books SET rating = ?, updated_at = datetime('now') WHERE book_id = ?",
      [entry.rating, entry.book_id]
    );
  }

  return res.lastInsertRowId;
}

export async function deleteReadingLog(readingId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM reading_log WHERE reading_id = ?', [readingId]);
}

export async function updateReadingLog(
  readingId: number,
  updates: {
    reading_date: string;
    status: string;
    pages_read: number;
    notes?: string | null;
    rating?: number;
  }
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE reading_log SET reading_date = ?, status = ?, pages_read = ?, notes = ? WHERE reading_id = ?',
    [
      updates.reading_date,
      updates.status,
      updates.pages_read,
      updates.notes ?? null,
      readingId,
    ]
  );

  const row = await db.getFirstAsync<{ book_id: number }>(
    'SELECT book_id FROM reading_log WHERE reading_id = ?',
    [readingId]
  );
  if (row?.book_id) {
    const norm = updates.status.toLowerCase();
    const mapped =
      norm.includes('complet') || norm.includes('finish')
        ? 'completed'
        : norm.includes('hold') || norm.includes('paus')
          ? 'paused'
          : norm.includes('gave')
            ? 'gave_up'
            : norm === 'unread' || norm.includes('to read')
              ? 'unread'
              : norm.includes('read')
                ? 'reading'
                : null;
    if (mapped) {
      await db.runAsync('UPDATE books SET reading_status = ? WHERE book_id = ?', [
        mapped,
        row.book_id,
      ]);
    }
    if (updates.rating !== undefined && updates.rating > 0) {
      await db.runAsync('UPDATE books SET rating = ? WHERE book_id = ?', [
        updates.rating,
        row.book_id,
      ]);
    }
  }
}

export async function getReadingStats(): Promise<ReadingStats> {
  const db = await getDatabase();
  const currentYear = String(new Date().getFullYear());

  const agg = await db.getFirstAsync<{ totalSec: number; totalPages: number }>(
    'SELECT COALESCE(SUM(duration_seconds), 0) as totalSec, COALESCE(SUM(pages_read), 0) as totalPages FROM reading_log'
  );

  const compRow = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(DISTINCT book_id) as cnt FROM reading_log
     WHERE reading_date LIKE ? AND (LOWER(status) LIKE '%complet%' OR LOWER(status) LIKE '%finish%')`,
    [`${currentYear}%`]
  );

  const goalRow = await db.getFirstAsync<{ config_value: string }>(
    "SELECT config_value FROM configurations WHERE config_name = 'yearly_reading_goal' LIMIT 1"
  );
  const dailyGoalRow = await db.getFirstAsync<{ config_value: string }>(
    "SELECT config_value FROM configurations WHERE config_name = 'daily_pages_goal' LIMIT 1"
  );
  const todayStr = getLocalDateString();
  const todayRow = await db.getFirstAsync<{ pages: number }>(
    'SELECT COALESCE(SUM(pages_read), 0) as pages FROM reading_log WHERE reading_date LIKE ?',
    [`${todayStr}%`]
  );

  const dateRows = await db.getAllAsync<{ d: string }>(
    `SELECT DISTINCT SUBSTR(reading_date, 1, 10) as d
     FROM reading_log rl
     WHERE reading_date IS NOT NULL AND TRIM(reading_date) != '' AND ${NON_TOREAD_SQL}
     ORDER BY d DESC LIMIT 120`
  );

  let streakDays = 0;
  if (dateRows.length > 0) {
    const dateSet = new Set(dateRows.map((r) => r.d));
    const cursor = new Date();
    const todayStr = getLocalDateString(cursor);
    if (!dateSet.has(todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (dateSet.has(getLocalDateString(cursor))) {
      streakDays++;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  return {
    streakDays,
    totalMinutes: Math.round((agg?.totalSec ?? 0) / 60),
    totalPages: agg?.totalPages ?? 0,
    todayPages: todayRow?.pages ?? 0,
    dailyPagesGoal: parseInt(dailyGoalRow?.config_value ?? '30', 10) || 30,
    completedThisYear: compRow?.cnt ?? 0,
    yearlyGoal: parseInt(goalRow?.config_value ?? '24', 10) || 24,
  };
}

export type CalendarCoverDisplay = 'start' | 'complete' | 'both';

export async function getCalendarCoverDisplay(): Promise<CalendarCoverDisplay> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ config_value: string }>(
    "SELECT config_value FROM configurations WHERE config_name = 'calendar_cover_display' LIMIT 1"
  );
  const val = row?.config_value;
  if (val === 'start' || val === 'complete' || val === 'both') return val;
  return 'both';
}

export async function setCalendarCoverDisplay(mode: CalendarCoverDisplay): Promise<void> {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ config_id: number }>(
    "SELECT config_id FROM configurations WHERE config_name = 'calendar_cover_display' LIMIT 1"
  );
  if (existing) {
    await db.runAsync('UPDATE configurations SET config_value = ? WHERE config_id = ?', [
      mode,
      existing.config_id,
    ]);
  } else {
    await db.runAsync(
      "INSERT INTO configurations (config_name, config_value) VALUES ('calendar_cover_display', ?)",
      [mode]
    );
  }
}

export async function setDailyPagesGoal(goal: number): Promise<void> {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ config_id: number }>(
    "SELECT config_id FROM configurations WHERE config_name = 'daily_pages_goal' LIMIT 1"
  );
  if (existing) {
    await db.runAsync('UPDATE configurations SET config_value = ? WHERE config_id = ?', [
      String(goal),
      existing.config_id,
    ]);
  } else {
    await db.runAsync(
      "INSERT INTO configurations (config_name, config_value) VALUES ('daily_pages_goal', ?)",
      [String(goal)]
    );
  }
}

export async function setYearlyReadingGoal(goal: number): Promise<void> {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ config_id: number }>(
    "SELECT config_id FROM configurations WHERE config_name = 'yearly_reading_goal' LIMIT 1"
  );
  if (existing) {
    await db.runAsync('UPDATE configurations SET config_value = ? WHERE config_id = ?', [
      String(goal),
      existing.config_id,
    ]);
  } else {
    await db.runAsync(
      "INSERT INTO configurations (config_name, config_value) VALUES ('yearly_reading_goal', ?)",
      [String(goal)]
    );
  }
}

export async function getBookNotes(bookId?: number): Promise<BookNote[]> {
  const db = await getDatabase();
  if (bookId) {
    return db.getAllAsync<BookNote>(
      `SELECT bn.*, b.book_name, b.author
       FROM book_notes bn
       LEFT JOIN books b ON b.book_id = bn.book_id
       WHERE bn.book_id = ?
       ORDER BY bn.note_id DESC`,
      [bookId]
    );
  }
  return db.getAllAsync<BookNote>(
    `SELECT bn.*, b.book_name, b.author
     FROM book_notes bn
     LEFT JOIN books b ON b.book_id = bn.book_id
     ORDER BY bn.note_id DESC
     LIMIT 100`
  );
}

export async function getRandomBookNote(): Promise<BookNote | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<BookNote>(
    `SELECT bn.*, b.book_name, b.author
     FROM book_notes bn
     LEFT JOIN books b ON b.book_id = bn.book_id
     ORDER BY RANDOM()
     LIMIT 1`
  );
  return row ?? null;
}

export async function addBookNote(note: {
  book_id: number;
  note_type: 'note' | 'quote';
  content: string;
  page_number?: number | null;
}): Promise<number> {
  const db = await getDatabase();
  const res = await db.runAsync(
    'INSERT INTO book_notes (book_id, note_type, content, page_number) VALUES (?, ?, ?, ?)',
    [note.book_id, note.note_type, note.content, note.page_number ?? null]
  );
  return res.lastInsertRowId;
}

export async function deleteBookNote(noteId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM book_notes WHERE note_id = ?', [noteId]);
}

export async function updateBookPublisherAndPages(
  bookId: number,
  publication: string,
  totalPages: number
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE books SET publication = ?, total_pages = ?, updated_at = datetime('now') WHERE book_id = ?`,
    [publication.trim(), totalPages, bookId]
  );
}

export async function updateBookProgressAndRating(
  bookId: number,
  currentPage: number,
  totalPages: number,
  rating: number,
  review: string | null
): Promise<void> {
  const db = await getDatabase();
  const isNowComplete = totalPages > 0 && currentPage >= totalPages;
  if (isNowComplete) {
    await db.runAsync(
      `UPDATE books SET current_page = ?, total_pages = ?, rating = ?, review = ?, reading_status = 'completed', updated_at = datetime('now') WHERE book_id = ?`,
      [currentPage, totalPages, rating, review, bookId]
    );
  } else {
    await db.runAsync(
      `UPDATE books SET current_page = ?, total_pages = ?, rating = ?, review = ?, updated_at = datetime('now') WHERE book_id = ?`,
      [currentPage, totalPages, rating, review, bookId]
    );
  }
}

export interface StatBookDetail {
  book_id: number;
  book_name: string;
  author?: string;
  reading_date: string;
  status: string;
  pages_read: number;
  total_pages?: number;
}

export interface StatSlice {
  label: string;
  value: number;
  book_id?: number;
  books?: StatBookDetail[];
}

export interface DetailedReadingStats {
  pagesRead: number;
  pagesDiffVsPrev: number;
  durationSeconds: number;
  activeDays: number;
  totalDaysInPeriod: number;
  dailyAverage: number;
  byBook: StatSlice[];
  byAuthor: StatSlice[];
  byPublisher: StatSlice[];
  byGenre: StatSlice[];
  history: StatBookDetail[];
  finishedBooks: { book_id: number; book_name: string; image: string | null }[];
  readingBooks: { book_id: number; book_name: string; image: string | null }[];
}

function isCompletedStatus(status: string | null | undefined): boolean {
  const s = (status ?? '').toLowerCase();
  return s.includes('complet') || s.includes('finish');
}

function computeEffectivePagesByBook(
  rows: { book_id: number; pages_read: number; status: string; total_pages: number }[]
): Map<number, number> {
  const map = new Map<number, { logged: number; completed: boolean; total: number }>();
  for (const r of rows) {
    const cur = map.get(r.book_id) ?? { logged: 0, completed: false, total: r.total_pages || 0 };
    cur.logged += r.pages_read || 0;
    if (isCompletedStatus(r.status)) cur.completed = true;
    if (r.total_pages > cur.total) cur.total = r.total_pages;
    map.set(r.book_id, cur);
  }
  const result = new Map<number, number>();
  for (const [bookId, info] of map.entries()) {
    result.set(bookId, info.logged > 0 ? info.logged : info.completed && info.total > 0 ? info.total : 0);
  }
  return result;
}

export async function getDetailedReadingStats(
  periodPrefix: string,
  prevPeriodPrefix: string,
  totalDaysInPeriod: number
): Promise<DetailedReadingStats> {
  const db = await getDatabase();
  const likeCur = `${periodPrefix}%`;
  const likePrev = `${prevPeriodPrefix}%`;

  type LogRow = {
    reading_id: number;
    book_id: number;
    reading_date: string;
    status: string;
    pages_read: number;
    duration_seconds: number;
    book_name: string;
    author: string | null;
    publication: string | null;
    genere: string | null;
    total_pages: number;
    image: string | null;
  };

  const curRows = await db.getAllAsync<LogRow>(
    `SELECT rl.reading_id, rl.book_id, rl.reading_date, rl.status, rl.pages_read, rl.duration_seconds,
            b.book_name, b.author, b.publication, b.genere, COALESCE(b.total_pages, 0) as total_pages, b.image
     FROM reading_log rl
     JOIN books b ON b.book_id = rl.book_id
     WHERE rl.reading_date LIKE ? AND ${NON_TOREAD_SQL}
     ORDER BY rl.reading_date DESC, rl.reading_id DESC`,
    [likeCur]
  );

  const prevRows = await db.getAllAsync<{
    book_id: number;
    pages_read: number;
    status: string;
    total_pages: number;
  }>(
    `SELECT rl.book_id, rl.pages_read, rl.status, COALESCE(b.total_pages, 0) as total_pages
     FROM reading_log rl
     JOIN books b ON b.book_id = rl.book_id
     WHERE rl.reading_date LIKE ?`,
    [likePrev]
  );

  const curBookPages = computeEffectivePagesByBook(curRows);
  const prevBookPages = computeEffectivePagesByBook(prevRows);

  let pagesRead = 0;
  for (const p of curBookPages.values()) pagesRead += p;

  let prevPages = 0;
  for (const p of prevBookPages.values()) prevPages += p;

  let durationSeconds = 0;
  const activeDateSet = new Set<string>();
  const history: StatBookDetail[] = [];

  const bookMeta = new Map<number, LogRow>();
  const bookDetailsMap = new Map<number, StatBookDetail[]>();
  const authorGroups = new Map<string, { bookIds: Set<number>; details: StatBookDetail[] }>();
  const pubGroups = new Map<string, { bookIds: Set<number>; details: StatBookDetail[] }>();
  const genreGroups = new Map<string, { bookIds: Set<number>; details: StatBookDetail[] }>();

  const finishedMap = new Map<number, { book_id: number; book_name: string; image: string | null }>();
  const readingMap = new Map<number, { book_id: number; book_name: string; image: string | null }>();

  for (const r of curRows) {
    durationSeconds += r.duration_seconds || 0;
    const dateKey = (r.reading_date || '').slice(0, 10);
    if (dateKey) activeDateSet.add(dateKey);
    if (!bookMeta.has(r.book_id)) bookMeta.set(r.book_id, r);

    const rowPages =
      r.pages_read > 0
        ? r.pages_read
        : isCompletedStatus(r.status) && r.total_pages > 0
          ? r.total_pages
          : 0;

    const detail: StatBookDetail = {
      book_id: r.book_id,
      book_name: r.book_name,
      author: r.author?.trim() || undefined,
      reading_date: dateKey || r.reading_date,
      status: r.status,
      pages_read: rowPages,
      total_pages: r.total_pages || undefined,
    };
    history.push(detail);

    const bList = bookDetailsMap.get(r.book_id) ?? [];
    bList.push(detail);
    bookDetailsMap.set(r.book_id, bList);

    const addToGroup = (
      map: Map<string, { bookIds: Set<number>; details: StatBookDetail[] }>,
      key: string
    ) => {
      const g = map.get(key) ?? { bookIds: new Set<number>(), details: [] };
      g.bookIds.add(r.book_id);
      g.details.push(detail);
      map.set(key, g);
    };

    addToGroup(authorGroups, r.author?.trim() || 'Unknown Author');
    addToGroup(pubGroups, r.publication?.trim() || 'Unknown Publisher');
    addToGroup(genreGroups, r.genere?.trim() || 'Uncategorized');

    const stLower = (r.status ?? '').toLowerCase();
    if (isCompletedStatus(r.status) && !finishedMap.has(r.book_id)) {
      finishedMap.set(r.book_id, { book_id: r.book_id, book_name: r.book_name, image: r.image });
    } else if (stLower.includes('read') && !stLower.includes('unread') && !readingMap.has(r.book_id)) {
      readingMap.set(r.book_id, { book_id: r.book_id, book_name: r.book_name, image: r.image });
    }
  }

  for (const bookId of finishedMap.keys()) {
    readingMap.delete(bookId);
  }

  const byBook: StatSlice[] = Array.from(curBookPages.entries())
    .filter(([, pages]) => pages > 0)
    .map(([bookId, pages]) => ({
      book_id: bookId,
      label: bookMeta.get(bookId)?.book_name ?? `Book #${bookId}`,
      value: pages,
      books: bookDetailsMap.get(bookId) ?? [],
    }))
    .sort((a, b) => b.value - a.value);

  const toSlices = (
    map: Map<string, { bookIds: Set<number>; details: StatBookDetail[] }>
  ): StatSlice[] =>
    Array.from(map.entries())
      .map(([label, g]) => ({
        label,
        value: g.bookIds.size,
        books: g.details,
      }))
      .sort((a, b) => b.value - a.value);

  const dailyAverage =
    totalDaysInPeriod > 0 ? Math.round((pagesRead / totalDaysInPeriod) * 10) / 10 : 0;

  return {
    pagesRead,
    pagesDiffVsPrev: pagesRead - prevPages,
    durationSeconds,
    activeDays: activeDateSet.size,
    totalDaysInPeriod,
    dailyAverage,
    byBook,
    byAuthor: toSlices(authorGroups),
    byPublisher: toSlices(pubGroups),
    byGenre: toSlices(genreGroups),
    history,
    finishedBooks: Array.from(finishedMap.values()),
    readingBooks: Array.from(readingMap.values()),
  };
}
