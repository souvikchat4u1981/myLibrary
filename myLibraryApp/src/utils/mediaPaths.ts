import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { getDatabase } from '../db/database';

export const MEDIA_ROOT = `${FileSystem.documentDirectory ?? ''}media/`;
export const BOOK_IMAGES_DIR = `${MEDIA_ROOT}bookImages/`;
export const AUTHOR_IMAGES_DIR = `${MEDIA_ROOT}authorImage/`;
export const SOFTCOPY_DIR = `${FileSystem.documentDirectory ?? ''}books/`;

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp)$/i;

function toWebpFileName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  return `${base}.webp`;
}

export function getBookCoverUri(imageName?: string | null): string | null {
  if (!imageName || !imageName.trim()) return null;
  const trimmed = imageName.trim();
  if (trimmed.startsWith('file://') || trimmed.startsWith('http')) return trimmed;
  return `${BOOK_IMAGES_DIR}${trimmed}`;
}

export function getShelfImageUri(imageName?: string | null): string | null {
  if (!imageName || !imageName.trim()) return null;
  const trimmed = imageName.trim();
  if (trimmed.startsWith('file://') || trimmed.startsWith('http')) return trimmed;
  return `${AUTHOR_IMAGES_DIR}${trimmed}`;
}

async function ensureDir(dir: string) {
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

/**
 * Compresses any local or remote image URI into a small WebP file and stores it
 * inside BOOK_IMAGES_DIR or AUTHOR_IMAGES_DIR. Returns the saved filename.
 */
export async function compressAndSaveImage(
  sourceUri: string,
  kind: 'bookImages' | 'authorImage',
  targetFileName?: string
): Promise<string> {
  const dir = kind === 'bookImages' ? BOOK_IMAGES_DIR : AUTHOR_IMAGES_DIR;
  await ensureDir(dir);

  let localSource = sourceUri;
  let tempDownload: string | null = null;

  if (sourceUri.startsWith('http://') || sourceUri.startsWith('https://')) {
    tempDownload = `${FileSystem.cacheDirectory ?? ''}dl_${Date.now()}.img`;
    const dl = await FileSystem.downloadAsync(sourceUri, tempDownload);
    localSource = dl.uri;
  }

  try {
    const maxWidth = kind === 'bookImages' ? 600 : 300;
    const manipulated = await ImageManipulator.manipulateAsync(
      localSource,
      [{ resize: { width: maxWidth } }],
      { compress: 0.72, format: ImageManipulator.SaveFormat.WEBP }
    );

    const outName = toWebpFileName(targetFileName ?? `cover_${Date.now()}.webp`);
    const destUri = `${dir}${outName}`;
    await FileSystem.copyAsync({ from: manipulated.uri, to: destUri });
    return outName;
  } finally {
    if (tempDownload) {
      FileSystem.deleteAsync(tempDownload, { idempotent: true }).catch(() => {});
    }
  }
}

async function linkWebpNameInDb(
  kind: 'bookImages' | 'authorImage',
  originalName: string,
  webpName: string
) {
  if (originalName === webpName) return;
  const db = await getDatabase();
  if (kind === 'bookImages') {
    await db.runAsync('UPDATE books SET image = ? WHERE image = ?', [webpName, originalName]);
  } else {
    await db.runAsync('UPDATE book_shelfs SET shelf_image = ? WHERE shelf_image = ?', [
      webpName,
      originalName,
    ]);
  }
}

export interface ImportControl {
  cancelled: boolean;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  matchedBooks: number;
  cancelled: boolean;
}

/**
 * Prompts user on Android to pick a folder (phone storage or mounted Google Drive)
 * and imports + compresses images to WebP (or copies EPUB/PDF soft copies).
 * Skips files that already exist locally.
 */
export async function bulkImportMediaFolder(
  kind: 'bookImages' | 'authorImage' | 'epubs',
  onProgress?: (done: number, total: number, skipped: number) => void,
  control?: ImportControl
): Promise<ImportResult> {
  if (Platform.OS !== 'android') {
    throw new Error('Folder import is supported on Android.');
  }

  const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!perm.granted) return { imported: 0, skipped: 0, matchedBooks: 0, cancelled: false };

  const targetDir =
    kind === 'bookImages'
      ? BOOK_IMAGES_DIR
      : kind === 'authorImage'
        ? AUTHOR_IMAGES_DIR
        : SOFTCOPY_DIR;

  await ensureDir(targetDir);

  const fileUris = await FileSystem.StorageAccessFramework.readDirectoryAsync(perm.directoryUri);
  let imported = 0;
  let skipped = 0;
  let matchedBooks = 0;
  const db = await getDatabase();

  for (let idx = 0; idx < fileUris.length; idx++) {
    if (control?.cancelled) {
      return { imported, skipped, matchedBooks, cancelled: true };
    }

    const safUri = fileUris[idx];
    const decoded = decodeURIComponent(safUri);
    const fileName = decoded.split('/').pop()?.split(':').pop();
    if (!fileName) continue;

    try {
      if (kind === 'epubs') {
        const lower = fileName.toLowerCase();
        const fileType = lower.endsWith('.pdf') ? 'pdf' : lower.endsWith('.epub') ? 'epub' : null;
        if (fileType) {
          const destUri = `${targetDir}${fileName}`;
          const existing = await FileSystem.getInfoAsync(destUri);
          if (existing.exists) {
            skipped++;
          } else {
            await FileSystem.StorageAccessFramework.copyAsync({ from: safUri, to: destUri });
            imported++;
          }
          const info = existing.exists ? existing : await FileSystem.getInfoAsync(destUri);
          const size = info.exists && 'size' in info ? (info.size ?? 0) : 0;
          const res = await db.runAsync(
            `UPDATE books SET
              digital_file_uri = ?,
              digital_file_size = ?,
              digital_file_type = ?,
              updated_at = datetime('now')
             WHERE digital_file_name = ? AND (digital_file_uri IS NULL OR digital_file_uri = '')`,
            [destUri, size, fileType, fileName]
          );
          if ((res.changes ?? 0) > 0) matchedBooks += res.changes;
        }
      } else if (IMAGE_EXT_RE.test(fileName)) {
        const webpName = toWebpFileName(fileName);
        const existing = await FileSystem.getInfoAsync(`${targetDir}${webpName}`);
        if (existing.exists) {
          await linkWebpNameInDb(kind, fileName, webpName);
          skipped++;
        } else {
          const tempUri = `${FileSystem.cacheDirectory ?? ''}saf_${idx}_${fileName}`;
          await FileSystem.StorageAccessFramework.copyAsync({ from: safUri, to: tempUri });
          const savedName = await compressAndSaveImage(tempUri, kind, fileName);
          await FileSystem.deleteAsync(tempUri, { idempotent: true });
          await linkWebpNameInDb(kind, fileName, savedName);
          imported++;
        }
      }
    } catch {
      // Skip unreadable entries or folders
    }
    onProgress?.(idx + 1, fileUris.length, skipped);
  }

  return { imported, skipped, matchedBooks, cancelled: false };
}

