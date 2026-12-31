import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { useTheme } from '../context/ThemeContext';
import { getBookById, updateReadingProgress } from '../services/bookService';
import type { Book } from '../types/library';
import {
  CloudProvider,
  downloadCloudBookToCache,
  saveCachedCloudBookOffline,
} from '../utils/cloudFileService';

const ReaderWebView = WebView as unknown as React.ComponentType<any>;

export function BookReaderScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const bookId: number = route.params.bookId;
  const webRef = useRef<WebView>(null);

  const [book, setBook] = useState<Book | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMsg, setLoadingMsg] = useState('Loading book...');
  const [cachedCloudUri, setCachedCloudUri] = useState<string | null>(null);
  const [isOfflineSaved, setIsOfflineSaved] = useState(false);
  const [readerTheme, setReaderTheme] = useState<'light' | 'sepia' | 'dark'>('light');
  const [fontSize, setFontSize] = useState(100);
  const [statusLabel, setStatusLabel] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const b = await getBookById(bookId);
        if (!b || (!b.digital_file_uri && !b.cloud_file_url)) {
          Alert.alert('Missing File', 'No offline or cloud PDF/EPUB attached to this book.');
          navigation.goBack();
          return;
        }
        setBook(b);
        navigation.setOptions({ title: b.book_name });

        let fileUriToRead = b.digital_file_uri ?? '';
        let fileType: 'pdf' | 'epub' = b.digital_file_type === 'epub' ? 'epub' : 'pdf';

        if (fileUriToRead) {
          const info = await FileSystem.getInfoAsync(fileUriToRead);
          if (!info.exists && b.cloud_file_url) {
            fileUriToRead = '';
          } else if (!info.exists) {
            Alert.alert('File Not Found', 'The soft copy file was removed from storage.');
            navigation.goBack();
            return;
          } else {
            setIsOfflineSaved(true);
          }
        }

        if (!fileUriToRead && b.cloud_file_url) {
          setLoadingMsg('Downloading from cloud...');
          fileUriToRead = await downloadCloudBookToCache(
            b.book_id,
            b.cloud_file_url,
            fileType,
            (b.cloud_provider as CloudProvider) || undefined,
            (pct) => setLoadingMsg(`Downloading from cloud... ${pct}%`)
          );
          setCachedCloudUri(fileUriToRead);
        }

        const MAX_INLINE_BYTES = 25 * 1024 * 1024;
        const sizeInfo = await FileSystem.getInfoAsync(fileUriToRead);
        if (sizeInfo.exists && typeof (sizeInfo as any).size === 'number' && (sizeInfo as any).size > MAX_INLINE_BYTES) {
          const mb = (((sizeInfo as any).size as number) / (1024 * 1024)).toFixed(1);
          Alert.alert(
            'Large File',
            `This book is ${mb} MB. Opening large files inside the app can slow down Android. Open with another reader app instead?`,
            [
              { text: 'Cancel', style: 'cancel', onPress: () => navigation.goBack() },
              {
                text: 'Open Externally',
                onPress: async () => {
                  await Sharing.shareAsync(fileUriToRead);
                  navigation.goBack();
                },
              },
            ]
          );
          return;
        }

        setLoadingMsg('Opening reader...');
        const base64 = await FileSystem.readAsStringAsync(fileUriToRead, {
          encoding: FileSystem.EncodingType.Base64,
        });

        if (fileType === 'pdf') {
          setHtml(buildPdfHtml(base64, b.reading_progress || '1'));
        } else {
          setHtml(buildEpubHtml(base64, b.reading_progress || ''));
        }

        if (b.reading_status === 'unread') {
          await updateReadingProgress(b.book_id, b.reading_progress ?? '', 'reading');
        }
      } catch (err: any) {
        Alert.alert('Reader Error', err?.message ?? 'Failed to open file.');
      } finally {
        setLoading(false);
      }
    })();
  }, [bookId]);

  const sendCommand = (cmd: object) => {
    webRef.current?.postMessage(JSON.stringify(cmd));
  };

  const cycleTheme = () => {
    const next = readerTheme === 'light' ? 'sepia' : readerTheme === 'sepia' ? 'dark' : 'light';
    setReaderTheme(next);
    sendCommand({ type: 'theme', value: next });
  };

  const changeFont = (delta: number) => {
    const next = Math.max(70, Math.min(180, fontSize + delta));
    setFontSize(next);
    sendCommand({ type: 'fontSize', value: next });
  };

  if (loading || !html) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={{ color: theme.textMuted, marginTop: 10 }}>{loadingMsg}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <ReaderWebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ html }}
        javaScriptEnabled
        domStorageEnabled
        style={{ flex: 1 }}
        onMessage={(event: any) => {
          try {
            const msg = JSON.parse(event.nativeEvent.data);
            if (msg.type === 'progress' && book) {
              updateReadingProgress(book.book_id, String(msg.value));
              if (msg.label) setStatusLabel(msg.label);
            }
          } catch {
            // Ignore malformed messages
          }
        }}
      />

      {/* Bottom Reader Controls */}
      <View
        style={[
          styles.toolbar,
          { backgroundColor: theme.card, borderColor: theme.border, paddingBottom: Math.max(10, insets.bottom) },
        ]}
      >
        {book?.digital_file_type === 'epub' ? (
          <>
            <TouchableOpacity onPress={() => sendCommand({ type: 'prev' })} style={styles.toolBtn}>
              <Ionicons name="chevron-back" size={20} color={theme.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => changeFont(-10)} style={styles.toolBtn}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>A-</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => changeFont(10)} style={styles.toolBtn}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>A+</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={cycleTheme} style={styles.toolBtn}>
              <Ionicons name="contrast-outline" size={20} color={theme.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => sendCommand({ type: 'next' })} style={styles.toolBtn}>
              <Ionicons name="chevron-forward" size={20} color={theme.text} />
            </TouchableOpacity>
            {cachedCloudUri && !isOfflineSaved && book ? (
              <TouchableOpacity
                onPress={async () => {
                  const ft = book.digital_file_type === 'epub' ? 'epub' : 'pdf';
                  await saveCachedCloudBookOffline(book.book_id, cachedCloudUri, ft, book.book_name);
                  setIsOfflineSaved(true);
                  Alert.alert('Saved Offline', 'Book saved to your phone for offline reading.');
                }}
                style={styles.toolBtn}
              >
                <Ionicons name="cloud-download-outline" size={20} color={theme.primary} />
              </TouchableOpacity>
            ) : null}
          </>
        ) : (
          <>
            <Text style={{ color: theme.textMuted, fontSize: 12, flex: 1 }}>
              {statusLabel || 'PDF Reader'}
            </Text>
            {cachedCloudUri && !isOfflineSaved && book ? (
              <TouchableOpacity
                onPress={async () => {
                  const ft = book.digital_file_type === 'epub' ? 'epub' : 'pdf';
                  await saveCachedCloudBookOffline(book.book_id, cachedCloudUri, ft, book.book_name);
                  setIsOfflineSaved(true);
                  Alert.alert('Saved Offline', 'Book saved to your phone for offline reading.');
                }}
                style={styles.toolBtn}
              >
                <Ionicons name="cloud-download-outline" size={20} color={theme.primary} />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => {
                const uri = book?.digital_file_uri || cachedCloudUri;
                if (uri) Sharing.shareAsync(uri);
              }}
              style={styles.toolBtn}
            >
              <Ionicons name="open-outline" size={20} color={theme.primary} />
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

function buildPdfHtml(base64: string, startPage: string): string {
  const safePage = Math.max(1, parseInt(startPage, 10) || 1);
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0" />
  <style>
    body { margin: 0; padding: 8px; background: #1e293b; display: flex; flex-direction: column; align-items: center; gap: 10px; }
    canvas { width: 100%; height: auto; background: #fff; border-radius: 4px; box-shadow: 0 2px 6px rgba(0,0,0,0.3); }
    #bar { position: fixed; top: 8px; right: 8px; background: rgba(15,23,42,0.85); color: #fff; padding: 6px 10px; border-radius: 16px; font: 12px sans-serif; z-index: 10; }
  </style>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head>
<body>
  <div id="bar">Loading PDF...</div>
  <div id="pages"></div>
  <script>
    const b64 = "${base64}";
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

    if (typeof pdfjsLib === 'undefined') {
      document.getElementById('bar').textContent = 'Offline: PDF library could not load. Tap Open icon below.';
    } else {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    pdfjsLib.getDocument({ data: bytes }).promise.then(async (pdf) => {
      const container = document.getElementById('pages');
      const bar = document.getElementById('bar');
      const total = pdf.numPages;
      const initialPage = Math.min(${safePage}, total);

      // Size placeholders using page 1 dimensions so scrollIntoView works immediately
      const p1 = await pdf.getPage(1);
      const vp1 = p1.getViewport({ scale: 1.5 });
      const canvases = [];
      const rendered = new Set();

      for (let num = 1; num <= total; num++) {
        const canvas = document.createElement('canvas');
        canvas.id = 'page-' + num;
        canvas.width = vp1.width;
        canvas.height = vp1.height;
        container.appendChild(canvas);
        canvases.push(canvas);
      }

      async function renderPage(num) {
        if (num < 1 || num > total || rendered.has(num)) return;
        rendered.add(num);
        const page = await pdf.getPage(num);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = canvases[num - 1];
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      }

      // Jump immediately to saved page and render it first
      bar.textContent = initialPage + ' / ' + total;
      if (initialPage > 1 && canvases[initialPage - 1]) {
        canvases[initialPage - 1].scrollIntoView();
      }

      let readyForScrollSave = false;
      setTimeout(() => { readyForScrollSave = true; }, 500);

      let saveTimer = null;
      window.addEventListener('scroll', () => {
        let current = 1;
        for (let idx = 0; idx < canvases.length; idx++) {
          if (canvases[idx].getBoundingClientRect().top <= window.innerHeight * 0.4) {
            current = idx + 1;
          }
        }
        bar.textContent = current + ' / ' + total;
        renderPage(current);
        renderPage(current + 1);
        renderPage(current - 1);

        if (!readyForScrollSave) return;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'progress',
            value: current,
            label: 'Page ' + current + ' of ' + total
          }));
        }, 250);
      });

      // Render initial page + neighbors first, then rest in background
      await renderPage(initialPage);
      await renderPage(initialPage + 1);
      await renderPage(initialPage - 1);
      for (let num = 1; num <= total; num++) {
        await renderPage(num);
      }
    }).catch(err => {
      document.getElementById('bar').textContent = 'Error: ' + err.message;
    });
    }
  </script>
