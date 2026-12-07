import * as SQLite from 'expo-sqlite';
import { DB_CONFIG, DB_NAME } from '../config/dbConfig';
import { MIGRATIONS } from './migrations';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

interface SeedPayload {
  book_shelfs: any[];
  books: any[];
  borrow: any[];
  configurations: any[];
  reading_log: any[];
  book_notes?: any[];
}

function detectFileType(fileName?: string | null): 'pdf' | 'epub' | null {
  if (!fileName) return null;
  const lower = fileName.toLowerCase().trim();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.epub')) return 'epub';
  return null;
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (!initPromise) {
    initPromise = initializeDatabase();
  }
  return initPromise;
}

async function initializeDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await runMigrations(db);

  if (DB_CONFIG.seedMode === 'existing') {
    await seedIfNeeded(db);
  }

  await syncBookReadingStatusFromLogs(db, true);

  dbInstance = db;
  return db;
}

export async function syncBookReadingStatusFromLogs(
  db: SQLite.SQLiteDatabase,
  onlyUnread = false
): Promise<void> {
  const extraWhere = onlyUnread
    ? "AND (books.reading_status IS NULL OR books.reading_status = '' OR books.reading_status = 'unread')"
    : '';
  await db.execAsync(`
    UPDATE books
    SET reading_status = COALESCE(
      (
        SELECT
          CASE
            WHEN LOWER(rl.status) LIKE '%complet%' OR LOWER(rl.status) LIKE '%finish%' THEN 'completed'
            WHEN LOWER(rl.status) LIKE '%hold%' OR LOWER(rl.status) LIKE '%paus%' THEN 'paused'
            WHEN LOWER(rl.status) LIKE '%gave%' THEN 'gave_up'
            WHEN LOWER(rl.status) LIKE '%unread%' OR LOWER(rl.status) LIKE '%to read%' THEN 'unread'
            WHEN LOWER(rl.status) LIKE '%read%' THEN 'reading'
            ELSE books.reading_status
          END
        FROM reading_log rl
        WHERE rl.book_id = books.book_id
        ORDER BY rl.reading_date DESC, rl.reading_id DESC
        LIMIT 1
      ),
      reading_status
    )
    WHERE EXISTS (SELECT 1 FROM reading_log rl WHERE rl.book_id = books.book_id) ${extraWhere};
  `);
}

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  let currentVersion = row?.user_version ?? 0;

  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      await migration.up(db);
      await db.execAsync(`PRAGMA user_version = ${migration.version};`);
      currentVersion = migration.version;
    }
  }
}

const CURRENT_SEED_VERSION = '2';

async function seedIfNeeded(db: SQLite.SQLiteDatabase): Promise<void> {
  const seedVer = await db.getFirstAsync<{ config_value: string }>(
    "SELECT config_value FROM configurations WHERE config_name = 'seed_version' LIMIT 1"
  );
  if (seedVer?.config_value === CURRENT_SEED_VERSION) return;

  const seeded = await db.getFirstAsync<{ config_value: string }>(
    "SELECT config_value FROM configurations WHERE config_name = 'seed_completed' LIMIT 1"
  );
  const bookCount = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) as cnt FROM books');
  const alreadyHasData = seeded?.config_value === 'true' || (bookCount?.cnt ?? 0) > 0;

  // Lazy-load bundled JSON seed so empty builds don't evaluate it unless needed
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const seedData: SeedPayload = require('../../assets/seed_data.json');
  await importPayloadIntoDb(db, seedData, alreadyHasData);
}