/**
 * Downloads images (compressing to WebP) or epub/pdf soft copies from a public GitHub repo folder.
 * Skips files that already exist locally.
 */
export async function importImagesFromGitHub(
  repoOrUrl: string,
  folderPath: string,
  kind: 'bookImages' | 'authorImage' | 'epubs',
  branch = 'main',
  onProgress?: (done: number, total: number, skipped: number) => void,
  control?: ImportControl
): Promise<ImportResult> {
  let ownerRepo = repoOrUrl.trim();
  let path = folderPath.trim().replace(/^\/+|\/+$/g, '');
  let ref = branch.trim() || 'main';

  const urlMatch = ownerRepo.match(/github\.com\/([^/]+\/[^/]+)(?:\/tree\/([^/]+)\/?(.*))?/i);
  if (urlMatch) {
    ownerRepo = urlMatch[1].replace(/\.git$/, '');
    if (urlMatch[2]) ref = urlMatch[2];
    if (urlMatch[3] && !path) path = urlMatch[3].replace(/^\/+|\/+$/g, '');
  }

  const apiUrl = `https://api.github.com/repos/${ownerRepo}/contents/${path}?ref=${encodeURIComponent(ref)}`;
  const res = await fetch(apiUrl, { headers: { Accept: 'application/vnd.github.v3+json' } });
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}). Make sure the repo/folder is public.`);
  }

  const entries: any[] = await res.json();
  const targetFiles = entries.filter((e) => {
    if (e.type !== 'file' || !e.download_url) return false;
    if (kind === 'epubs') return /\.(epub|pdf)$/i.test(e.name);
    return IMAGE_EXT_RE.test(e.name);
  });

  const targetDir =
    kind === 'bookImages'
      ? BOOK_IMAGES_DIR
      : kind === 'authorImage'
        ? AUTHOR_IMAGES_DIR
        : SOFTCOPY_DIR;
  await ensureDir(targetDir);

  const db = await getDatabase();
  let imported = 0;
  let skipped = 0;
  let matchedBooks = 0;

  for (let i = 0; i < targetFiles.length; i++) {
    if (control?.cancelled) {
      return { imported, skipped, matchedBooks, cancelled: true };
    }

    const file = targetFiles[i];
    try {
      if (kind === 'epubs') {
        const lower = file.name.toLowerCase();
        const fileType = lower.endsWith('.pdf') ? 'pdf' : 'epub';
        const destUri = `${SOFTCOPY_DIR}${file.name}`;
        const existing = await FileSystem.getInfoAsync(destUri);
        if (existing.exists) {
          skipped++;
        } else {
          await FileSystem.downloadAsync(file.download_url, destUri);
          imported++;
        }
        const info = existing.exists ? existing : await FileSystem.getInfoAsync(destUri);
        const size = info.exists && 'size' in info ? (info.size ?? 0) : 0;
        const upd = await db.runAsync(
          `UPDATE books SET
            digital_file_uri = ?,
            digital_file_size = ?,
            digital_file_type = ?,
            updated_at = datetime('now')
           WHERE digital_file_name = ? AND (digital_file_uri IS NULL OR digital_file_uri = '')`,
          [destUri, size, fileType, file.name]
        );
        if ((upd.changes ?? 0) > 0) matchedBooks += upd.changes;
      } else {
        const webpName = toWebpFileName(file.name);
        const existing = await FileSystem.getInfoAsync(`${targetDir}${webpName}`);
        if (existing.exists) {
          await linkWebpNameInDb(kind, file.name, webpName);
          skipped++;
        } else {
          const savedName = await compressAndSaveImage(file.download_url, kind, file.name);
          await linkWebpNameInDb(kind, file.name, savedName);
          imported++;
        }
      }
    } catch {
      // Skip individual failed downloads
    }
    onProgress?.(i + 1, targetFiles.length, skipped);
  }

  return { imported, skipped, matchedBooks, cancelled: false };
}