</body>
</html>`;
}

function buildEpubHtml(base64: string, startCfi: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    html, body, #viewer { margin: 0; padding: 0; width: 100%; height: 100vh; overflow: hidden; background: #ffffff; }
  </style>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js"></script>
</head>
<body>
  <div id="viewer"></div>
  <script>
    const b64 = "${base64}";
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

    if (typeof ePub === 'undefined') {
      document.getElementById('viewer').innerHTML = '<div style="padding:24px;font-family:sans-serif;color:#475569;text-align:center;">Offline: EPUB reader library could not load. Check internet connection.</div>';
    } else {
    const book = ePub(bytes.buffer);
    const rendition = book.renderTo('viewer', { width: '100%', height: '100%', spread: 'none' });

    rendition.themes.register('light', { body: { background: '#ffffff', color: '#0f172a' } });
    rendition.themes.register('sepia', { body: { background: '#f5ecd7', color: '#3b2f2f' } });
    rendition.themes.register('dark', { body: { background: '#0f172a', color: '#e2e8f0' } });

    const start = ${JSON.stringify(startCfi)};
    rendition.display(start || undefined);

    rendition.on('relocated', (loc) => {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'progress',
        value: loc.start.cfi
      }));
    });

    function handleMsg(e) {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'next') rendition.next();
        if (msg.type === 'prev') rendition.prev();
        if (msg.type === 'fontSize') rendition.themes.fontSize(msg.value + '%');
        if (msg.type === 'theme') {
          rendition.themes.select(msg.value);
          document.body.style.background = msg.value === 'dark' ? '#0f172a' : msg.value === 'sepia' ? '#f5ecd7' : '#ffffff';
        }
      } catch {}
    }
    document.addEventListener('message', handleMsg);
    window.addEventListener('message', handleMsg);
    }
  </script>
</body>
</html>`;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  toolBtn: { paddingHorizontal: 12, paddingVertical: 6 },
});
