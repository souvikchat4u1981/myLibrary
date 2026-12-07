import type { SQLiteDatabase } from 'expo-sqlite';

export interface Migration {
  version: number;
  name: string;
  up: (db: SQLiteDatabase) => Promise<void>;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema_and_mobile_columns',
    up: async (db) => {
      await db.execAsync(`
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS book_shelfs (
          shelf_id INTEGER PRIMARY KEY AUTOINCREMENT,
          shelf_name TEXT NOT NULL,
          parent_shelf_id INTEGER DEFAULT 0,
          user_id INTEGER,
          shelf_image TEXT,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS books (
          book_id INTEGER PRIMARY KEY AUTOINCREMENT,
          book_name TEXT NOT NULL,
          shelf_id INTEGER NOT NULL DEFAULT 0,
          author TEXT,
          publication TEXT,
          format TEXT,
          description TEXT,
          language TEXT,
          price REAL DEFAULT 0,
          genere TEXT,
          publishing_year TEXT,
          image TEXT,
          isbn TEXT,
          purchase_date TEXT,
          book_name_in_english TEXT,
          copy INTEGER NOT NULL DEFAULT 1,
          digital_file_name TEXT,
          digital_file_uri TEXT,
          digital_file_size INTEGER NOT NULL DEFAULT 0,
          digital_file_type TEXT,
          reading_progress TEXT,
          reading_status TEXT NOT NULL DEFAULT 'unread',
          is_wishlist INTEGER NOT NULL DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS borrow (
          borrow_id INTEGER PRIMARY KEY AUTOINCREMENT,
          borrow_by TEXT NOT NULL,
          book_id INTEGER NOT NULL,
          borrow_date TEXT,
          return_date TEXT,
          is_return INTEGER NOT NULL DEFAULT 0,
          comment TEXT
        );

        CREATE TABLE IF NOT EXISTS configurations (
          config_id INTEGER PRIMARY KEY AUTOINCREMENT,
          config_name TEXT NOT NULL,
          config_value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS reading_log (
          reading_id INTEGER PRIMARY KEY AUTOINCREMENT,
          book_id INTEGER NOT NULL,
          reading_date TEXT NOT NULL,
          status TEXT DEFAULT 'Reading',
          notes TEXT,
          pages_read INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS search_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          query TEXT NOT NULL UNIQUE,
          searched_at TEXT DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_books_shelf ON books(shelf_id);
        CREATE INDEX IF NOT EXISTS idx_books_author ON books(author);
        CREATE INDEX IF NOT EXISTS idx_books_genre ON books(genere);
        CREATE INDEX IF NOT EXISTS idx_books_lang ON books(language);
        CREATE INDEX IF NOT EXISTS idx_books_isbn ON books(isbn);
        CREATE INDEX IF NOT EXISTS idx_shelves_parent ON book_shelfs(parent_shelf_id);
        CREATE INDEX IF NOT EXISTS idx_borrow_book ON borrow(book_id);
        CREATE INDEX IF NOT EXISTS idx_reading_book ON reading_log(book_id);
      `);
    },
  },
  {
    version: 2,
    name: 'fts5_book_search_index',
    up: async (db) => {
      try {
        await db.execAsync(`
          CREATE VIRTUAL TABLE IF NOT EXISTS books_fts USING fts5(
            book_name,
            book_name_in_english,
            author,
            publication,
            genere,
            isbn,
            content='books',
            content_rowid='book_id'
          );

          CREATE TRIGGER IF NOT EXISTS books_ai AFTER INSERT ON books BEGIN
            INSERT INTO books_fts(rowid, book_name, book_name_in_english, author, publication, genere, isbn)
            VALUES (new.book_id, new.book_name, new.book_name_in_english, new.author, new.publication, new.genere, new.isbn);
          END;

          CREATE TRIGGER IF NOT EXISTS books_ad AFTER DELETE ON books BEGIN
            INSERT INTO books_fts(books_fts, rowid, book_name, book_name_in_english, author, publication, genere, isbn)
            VALUES ('delete', old.book_id, old.book_name, old.book_name_in_english, old.author, old.publication, old.genere, old.isbn);
          END;

          CREATE TRIGGER IF NOT EXISTS books_au AFTER UPDATE ON books BEGIN
            INSERT INTO books_fts(books_fts, rowid, book_name, book_name_in_english, author, publication, genere, isbn)
            VALUES ('delete', old.book_id, old.book_name, old.book_name_in_english, old.author, old.publication, old.genere, old.isbn);
            INSERT INTO books_fts(rowid, book_name, book_name_in_english, author, publication, genere, isbn)
            VALUES (new.book_id, new.book_name, new.book_name_in_english, new.author, new.publication, new.genere, new.isbn);
          END;

          INSERT INTO books_fts(books_fts) VALUES ('rebuild');
        `);
      } catch {
        // Fallback: devices without FTS5 will still use indexed LIKE queries.
      }
    },
  },
  {
    version: 3,
    name: 'reading_tracker_and_notes',
    up: async (db) => {
      const addColIfMissing = async (table: string, colDef: string) => {
        try {
          await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${colDef};`);
        } catch {
          // Column already exists
        }
      };

      await addColIfMissing('books', 'total_pages INTEGER NOT NULL DEFAULT 0');
      await addColIfMissing('books', 'current_page INTEGER NOT NULL DEFAULT 0');
      await addColIfMissing('books', 'rating REAL NOT NULL DEFAULT 0');
      await addColIfMissing('books', 'review TEXT');

      await addColIfMissing('reading_log', 'duration_seconds INTEGER NOT NULL DEFAULT 0');
      await addColIfMissing('reading_log', 'start_page INTEGER NOT NULL DEFAULT 0');
      await addColIfMissing('reading_log', 'end_page INTEGER NOT NULL DEFAULT 0');

      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS book_notes (
          note_id INTEGER PRIMARY KEY AUTOINCREMENT,
          book_id INTEGER NOT NULL,
          note_type TEXT NOT NULL DEFAULT 'note',
          content TEXT NOT NULL,
          page_number INTEGER,
          created_at TEXT DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_book_notes_book ON book_notes(book_id);
        CREATE INDEX IF NOT EXISTS idx_reading_date ON reading_log(reading_date);
      `);
    },
  },
  {
    version: 4,
    name: 'series_tags_ownership_translator',
    up: async (db) => {
      const addColIfMissing = async (table: string, colDef: string) => {
        try {
          await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${colDef};`);
        } catch {
          // Column already exists
        }
      };

      await addColIfMissing('books', 'tags TEXT');
      await addColIfMissing('books', 'series_name TEXT');
      await addColIfMissing('books', 'series_volume INTEGER');
      await addColIfMissing('books', 'series_total INTEGER');
      await addColIfMissing('books', 'store_location TEXT');
      await addColIfMissing('books', "ownership_status TEXT NOT NULL DEFAULT 'owned'");
      await addColIfMissing('books', 'translator TEXT');
      await addColIfMissing('books', "progress_mode TEXT NOT NULL DEFAULT 'pages'");
    },
  },
  {
    version: 5,
    name: 'sync_book_reading_status_from_logs',
    up: async (db) => {
      await db.execAsync(`
        UPDATE books
        SET reading_status = COALESCE(
          (
            SELECT
              CASE
                WHEN LOWER(rl.status) LIKE '%complet%' OR LOWER(rl.status) LIKE '%finish%' THEN 'completed'
                WHEN LOWER(rl.status) LIKE '%hold%' OR LOWER(rl.status) LIKE '%paus%' THEN 'paused'
                WHEN LOWER(rl.status) LIKE '%gave%' THEN 'gave_up'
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
        WHERE EXISTS (SELECT 1 FROM reading_log rl WHERE rl.book_id = books.book_id);
      `);
    },
  },
  {
    version: 6,
    name: 'add_cloud_softcopy_columns',
    up: async (db) => {
      for (const colDef of ['cloud_file_url TEXT', 'cloud_provider TEXT']) {
        try {
          await db.execAsync(`ALTER TABLE books ADD COLUMN ${colDef};`);
        } catch {
          // Column already exists
        }
      }
    },
  },
];
