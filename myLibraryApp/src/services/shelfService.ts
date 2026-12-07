import { getDatabase } from '../db/database';
import type { BookShelf } from '../types/library';

export type ShelfSortBy = 'natural' | 'name' | 'books_desc' | 'id';

export async function getShelves(
  parentShelfId = 0,
  searchQuery = '',
  sortBy: ShelfSortBy = 'natural'
): Promise<BookShelf[]> {
  const db = await getDatabase();
  const q = searchQuery.trim();

  let rows: BookShelf[];
  if (q.length > 0) {
    rows = await db.getAllAsync<BookShelf>(
      `SELECT s.*,
              (SELECT COUNT(*) FROM books b LEFT JOIN book_shelfs cs ON cs.shelf_id = b.shelf_id
               WHERE b.is_wishlist = 0 AND (b.shelf_id = s.shelf_id OR cs.parent_shelf_id = s.shelf_id)) as book_count,
              (SELECT COUNT(*) FROM book_shelfs c WHERE c.parent_shelf_id = s.shelf_id) as child_count,
              (SELECT GROUP_CONCAT(img, '|') FROM (
                SELECT b.image as img FROM books b
                LEFT JOIN book_shelfs cs ON cs.shelf_id = b.shelf_id
                WHERE b.is_wishlist = 0 AND b.image IS NOT NULL AND TRIM(b.image) != ''
                  AND (b.shelf_id = s.shelf_id OR cs.parent_shelf_id = s.shelf_id)
                ORDER BY b.book_id ASC LIMIT 3
              )) as sample_images
       FROM book_shelfs s
       WHERE s.shelf_name LIKE ?`,
      [`%${q}%`]
    );
  } else {
    rows = await db.getAllAsync<BookShelf>(
      `SELECT s.*,
              (SELECT COUNT(*) FROM books b LEFT JOIN book_shelfs cs ON cs.shelf_id = b.shelf_id
               WHERE b.is_wishlist = 0 AND (b.shelf_id = s.shelf_id OR cs.parent_shelf_id = s.shelf_id)) as book_count,
              (SELECT COUNT(*) FROM book_shelfs c WHERE c.parent_shelf_id = s.shelf_id) as child_count,
              (SELECT GROUP_CONCAT(img, '|') FROM (
                SELECT b.image as img FROM books b
                LEFT JOIN book_shelfs cs ON cs.shelf_id = b.shelf_id
                WHERE b.is_wishlist = 0 AND b.image IS NOT NULL AND TRIM(b.image) != ''
                  AND (b.shelf_id = s.shelf_id OR cs.parent_shelf_id = s.shelf_id)
                ORDER BY b.book_id ASC LIMIT 3
              )) as sample_images
       FROM book_shelfs s
       WHERE COALESCE(s.parent_shelf_id, 0) = ?`,
      [parentShelfId]
    );
  }

  if (sortBy === 'books_desc') {
    return rows.sort((a, b) => (b.book_count ?? 0) - (a.book_count ?? 0));
  }
  if (sortBy === 'id') {
    return rows.sort((a, b) => a.shelf_id - b.shelf_id);
  }
  if (sortBy === 'name') {
    return rows.sort((a, b) => a.shelf_name.localeCompare(b.shelf_name));
  }
  return rows.sort((a, b) =>
    a.shelf_name.localeCompare(b.shelf_name, undefined, { numeric: true, sensitivity: 'base' })
  );
}

export async function getAllShelvesFlat(): Promise<BookShelf[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<BookShelf>(
    `SELECT s.*,
            ps.shelf_name as parent_shelf_name,
            (SELECT COUNT(*) FROM books b WHERE b.shelf_id = s.shelf_id AND b.is_wishlist = 0) as book_count
     FROM book_shelfs s
     LEFT JOIN book_shelfs ps ON ps.shelf_id = s.parent_shelf_id`
  );
  return rows.sort((a, b) => {
    const aLabel = a.parent_shelf_name ? `${a.parent_shelf_name} ${a.shelf_name}` : a.shelf_name;
    const bLabel = b.parent_shelf_name ? `${b.parent_shelf_name} ${b.shelf_name}` : b.shelf_name;
    return aLabel.localeCompare(bLabel, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export async function saveShelf(shelf: Partial<BookShelf>): Promise<number> {
  const db = await getDatabase();
  if (shelf.shelf_id) {
    await db.runAsync(
      'UPDATE book_shelfs SET shelf_name = ?, parent_shelf_id = ?, shelf_image = ? WHERE shelf_id = ?',
      [shelf.shelf_name ?? '', shelf.parent_shelf_id ?? 0, shelf.shelf_image ?? null, shelf.shelf_id]
    );
    return shelf.shelf_id;
  }
  const res = await db.runAsync(
    'INSERT INTO book_shelfs (shelf_name, parent_shelf_id, shelf_image) VALUES (?, ?, ?)',
    [shelf.shelf_name ?? '', shelf.parent_shelf_id ?? 0, shelf.shelf_image ?? null]
  );
  return res.lastInsertRowId;
}

export async function deleteShelf(shelfId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM book_shelfs WHERE shelf_id = ?', [shelfId]);
}
