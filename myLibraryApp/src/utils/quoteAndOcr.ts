import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export type QuoteCardTheme = 'indigo' | 'paper' | 'slate' | 'emerald';

export async function scanTextFromBookPage(lang: 'ben' | 'eng' = 'ben'): Promise<string> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Camera permission is required to scan a book page.');
  }

  const pic = await ImagePicker.launchCameraAsync({ quality: 0.85 });
  if (pic.canceled || !pic.assets?.[0]?.uri) return '';

  // Resize to keep upload fast & under free OCR limit
  const resized = await ImageManipulator.manipulateAsync(
    pic.assets[0].uri,
    [{ resize: { width: 1200 } }],
    { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );

  if (!resized.base64) throw new Error('Could not read captured image.');

  const form = new FormData();
  form.append('base64Image', `data:image/jpeg;base64,${resized.base64}`);
  form.append('apikey', 'helloworld');
  form.append('language', lang);
  form.append('OCREngine', lang === 'ben' ? '3' : '2');

  const res = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) throw new Error('OCR service unavailable right now.');
  const json = await res.json();
  const text = json?.ParsedResults?.[0]?.ParsedText?.trim();
  if (!text) throw new Error('No readable text detected on page.');
  return text;
}

export async function shareAestheticQuoteCard(
  quote: string,
  bookName: string,
  author?: string | null,
  style: QuoteCardTheme = 'indigo'
): Promise<void> {
  const palettes: Record<QuoteCardTheme, { bg: string; fg: string; accent: string }> = {
    indigo: { bg: 'linear-gradient(135deg, #4F46E5, #312E81)', fg: '#FFFFFF', accent: '#FBBF24' },
    paper: { bg: '#F5ECD7', fg: '#292524', accent: '#B45309' },
    slate: { bg: 'linear-gradient(135deg, #0F172A, #1E293B)', fg: '#F8FAFC', accent: '#38BDF8' },
    emerald: { bg: 'linear-gradient(135deg, #065F46, #064E3B)', fg: '#ECFDF5', accent: '#FDE68A' },
  };
  const p = palettes[style];

  const html = `
    <html>
      <body style="margin:0;padding:40px;background:${p.bg};color:${p.fg};font-family:Georgia,serif;display:flex;flex-direction:column;justify-content:center;min-height:85vh;">
        <div style="font-size:64px;color:${p.accent};line-height:1;">“</div>
        <div style="font-size:26px;line-height:1.55;margin:12px 0 28px 0;">${escapeHtml(quote)}</div>
        <div style="border-top:2px solid ${p.accent};padding-top:14px;font-family:sans-serif;">
          <div style="font-size:18px;font-weight:700;">${escapeHtml(bookName)}</div>
          ${author ? `<div style="font-size:14px;opacity:0.85;margin-top:4px;">${escapeHtml(author)}</div>` : ''}
        </div>
      </body>
    </html>
  `;

  const result = await Print.printToFileAsync({ html, base64: true });
  if (result.base64) {
    const shareUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? ''}quote_${Date.now()}.pdf`;
    await FileSystem.writeAsStringAsync(shareUri, result.base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    await Sharing.shareAsync(shareUri, { mimeType: 'application/pdf', dialogTitle: 'Share Quote Card' });
  } else {
    await Print.printAsync({ html });
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
