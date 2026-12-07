import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { getDatabase } from '../db/database';
import type { Book, BookFilters, ReadingStatus } from '../types/library';

const SOFTCOPY_DIR = `${FileSystem.documentDirectory ?? ''}books/`;

async function ensureSoftCopyDir() {
  const info = await FileSystem.getInfoAsync(SOFTCOPY_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(SOFTCOPY_DIR, { intermediates: true });
  }
}

export async function searchBooks(
  filters: BookFilters = {},
  limit = 50,
  offset = 0
): Promise<{ items: Book[]; total: number }> {
  const db = await getDatabase();
  const where: string[] = [];
  const params: any[] = [];

  if (filters.onlyWishlist) {
    where.push('b.is_wishlist = 1');
  } else {
    where.push('b.is_wishlist = 0');
  }

  if (filters.shelfId && filters.shelfId > 0) {
    where.push('b.shelf_id = ?');
    params.push(filters.shelfId);
  }

  if (filters.hasSoftCopy) {
    where.push("(b.digital_file_uri IS NOT NULL OR b.cloud_file_url IS NOT NULL OR (b.digital_file_name IS NOT NULL AND b.digital_file_name != ''))");
  }

  if (filters.fileType) {
    where.push('LOWER(b.digital_file_type) = ?');
    params.push(filters.fileType.toLowerCase());
  }

  if (filters.language) {
    where.push('b.language = ?');
    params.push(filters.language);
  }

  if (filters.genre) {
    where.push('b.genere = ?');
    params.push(filters.genre);
  }

  if (filters.readingStatus) {
    where.push('b.reading_status = ?');
    params.push(filters.readingStatus);
  }

  if (filters.onlyBorrowed) {
    where.push('EXISTS (SELECT 1 FROM borrow br WHERE br.book_id = b.book_id AND br.is_return = 0)');
  }

  const rawQuery = filters.query?.trim() ?? '';
  if (rawQuery.length > 0) {
    const likePattern = `%${rawQuery}%`;
    where.push(
      `(b.book_name LIKE ? OR b.book_name_in_english LIKE ? OR b.author LIKE ? OR b.publication LIKE ? OR b.genere LIKE ? OR b.isbn LIKE ? OR s.shelf_name LIKE ? OR b.tags LIKE ? OR b.series_name LIKE ? OR b.translator LIKE ?)`
    );
    params.push(
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern
    );
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  let orderBy = 'b.book_id DESC';
  if (filters.sortBy === 'name') orderBy = 'COALESCE(b.book_name_in_english, b.book_name) ASC';
  else if (filters.sortBy === 'name_desc') orderBy = 'COALESCE(b.book_name_in_english, b.book_name) DESC';
  else if (filters.sortBy === 'author') orderBy = 'COALESCE(b.author, "") ASC, b.book_name ASC';
  else if (filters.sortBy === 'price_desc') orderBy = 'COALESCE(b.price, 0) DESC';
  else if (filters.sortBy === 'price_asc') orderBy = 'COALESCE(b.price, 0) ASC';
  else if (filters.sortBy === 'pages_desc') orderBy = 'COALESCE(b.total_pages, 0) DESC';
  else if (filters.readingStatus && filters.readingStatus !== 'unread') {
    orderBy = 'COALESCE(last_reading_date, b.updated_at) DESC, b.book_id DESC';
  }

  const countRow = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) as cnt
     FROM books b
     LEFT JOIN book_shelfs s ON s.shelf_id = b.shelf_id
     ${whereSql}`,
    params
  );

  const items = await db.getAllAsync<Book>(
    `SELECT b.*,
            s.shelf_name,
            ps.shelf_name as parent_shelf_name,
            EXISTS (SELECT 1 FROM borrow br WHERE br.book_id = b.book_id AND br.is_return = 0) as is_borrowed,
            EXISTS (SELECT 1 FROM reading_log rl WHERE rl.book_id = b.book_id) as has_reading_log,
            (SELECT rl.reading_date FROM reading_log rl WHERE rl.book_id = b.book_id ORDER BY rl.reading_date DESC, rl.reading_id DESC LIMIT 1) as last_reading_date
     FROM books b
     LEFT JOIN book_shelfs s ON s.shelf_id = b.shelf_id
     LEFT JOIN book_shelfs ps ON ps.shelf_id = s.parent_shelf_id
     ${whereSql}
     ORDER BY ${orderBy}
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return { items, total: countRow?.cnt ?? 0 };
}

export async function getBookById(bookId: number): Promise<Book | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Book>(
    `SELECT b.*,
            s.shelf_name,
            ps.shelf_name as parent_shelf_name,
            EXISTS (SELECT 1 FROM borrow br WHERE br.book_id = b.book_id AND br.is_return = 0) as is_borrowed,
            EXISTS (SELECT 1 FROM reading_log rl WHERE rl.book_id = b.book_id) as has_reading_log,
            (SELECT rl.reading_date FROM reading_log rl WHERE rl.book_id = b.book_id ORDER BY rl.reading_date DESC, rl.reading_id DESC LIMIT 1) as last_reading_date
     FROM books b
     LEFT JOIN book_shelfs s ON s.shelf_id = b.shelf_id
     LEFT JOIN book_shelfs ps ON ps.shelf_id = s.parent_shelf_id
     WHERE b.book_id = ?`,
    [bookId]
  );
  return row ?? null;
}

