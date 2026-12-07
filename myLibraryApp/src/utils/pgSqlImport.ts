import * as FileSystem from 'expo-file-system/legacy';
import { getDatabase, importPayloadIntoDb } from '../db/database';

const TABLE_COLS: Record<string, string[]> = {
  book_shelfs: ['shelf_id', 'shelf_name', 'parent_shelf_id', 'user_id', 'shelf_image'],
  books: [
    'book_id',
    'book_name',
    'shelf_id',
    'author',
    'publication',
    'format',
    'description',
    'language',
    'price',
    'genere',
    'publishing_year',
    'image',
    'isbn',
    'purchase_date',
    'book_name_in_english',
    'copy',
    'digital_file_name',
  ],
  borrow: ['borrow_id', 'borrow_by', 'book_id', 'borrow_date', 'return_date', 'is_return', 'comment'],
  configurations: ['config_id', 'config_name', 'config_value'],
  reading_log: ['reading_id', 'book_id', 'reading_date', 'status', 'notes'],
};

function parseSqlValues(valuesStr: string): any[] {
  const result: any[] = [];
  let i = 0;
  const n = valuesStr.length;

  while (i < n) {
    while (i < n && (valuesStr[i] === ' ' || valuesStr[i] === '\t' || valuesStr[i] === '\r' || valuesStr[i] === '\n')) {
      i++;
    }
    if (i >= n) break;

    if (valuesStr[i] === "'") {
      i++;
      let buf = '';
      while (i < n) {
        const ch = valuesStr[i];
        if (ch === "'") {
          if (i + 1 < n && valuesStr[i + 1] === "'") {
            buf += "'";
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          buf += ch;
          i++;
        }
      }
      result.push(buf);
    } else {
      const start = i;
      while (i < n && valuesStr[i] !== ',') i++;
      const token = valuesStr.slice(start, i).trim();
      const upper = token.toUpperCase();
      if (upper === 'NULL') result.push(null);
      else if (upper === 'TRUE') result.push(1);
      else if (upper === 'FALSE') result.push(0);
      else if (/^-?\d+(\.\d+)?$/.test(token)) result.push(Number(token));
      else result.push(token);
    }

    while (i < n && (valuesStr[i] === ' ' || valuesStr[i] === '\t' || valuesStr[i] === '\r' || valuesStr[i] === '\n')) {
      i++;
    }
    if (i < n && valuesStr[i] === ',') i++;
  }
  return result;
}

function iterSqlStatements(text: string): string[] {
  const statements: string[] = [];
  let buf = '';
  let inQuote = false;
  let i = 0;
  const n = text.length;

  while (i < n) {
    const ch = text[i];
    if (!inQuote && ch === '-' && i + 1 < n && text[i + 1] === '-') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    buf += ch;
    if (ch === "'") {
      if (inQuote && i + 1 < n && text[i + 1] === "'") {
        buf += "'";
        i += 2;
        continue;
      }
      inQuote = !inQuote;
    } else if (ch === ';' && !inQuote) {
      const stmt = buf.trim();
      buf = '';
      if (stmt) statements.push(stmt);
    }
    i++;
  }
  return statements;
}

const INSERT_RE = /^INSERT INTO public\.(\w+)\s+VALUES\s*\(([\s\S]*)\);\s*$/;

export async function importPostgresSqlDump(
  fileUri: string,
  insertIgnoreOnly = false
): Promise<{ books: number; shelves: number; borrows: number; logs: number }> {
  let localUri = fileUri;
  let tempCacheUri: string | null = null;

  if (fileUri.startsWith('http://') || fileUri.startsWith('https://')) {
    const driveMatch = fileUri.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
    const downloadUrl = driveMatch
      ? `https://drive.usercontent.google.com/download?id=${driveMatch[1]}&export=download&confirm=t`
      : fileUri;
    tempCacheUri = `${FileSystem.cacheDirectory ?? ''}import_dump_${Date.now()}.sql`;
    await FileSystem.downloadAsync(downloadUrl, tempCacheUri);
    localUri = tempCacheUri;
  } else if (fileUri.startsWith('content://')) {
    tempCacheUri = `${FileSystem.cacheDirectory ?? ''}import_dump_${Date.now()}.sql`;
    await FileSystem.copyAsync({ from: fileUri, to: tempCacheUri });
    localUri = tempCacheUri;
  }

  try {
    const text = await FileSystem.readAsStringAsync(localUri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    const head = text.slice(0, 600).toLowerCase();
    if (head.includes('<!doctype html') || head.includes('<html')) {
      if (head.includes('accounts.google.com')) {
        throw new Error(
          'This Google Drive file is private. Set sharing to "Anyone with the link" or use "Pick .sql from Google Drive / Phone".'
        );
      }
      throw new Error('URL returned an HTML webpage instead of a .sql file.');
    }
    return await parseAndImportSqlText(text, insertIgnoreOnly);
  } finally {
    if (tempCacheUri) {
      FileSystem.deleteAsync(tempCacheUri, { idempotent: true }).catch(() => {});
    }
  }
}

async function parseAndImportSqlText(
  text: string,
  insertIgnoreOnly: boolean
): Promise<{ books: number; shelves: number; borrows: number; logs: number }> {

  const payload: Record<string, any[]> = {
    book_shelfs: [],
    books: [],
    borrow: [],
    configurations: [],
    reading_log: [],
  };

  for (const stmt of iterSqlStatements(text)) {
    const m = stmt.match(INSERT_RE);
    if (!m) continue;
    const [, table, valuesStr] = m;
    const cols = TABLE_COLS[table];
    if (!cols) continue;
    const vals = parseSqlValues(valuesStr);
    if (vals.length !== cols.length) continue;

    const row: Record<string, any> = {};
    cols.forEach((col, idx) => {
      row[col] = vals[idx];
    });
    payload[table].push(row);
  }

  if (payload.books.length === 0 && payload.book_shelfs.length === 0) {
    throw new Error('No INSERT INTO public.books/book_shelfs statements found in this .sql file.');
  }

  const db = await getDatabase();
  await importPayloadIntoDb(db, payload as any, insertIgnoreOnly);

  return {
    books: payload.books.length,
    shelves: payload.book_shelfs.length,
    borrows: payload.borrow.length,
    logs: payload.reading_log.length,
  };
}
