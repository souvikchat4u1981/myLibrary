import * as FileSystem from 'expo-file-system/legacy';
import { getDatabase } from '../db/database';
import { SOFTCOPY_DIR } from './mediaPaths';

export type CloudProvider = 'gdrive' | 'onedrive' | 'supabase' | 'r2' | 'url';

export interface SupabaseStorageConfig {
  url: string;
  key: string;
  bucket: string;
}

export interface CloudBookFile {
  name: string;
  url: string;
  fileType: 'pdf' | 'epub';
  size: number;
}

const CLOUD_CACHE_DIR = `${FileSystem.cacheDirectory ?? ''}cloud_books/`;

async function ensureDir(dir: string) {
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

export function detectCloudProvider(rawUrl: string): CloudProvider {
  const u = rawUrl.toLowerCase();
  if (u.includes('drive.google.com') || u.includes('docs.google.com')) return 'gdrive';
  if (u.includes('1drv.ms') || u.includes('onedrive.live.com') || u.includes('sharepoint.com')) {
    return 'onedrive';
  }
  if (u.includes('supabase.co') || u.includes('supabase.in')) return 'supabase';
  if (u.includes('.r2.dev') || u.includes('r2.cloudflarestorage.com')) return 'r2';
  return 'url';
}

export function inferFileTypeFromUrl(rawUrl: string): 'pdf' | 'epub' | null {
  const clean = rawUrl.split('?')[0].toLowerCase();
  if (clean.endsWith('.epub')) return 'epub';
  if (clean.endsWith('.pdf')) return 'pdf';
  return null;
}

export function extractGoogleDriveFileId(url: string): string | null {
  const m1 = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m1?.[1]) return m1[1];
  const m2 = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2?.[1] && !url.includes('/folders/')) return m2[1];
  return null;
}

export function extractGoogleDriveFolderId(url: string): string | null {
  const m = url.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return m?.[1] ?? null;
}

function encodeOneDriveShareToken(shareUrl: string): string {
  // Base64url encode without padding, prefixed with "u!"
  const b64 = btoa(unescape(encodeURIComponent(shareUrl)))
    .replace(/=+$/, '')
    .replace(/\//g, '_')
    .replace(/\+/g, '-');
  return `u!${b64}`;
}

export function resolveDirectDownloadUrl(rawUrl: string, provider?: CloudProvider): string {
  const url = rawUrl.trim();
  const prov = provider ?? detectCloudProvider(url);

  if (prov === 'gdrive') {
    const id = extractGoogleDriveFileId(url);
    if (id) return `https://drive.google.com/uc?export=download&id=${id}`;
  }

  if (prov === 'onedrive') {
    if (url.includes('1drv.ms/') || url.includes('onedrive.live.com/')) {
      try {
        const token = encodeOneDriveShareToken(url);
        return `https://api.onedrive.com/v1.0/shares/${token}/root/content`;
      } catch {
        // Fallback to download=1 param
      }
    }
    return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
  }

  if (url.includes('dropbox.com/')) {
    return url.replace(/[?&]dl=0\b/, '?dl=1').includes('dl=1')
      ? url.replace(/[?&]dl=0\b/, '?dl=1')
      : url.includes('?')
        ? `${url}&dl=1`
        : `${url}?dl=1`;
  }

  return url;
}

export async function downloadCloudBookToCache(
  bookId: number,
  cloudUrl: string,
  fileType: 'pdf' | 'epub',
  provider?: CloudProvider,
  onProgress?: (pct: number) => void
): Promise<string> {
  await ensureDir(CLOUD_CACHE_DIR);
  const cacheUri = `${CLOUD_CACHE_DIR}book_${bookId}.${fileType}`;

  const existing = await FileSystem.getInfoAsync(cacheUri);
  if (existing.exists && 'size' in existing && (existing.size ?? 0) > 1024) {
    return cacheUri;
  }

  const prov = provider ?? detectCloudProvider(cloudUrl);
  let directUrl = resolveDirectDownloadUrl(cloudUrl, prov);
  let headers: Record<string, string> | undefined;
  if (prov === 'supabase') {
    const cfg = await getSupabaseConfig();
    if (cfg?.key) {
      headers = { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` };
    }
  }

  const runDownload = async (urlToFetch: string) => {
    const task = FileSystem.createDownloadResumable(
      urlToFetch,
      cacheUri,
      headers ? { headers } : {},
      (prog) => {
        if (prog.totalBytesExpectedToWrite > 0 && onProgress) {
          onProgress(
            Math.min(99, Math.round((prog.totalBytesWritten / prog.totalBytesExpectedToWrite) * 100))
          );
        }
      }
    );
    return task.downloadAsync();
  };

  await runDownload(directUrl);

  // Google Drive large-file confirmation HTML check
  if (prov === 'gdrive') {
    const info = await FileSystem.getInfoAsync(cacheUri);
    if (info.exists && 'size' in info && (info.size ?? 0) < 120_000) {
      try {
        const head = await FileSystem.readAsStringAsync(cacheUri, { length: 4000 });
        if (head.includes('<html') || head.includes('<!DOCTYPE')) {
          const id = extractGoogleDriveFileId(cloudUrl);
          const confirmMatch = head.match(/name="confirm"\s+value="([^"]+)"/i);
          const uuidMatch = head.match(/name="uuid"\s+value="([^"]+)"/i);
          if (id) {
            const params = new URLSearchParams({ export: 'download', id });
            if (confirmMatch?.[1]) params.set('confirm', confirmMatch[1]);
            if (uuidMatch?.[1]) params.set('uuid', uuidMatch[1]);
            directUrl = `https://drive.usercontent.google.com/download?${params.toString()}`;
            await runDownload(directUrl);
          }
        }
      } catch {
        // Binary file, not HTML
      }
    }
  }

  // Fallback to public URL if authenticated endpoint fails on a public bucket
  if (prov === 'supabase' && cloudUrl.includes('/object/authenticated/')) {
    const info = await FileSystem.getInfoAsync(cacheUri);
    let looksInvalid = !info.exists || ('size' in info && (info.size ?? 0) < 500);
    if (!looksInvalid) {
      try {
        const head = await FileSystem.readAsStringAsync(cacheUri, { length: 200 });
        if (head.trim().startsWith('{') && head.includes('error')) looksInvalid = true;
      } catch {
        // Binary file
      }
    }
    if (looksInvalid) {
      const publicUrl = cloudUrl.replace('/object/authenticated/', '/object/public/');
      await runDownload(publicUrl);
    }
  }

  const finalInfo = await FileSystem.getInfoAsync(cacheUri);
  if (!finalInfo.exists || ('size' in finalInfo && (finalInfo.size ?? 0) < 100)) {
    throw new Error('Could not download file from cloud. Make sure link sharing is enabled.');
  }
  onProgress?.(100);
  return cacheUri;
}