export async function saveBook(book: Partial<Book>): Promise<number> {
  const db = await getDatabase();
  if (book.book_id) {
    await db.runAsync(
      `UPDATE books SET
        book_name = ?, book_name_in_english = ?, shelf_id = ?, author = ?,
        publication = ?, format = ?, description = ?, language = ?, price = ?,
        genere = ?, publishing_year = ?, image = ?, isbn = ?, purchase_date = ?,
        copy = ?, is_wishlist = ?, reading_status = ?, tags = ?, series_name = ?,
        series_volume = ?, series_total = ?, store_location = ?, ownership_status = ?,
        translator = ?, total_pages = ?, updated_at = datetime('now')
       WHERE book_id = ?`,
      [
        book.book_name ?? '',
        book.book_name_in_english ?? null,
        book.shelf_id ?? 0,
        book.author ?? null,
        book.publication ?? null,
        book.format ?? null,
        book.description ?? null,
        book.language ?? null,
        book.price ?? 0,
        book.genere ?? null,
        book.publishing_year ?? null,
        book.image ?? null,
        book.isbn ?? null,
        book.purchase_date ?? null,
        book.copy ?? 1,
        book.is_wishlist ?? 0,
        book.reading_status ?? 'unread',
        book.tags ?? null,
        book.series_name ?? null,
        book.series_volume ?? null,
        book.series_total ?? null,
        book.store_location ?? null,
        book.ownership_status ?? 'owned',
        book.translator ?? null,
        book.total_pages ?? 0,
        book.book_id,
      ]
    );
    return book.book_id;
  }

  const res = await db.runAsync(
    `INSERT INTO books (
      book_name, book_name_in_english, shelf_id, author, publication, format,
      description, language, price, genere, publishing_year, image, isbn,
      purchase_date, copy, is_wishlist, reading_status, tags, series_name,
      series_volume, series_total, store_location, ownership_status, translator, total_pages
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      book.book_name ?? '',
      book.book_name_in_english ?? null,
      book.shelf_id ?? 0,
      book.author ?? null,
      book.publication ?? null,
      book.format ?? null,
      book.description ?? null,
      book.language ?? null,
      book.price ?? 0,
      book.genere ?? null,
      book.publishing_year ?? null,
      book.image ?? null,
      book.isbn ?? null,
      book.purchase_date ?? new Date().toISOString(),
      book.copy ?? 1,
      book.is_wishlist ?? 0,
      book.reading_status ?? 'unread',
      book.tags ?? null,
      book.series_name ?? null,
      book.series_volume ?? null,
      book.series_total ?? null,
      book.store_location ?? null,
      book.ownership_status ?? 'owned',
      book.translator ?? null,
      book.total_pages ?? 0,
    ]
  );
  return res.lastInsertRowId;
}

export async function moveWishlistToLibrary(bookId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE books SET is_wishlist = 0, purchase_date = COALESCE(purchase_date, datetime('now')), updated_at = datetime('now') WHERE book_id = ?",
    [bookId]
  );
}

export async function updateBookCover(bookId: number, imageName: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE books SET image = ?, updated_at = datetime('now') WHERE book_id = ?",
    [imageName, bookId]
  );
}

export async function deleteBook(bookId: number): Promise<void> {
  await deleteSoftCopy(bookId);
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM borrow WHERE book_id = ?', [bookId]);
    await db.runAsync('DELETE FROM reading_log WHERE book_id = ?', [bookId]);
    await db.runAsync('DELETE FROM books WHERE book_id = ?', [bookId]);
  });
}

export async function attachSoftCopy(bookId: number): Promise<{
  attached: boolean;
  fileName?: string;
  fileType?: 'pdf' | 'epub';
  size?: number;
}> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'application/epub+zip', '*/*'],
    copyToCacheDirectory: false,
  });

  if (result.canceled || !result.assets?.length) {
    return { attached: false };
  }

  const asset = result.assets[0];
  const lower = asset.name.toLowerCase();
  const fileType: 'pdf' | 'epub' | null = lower.endsWith('.pdf')
    ? 'pdf'
    : lower.endsWith('.epub')
      ? 'epub'
      : null;

  if (!fileType) {
    throw new Error('Only .pdf and .epub files are supported.');
  }

  await ensureSoftCopyDir();
  // Remove previous soft copy if any
  await deleteSoftCopy(bookId);

  const safeName = `${bookId}_${Date.now()}.${fileType}`;
  const destUri = `${SOFTCOPY_DIR}${safeName}`;
  await FileSystem.copyAsync({ from: asset.uri, to: destUri });

  const info = await FileSystem.getInfoAsync(destUri);
  const fileSize = info.exists && 'size' in info ? (info.size ?? 0) : (asset.size ?? 0);

  const db = await getDatabase();
  await db.runAsync(
    `UPDATE books SET
      digital_file_name = ?,
      digital_file_uri = ?,
      digital_file_size = ?,
      digital_file_type = ?,
      updated_at = datetime('now')
     WHERE book_id = ?`,
    [asset.name, destUri, fileSize, fileType, bookId]
  );

  return { attached: true, fileName: asset.name, fileType, size: fileSize };
}

export async function linkCloudSoftCopy(
  bookId: number,
  cloudUrl: string,
  fileType: 'pdf' | 'epub',
  provider: string
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE books SET
      cloud_file_url = ?,
      cloud_provider = ?,
      digital_file_type = ?,
      updated_at = datetime('now')
     WHERE book_id = ?`,
    [cloudUrl.trim(), provider, fileType, bookId]
  );
}

