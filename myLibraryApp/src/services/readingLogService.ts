import { getDatabase } from '../db/database';
import type { BookNote, ReadingLogEntry } from '../types/library';

export interface ReadingStats {
  streakDays: number;
  totalMinutes: number;
  totalPages: number;
  todayPages: number;
  dailyPagesGoal: number;
  completedThisYear: number;
  yearlyGoal: number;
}

export async function getReadingLogs(monthPrefix?: string): Promise<ReadingLogEntry[]> {
  const db = await getDatabase();
  const rows = monthPrefix
    ? await db.getAllAsync<ReadingLogEntry>(
        `SELECT rl.*, b.book_name, b.author, b.image, b.rating
         FROM reading_log rl
         LEFT JOIN books b ON b.book_id = rl.book_id
         WHERE rl.reading_date LIKE ?
         ORDER BY rl.reading_date DESC, rl.reading_id DESC`,
        [`${monthPrefix}%`]
      )
    : await db.getAllAsync<ReadingLogEntry>(
        `SELECT rl.*, b.book_name, b.author, b.image, b.rating
         FROM reading_log rl
         LEFT JOIN books b ON b.book_id = rl.book_id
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
      entry.reading_date ?? new Date().toISOString().slice(0, 10),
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
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayRow = await db.getFirstAsync<{ pages: number }>(
    'SELECT COALESCE(SUM(pages_read), 0) as pages FROM reading_log WHERE reading_date LIKE ?',
    [`${todayStr}%`]
  );

  const dateRows = await db.getAllAsync<{ d: string }>(
    'SELECT DISTINCT SUBSTR(reading_date, 1, 10) as d FROM reading_log ORDER BY d DESC LIMIT 120'
  );

  let streakDays = 0;
  if (dateRows.length > 0) {
    const dateSet = new Set(dateRows.map((r) => r.d));
    const cursor = new Date();
    const todayStr = cursor.toISOString().slice(0, 10);
    if (!dateSet.has(todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (dateSet.has(cursor.toISOString().slice(0, 10))) {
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
