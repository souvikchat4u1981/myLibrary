import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getDatabase } from '../db/database';

export interface DashboardSummary {
  totalBooks: number;
  totalCopies: number;
  totalValue: number;
  softCopyCount: number;
  pdfCount: number;
  epubCount: number;
  totalSoftCopyBytes: number;
  activeBorrows: number;
  wishlistCount: number;
  completedCount: number;
  readingCount: number;
  unreadCount: number;
}

export interface BreakdownRow {
  label: string;
  bookCount: number;
  totalValue: number;
  softCopyCount: number;
}

export type BreakdownDimension =
  | 'author'
  | 'genere'
  | 'language'
  | 'publication'
  | 'shelf'
  | 'year'
  | 'translator'
  | 'series_name';

export interface AnnualRewindData {
  year: number;
  booksCompleted: number;
  totalPages: number;
  totalHours: number;
  topAuthor: string | null;
  topGenre: string | null;
  avgRating: number;
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const db = await getDatabase();
  const stats = await db.getFirstAsync<any>(`
    SELECT
      COUNT(CASE WHEN is_wishlist = 0 THEN 1 END) as totalBooks,
      COALESCE(SUM(CASE WHEN is_wishlist = 0 THEN copy ELSE 0 END), 0) as totalCopies,
      COALESCE(SUM(CASE WHEN is_wishlist = 0 THEN COALESCE(price, 0) ELSE 0 END), 0) as totalValue,
      COUNT(CASE WHEN is_wishlist = 0 AND (digital_file_uri IS NOT NULL OR (digital_file_name IS NOT NULL AND digital_file_name != '')) THEN 1 END) as softCopyCount,
      COUNT(CASE WHEN is_wishlist = 0 AND LOWER(digital_file_type) = 'pdf' THEN 1 END) as pdfCount,
      COUNT(CASE WHEN is_wishlist = 0 AND LOWER(digital_file_type) = 'epub' THEN 1 END) as epubCount,
      COALESCE(SUM(COALESCE(digital_file_size, 0)), 0) as totalSoftCopyBytes,
      COUNT(CASE WHEN is_wishlist = 1 THEN 1 END) as wishlistCount,
      COUNT(CASE WHEN is_wishlist = 0 AND reading_status = 'completed' THEN 1 END) as completedCount,
      COUNT(CASE WHEN is_wishlist = 0 AND reading_status = 'reading' THEN 1 END) as readingCount,
      COUNT(CASE WHEN is_wishlist = 0 AND reading_status = 'unread' THEN 1 END) as unreadCount
    FROM books
  `);

  const borrowRow = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM borrow WHERE is_return = 0'
  );

  return {
    totalBooks: stats?.totalBooks ?? 0,
    totalCopies: stats?.totalCopies ?? 0,
    totalValue: stats?.totalValue ?? 0,
    softCopyCount: stats?.softCopyCount ?? 0,
    pdfCount: stats?.pdfCount ?? 0,
    epubCount: stats?.epubCount ?? 0,
    totalSoftCopyBytes: stats?.totalSoftCopyBytes ?? 0,
    activeBorrows: borrowRow?.cnt ?? 0,
    wishlistCount: stats?.wishlistCount ?? 0,
    completedCount: stats?.completedCount ?? 0,
    readingCount: stats?.readingCount ?? 0,
    unreadCount: stats?.unreadCount ?? 0,
  };
}

export async function getBreakdownReport(dimension: BreakdownDimension): Promise<BreakdownRow[]> {
  const db = await getDatabase();

  if (dimension === 'shelf') {
    return db.getAllAsync<BreakdownRow>(`
      SELECT
        COALESCE(s.shelf_name, 'Unassigned') as label,
        COUNT(b.book_id) as bookCount,
        COALESCE(SUM(COALESCE(b.price, 0)), 0) as totalValue,
        COUNT(CASE WHEN b.digital_file_uri IS NOT NULL OR (b.digital_file_name IS NOT NULL AND b.digital_file_name != '') THEN 1 END) as softCopyCount
      FROM books b
      LEFT JOIN book_shelfs s ON s.shelf_id = b.shelf_id
      WHERE b.is_wishlist = 0
      GROUP BY b.shelf_id
      ORDER BY bookCount DESC
    `);
  }

  const colMap: Record<Exclude<BreakdownDimension, 'shelf'>, string> = {
    author: "COALESCE(NULLIF(TRIM(author), ''), 'Unknown Author')",
    genere: "COALESCE(NULLIF(TRIM(genere), ''), 'Uncategorized')",
    language: "COALESCE(NULLIF(TRIM(language), ''), 'Unspecified')",
    publication: "COALESCE(NULLIF(TRIM(publication), ''), 'Unknown Publisher')",
    year: "COALESCE(NULLIF(TRIM(publishing_year), ''), 'Unknown Year')",
    translator: "COALESCE(NULLIF(TRIM(translator), ''), 'No Translator')",
    series_name: "COALESCE(NULLIF(TRIM(series_name), ''), 'Standalone')",
  };

  const expr = colMap[dimension];
  return db.getAllAsync<BreakdownRow>(`
    SELECT
      ${expr} as label,
      COUNT(book_id) as bookCount,
      COALESCE(SUM(COALESCE(price, 0)), 0) as totalValue,
      COUNT(CASE WHEN digital_file_uri IS NOT NULL OR (digital_file_name IS NOT NULL AND digital_file_name != '') THEN 1 END) as softCopyCount
    FROM books
    WHERE is_wishlist = 0
    GROUP BY ${expr}
    ORDER BY bookCount DESC
  `);
}