export async function saveCachedCloudBookOffline(
  bookId: number,
  cachedUri: string,
  fileType: 'pdf' | 'epub',
  displayName: string
): Promise<string> {
  await ensureDir(SOFTCOPY_DIR);
  const destUri = `${SOFTCOPY_DIR}${bookId}_${Date.now()}.${fileType}`;
  await FileSystem.copyAsync({ from: cachedUri, to: destUri });

  const info = await FileSystem.getInfoAsync(destUri);
  const fileSize = info.exists && 'size' in info ? (info.size ?? 0) : 0;

  const db = await getDatabase();
  await db.runAsync(
    `UPDATE books SET
      digital_file_name = ?,
      digital_file_uri = ?,
      digital_file_size = ?,
      digital_file_type = ?,
      updated_at = datetime('now')
     WHERE book_id = ?`,
    [`${displayName}.${fileType}`, destUri, fileSize, fileType, bookId]
  );

  return destUri;
}

export async function clearCloudBookCache(): Promise<void> {
  await FileSystem.deleteAsync(CLOUD_CACHE_DIR, { idempotent: true });
}

async function upsertConfig(name: string, value: string) {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ config_id: number }>(
    'SELECT config_id FROM configurations WHERE config_name = ? LIMIT 1',
    [name]
  );
  if (existing) {
    await db.runAsync('UPDATE configurations SET config_value = ? WHERE config_id = ?', [
      value,
      existing.config_id,
    ]);
  } else {
    await db.runAsync('INSERT INTO configurations (config_name, config_value) VALUES (?, ?)', [
      name,
      value,
    ]);
  }
}

function normalizeSupabaseOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  const m = trimmed.match(/^(https?:\/\/[^/]+)/i);
  return m ? m[1] : trimmed;
}

export async function getSupabaseConfig(): Promise<SupabaseStorageConfig | null> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ config_name: string; config_value: string }>(
    "SELECT config_name, config_value FROM configurations WHERE config_name IN ('supabase_url', 'supabase_key', 'supabase_bucket')"
  );
  const map: Record<string, string> = {};
  for (const r of rows) map[r.config_name] = r.config_value;
  if (!map.supabase_url || !map.supabase_key || !map.supabase_bucket) return null;
  return {
    url: normalizeSupabaseOrigin(map.supabase_url),
    key: map.supabase_key.trim(),
    bucket: map.supabase_bucket.trim(),
  };
}

export async function saveSupabaseConfig(cfg: SupabaseStorageConfig): Promise<void> {
  await upsertConfig('supabase_url', normalizeSupabaseOrigin(cfg.url));
  await upsertConfig('supabase_key', cfg.key.trim());
  await upsertConfig('supabase_bucket', cfg.bucket.trim());
}

export async function getCloudFolderUrls(): Promise<string[]> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ config_value: string }>(
    "SELECT config_value FROM configurations WHERE config_name = 'cloud_folder_urls' LIMIT 1"
  );
  if (row?.config_value) {
    try {
      const parsed = JSON.parse(row.config_value);
      if (Array.isArray(parsed)) return parsed.filter((u) => typeof u === 'string' && u.trim());
    } catch {
      // Fallback
    }
  }
  const legacy = await db.getFirstAsync<{ config_value: string }>(
    "SELECT config_value FROM configurations WHERE config_name = 'cloud_folder_url' LIMIT 1"
  );
  return legacy?.config_value?.trim() ? [legacy.config_value.trim()] : [];
}

