import { File, FileMode, Paths } from 'expo-file-system';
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

// Precomputed CRC32 table
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function updateCrc32(crc: number, bytes: Uint8Array): number {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function utf8Encode(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

interface ZipEntryMeta {
  nameBytes: Uint8Array;
  crc: number;
  size: number;
  offset: number;
}

class StreamingZipWriter {
  private handle: ReturnType<File['open']>;
  private offset = 0;
  private entries: ZipEntryMeta[] = [];

  constructor(outFile: File) {
    outFile.create({ overwrite: true });
    this.handle = outFile.open(FileMode.Truncate);
  }

  private async writeChunk(bytes: Uint8Array) {
    await this.handle.writeBytes(bytes);
    this.offset += bytes.length;
  }

  async addBytes(zipPath: string, data: Uint8Array) {
    const nameBytes = utf8Encode(zipPath);
    const crc = updateCrc32(0, data);
    const size = data.length;
    const localOffset = this.offset;

    const header = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(header.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true); // UTF-8 filename
    dv.setUint16(8, 0, true); // STORE (no compression)
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0x5421, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, size, true);
    dv.setUint32(22, size, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);
    header.set(nameBytes, 30);

    await this.writeChunk(header);
    if (size > 0) {
      await this.writeChunk(data);
    }

    this.entries.push({ nameBytes, crc, size, offset: localOffset });
  }

  async addFileUri(zipPath: string, fileUri: string) {
    const src = new File(fileUri);
    const fileSize = src.size ?? 0;
    const CHUNK_SIZE = 1024 * 1024; // 1 MB

    if (fileSize <= 4 * CHUNK_SIZE) {
      const data = await src.bytes();
      await this.addBytes(zipPath, data);
      return;
    }

    // Large file: pass 1 computes CRC32 in 1 MB chunks, pass 2 streams bytes
    let crc = 0;
    const r1 = src.open(FileMode.ReadOnly);
    try {
      let remaining = fileSize;
      while (remaining > 0) {
        const chunk = await r1.readBytes(Math.min(CHUNK_SIZE, remaining));
        if (chunk.length === 0) break;
        crc = updateCrc32(crc, chunk);
        remaining -= chunk.length;
      }
    } finally {
      r1.close();
    }

    const nameBytes = utf8Encode(zipPath);
    const localOffset = this.offset;
    const header = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(header.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, 0, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0x5421, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, fileSize, true);
    dv.setUint32(22, fileSize, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);
    header.set(nameBytes, 30);
    await this.writeChunk(header);

    const r2 = src.open(FileMode.ReadOnly);
    try {
      let remaining = fileSize;
      while (remaining > 0) {
        const chunk = await r2.readBytes(Math.min(CHUNK_SIZE, remaining));
        if (chunk.length === 0) break;
        await this.writeChunk(chunk);
        remaining -= chunk.length;
      }
    } finally {
      r2.close();
    }

    this.entries.push({ nameBytes, crc, size: fileSize, offset: localOffset });
  }

  async finalize() {
    const cdStart = this.offset;
    for (const e of this.entries) {
      const cd = new Uint8Array(46 + e.nameBytes.length);
      const dv = new DataView(cd.buffer);
      dv.setUint32(0, 0x02014b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 20, true);
      dv.setUint16(8, 0x0800, true);
      dv.setUint16(10, 0, true);
      dv.setUint16(12, 0, true);
      dv.setUint16(14, 0x5421, true);
      dv.setUint32(16, e.crc, true);
      dv.setUint32(20, e.size, true);
      dv.setUint32(24, e.size, true);
      dv.setUint16(28, e.nameBytes.length, true);
      dv.setUint16(30, 0, true);
      dv.setUint16(32, 0, true);
      dv.setUint16(34, 0, true);
      dv.setUint16(36, 0, true);
      dv.setUint32(38, 0, true);
      dv.setUint32(42, e.offset, true);
      cd.set(e.nameBytes, 46);
      await this.writeChunk(cd);
    }

    const cdSize = this.offset - cdStart;
    const eocd = new Uint8Array(22);
    const dv = new DataView(eocd.buffer);
    dv.setUint32(0, 0x06054b50, true);
    dv.setUint16(4, 0, true);
    dv.setUint16(6, 0, true);
    dv.setUint16(8, this.entries.length, true);
    dv.setUint16(10, this.entries.length, true);
    dv.setUint32(12, cdSize, true);
    dv.setUint32(16, cdStart, true);
    dv.setUint16(20, 0, true);
    await this.writeChunk(eocd);

    this.handle.close();
  }
}

async function addFolderStreaming(
  writer: StreamingZipWriter,
  zipPrefix: string,
  dirUri: string,
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const info = await FileSystem.getInfoAsync(dirUri);
  if (!info.exists) return 0;

  const files = await FileSystem.readDirectoryAsync(dirUri);
  let count = 0;
  for (let i = 0; i < files.length; i++) {
    const name = files[i];
    try {
      await writer.addFileUri(`${zipPrefix}/${name}`, `${dirUri}${name}`);
      count++;
      if (i % 25 === 0 || i === files.length - 1) {
        onProgress?.(i + 1, files.length);
      }
    } catch {
      // Skip unreadable entries
    }
  }
  return count;
}

export async function createDatabaseJsonBackup(
  onProgress?: (msg: string) => void
): Promise<{ uri: string }> {
  onProgress?.('Exporting database...');
  const dbJson = await exportDatabaseAsJson();
  const outUri = `${FileSystem.cacheDirectory ?? ''}mylibrary_db_backup_${Date.now()}.json`;
  await FileSystem.writeAsStringAsync(outUri, JSON.stringify(dbJson));
  return { uri: outUri };
}

export async function createFullBackupZip(
  includeSoftCopies = false,
  onProgress?: (msg: string) => void
): Promise<{ uri: string; imageCount: number; softCopyCount: number }> {
  onProgress?.('Exporting database...');
  const dbJson = await exportDatabaseAsJson();
  const dbBytes = utf8Encode(JSON.stringify(dbJson));

  const outFile = new File(Paths.cache, `mylibrary_full_backup_${Date.now()}.zip`);
  const writer = new StreamingZipWriter(outFile);

  await writer.addBytes('database.json', dbBytes);

  onProgress?.('Packing book cover images...');
  const bookImgCount = await addFolderStreaming(
    writer,
    'media/bookImages',
    BOOK_IMAGES_DIR,
    (done, total) => onProgress?.(`Packing book covers (${done}/${total})...`)
  );

  onProgress?.('Packing author/shelf images...');
  const authorImgCount = await addFolderStreaming(
    writer,
    'media/authorImage',
    AUTHOR_IMAGES_DIR,
    (done, total) => onProgress?.(`Packing author images (${done}/${total})...`)
  );

  let softCopyCount = 0;
  if (includeSoftCopies) {
    onProgress?.('Packing EPUB / PDF soft copies...');
    softCopyCount = await addFolderStreaming(
      writer,
      'media/books',
      SOFTCOPY_DIR,
      (done, total) => onProgress?.(`Packing soft copies (${done}/${total})...`)
    );
  }

  onProgress?.('Finalizing .zip archive...');
  await writer.finalize();

  return { uri: outFile.uri, imageCount: bookImgCount + authorImgCount, softCopyCount };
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
  const zipBytes = await new File(fileUri).bytes();
  const zip = await JSZip.loadAsync(zipBytes);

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
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (i % 25 === 0 || i === entries.length - 1) {
      onProgress?.(`Restoring files (${i + 1}/${entries.length})...`);
    }
    if (entry.name.startsWith('media/bookImages/')) {
      const imgName = entry.name.replace('media/bookImages/', '');
      if (!imgName) continue;
      const bytes = await entry.async('uint8array');
      const dest = new File(`${BOOK_IMAGES_DIR}${imgName}`);
      dest.create({ overwrite: true });
      dest.write(bytes);
      restoredImages++;
    } else if (entry.name.startsWith('media/authorImage/')) {
      const imgName = entry.name.replace('media/authorImage/', '');
      if (!imgName) continue;
      const bytes = await entry.async('uint8array');
      const dest = new File(`${AUTHOR_IMAGES_DIR}${imgName}`);
      dest.create({ overwrite: true });
      dest.write(bytes);
      restoredImages++;
    } else if (entry.name.startsWith('media/books/')) {
      const fName = entry.name.replace('media/books/', '');
      if (!fName) continue;
      const bytes = await entry.async('uint8array');
      const destUri = `${SOFTCOPY_DIR}${fName}`;
      const dest = new File(destUri);
      dest.create({ overwrite: true });
      dest.write(bytes);
      await db.runAsync(
        'UPDATE books SET digital_file_uri = ? WHERE digital_file_uri LIKE ?',
        [destUri, `%/${fName}`]
      );
      restoredBooks++;
    }
  }

  return { restoredImages, restoredBooks };
}