export async function importPayloadIntoDb(
  db: SQLite.SQLiteDatabase,
  payload: SeedPayload,
  insertIgnoreOnly = false
): Promise<void> {
  const verb = insertIgnoreOnly ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  await db.withTransactionAsync(async () => {
    for (const s of payload.book_shelfs ?? []) {
      await db.runAsync(
        `${verb} INTO book_shelfs (shelf_id, shelf_name, parent_shelf_id, user_id, shelf_image)
         VALUES (?, ?, ?, ?, ?)`,
        [s.shelf_id, s.shelf_name, s.parent_shelf_id ?? 0, s.user_id ?? null, s.shelf_image ?? null]
      );
    }

    for (const b of payload.books ?? []) {
      const fileType = b.digital_file_type ?? detectFileType(b.digital_file_name);
      await db.runAsync(
        `${verb} INTO books (
          book_id, book_name, shelf_id, author, publication, format, description,
          language, price, genere, publishing_year, image, isbn, purchase_date,
          book_name_in_english, copy, digital_file_name, digital_file_uri,
          digital_file_size, digital_file_type, cloud_file_url, cloud_provider,
          reading_progress, reading_status, is_wishlist
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          b.book_id,
          b.book_name,
          b.shelf_id ?? 0,
          b.author ?? null,
          b.publication ?? null,
          b.format ?? null,
          b.description ?? null,
          b.language ?? null,
          b.price ?? 0,
          b.genere ?? null,
          b.publishing_year ?? null,
          b.image ?? null,
          b.isbn ?? null,
          b.purchase_date ?? null,
          b.book_name_in_english ?? null,
          b.copy ?? 1,
          b.digital_file_name ?? null,
          b.digital_file_uri ?? null,
          b.digital_file_size ?? 0,
          fileType,
          b.cloud_file_url ?? null,
          b.cloud_provider ?? null,
          b.reading_progress ?? null,
          b.reading_status ?? 'unread',
          b.is_wishlist ?? 0,
        ]
      );
    }

    for (const br of payload.borrow ?? []) {
      await db.runAsync(
        `${verb} INTO borrow (borrow_id, borrow_by, book_id, borrow_date, return_date, is_return, comment)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          br.borrow_id,
          br.borrow_by,
          br.book_id,
          br.borrow_date ?? null,
          br.return_date ?? null,
          br.is_return ? 1 : 0,
          br.comment ?? null,
        ]
      );
    }

    for (const cfg of payload.configurations ?? []) {
      await db.runAsync(
        `${verb} INTO configurations (config_id, config_name, config_value)
         VALUES (?, ?, ?)`,
        [cfg.config_id, cfg.config_name, cfg.config_value]
      );
    }

    for (const rl of payload.reading_log ?? []) {
      await db.runAsync(
        `${verb} INTO reading_log (reading_id, book_id, reading_date, status, notes, pages_read, duration_seconds, start_page, end_page)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rl.reading_id,
          rl.book_id,
          rl.reading_date,
          rl.status ?? 'Reading',
          rl.notes ?? null,
          rl.pages_read ?? 0,
          rl.duration_seconds ?? 0,
          rl.start_page ?? 0,
          rl.end_page ?? 0,
        ]
      );
    }

    for (const bn of payload.book_notes ?? []) {
      await db.runAsync(
        `${verb} INTO book_notes (note_id, book_id, note_type, content, page_number, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          bn.note_id,
          bn.book_id,
          bn.note_type ?? 'note',
          bn.content,
          bn.page_number ?? null,
          bn.created_at ?? new Date().toISOString(),
        ]
      );
    }

    await db.runAsync(
      "INSERT OR REPLACE INTO configurations (config_name, config_value) VALUES ('seed_completed', 'true')"
    );
    await db.runAsync(
      "INSERT OR REPLACE INTO configurations (config_name, config_value) VALUES ('seed_version', ?)",
      [CURRENT_SEED_VERSION]
    );

    await syncBookReadingStatusFromLogs(db, false);
  });

  try {
    await db.execAsync("INSERT INTO books_fts(books_fts) VALUES ('rebuild');");
  } catch {
    // Ignore if FTS5 is unavailable
  }
}

export async function exportDatabaseAsJson(): Promise<SeedPayload> {
  const db = await getDatabase();
  const [book_shelfs, books, borrow, configurations, reading_log, book_notes] = await Promise.all([
    db.getAllAsync('SELECT * FROM book_shelfs'),
    db.getAllAsync('SELECT * FROM books'),
    db.getAllAsync('SELECT * FROM borrow'),
    db.getAllAsync('SELECT * FROM configurations'),
    db.getAllAsync('SELECT * FROM reading_log'),
    db.getAllAsync('SELECT * FROM book_notes'),
  ]);
  return { book_shelfs, books, borrow, configurations, reading_log, book_notes };
}

export async function clearAllData(): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM reading_log;
      DELETE FROM borrow;
      DELETE FROM books;
      DELETE FROM book_shelfs;
      DELETE FROM search_history;
      DELETE FROM configurations WHERE config_name != 'seed_completed';
    `);
  });
  try {
    await db.execAsync("INSERT INTO books_fts(books_fts) VALUES ('rebuild');");
  } catch {
    // Ignore
  }
}
