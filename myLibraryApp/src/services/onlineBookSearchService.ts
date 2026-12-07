export interface OnlineBookResult {
  source: 'ReadBengaliBooks' | 'BoiChitro' | 'Google Books' | 'Open Library';
  bookName: string;
  bookNameInEnglish?: string;
  author?: string;
  publication?: string;
  publishingYear?: string;
  genre?: string;
  language?: string;
  format?: string;
  price?: number;
  isbn?: string;
  totalPages?: number;
  description?: string;
  image?: string;
  detailsURL?: string;
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractImgUrl(htmlSnippet: string): string | undefined {
  const imgTags = htmlSnippet.match(/<img\b[^>]*>/gi) ?? [];
  for (const tag of imgTags) {
    for (const attr of ['data-lazy-src', 'data-src', 'data-original', 'src']) {
      const m = tag.match(new RegExp(`${attr}\\s*=\\s*["']([^"']+)["']`, 'i'));
      if (m?.[1] && !m[1].startsWith('data:image')) {
        return m[1].startsWith('//') ? `https:${m[1]}` : m[1];
      }
    }
  }
  return undefined;
}

async function searchReadBengaliBooks(query: string): Promise<OnlineBookResult[]> {
  try {
    const res = await fetch(
      `https://readbengalibooks.com/catalogsearch/result/?q=${encodeURIComponent(query)}`,
      { headers: { 'User-Agent': UA } }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const items = html.split(/class="[^"]*item product[^"]*"/).slice(1);
    const results: OnlineBookResult[] = [];

    for (const block of items.slice(0, 15)) {
      const hrefMatch = block.match(/class="[^"]*product-item-photo[^"]*"[^>]*href="([^"]+)"/i);
      const titleMatch = block.match(/class="[^"]*product-item-link[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
      const authorMatches = [...block.matchAll(/class="[^"]*author-name[^"]*"[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/gi)];

      const bookName = titleMatch ? stripTags(titleMatch[1]) : '';
      if (!bookName) continue;

      const cleanTrailing = (val?: string) => (val ? val.replace(/,\s*$/, '').trim() : undefined);
      results.push({
        source: 'ReadBengaliBooks',
        bookName,
        detailsURL: hrefMatch?.[1],
        image: extractImgUrl(block),
        author: cleanTrailing(authorMatches[0] ? stripTags(authorMatches[0][1]) : undefined),
        publication: cleanTrailing(authorMatches[1] ? stripTags(authorMatches[1][1]) : undefined),
        language: 'Bengali',
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function searchBoiChitro(query: string): Promise<OnlineBookResult[]> {
  try {
    const res = await fetch(
      `https://boichitro.in/shop/?s=${encodeURIComponent(query)}&post_type=product`,
      { headers: { 'User-Agent': UA } }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const blocks = html.split(/<li\s+class="[^"]*\bproduct\s+type-product\b/i).slice(1);
    const results: OnlineBookResult[] = [];

    for (const rawBlock of blocks.slice(0, 20)) {
      const block = rawBlock.split('</li>')[0] ?? rawBlock;
      const titleMatch = block.match(
        /class="[^"]*woocommerce-loop-product__title[^"]*"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
      );
      if (!titleMatch) continue;
      const fullTitle = stripTags(titleMatch[2]);
      const parts = fullTitle.split('||').map((p) => p.trim());

      const thumbBlock = block.match(/class="[^"]*product-thumbnail[^"]*"[\s\S]*?<\/a>/i)?.[0] ?? block;

      results.push({
        source: 'BoiChitro',
        bookName: parts[0] || fullTitle,
        author: parts[1],
        detailsURL: titleMatch[1],
        image: extractImgUrl(thumbBlock),
        language: 'Bengali',
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchOnlineBookDetails(item: OnlineBookResult): Promise<OnlineBookResult> {
  if (!item.detailsURL) return item;
  try {
    const res = await fetch(item.detailsURL, { headers: { 'User-Agent': UA } });
    if (!res.ok) return item;
    const html = await res.text();

    if (item.source === 'ReadBengaliBooks') {
      const bengali = html.match(/class="[^"]*au-style[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/i);
      const eng = html.match(/class="[^"]*\bbase\b[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/i);
      const priceAttr = html.match(/data-price-amount="([0-9.]+)"/i);
      const priceMatch = html.match(/class="[^"]*\bprice\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
      const descMatch = html.match(/class="[^"]*product attribute description[^"]*"[\s\S]*?<div[^>]*>([\s\S]*?)<\/div>/i);
      const imgMatch = html.match(/class="[^"]*gallery-placeholder__image[^"]*"[^>]*src="([^"]+)"/i);

      const tdVal = (th: string) => {
        const m = html.match(new RegExp(`<td[^>]*data-th="${th}"[^>]*>([\\s\\S]*?)<\\/td>`, 'i'));
        return m ? stripTags(m[1]) : undefined;
      };

      const priceNum = priceAttr
        ? parseFloat(priceAttr[1])
        : priceMatch
          ? parseFloat(stripTags(priceMatch[1]).replace(/[^0-9.]/g, ''))
          : undefined;
      const sku = tdVal('SKU')?.replace(/[^0-9]/g, '');

      return {
        ...item,
        bookName: bengali ? stripTags(bengali[1]) : item.bookName,
        bookNameInEnglish: eng ? stripTags(eng[1]) : item.bookNameInEnglish,
        price: Number.isFinite(priceNum) ? priceNum : item.price,
        description: descMatch ? stripTags(descMatch[1]) : item.description,
        format: tdVal('Binding') || item.format,
        isbn: sku || item.isbn,
        publishingYear: tdVal('Publishing Year') || item.publishingYear,
        language: tdVal('Languages') || item.language,
        image: imgMatch?.[1] || item.image,
      };
    }

    if (item.source === 'BoiChitro') {
      const titleMatch = html.match(/<h1[^>]*class="[^"]*product_title entry-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i);
      let bookName = item.bookName;
      let author = item.author;
      let bookNameInEnglish = item.bookNameInEnglish;
      if (titleMatch) {
        const parts = stripTags(titleMatch[1]).split('||').map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 3) {
          bookNameInEnglish = parts[0];
          author = parts[1];
          bookName = parts[2];
        } else if (parts.length === 2) {
          bookName = parts[0];
          author = parts[1];
        } else if (parts.length === 1) {
          bookName = parts[0];
        }
      }

      const imgMatch = html.match(/woocommerce-product-gallery__wrapper[\s\S]*?<img[^>]*class="[^"]*wp-post-image[^"]*"[^>]*src="([^"]+)"/i);
      const priceBlockMatch = html.match(/<p[^>]*class="[^"]*\bprice\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
      const insMatch = priceBlockMatch?.[1].match(/<ins[^>]*>([\s\S]*?)<\/ins>/i);
      const bdiMatch = (insMatch?.[1] ?? priceBlockMatch?.[1] ?? '').match(/<bdi[^>]*>([\s\S]*?)<\/bdi>/i);
      const priceRawText = bdiMatch ? stripTags(bdiMatch[1]) : '';
      const descMatch = html.match(/woocommerce-Tabs-panel--description[^>]*>([\s\S]*?)<\/div>/i);

      const attrVal = (label: string) => {
        const m = html.match(
          new RegExp(
            `woocommerce-product-attributes-item__label[^>]*>\\s*${label}\\s*<[\\s\\S]*?woocommerce-product-attributes-item__value[^>]*>([\\s\\S]*?)<\\/td>`,
            'i'
          )
        );
        return m ? stripTags(m[1]) : undefined;
      };

      const priceNum = priceRawText
        ? parseFloat(priceRawText.replace(/[^0-9.]/g, ''))
        : undefined;

      const pagesStr = attrVal('Pages') || attrVal('Total Pages') || attrVal('Page');
      const pagesNum = pagesStr ? parseInt(pagesStr.replace(/[^0-9]/g, ''), 10) : undefined;

      return {
        ...item,
        bookName,
        author,
        bookNameInEnglish,
        image: imgMatch?.[1] || item.image,
        price: Number.isFinite(priceNum) ? priceNum : item.price,
        description: descMatch ? stripTags(descMatch[1]) : item.description,
        publishingYear: attrVal('Publishing Year') || item.publishingYear,
        publication: attrVal('Publisher') || item.publication,
        format: attrVal('Binding') || item.format,
        language: attrVal('Language') || item.language,
        isbn: attrVal('ISBN')?.replace(/[^0-9Xx]/g, '') || item.isbn,
        totalPages: pagesNum && pagesNum > 0 ? pagesNum : item.totalPages,
      };
    }
  } catch {
    // Return summary item if detail fetch fails
  }
  return item;
}

export async function searchOnlineBooks(query: string): Promise<OnlineBookResult[]> {
  const q = query.trim();
  if (!q) return [];

  const [rbb, bc, gb] = await Promise.all([
    searchReadBengaliBooks(q),
    searchBoiChitro(q),
    searchGoogleBooks(q),
  ]);

  const combined = [...rbb, ...bc, ...gb];
  if (combined.length < 4) {
    const ol = await searchOpenLibrary(q);
    combined.push(...ol);
  }
  return combined.filter((r) => r.bookName);
}

async function searchGoogleBooks(q: string): Promise<OnlineBookResult[]> {
  try {
    const cleanIsbn = q.replace(/[-\s]/g, '');
    const gbQuery = /^\d{10}(\d{3})?$/.test(cleanIsbn) ? `isbn:${cleanIsbn}` : q;
    const gbRes = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(gbQuery)}&maxResults=10`
    );
    if (!gbRes.ok) return [];
    const json = await gbRes.json();
    return (json.items ?? []).map((item: any) => {
      const info = item.volumeInfo ?? {};
      const isbnObj = (info.industryIdentifiers ?? []).find(
        (id: any) => id.type === 'ISBN_13' || id.type === 'ISBN_10'
      );
      return {
        source: 'Google Books' as const,
        bookName: info.title ?? '',
        bookNameInEnglish: info.title ?? '',
        author: Array.isArray(info.authors) ? info.authors.join(', ') : undefined,
        publication: info.publisher,
        publishingYear: info.publishedDate ? String(info.publishedDate).slice(0, 4) : undefined,
        genre: Array.isArray(info.categories) ? info.categories[0] : undefined,
        language: info.language === 'bn' ? 'Bengali' : info.language === 'en' ? 'English' : info.language,
        isbn: isbnObj?.identifier,
        description: info.description,
        image: info.imageLinks?.thumbnail?.replace('http://', 'https://'),
      };
    });
  } catch {
    return [];
  }
}

async function searchOpenLibrary(q: string): Promise<OnlineBookResult[]> {
  try {
    const olRes = await fetch(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=8`
    );
    if (!olRes.ok) return [];
    const json = await olRes.json();
    return (json.docs ?? []).map((doc: any) => ({
      source: 'Open Library' as const,
      bookName: doc.title ?? '',
      bookNameInEnglish: doc.title ?? '',
      author: Array.isArray(doc.author_name) ? doc.author_name[0] : undefined,
      publication: Array.isArray(doc.publisher) ? doc.publisher[0] : undefined,
      publishingYear: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
      genre: Array.isArray(doc.subject) ? doc.subject[0] : undefined,
      isbn: Array.isArray(doc.isbn) ? doc.isbn[0] : undefined,
      image: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : undefined,
    }));
  } catch {
    return [];
  }
}
