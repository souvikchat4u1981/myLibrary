import { getDatabase } from '../db/database';
import type { BorrowRecord } from '../types/library';
import { getLocalDateString } from '../utils/dateUtils';

export async function getBorrows(onlyActive = false): Promise<BorrowRecord[]> {
  const db = await getDatabase();
  const where = onlyActive ? 'WHERE br.is_return = 0' : '';
  return db.getAllAsync<BorrowRecord>(
    `SELECT br.*, b.book_name, b.book_name_in_english, b.author
     FROM borrow br
     LEFT JOIN books b ON b.book_id = br.book_id
     ${where}
     ORDER BY br.is_return ASC, br.borrow_date DESC`
  );
}

export async function addBorrow(record: {
  book_id: number;
  borrow_by: string;
  borrow_date?: string;
  return_date?: string;
  comment?: string;
}): Promise<number> {
  const db = await getDatabase();
  const res = await db.runAsync(
    `INSERT INTO borrow (borrow_by, book_id, borrow_date, return_date, is_return, comment)
     VALUES (?, ?, ?, ?, 0, ?)`,
    [
      record.borrow_by,
      record.book_id,
      record.borrow_date ?? getLocalDateString(),
      record.return_date ?? null,
      record.comment ?? null,
    ]
  );
  return res.lastInsertRowId;
}

export async function markBorrowReturned(borrowId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE borrow SET is_return = 1, return_date = COALESCE(return_date, ?) WHERE borrow_id = ?',
    [getLocalDateString(), borrowId]
  );
}

export async function updateBorrow(
  borrowId: number,
  updates: {
    borrow_by: string;
    borrow_date?: string | null;
    return_date?: string | null;
    is_return: number;
    comment?: string | null;
  }
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE borrow SET borrow_by = ?, borrow_date = ?, return_date = ?, is_return = ?, comment = ? WHERE borrow_id = ?`,
    [
      updates.borrow_by,
      updates.borrow_date ?? null,
      updates.return_date ?? null,
      updates.is_return ? 1 : 0,
      updates.comment ?? null,
      borrowId,
    ]
  );
}

export async function deleteBorrow(borrowId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM borrow WHERE borrow_id = ?', [borrowId]);
}