export async function removeCloudSoftCopy(bookId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE books SET
      cloud_file_url = NULL,
      cloud_provider = NULL,
      updated_at = datetime('now')
     WHERE book_id = ?`,
    [bookId]
  );
}

export async function deleteSoftCopy(bookId: number): Promise<void> {
  const db = await getDatabase();
  const book = await db.getFirstAsync<{ digital_file_uri: string | null }>(
    'SELECT digital_file_uri FROM books WHERE book_id = ?',
    [bookId]
  );

  if (book?.digital_file_uri) {
    try {
      const info = await FileSystem.getInfoAsync(book.digital_file_uri);
      if (info.exists) {
        await FileSystem.deleteAsync(book.digital_file_uri, { idempotent: true });
      }
    } catch {
      // File already missing; still clear DB metadata
    }
  }

  await db.runAsync(
    `UPDATE books SET
      digital_file_name = NULL,
      digital_file_uri = NULL,
      digital_file_size = 0,
      digital_file_type = NULL,
      reading_progress = NULL,
      updated_at = datetime('now')
     WHERE book_id = ?`,
    [bookId]
  );
}

export async function updateReadingProgress(
  bookId: number,
  progress: string,
  status?: ReadingStatus
): Promise<void> {
  const db = await getDatabase();
  if (status) {
    await db.runAsync(
      "UPDATE books SET reading_progress = ?, reading_status = ?, updated_at = datetime('now') WHERE book_id = ?",
      [progress, status, bookId]
    );
  } else {
    await db.runAsync(
      "UPDATE books SET reading_progress = ?, updated_at = datetime('now') WHERE book_id = ?",
      [progress, bookId]
    );
  }
}

export async function getDistinctFilterOptions(): Promise<{
  genres: string[];
  languages: string[];
}> {
  const db = await getDatabase();
  const genreRows = await db.getAllAsync<{ val: string }>(
    "SELECT DISTINCT TRIM(genere) as val FROM books WHERE genere IS NOT NULL AND TRIM(genere) != '' ORDER BY val ASC"
  );
  const langRows = await db.getAllAsync<{ val: string }>(
    "SELECT DISTINCT TRIM(language) as val FROM books WHERE language IS NOT NULL AND TRIM(language) != '' ORDER BY val ASC"
  );
  return {
    genres: genreRows.map((r) => r.val),
    languages: langRows.map((r) => r.val),
  };
}

export async function getDistinctBookFieldOptions(): Promise<{
  authors: string[];
  publications: string[];
  genres: string[];
}> {
  const db = await getDatabase();
  const [authorRows, pubRows, genreRows] = await Promise.all([
    db.getAllAsync<{ val: string }>(
      "SELECT DISTINCT TRIM(author) as val FROM books WHERE author IS NOT NULL AND TRIM(author) != '' ORDER BY val COLLATE NOCASE ASC"
    ),
    db.getAllAsync<{ val: string }>(
      "SELECT DISTINCT TRIM(publication) as val FROM books WHERE publication IS NOT NULL AND TRIM(publication) != '' ORDER BY val COLLATE NOCASE ASC"
    ),
    db.getAllAsync<{ val: string }>(
      "SELECT DISTINCT TRIM(genere) as val FROM books WHERE genere IS NOT NULL AND TRIM(genere) != '' ORDER BY val COLLATE NOCASE ASC"
    ),
  ]);
  return {
    authors: authorRows.map((r) => r.val),
    publications: pubRows.map((r) => r.val),
    genres: genreRows.map((r) => r.val),
  };
}

export async function getSearchHistory(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ query: string }>(
    'SELECT query FROM search_history ORDER BY searched_at DESC LIMIT 8'
  );
  return rows.map((r) => r.query);
}

export async function addSearchHistory(query: string): Promise<void> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return;
  const db = await getDatabase();
  await db.runAsync(
    "INSERT OR REPLACE INTO search_history (query, searched_at) VALUES (?, datetime('now'))",
    [trimmed]
  );
}

export async function clearSearchHistory(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM search_history');
}
