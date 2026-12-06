import * as FileSystem from 'expo-file-system/legacy';
import JSZip from 'jszip';
import { exportDatabaseAsJson, getDatabase, importPayloadIntoDb } from '../db/database';
import { AUTHOR_IMAGES_DIR, BOOK_IMAGES_DIR, SOFTCOPY_DIR } from './mediaPaths';

async function ensureDir(dir: string) {
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

async function addFolderToZip(
  zipFolder: JSZip | null,
  dirUri: string,
  onStep?: (name: string) => void
): Promise<number> {
  if (!zipFolder) return 0;
  const info = await FileSystem.getInfoAsync(dirUri);
  if (!info.exists) return 0;

  const files = await FileSystem.readDirectoryAsync(dirUri);
  let count = 0;
  for (const name of files) {
    try {
      const base64 = await FileSystem.readAsStringAsync(`${dirUri}${name}`, {
        encoding: FileSystem.EncodingType.Base64,
      });
      zipFolder.file(name, base64, { base64: true });
      count++;
      onStep?.(name);
    } catch {
      // Skip unreadable entries
    }
  }
  return count;
}

export async function createFullBackupZip(
  includeSoftCopies = false,
  onProgress?: (msg: string) => void
): Promise<{ uri: string; imageCount: number; softCopyCount: number }> {
  onProgress?.('Exporting database...');
  const dbJson = await exportDatabaseAsJson();

  const zip = new JSZip();
  zip.file('database.json', JSON.stringify(dbJson));

  onProgress?.('Packing book cover images...');
  const bookImgCount = await addFolderToZip(zip.folder('media/bookImages'), BOOK_IMAGES_DIR);

  onProgress?.('Packing author/shelf images...');
  const authorImgCount = await addFolderToZip(zip.folder('media/authorImage'), AUTHOR_IMAGES_DIR);

  let softCopyCount = 0;
  if (includeSoftCopies) {
    onProgress?.('Packing EPUB / PDF soft copies...');
    softCopyCount = await addFolderToZip(zip.folder('media/books'), SOFTCOPY_DIR);
  }

  onProgress?.('Building .zip archive...');
  const zipBase64 = await zip.generateAsync({ type: 'base64' });
  const outUri = `${FileSystem.cacheDirectory ?? ''}mylibrary_full_backup_${Date.now()}.zip`;
  await FileSystem.writeAsStringAsync(outUri, zipBase64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return { uri: outUri, imageCount: bookImgCount + authorImgCount, softCopyCount };
}

export async function restoreBackupArchive(
  fileUri: string,
  fileName: string,
  onProgress?: (msg: string) => void
): Promise<{ restoredImages: number; restoredBooks: number }> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.json')) {
    onProgress?.('Restoring database JSON...');
    const content = await FileSystem.readAsStringAsync(fileUri);
    const parsed = JSON.parse(content);
    const db = await getDatabase();
    await importPayloadIntoDb(db, parsed);
    return { restoredImages: 0, restoredBooks: 0 };
  }

  onProgress?.('Reading .zip backup...');
  const zipBase64 = await FileSystem.readAsStringAsync(fileUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const zip = await JSZip.loadAsync(zipBase64, { base64: true });

  const dbFile = zip.file('database.json');
  if (!dbFile) {
    throw new Error('Invalid backup zip: database.json not found.');
  }

  onProgress?.('Restoring SQLite database...');
  const dbText = await dbFile.async('string');
  const db = await getDatabase();
  await importPayloadIntoDb(db, JSON.parse(dbText));

  await ensureDir(BOOK_IMAGES_DIR);
  await ensureDir(AUTHOR_IMAGES_DIR);
  await ensureDir(SOFTCOPY_DIR);

  let restoredImages = 0;
  let restoredBooks = 0;
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  for (const entry of entries) {
    if (entry.name.startsWith('media/bookImages/')) {
      const imgName = entry.name.replace('media/bookImages/', '');
      if (!imgName) continue;
      const b64 = await entry.async('base64');
      await FileSystem.writeAsStringAsync(`${BOOK_IMAGES_DIR}${imgName}`, b64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      restoredImages++;
    } else if (entry.name.startsWith('media/authorImage/')) {
      const imgName = entry.name.replace('media/authorImage/', '');
      if (!imgName) continue;
      const b64 = await entry.async('base64');
      await FileSystem.writeAsStringAsync(`${AUTHOR_IMAGES_DIR}${imgName}`, b64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      restoredImages++;
    } else if (entry.name.startsWith('media/books/')) {
      const fileName = entry.name.replace('media/books/', '');
      if (!fileName) continue;
      const b64 = await entry.async('base64');
      const destUri = `${SOFTCOPY_DIR}${fileName}`;
      await FileSystem.writeAsStringAsync(destUri, b64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await db.runAsync(
        'UPDATE books SET digital_file_uri = ? WHERE digital_file_uri LIKE ?',
        [destUri, `%/${fileName}`]
      );
      restoredBooks++;
    }
  }

  return { restoredImages, restoredBooks };
}
