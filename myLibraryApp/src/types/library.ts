export interface BookShelf {
  shelf_id: number;
  shelf_name: string;
  parent_shelf_id: number | null;
  user_id: number | null;
  shelf_image: string | null;
  book_count?: number;
  child_count?: number;
  sample_images?: string | null;
  parent_shelf_name?: string | null;
}

export type ReadingStatus = 'unread' | 'reading' | 'completed' | 'paused' | 'gave_up';

export type OwnershipStatus = 'owned' | 'loaned' | 'sold' | 'donated' | 'lost';

export interface Book {
  book_id: number;
  book_name: string;
  book_name_in_english: string | null;
  shelf_id: number;
  author: string | null;
  publication: string | null;
  format: string | null;
  description: string | null;
  language: string | null;
  price: number | null;
  genere: string | null;
  publishing_year: string | null;
  image: string | null;
  isbn: string | null;
  purchase_date: string | null;
  copy: number;
  digital_file_name: string | null;
  digital_file_uri: string | null;
  digital_file_size: number;
  digital_file_type: 'pdf' | 'epub' | null;
  cloud_file_url?: string | null;
  cloud_provider?: string | null;
  reading_progress: string | null;
  reading_status: ReadingStatus;
  is_wishlist: number;
  total_pages?: number;
  current_page?: number;
  rating?: number;
  review?: string | null;
  tags?: string | null;
  series_name?: string | null;
  series_volume?: number | null;
  series_total?: number | null;
  store_location?: string | null;
  ownership_status?: OwnershipStatus;
  translator?: string | null;
  progress_mode?: 'pages' | 'percent';
  shelf_name?: string;
  parent_shelf_name?: string;
  is_borrowed?: number;
  last_reading_date?: string | null;
  has_reading_log?: number;
}

export interface BorrowRecord {
  borrow_id: number;
  borrow_by: string;
  book_id: number;
  borrow_date: string | null;
  return_date: string | null;
  is_return: number;
  comment: string | null;
  book_name?: string;
  book_name_in_english?: string | null;
  author?: string | null;
}

export interface ReadingLogEntry {
  reading_id: number;
  book_id: number;
  reading_date: string;
  status: string | null;
  notes: string | null;
  pages_read: number;
  duration_seconds: number;
  start_page?: number;
  end_page?: number;
  book_name?: string;
  author?: string | null;
  publication?: string | null;
  total_pages?: number;
  image?: string | null;
  rating?: number;
  read_number?: number;
}

export interface BookNote {
  note_id: number;
  book_id: number;
  note_type: 'note' | 'quote';
  content: string;
  page_number: number | null;
  created_at: string;
  book_name?: string;
  author?: string | null;
}

export interface BookFilters {
  query?: string;
  shelfId?: number | null;
  hasSoftCopy?: boolean;
  fileType?: 'pdf' | 'epub' | null;
  language?: string | null;
  genre?: string | null;
  readingStatus?: ReadingStatus | null;
  onlyBorrowed?: boolean;
  onlyWishlist?: boolean;
  sortBy?: 'recent' | 'name' | 'name_desc' | 'author' | 'price_desc' | 'price_asc' | 'pages_desc';
}