export async function getMonthlySpendReport(): Promise<{ month: string; books: number; spend: number }[]> {
  const db = await getDatabase();
  return db.getAllAsync(`
    SELECT
      SUBSTR(purchase_date, 1, 7) as month,
      COUNT(*) as books,
      COALESCE(SUM(COALESCE(price, 0)), 0) as spend
    FROM books
    WHERE is_wishlist = 0 AND purchase_date IS NOT NULL AND purchase_date != ''
    GROUP BY SUBSTR(purchase_date, 1, 7)
    ORDER BY month DESC
    LIMIT 24
  `);
}

export async function getMonthlyReadingTrends(): Promise<
  { month: string; pages: number; minutes: number; sessions: number }[]
> {
  const db = await getDatabase();
  return db.getAllAsync(`
    SELECT
      SUBSTR(reading_date, 1, 7) as month,
      COALESCE(SUM(pages_read), 0) as pages,
      ROUND(COALESCE(SUM(duration_seconds), 0) / 60.0) as minutes,
      COUNT(*) as sessions
    FROM reading_log
    WHERE reading_date IS NOT NULL AND reading_date != ''
    GROUP BY SUBSTR(reading_date, 1, 7)
    ORDER BY month DESC
    LIMIT 12
  `);
}

export async function getAnnualRewind(year = new Date().getFullYear()): Promise<AnnualRewindData> {
  const db = await getDatabase();
  const prefix = `${year}%`;

  const logAgg = await db.getFirstAsync<{ booksCompleted: number; totalPages: number; totalSec: number }>(
    `SELECT
       COUNT(DISTINCT CASE WHEN LOWER(status) LIKE '%complet%' OR LOWER(status) LIKE '%finish%' THEN book_id END) as booksCompleted,
       COALESCE(SUM(pages_read), 0) as totalPages,
       COALESCE(SUM(duration_seconds), 0) as totalSec
     FROM reading_log
     WHERE reading_date LIKE ?`,
    [prefix]
  );

  const topAuthorRow = await db.getFirstAsync<{ author: string }>(
    `SELECT b.author FROM reading_log rl
     JOIN books b ON b.book_id = rl.book_id
     WHERE rl.reading_date LIKE ? AND b.author IS NOT NULL AND TRIM(b.author) != ''
     GROUP BY b.author ORDER BY COUNT(*) DESC LIMIT 1`,
    [prefix]
  );

  const topGenreRow = await db.getFirstAsync<{ genere: string }>(
    `SELECT b.genere FROM reading_log rl
     JOIN books b ON b.book_id = rl.book_id
     WHERE rl.reading_date LIKE ? AND b.genere IS NOT NULL AND TRIM(b.genere) != ''
     GROUP BY b.genere ORDER BY COUNT(*) DESC LIMIT 1`,
    [prefix]
  );

  const ratingRow = await db.getFirstAsync<{ avgR: number }>(
    'SELECT COALESCE(AVG(rating), 0) as avgR FROM books WHERE rating > 0'
  );

  return {
    year,
    booksCompleted: logAgg?.booksCompleted ?? 0,
    totalPages: logAgg?.totalPages ?? 0,
    totalHours: Math.round(((logAgg?.totalSec ?? 0) / 3600) * 10) / 10,
    topAuthor: topAuthorRow?.author ?? null,
    topGenre: topGenreRow?.genere ?? null,
    avgRating: Math.round((ratingRow?.avgR ?? 0) * 10) / 10,
  };
}

export async function exportReportAsPdf(
  title: string,
  headers: string[],
  rows: (string | number)[][]
): Promise<void> {
  const headerHtml = headers.map((h) => `<th>${escapeHtml(String(h))}</th>`).join('');
  const bodyHtml = rows
    .map(
      (r) =>
        `<tr>${r.map((cell) => `<td>${escapeHtml(String(cell ?? ''))}</td>`).join('')}</tr>`
    )
    .join('');

  const html = `
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: sans-serif; padding: 20px; color: #1f2937; }
          h1 { font-size: 20px; margin-bottom: 4px; }
          p { color: #6b7280; font-size: 12px; margin-top: 0; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
          th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }
          th { background-color: #f3f4f6; font-weight: bold; }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(title)}</h1>
        <p>Generated on ${new Date().toLocaleDateString()} • Total rows: ${rows.length}</p>
        <table>
          <thead><tr>${headerHtml}</tr></thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </body>
    </html>
  `;

  const result = await Print.printToFileAsync({ html, base64: true });
  const safeName = title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'report';
  if (result.base64) {
    const shareUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? ''}${safeName}_${Date.now()}.pdf`;
    await FileSystem.writeAsStringAsync(shareUri, result.base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    await Sharing.shareAsync(shareUri, { mimeType: 'application/pdf', dialogTitle: title });
  } else {
    await Print.printAsync({ html });
  }
}

export async function exportReportAsCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): Promise<void> {
  const csvCell = (val: string | number) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((r) => r.map(csvCell).join(',')),
  ];
  const fileUri = `${FileSystem.cacheDirectory ?? ''}${filename}.csv`;
  await FileSystem.writeAsStringAsync(fileUri, '\uFEFF' + lines.join('\n'), {
    encoding: FileSystem.EncodingType.UTF8,
  });
  await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: filename });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
