import { File, FileMode, Paths } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import { inflateSync, strFromU8 } from 'fflate';
import { exportDatabaseAsJson, getDatabase, importPayloadIntoDb } from '../db/database';
import { AUTHOR_IMAGES_DIR, BOOK_IMAGES_DIR, SOFTCOPY_DIR } from './mediaPaths';

export interface BackupControl {
  cancelled: boolean;
}

export class BackupCancelledError extends Error {
  constructor() {
    super('Backup operation cancelled.');
    this.name = 'BackupCancelledError';
  }
}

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

  close() {
    try {
      this.handle.close();
    } catch {
      // Ignore already-closed handle
    }
  }
}

async function addFolderStreaming(
  writer: StreamingZipWriter,
  zipPrefix: string,
  dirUri: string,
  onProgress?: (done: number, total: number) => void,
  control?: BackupControl
): Promise<number> {
  const info = await FileSystem.getInfoAsync(dirUri);
  if (!info.exists) return 0;

  const files = await FileSystem.readDirectoryAsync(dirUri);
  let count = 0;
  for (let i = 0; i < files.length; i++) {
    if (control?.cancelled) throw new BackupCancelledError();
    const name = files[i];
    try {
      await writer.addFileUri(`${zipPrefix}/${name}`, `${dirUri}${name}`);
      count++;
      if (i % 25 === 0 || i === files.length - 1) {
        onProgress?.(i + 1, files.length);
      }
    } catch (err) {
      if (err instanceof BackupCancelledError) throw err;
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
  onProgress?: (msg: string) => void,
  control?: BackupControl
): Promise<{ uri: string; imageCount: number; softCopyCount: number }> {
  onProgress?.('Exporting database...');
  const dbJson = await exportDatabaseAsJson();
  if (control?.cancelled) throw new BackupCancelledError();
  const dbBytes = utf8Encode(JSON.stringify(dbJson));

  const outFile = new File(Paths.cache, `mylibrary_full_backup_${Date.now()}.zip`);
  const writer = new StreamingZipWriter(outFile);

  try {
    await writer.addBytes('database.json', dbBytes);
    if (control?.cancelled) throw new BackupCancelledError();

    onProgress?.('Packing book cover images...');
    const bookImgCount = await addFolderStreaming(
      writer,
      'media/bookImages',
      BOOK_IMAGES_DIR,
      (done, total) => onProgress?.(`Packing book covers (${done}/${total})...`),
      control
    );

    onProgress?.('Packing author/shelf images...');
    const authorImgCount = await addFolderStreaming(
      writer,
      'media/authorImage',
      AUTHOR_IMAGES_DIR,
      (done, total) => onProgress?.(`Packing author images (${done}/${total})...`),
      control
    );

    let softCopyCount = 0;
    if (includeSoftCopies) {
      onProgress?.('Packing EPUB / PDF soft copies...');
      softCopyCount = await addFolderStreaming(
        writer,
        'media/books',
        SOFTCOPY_DIR,
        (done, total) => onProgress?.(`Packing soft copies (${done}/${total})...`),
        control
      );
    }

    if (control?.cancelled) throw new BackupCancelledError();
    onProgress?.('Finalizing .zip archive...');
    await writer.finalize();

    return { uri: outFile.uri, imageCount: bookImgCount + authorImgCount, softCopyCount };
  } catch (err) {
    writer.close();
    FileSystem.deleteAsync(outFile.uri, { idempotent: true }).catch(() => {});
    throw err;
  }
}

interface CentralEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

async function readChunked(
  handle: ReturnType<File['open']>,
  offset: number,
  length: number
): Promise<Uint8Array> {
  handle.offset = offset;
  if (length <= 4 * 1024 * 1024) {
    return handle.readBytes(length);
  }
  const out = new Uint8Array(length);
  let pos = 0;
  const CHUNK = 1024 * 1024;
  while (pos < length) {
    const part = await handle.readBytes(Math.min(CHUNK, length - pos));
    if (part.length === 0) break;
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

async function parseZipCentralDirectory(
  handle: ReturnType<File['open']>,
  fileSize: number
): Promise<CentralEntry[]> {
  const tailLen = Math.min(fileSize, 65557);
  const tailStart = fileSize - tailLen;
  const tail = await readChunked(handle, tailStart, tailLen);
  const dvTail = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);

  let eocdIdx = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (dvTail.getUint32(i, true) === 0x06054b50) {
      eocdIdx = i;
      break;
    }
  }
  if (eocdIdx === -1) {
    throw new Error('Invalid backup zip: End of Central Directory not found.');
  }

  const cdSize = dvTail.getUint32(eocdIdx + 12, true);
  const cdOffset = dvTail.getUint32(eocdIdx + 16, true);
  const cdBuf = await readChunked(handle, cdOffset, cdSize);
  const dv = new DataView(cdBuf.buffer, cdBuf.byteOffset, cdBuf.byteLength);

  const entries: CentralEntry[] = [];
  let p = 0;
  while (p + 46 <= cdBuf.length) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const compressedSize = dv.getUint32(p + 20, true);
    const uncompressedSize = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localHeaderOffset = dv.getUint32(p + 42, true);
    const name = strFromU8(cdBuf.subarray(p + 46, p + 46 + nameLen));
    entries.push({ name, method, compressedSize, uncompressedSize, localHeaderOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readZipEntryBytes(
  handle: ReturnType<File['open']>,
  entry: CentralEntry
): Promise<Uint8Array> {
  const lfh = await readChunked(handle, entry.localHeaderOffset, 30);
  const dv = new DataView(lfh.buffer, lfh.byteOffset, lfh.byteLength);
  if (dv.getUint32(0, true) !== 0x04034b50) {
    throw new Error(`Corrupt zip entry: ${entry.name}`);
  }
  const nameLen = dv.getUint16(26, true);
  const extraLen = dv.getUint16(28, true);
  const dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen;

  const raw =
    entry.compressedSize > 0
      ? await readChunked(handle, dataOffset, entry.compressedSize)
      : new Uint8Array(0);

  if (entry.method === 0) return raw;
  if (entry.method === 8) return inflateSync(raw);
  throw new Error(`Unsupported zip compression method (${entry.method}) for ${entry.name}`);
}

export async function restoreBackupArchive(
  fileUri: string,
  fileName: string,
  onProgress?: (msg: string) => void,
  control?: BackupControl
): Promise<{ restoredImages: number; restoredBooks: number }> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.json')) {
    onProgress?.('Restoring database JSON...');
    let content: string;
    try {
      content = await FileSystem.readAsStringAsync(fileUri);
    } catch {
      const resp = await fetch(fileUri);
      content = await resp.text();
    }
    const parsed = JSON.parse(content);
    const db = await getDatabase();
    await importPayloadIntoDb(db, parsed);
    return { restoredImages: 0, restoredBooks: 0 };
  }

  onProgress?.('Copying .zip backup to cache...');
  const tempFile = new File(Paths.cache, `restore_tmp_${Date.now()}.zip`);
  await FileSystem.copyAsync({ from: fileUri, to: tempFile.uri });

  const handle = tempFile.open(FileMode.ReadOnly);
  try {
    const fileSize = tempFile.size ?? 0;
    onProgress?.('Reading .zip index...');
    const allEntries = await parseZipCentralDirectory(handle, fileSize);
    const entries = allEntries.filter((e) => !e.name.endsWith('/'));

    const dbEntry = entries.find((e) => e.name === 'database.json');
    if (!dbEntry) {
      throw new Error('Invalid backup zip: database.json not found.');
    }

    onProgress?.('Restoring SQLite database...');
    const dbBytes = await readZipEntryBytes(handle, dbEntry);
    const dbText = strFromU8(dbBytes);
    const db = await getDatabase();
    await importPayloadIntoDb(db, JSON.parse(dbText));

    await ensureDir(BOOK_IMAGES_DIR);
    await ensureDir(AUTHOR_IMAGES_DIR);
    await ensureDir(SOFTCOPY_DIR);

    let restoredImages = 0;
    let restoredBooks = 0;
    for (let i = 0; i < entries.length; i++) {
      if (control?.cancelled) throw new BackupCancelledError();
      const entry = entries[i];
      if (i % 25 === 0 || i === entries.length - 1) {
        onProgress?.(`Restoring files (${i + 1}/${entries.length})...`);
      }
      if (entry.name.startsWith('media/bookImages/')) {
        const imgName = entry.name.replace('media/bookImages/', '');
        if (!imgName) continue;
        const bytes = await readZipEntryBytes(handle, entry);
        const dest = new File(`${BOOK_IMAGES_DIR}${imgName}`);
        dest.create({ overwrite: true });
        dest.write(bytes);
        restoredImages++;
      } else if (entry.name.startsWith('media/authorImage/')) {
        const imgName = entry.name.replace('media/authorImage/', '');
        if (!imgName) continue;
        const bytes = await readZipEntryBytes(handle, entry);
        const dest = new File(`${AUTHOR_IMAGES_DIR}${imgName}`);
        dest.create({ overwrite: true });
        dest.write(bytes);
        restoredImages++;
      } else if (entry.name.startsWith('media/books/')) {
        const fName = entry.name.replace('media/books/', '');
        if (!fName) continue;
        const bytes = await readZipEntryBytes(handle, entry);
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
  } finally {
    handle.close();
    FileSystem.deleteAsync(tempFile.uri, { idempotent: true }).catch(() => {});
  }
}