export async function saveCloudFolderUrls(urls: string[]): Promise<void> {
  const clean = Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)));
  await upsertConfig('cloud_folder_urls', JSON.stringify(clean));
  await upsertConfig('cloud_folder_url', clean[0] ?? '');
}

export async function getCloudFolderUrl(): Promise<string> {
  const list = await getCloudFolderUrls();
  return list[0] ?? '';
}

export async function saveCloudFolderUrl(url: string): Promise<void> {
  await saveCloudFolderUrls(url.trim() ? [url.trim()] : []);
}

export async function listGoogleDriveFolderFiles(folderUrl: string): Promise<CloudBookFile[]> {
  const folderId = extractGoogleDriveFolderId(folderUrl);
  if (!folderId) {
    throw new Error('Invalid Google Drive folder link.');
  }

  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${folderId}#list`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!res.ok) {
    throw new Error(`Could not open Drive folder (${res.status}). Make sure it is shared as "Anyone with the link".`);
  }
  const html = await res.text();

  const out: CloudBookFile[] = [];
  const seen = new Set<string>();
  const entryRe = /id="entry-([a-zA-Z0-9_-]+)"[\s\S]*?class="flip-entry-title"[^>]*>([\s\S]*?)<\/div>/gi;
  let m: RegExpExecArray | null;
  while ((m = entryRe.exec(html)) !== null) {
    const fileId = m[1];
    const name = m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
    const lower = name.toLowerCase();
    const fileType: 'pdf' | 'epub' | null = lower.endsWith('.epub')
      ? 'epub'
      : lower.endsWith('.pdf')
        ? 'pdf'
        : null;
    if (!fileType || seen.has(fileId)) continue;
    seen.add(fileId);
    out.push({
      name,
      fileType,
      size: 0,
      url: `https://drive.google.com/file/d/${fileId}/view`,
    });
  }

  // Fallback regex if Drive HTML structure uses href="/file/d/..."
  if (out.length === 0) {
    const linkRe = /href="https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)\/[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = linkRe.exec(html)) !== null) {
      const fileId = m[1];
      const name = m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
      const lower = name.toLowerCase();
      const fileType: 'pdf' | 'epub' | null = lower.endsWith('.epub')
        ? 'epub'
        : lower.endsWith('.pdf')
          ? 'pdf'
          : null;
      if (!fileType || seen.has(fileId)) continue;
      seen.add(fileId);
      out.push({
        name,
        fileType,
        size: 0,
        url: `https://drive.google.com/file/d/${fileId}/view`,
      });
    }
  }

  return out;
}

async function listSupabasePrefix(
  cfg: SupabaseStorageConfig,
  prefix: string,
  depth = 0
): Promise<CloudBookFile[]> {
  if (depth > 3) return [];
  const res = await fetch(
    `${cfg.url}/storage/v1/object/list/${encodeURIComponent(cfg.bucket)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
      },
      body: JSON.stringify({
        prefix,
        limit: 200,
        offset: 0,
      }),
    }
  );

  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Supabase error (${res.status}): ${errTxt || 'Check URL, key & bucket name.'}`);
  }

  const items: any[] = await res.json();
  const out: CloudBookFile[] = [];
  for (const item of items) {
    const name: string = item?.name ?? '';
    if (!name || name === '.emptyFolderPlaceholder') continue;
    const isFolder = item?.id === null || !item?.metadata;
    const fullPath = prefix ? `${prefix}${name}` : name;

    if (isFolder) {
      const sub = await listSupabasePrefix(cfg, `${fullPath}/`, depth + 1);
      out.push(...sub);
      continue;
    }

    const lower = name.toLowerCase();
    const fileType: 'pdf' | 'epub' | null = lower.endsWith('.epub')
      ? 'epub'
      : lower.endsWith('.pdf')
        ? 'pdf'
        : null;
    if (!fileType) continue;
    const encodedPath = fullPath.split('/').map(encodeURIComponent).join('/');
    out.push({
      name: fullPath,
      fileType,
      size: item?.metadata?.size ?? 0,
      url: `${cfg.url}/storage/v1/object/authenticated/${encodeURIComponent(cfg.bucket)}/${encodedPath}`,
    });
  }
  return out;
}

export async function searchSupabaseBucketFiles(query: string): Promise<CloudBookFile[]> {
  const cfg = await getSupabaseConfig();
  if (!cfg) return [];
  const all = await listSupabasePrefix(cfg, '');
  const q = query.trim().toLowerCase().replace(/[_\-\s]+/g, ' ');
  if (!q) return all;
  return all.filter((f) =>
    f.name.toLowerCase().replace(/[_\-\s]+/g, ' ').includes(q)
  );
}
