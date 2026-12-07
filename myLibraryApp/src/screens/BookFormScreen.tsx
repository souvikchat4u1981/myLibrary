import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { useTheme } from '../context/ThemeContext';
import { SearchableSelectModal, SelectOption } from '../components/SearchableSelectModal';
import { CURATED_GENRES, GENRE_CATEGORIES } from '../data/genres';
import {
  getBookById,
  getDistinctBookFieldOptions,
  saveBook,
  updateBookCover,
} from '../services/bookService';
import {
  fetchOnlineBookDetails,
  OnlineBookResult,
  searchOnlineBooks,
} from '../services/onlineBookSearchService';
import { getAllShelvesFlat } from '../services/shelfService';
import type { BookShelf, OwnershipStatus } from '../types/library';
import { compressAndSaveImage, getBookCoverUri } from '../utils/mediaPaths';

const GoogleWebView = WebView as unknown as React.ComponentType<any>;

export function BookFormScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const bookId: number | undefined = route.params?.bookId;
  const initialShelfId: number | undefined = route.params?.shelfId;
  const [permission, requestPermission] = useCameraPermissions();

  const [bookName, setBookName] = useState('');
  const [bookNameEng, setBookNameEng] = useState('');
  const [author, setAuthor] = useState('');
  const [shelfId, setShelfId] = useState(initialShelfId ?? 0);
  const [shelves, setShelves] = useState<BookShelf[]>([]);
  const [shelfModal, setShelfModal] = useState(false);
  const [shelfSearch, setShelfSearch] = useState('');
  const [shelfLimit, setShelfLimit] = useState(30);
  const [pickerModal, setPickerModal] = useState<'author' | 'genre' | 'publication' | null>(null);
  const [authorOptions, setAuthorOptions] = useState<SelectOption[]>([]);
  const [pubOptions, setPubOptions] = useState<SelectOption[]>([]);
  const [genreOptions, setGenreOptions] = useState<SelectOption[]>(() =>
    CURATED_GENRES.map((g) => ({ label: g.name, category: g.category, description: g.description }))
  );
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('Bengali');
  const [publication, setPublication] = useState('');
  const [year, setYear] = useState('');
  const [price, setPrice] = useState('');
  const [copy, setCopy] = useState('1');
  const [isbn, setIsbn] = useState('');
  const [format, setFormat] = useState('Hardcover');
  const [description, setDescription] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [tags, setTags] = useState('');
  const [seriesName, setSeriesName] = useState('');
  const [seriesVol, setSeriesVol] = useState('');
  const [seriesTotal, setSeriesTotal] = useState('');
  const [translator, setTranslator] = useState('');
  const [storeLocation, setStoreLocation] = useState('');
  const [ownershipStatus, setOwnershipStatus] = useState<OwnershipStatus>('owned');
  const [isWishlist, setIsWishlist] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [onlineModal, setOnlineModal] = useState(false);
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineResults, setOnlineResults] = useState<OnlineBookResult[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [coverSearchModal, setCoverSearchModal] = useState(false);
  const [coverQuery, setCoverQuery] = useState('');
  const [coverResults, setCoverResults] = useState<OnlineBookResult[]>([]);
  const [coverLoading, setCoverLoading] = useState(false);
  const [googleImgModal, setGoogleImgModal] = useState(false);
  const [pickedGoogleImg, setPickedGoogleImg] = useState<string | null>(null);
  const [googleImgCanGoBack, setGoogleImgCanGoBack] = useState(false);
  const googleImgWebRef = useRef<any>(null);
  const [googleBookModal, setGoogleBookModal] = useState(false);
  const [googleBookCanGoBack, setGoogleBookCanGoBack] = useState(false);
  const googleBookWebRef = useRef<any>(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    getAllShelvesFlat().then(setShelves);
    getDistinctBookFieldOptions().then(({ authors, publications, genres }) => {
      setAuthorOptions(authors.map((a) => ({ label: a })));
      setPubOptions(publications.map((p) => ({ label: p })));
      const curatedLower = new Set(CURATED_GENRES.map((g) => g.name.toLowerCase()));
      const extraGenres: SelectOption[] = genres
        .filter((g) => !curatedLower.has(g.toLowerCase()))
        .map((g) => ({ label: g, category: 'In Library' }));
      setGenreOptions([
        ...CURATED_GENRES.map((g) => ({
          label: g.name,
          category: g.category,
          description: g.description,
        })),
        ...extraGenres,
      ]);
    });
    if (bookId) {
      getBookById(bookId).then((b) => {
        if (!b) return;
        setBookName(b.book_name);
        setBookNameEng(b.book_name_in_english ?? '');
        setAuthor(b.author ?? '');
        setShelfId(b.shelf_id ?? 0);
        setGenre(b.genere ?? '');
        setLanguage(b.language ?? '');
        setPublication(b.publication ?? '');
        setYear(b.publishing_year ?? '');
        setPrice(b.price ? String(b.price) : '');
        setCopy(String(b.copy ?? 1));
        setIsbn(b.isbn ?? '');
        setFormat(b.format ?? '');
        setDescription(b.description ?? '');
        setTotalPages(b.total_pages ? String(b.total_pages) : '');
        setTags(b.tags ?? '');
        setSeriesName(b.series_name ?? '');
        setSeriesVol(b.series_volume ? String(b.series_volume) : '');
        setSeriesTotal(b.series_total ? String(b.series_total) : '');
        setTranslator(b.translator ?? '');
        setStoreLocation(b.store_location ?? '');
        setOwnershipStatus(b.ownership_status ?? 'owned');
        setIsWishlist(Boolean(b.is_wishlist));
        setCoverImage(b.image ?? null);
      });
    }
  }, [bookId]);

  const runOnlineSearch = async (q?: string) => {
    const term = (q ?? onlineQuery).trim();
    if (!term) return;
    setOnlineLoading(true);
    try {
      const res = await searchOnlineBooks(term);
      setOnlineResults(res);
    } finally {
      setOnlineLoading(false);
    }
  };

  const extractBookFromWebView = () => {
    const js = `
      (function() {
        var out = {};
        function clean(s) {
          return (s || '').replace(/\\s+/g, ' ').trim();
        }
        function txt(sel) {
          var el = document.querySelector(sel);
          return el ? clean(el.textContent) : '';
        }
        function meta(name) {
          var el = document.querySelector('meta[property="' + name + '"], meta[name="' + name + '"]');
          return el ? clean(el.getAttribute('content')) : '';
        }

        // 1. JSON-LD (Book / Product)
        function findBookLd(node) {
          if (!node || typeof node !== 'object') return null;
          if (Array.isArray(node)) {
            for (var i = 0; i < node.length; i++) {
              var found = findBookLd(node[i]);
              if (found) return found;
            }
            return null;
          }
          var t = node['@type'];
          var types = Array.isArray(t) ? t : [t];
          if (types.indexOf('Book') !== -1 || types.indexOf('Product') !== -1) return node;
          if (node['@graph']) return findBookLd(node['@graph']);
          return null;
        }
        var scripts = document.querySelectorAll('script[type="application/ld+json"]');
        for (var i = 0; i < scripts.length; i++) {
          try {
            var parsed = JSON.parse(scripts[i].textContent || '{}');
            var b = findBookLd(parsed);
            if (b) {
              if (b.name) out.bookName = clean(String(b.name));
              if (b.author) {
                var a = Array.isArray(b.author) ? b.author[0] : b.author;
                out.author = clean(typeof a === 'object' ? (a.name || '') : String(a));
              }
              if (b.publisher) {
                var p = Array.isArray(b.publisher) ? b.publisher[0] : b.publisher;
                out.publication = clean(typeof p === 'object' ? (p.name || '') : String(p));
              }
              if (b.isbn) out.isbn = String(b.isbn).replace(/[^0-9Xx]/g, '');
              if (b.numberOfPages) out.totalPages = String(b.numberOfPages).replace(/[^0-9]/g, '');
              if (b.datePublished) out.year = String(b.datePublished).slice(0, 4);
              if (b.inLanguage) out.language = clean(String(b.inLanguage));
              if (b.bookFormat) out.format = clean(String(b.bookFormat).replace('https://schema.org/', ''));
              if (b.genre) out.genre = clean(Array.isArray(b.genre) ? String(b.genre[0]) : String(b.genre));
              if (b.description) out.description = clean(String(b.description));
              if (b.image) {
                var im = Array.isArray(b.image) ? b.image[0] : b.image;
                out.image = typeof im === 'object' ? (im.url || '') : String(im);
              }
              if (b.offers) {
                var off = Array.isArray(b.offers) ? b.offers[0] : b.offers;
                if (off && off.price) out.price = String(off.price).replace(/[^0-9.]/g, '');
              }
              break;
            }
          } catch (e) {}
        }

        // 2. Amazon DOM extraction (Desktop + Mobile WebView)
        var host = (window.location.hostname || '').toLowerCase();
        if (host.indexOf('amazon.') !== -1) {
          var amzTitle = txt('#productTitle') || txt('#ebooksProductTitle') || txt('h1#title span') || txt('h1#title');
          if (amzTitle) out.bookName = amzTitle;

          var amzAuthor =
            txt('#bylineInfo .author a') ||
            txt('.contributorNameID') ||
            txt('#bylineInfo_feature_div .author a') ||
            txt('#bylineInfo a');
          if (!amzAuthor) {
            var bylineRaw = txt('#bylineInfo') || txt('#bylineInfo_feature_div');
            if (bylineRaw) {
              amzAuthor = bylineRaw
                .replace(/^by\\s+/i, '')
                .replace(/\\((Author|Writer|Editor|Translator|Illustrator)\\)/gi, '')
                .split(',')[0]
                .trim();
            }
          }
          if (amzAuthor) out.author = amzAuthor;

          var amzImg = document.querySelector('#landingImage, #imgBlkFront, #main-image');
          if (amzImg) {
            out.image = amzImg.getAttribute('data-old-hires') || amzImg.getAttribute('src') || out.image;
          }
          var amzPrice = txt('.a-price .a-offscreen') || txt('#price') || txt('#kindle-price');
          if (amzPrice) {
            var pNum = amzPrice.replace(/[^0-9.]/g, '');
            if (pNum) out.price = pNum;
          }
          var amzSub = txt('#productSubtitle');
          if (amzSub) {
            if (/hardcover/i.test(amzSub)) out.format = 'Hardcover';
            else if (/paperback/i.test(amzSub)) out.format = 'Paperback';
            else if (/kindle/i.test(amzSub)) out.format = 'eBook';
          }
          var amzDesc = txt('#bookDescription_feature_div .a-expander-content') || txt('#bookDescription_feature_div');
          if (amzDesc) out.description = amzDesc;

          // Amazon Mobile Rich Product Info (RPI) cards
          var rpiPub = txt('#rpi-attribute-book_details-publisher .rpi-attribute-value');
          if (rpiPub) out.publication = rpiPub.split('(')[0].split(';')[0].trim();
          var rpiPages = txt('#rpi-attribute-book_details-fiona_pages .rpi-attribute-value');
          if (rpiPages) {
            var rpiPgM = rpiPages.match(/(\\d+)/);
            if (rpiPgM) out.totalPages = rpiPgM[1];
          }
          var rpiLang = txt('#rpi-attribute-book_details-language .rpi-attribute-value');
          if (rpiLang) out.language = rpiLang;
          var rpiIsbn13 = txt('#rpi-attribute-book_details-isbn13 .rpi-attribute-value');
          var rpiIsbn10 = txt('#rpi-attribute-book_details-isbn10 .rpi-attribute-value');
          if (rpiIsbn13) out.isbn = rpiIsbn13.replace(/[^0-9Xx]/g, '');
          else if (rpiIsbn10) out.isbn = rpiIsbn10.replace(/[^0-9Xx]/g, '');
          var rpiDate = txt('#rpi-attribute-book_details-publication_date .rpi-attribute-value');
          if (rpiDate) {
            var rpiYr = rpiDate.match(/\\b(19|20)\\d{2}\\b/);
            if (rpiYr) out.year = rpiYr[0];
          }

          var bullets = document.querySelectorAll(
            '#detailBullets_feature_div li, #detailBulletsWrapper_feature_div li, #productDetails_detailBullets_sections1 tr, #productDetails_techSpec_section_1 tr, #productDetails_feature_div tr'
          );
          for (var i = 0; i < bullets.length; i++) {
            var thEl = bullets[i].querySelector('th');
            var tdEl = bullets[i].querySelector('td');
            var lower = '';
            var val = '';
            if (thEl && tdEl) {
              lower = clean(thEl.textContent).replace(/\\u200e|\\u200f/g, '').toLowerCase();
              val = clean(tdEl.textContent).replace(/\\u200e|\\u200f/g, '');
            } else {
              var line = clean(bullets[i].textContent).replace(/\\u200e|\\u200f/g, '');
              var colonIdx = line.indexOf(':');
              if (colonIdx !== -1) {
                lower = clean(line.slice(0, colonIdx)).toLowerCase();
                val = clean(line.slice(colonIdx + 1));
              }
            }
            if (!val) continue;
            if (lower.indexOf('publisher') !== -1 && !out.publication) {
              var pubClean = val.split('(')[0].split(';')[0].trim();
              if (pubClean) out.publication = pubClean;
              var yrMatch = val.match(/\\b(19|20)\\d{2}\\b/);
              if (yrMatch && !out.year) out.year = yrMatch[0];
            } else if (lower.indexOf('language') !== -1 && !out.language) {
              out.language = val;
            } else if (lower.indexOf('paperback') !== -1 || lower.indexOf('hardcover') !== -1) {
              if (!out.format) out.format = lower.indexOf('hardcover') !== -1 ? 'Hardcover' : 'Paperback';
              var pgMatch = val.match(/(\\d+)\\s*page/i);
              if (pgMatch && !out.totalPages) out.totalPages = pgMatch[1];
            } else if (lower.indexOf('print length') !== -1 && !out.totalPages) {
              var pgMatch2 = val.match(/(\\d+)/);
              if (pgMatch2) out.totalPages = pgMatch2[1];
            } else if (lower.indexOf('isbn-13') !== -1 && !out.isbn) {
              out.isbn = val.replace(/[^0-9Xx]/g, '');
            } else if (lower.indexOf('isbn-10') !== -1 && !out.isbn) {
              out.isbn = val.replace(/[^0-9Xx]/g, '');
            }
          }

          // Fallback: scan visible innerText lines (catches collapsed/dynamic mobile Amazon layouts)
          var bodyLines = (document.body && document.body.innerText ? document.body.innerText : '')
            .split(/\\r?\\n/)
            .map(function(l) { return clean(l).replace(/\\u200e|\\u200f/g, ''); })
            .filter(Boolean);
          for (var i = 0; i < bodyLines.length; i++) {
            var bl = bodyLines[i];
            var blLow = bl.toLowerCase();
            var nextL = i + 1 < bodyLines.length ? bodyLines[i + 1] : '';
            var afterColon = bl.indexOf(':') !== -1 ? clean(bl.slice(bl.indexOf(':') + 1)) : '';
            var valL = afterColon || nextL;

            if (!out.publisherDone && (blLow === 'publisher' || blLow.indexOf('publisher :') === 0 || blLow.indexOf('publisher:') === 0)) {
              if (valL && !out.publication) {
                out.publication = valL.split('(')[0].split(';')[0].trim();
              }
              var ym = (valL || '').match(/\\b(19|20)\\d{2}\\b/);
              if (ym && !out.year) out.year = ym[0];
              out.publisherDone = true;
            } else if (!out.language && (blLow === 'language' || blLow.indexOf('language :') === 0 || blLow.indexOf('language:') === 0)) {
              if (valL && valL.length < 40) out.language = valL;
            } else if (!out.totalPages && (blLow === 'print length' || blLow === 'paperback' || blLow === 'hardcover' || blLow.indexOf('print length') === 0 || blLow.indexOf('paperback :') === 0 || blLow.indexOf('hardcover :') === 0)) {
              if (!out.format && blLow.indexOf('hardcover') !== -1) out.format = 'Hardcover';
              else if (!out.format && blLow.indexOf('paperback') !== -1) out.format = 'Paperback';
              var pm = (afterColon || bl + ' ' + nextL).match(/(\\d+)\\s*page/i);
              if (pm) out.totalPages = pm[1];
            } else if (!out.isbn && (blLow === 'isbn-13' || blLow.indexOf('isbn-13') === 0)) {
              var i13 = valL.replace(/[^0-9Xx]/g, '');
              if (i13.length >= 10) out.isbn = i13;
            } else if (!out.isbn && (blLow === 'isbn-10' || blLow.indexOf('isbn-10') === 0)) {
              var i10 = valL.replace(/[^0-9Xx]/g, '');
              if (i10.length >= 10) out.isbn = i10;
            }
          }
          delete out.publisherDone;
        }

        // 3. WooCommerce / BoiChitro DOM extraction
        var wooTitle = txt('h1.product_title');
        if (wooTitle) out.bookName = wooTitle;
        var wooAttrs = document.querySelectorAll('.woocommerce-product-attributes tr, .shop_attributes tr');
        for (var i = 0; i < wooAttrs.length; i++) {
          var th = clean((wooAttrs[i].querySelector('th') || {}).textContent).toLowerCase();
          var td = clean((wooAttrs[i].querySelector('td') || {}).textContent);
          if (!td) continue;
          if (th.indexOf('publisher') !== -1 || th.indexOf('publication') !== -1) out.publication = td;
          else if (th.indexOf('author') !== -1) out.author = td;
          else if (th.indexOf('language') !== -1) out.language = td;
          else if (th.indexOf('binding') !== -1 || th.indexOf('format') !== -1) out.format = td;
          else if (th.indexOf('year') !== -1) out.year = td.slice(0, 4);
          else if (th.indexOf('page') !== -1) out.totalPages = td.replace(/[^0-9]/g, '');
          else if (th.indexOf('isbn') !== -1) out.isbn = td.replace(/[^0-9Xx]/g, '');
        }
        if (!out.price) {
          var wooPrice = txt('.summary .price ins .amount') || txt('.summary .price .amount');
          if (wooPrice) {
            var wp = wooPrice.replace(/[^0-9.]/g, '');
            if (wp) out.price = wp;
          }
        }
        if (!out.image) {
          var wooImg = document.querySelector('.woocommerce-product-gallery__image img');
          if (wooImg) out.image = wooImg.getAttribute('data-large_image') || wooImg.getAttribute('src') || '';
        }
        if (!out.description) {
          var wooDesc = txt('#tab-description') || txt('.woocommerce-Tabs-panel--description');
          if (wooDesc) out.description = wooDesc;
        }

        // 4. ReadBengaliBooks DOM extraction
        if (host.indexOf('readbengalibooks') !== -1) {
          var rbbBen = txt('.au-style');
          var rbbEng = txt('.page-title .base');
          if (rbbBen) out.bookName = rbbBen;
          if (rbbEng) out.bookNameInEnglish = rbbEng;
          var rbbTds = document.querySelectorAll('td[data-th]');
          for (var i = 0; i < rbbTds.length; i++) {
            var k = (rbbTds[i].getAttribute('data-th') || '').toLowerCase();
            var v = clean(rbbTds[i].textContent);
            if (!v) continue;
            if (k === 'binding') out.format = v;
            else if (k === 'publishing year') out.year = v.slice(0, 4);
            else if (k === 'languages' || k === 'language') out.language = v;
            else if (k === 'sku') out.isbn = v.replace(/[^0-9Xx]/g, '');
            else if (k.indexOf('author') !== -1) out.author = v;
            else if (k.indexOf('publish') !== -1) out.publication = v;
            else if (k.indexOf('page') !== -1) out.totalPages = v.replace(/[^0-9]/g, '');
          }
        }

        // 5. Book Look (Wix Stores) & Generic Wix / Book Site extraction
        if (host.indexOf('booklook') !== -1 || document.querySelector('[data-hook="product-title"]')) {
          var wixTitle = txt('[data-hook="product-title"]') || txt('h1');
          if (wixTitle) out.bookName = wixTitle;
          var wixPrice = txt('[data-hook="formatted-primary-price"]') || txt('[data-hook="product-price"]');
          if (wixPrice) {
            var wp2 = wixPrice.replace(/[^0-9.]/g, '');
            if (wp2) out.price = wp2;
          }
          var wixDesc = txt('[data-hook="description"]') || txt('[data-hook="info-section-description"]');
          if (wixDesc) out.description = wixDesc;
          var wixImg = document.querySelector('[data-hook="product-image"] img, wow-image img');
          if (wixImg && !out.image) out.image = wixImg.getAttribute('src') || '';
          if (host.indexOf('booklook') !== -1 && !out.publication) {
            out.publication = 'Book Look Publishing';
          }
        }

        // 6. Flipkart DOM extraction
        if (host.indexOf('flipkart') !== -1) {
          var fkTitle = txt('span.VU-ZEz') || txt('span.B_NuCI') || txt('h1');
          if (fkTitle) out.bookName = fkTitle;
          var fkPrice = txt('div.Nx9bqj.CxhGGd') || txt('div._30jeq3._16Jk6d');
          if (fkPrice) {
            var fp = fkPrice.replace(/[^0-9.]/g, '');
            if (fp) out.price = fp;
          }
          var fkRows = document.querySelectorAll('table tr');
          for (var i = 0; i < fkRows.length; i++) {
            var cells = fkRows[i].querySelectorAll('td');
            if (cells.length >= 2) {
              var fk = clean(cells[0].textContent).toLowerCase();
              var fv = clean(cells[1].textContent);
              if (!fv) continue;
              if (fk.indexOf('author') !== -1) out.author = fv;
              else if (fk.indexOf('publisher') !== -1) out.publication = fv;
              else if (fk.indexOf('language') !== -1) out.language = fv;
              else if (fk.indexOf('binding') !== -1) out.format = fv;
              else if (fk.indexOf('page') !== -1) out.totalPages = fv.replace(/[^0-9]/g, '');
              else if (fk.indexOf('isbn') !== -1) out.isbn = fv.replace(/[^0-9Xx]/g, '');
              else if (fk.indexOf('year') !== -1 || fk.indexOf('edition') !== -1) {
                var fky = fv.match(/\\b(19|20)\\d{2}\\b/);
                if (fky) out.year = fky[0];
              }
            }
          }
        }

        // 7. Goodreads DOM extraction
        if (host.indexOf('goodreads') !== -1) {
          var grTitle = txt('h1[data-testid="bookTitle"]') || txt('#bookTitle');
          if (grTitle) out.bookName = grTitle;
          var grAuthor = txt('[data-testid="name"]') || txt('.ContributorLink__name') || txt('a.authorName');
          if (grAuthor) out.author = grAuthor;
          var grPages = txt('[data-testid="pagesFormat"]');
          if (grPages) {
            var gpm = grPages.match(/(\\d+)\\s*page/i);
            if (gpm) out.totalPages = gpm[1];
            if (/hardcover/i.test(grPages)) out.format = 'Hardcover';
            else if (/paperback/i.test(grPages)) out.format = 'Paperback';
          }
          var grGenre = txt('[data-testid="genresList"] a');
          if (grGenre) out.genre = grGenre;
          var grDesc = txt('[data-testid="description"]');
          if (grDesc) out.description = grDesc;
        }

        // 8. Generic Key:Value scanner (works for BookLook info sections, OnlineCollegeStreet, etc.)
        var scanNodes = document.querySelectorAll('[data-hook="description"] p, [data-hook="info-section-description"] p, .product-description p, table tr, .book-info li');
        for (var i = 0; i < scanNodes.length; i++) {
          var rawLine = clean(scanNodes[i].textContent);
          if (!rawLine || rawLine.length > 140) continue;
          var sep = rawLine.indexOf(':') !== -1 ? ':' : rawLine.indexOf('–') !== -1 ? '–' : '';
          if (!sep) continue;
          var lk = clean(rawLine.split(sep)[0]).toLowerCase();
          var lv = clean(rawLine.slice(rawLine.indexOf(sep) + 1));
          if (!lv) continue;
          if (!out.author && (lk === 'author' || lk === 'writer' || lk === 'লেখক')) out.author = lv;
          else if (!out.publication && (lk === 'publisher' || lk === 'publication' || lk === 'প্রকাশক' || lk === 'প্রকাশনী')) out.publication = lv;
          else if (!out.totalPages && (lk === 'pages' || lk === 'page' || lk === 'total pages' || lk === 'পৃষ্ঠা')) {
            var pDigits = lv.replace(/[^0-9]/g, '');
            if (pDigits) out.totalPages = pDigits;
          } else if (!out.isbn && lk.indexOf('isbn') !== -1) {
            var isbnDigits = lv.replace(/[^0-9Xx]/g, '');
            if (isbnDigits.length >= 10) out.isbn = isbnDigits;
          } else if (!out.language && (lk === 'language' || lk === 'ভাষা')) out.language = lv;
          else if (!out.format && (lk === 'binding' || lk === 'format' || lk === 'বাঁধাই')) out.format = lv;
        }

        // 9. Fallback meta tags & cleanup
        if (!out.bookName) out.bookName = meta('og:title') || clean(document.title);
        if (!out.description) out.description = meta('og:description') || meta('description');
        if (!out.image) out.image = meta('og:image');
        if (!out.author) out.author = meta('book:author') || meta('author');
        if (!out.isbn) out.isbn = meta('book:isbn') || meta('books:isbn');

        // Clean || separated titles (e.g. English || Author || Bengali || Category)
        if (out.bookName && out.bookName.indexOf('||') !== -1) {
          var parts = out.bookName.split('||').map(clean).filter(Boolean);
          if (parts.length >= 3) {
            if (!out.bookNameInEnglish) out.bookNameInEnglish = parts[0];
            if (!out.author) out.author = parts[1];
            out.bookName = parts[2];
          } else if (parts.length === 2) {
            out.bookName = parts[0];
            if (!out.author) out.author = parts[1];
          }
        }

        // Clean Amazon / Store suffixes & [Hardcover] / [Paperback] from title
        if (out.bookName) {
          var fmtMatch = out.bookName.match(/\\[(Hardcover|Paperback|Kindle Edition)\\]|\\((Hardcover|Paperback)\\)/i);
          if (fmtMatch && !out.format) out.format = fmtMatch[1] || fmtMatch[2];
          out.bookName = out.bookName
            .replace(/\\s*:\\s*Amazon\\.[a-z.]+\\s*:\\s*Books.*$/i, '')
            .replace(/\\s*[\\|\\-]\\s*(Amazon\\.[a-z.]+|Flipkart\\.com|Goodreads|BoiChitro|Book Look|BookLook|Online College Street|Rokomari\\.com|ReadBengaliBooks).*$/i, '')
            .replace(/\\s*\\[(Hardcover|Paperback|Kindle Edition)\\].*$/i, '')
            .trim();
        }

        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'bookExtract', data: out }));
      })();
      true;
    `;
    googleBookWebRef.current?.injectJavaScript(js);
  };

  const applyOnlineBook = async (rawItem: OnlineBookResult) => {
    setOnlineLoading(true);
    try {
      const item = await fetchOnlineBookDetails(rawItem);
      if (item.bookName) setBookName(item.bookName);
      if (item.bookNameInEnglish) setBookNameEng(item.bookNameInEnglish);
      if (item.author) setAuthor(item.author);
      if (item.publication) setPublication(item.publication);
      if (item.publishingYear) setYear(item.publishingYear);
      if (item.genre) setGenre(item.genre);
      if (item.language) setLanguage(item.language);
      if (item.format) setFormat(item.format);
      if (item.price) setPrice(String(item.price));
      if (item.isbn) setIsbn(item.isbn);
      if (item.totalPages) setTotalPages(String(item.totalPages));
      if (item.description) setDescription(item.description);
      if (item.image) setCoverImage(item.image);
      setOnlineModal(false);
    } finally {
      setOnlineLoading(false);
    }
  };

  const formatShelfLabel = (s?: BookShelf) =>
    !s ? 'Select Shelf' : s.parent_shelf_name ? `${s.parent_shelf_name} › ${s.shelf_name}` : s.shelf_name;

  const selectedShelfName = formatShelfLabel(shelves.find((s) => s.shelf_id === shelfId));

  const handleSave = async () => {
    if (!bookName.trim()) {
      Alert.alert('Validation', 'Book name is required.');
      return;
    }

    let finalImage = coverImage;
    if (
      finalImage &&
      (finalImage.startsWith('http://') ||
        finalImage.startsWith('https://') ||
        finalImage.startsWith('file://'))
    ) {
      try {
        finalImage = await compressAndSaveImage(finalImage, 'bookImages');
      } catch {
        // Keep original URI/name if compression fails
      }
    }

    const savedId = await saveBook({
      book_id: bookId,
      book_name: bookName.trim(),
      book_name_in_english: bookNameEng.trim() || null,
      author: author.trim() || null,
      shelf_id: shelfId,
      genere: genre.trim() || null,
      language: language.trim() || null,
      publication: publication.trim() || null,
      publishing_year: year.trim() || null,
      price: parseFloat(price) || 0,
      copy: parseInt(copy, 10) || 1,
      isbn: isbn.trim() || null,
      format: format.trim() || null,
      description: description.trim() || null,
      total_pages: parseInt(totalPages, 10) || 0,
      tags: tags.trim() || null,
      series_name: seriesName.trim() || null,
      series_volume: parseInt(seriesVol, 10) || null,
      series_total: parseInt(seriesTotal, 10) || null,
      translator: translator.trim() || null,
      store_location: storeLocation.trim() || null,
      ownership_status: ownershipStatus,
      image: finalImage,
      is_wishlist: isWishlist ? 1 : 0,
    });
    if (bookId) navigation.goBack();
    else navigation.replace('BookDetail', { bookId: savedId });
  };

  const pickCoverFromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      setCoverImage(res.assets[0].uri);
    }
  };

  const pickCoverFromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Needed', 'Camera permission is required to take a cover photo.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.9 });
    if (!res.canceled && res.assets?.[0]?.uri) {
      setCoverImage(res.assets[0].uri);
    }
  };

  const runCoverSearch = async (q?: string) => {
    const term = (q ?? coverQuery).trim();
    if (!term) return;
    setCoverLoading(true);
    try {
      const res = await searchOnlineBooks(term);
      setCoverResults(res.filter((r) => Boolean(r.image)));
    } finally {
      setCoverLoading(false);
    }
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) return;
    }
    scanLockRef.current = false;
    setScannerOpen(true);
  };

  const filteredShelves = shelves.filter((s) => {
    const label = formatShelfLabel(s).toLowerCase();
    return label.includes(shelfSearch.toLowerCase());
  });

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
    <ScrollView
      style={[styles.container, { backgroundColor: theme.bg }]}
      contentContainerStyle={{ padding: 16, paddingBottom: 28 + insets.bottom }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <TouchableOpacity
          onPress={() => {
            setOnlineQuery(bookName || isbn || '');
            setOnlineModal(true);
          }}
          style={[styles.onlineSearchBtn, { flex: 1, marginBottom: 0, backgroundColor: theme.primaryLight, borderColor: theme.primary }]}
        >
          <Ionicons name="globe-outline" size={16} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>
            Book Sites
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setGoogleBookModal(true)}
          style={[styles.onlineSearchBtn, { flex: 1, marginBottom: 0, backgroundColor: theme.card, borderColor: theme.border }]}
        >
          <Ionicons name="logo-google" size={16} color={theme.text} />
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>
            Google Search
          </Text>
        </TouchableOpacity>
      </View>

      {coverImage ? (
        <Image
          source={{ uri: getBookCoverUri(coverImage) ?? coverImage }}
          resizeMode="contain"
          style={{ width: '100%', height: 160, borderRadius: 10, marginBottom: 8 }}
        />
      ) : null}

      <View style={styles.coverActionsRow}>
        <TouchableOpacity
          onPress={pickCoverFromGallery}
          style={[styles.coverActionBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
        >
          <Ionicons name="images-outline" size={16} color={theme.text} />
          <Text style={{ color: theme.text, fontWeight: '600', fontSize: 12 }}>Gallery</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={pickCoverFromCamera}
          style={[styles.coverActionBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
        >
          <Ionicons name="camera-outline" size={16} color={theme.text} />
          <Text style={{ color: theme.text, fontWeight: '600', fontSize: 12 }}>Camera</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            const defaultQ = [bookName, author].filter(Boolean).join(' ').trim();
            setCoverQuery(defaultQ);
            setCoverSearchModal(true);
            if (defaultQ) runCoverSearch(defaultQ);
          }}
          style={[styles.coverActionBtn, { backgroundColor: theme.primaryLight, borderColor: theme.primary }]}
        >
          <Ionicons name="search-outline" size={16} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>Web Cover</Text>
        </TouchableOpacity>
      </View>

      <Field label="Book Name *" value={bookName} onChangeText={setBookName} theme={theme} />
      <Field label="Book Name (English)" value={bookNameEng} onChangeText={setBookNameEng} theme={theme} />

      <Text style={[styles.label, { color: theme.textMuted }]}>Author</Text>
      <TouchableOpacity
        onPress={() => setPickerModal('author')}
        style={[styles.pickerBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
      >
        <Text style={{ color: author ? theme.text : theme.textMuted, flex: 1 }} numberOfLines={1}>
          {author || 'Select or add author...'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {author ? (
            <TouchableOpacity onPress={() => setAuthor('')} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <Ionicons name="close-circle" size={18} color={theme.textMuted} />
            </TouchableOpacity>
          ) : null}
          <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
        </View>
      </TouchableOpacity>

      <Text style={[styles.label, { color: theme.textMuted }]}>Shelf</Text>
      <TouchableOpacity
        onPress={() => setShelfModal(true)}
        style={[styles.pickerBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
      >
        <Text style={{ color: theme.text }}>{selectedShelfName}</Text>
        <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
      </TouchableOpacity>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Genre</Text>
          <TouchableOpacity
            onPress={() => setPickerModal('genre')}
            style={[styles.pickerBtn, { backgroundColor: theme.card, borderColor: theme.border, marginBottom: 10 }]}
          >
            <Text style={{ color: genre ? theme.text : theme.textMuted, flex: 1 }} numberOfLines={1}>
              {genre || 'Select genre...'}
            </Text>
            <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Language" value={language} onChangeText={setLanguage} theme={theme} />
        </View>
      </View>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Publication</Text>
          <TouchableOpacity
            onPress={() => setPickerModal('publication')}
            style={[styles.pickerBtn, { backgroundColor: theme.card, borderColor: theme.border, marginBottom: 10 }]}
          >
            <Text style={{ color: publication ? theme.text : theme.textMuted, flex: 1 }} numberOfLines={1}>
              {publication || 'Select publisher...'}
            </Text>
            <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Year" value={year} onChangeText={setYear} keyboardType="numeric" theme={theme} />
        </View>
      </View>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Field label="Price (₹)" value={price} onChangeText={setPrice} keyboardType="numeric" theme={theme} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Copies" value={copy} onChangeText={setCopy} keyboardType="numeric" theme={theme} />
        </View>
      </View>

      <Text style={[styles.label, { color: theme.textMuted }]}>ISBN</Text>
      <View style={styles.isbnRow}>
        <TextInput
          value={isbn}
          onChangeText={setIsbn}
          placeholder="ISBN-10 / ISBN-13"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { flex: 1, backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
        />
        <TouchableOpacity
          onPress={openScanner}
          style={[styles.scanBtn, { backgroundColor: theme.primaryLight }]}
        >
          <Ionicons name="barcode-outline" size={22} color={theme.primary} />
        </TouchableOpacity>
      </View>

      <Field label="Format (Hardcover / Paperback / E-book / Audiobook)" value={format} onChangeText={setFormat} theme={theme} />
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Field label="Total Pages" value={totalPages} onChangeText={setTotalPages} keyboardType="numeric" theme={theme} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Translator" value={translator} onChangeText={setTranslator} theme={theme} />
        </View>
      </View>
      <Field label="Tags (comma separated, e.g. thriller, classic)" value={tags} onChangeText={setTags} theme={theme} />
      <Field label="Series Name" value={seriesName} onChangeText={setSeriesName} theme={theme} />
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Field label="Series Volume #" value={seriesVol} onChangeText={setSeriesVol} keyboardType="numeric" theme={theme} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Total Volumes" value={seriesTotal} onChangeText={setSeriesTotal} keyboardType="numeric" theme={theme} />
        </View>
      </View>
      <Field label="Store / Purchase Location" value={storeLocation} onChangeText={setStoreLocation} theme={theme} />

      <Text style={[styles.label, { color: theme.textMuted }]}>Ownership Status</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {(['owned', 'loaned', 'sold', 'donated', 'lost'] as OwnershipStatus[]).map((st) => {
          const active = ownershipStatus === st;
          return (
            <TouchableOpacity
              key={st}
              onPress={() => setOwnershipStatus(st)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 16,
                borderWidth: 1,
                backgroundColor: active ? theme.primary : theme.card,
                borderColor: active ? theme.primary : theme.border,
              }}
            >
              <Text style={{ color: active ? '#FFF' : theme.text, fontSize: 12, fontWeight: '600' }}>
                {st.charAt(0).toUpperCase() + st.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Field label="Description / Notes" value={description} onChangeText={setDescription} multiline theme={theme} />

      <View style={[styles.switchRow, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={{ color: theme.text, fontWeight: '600' }}>Save to Purchase Wishlist</Text>
        <Switch value={isWishlist} onValueChange={setIsWishlist} />
      </View>

      <TouchableOpacity
        onPress={handleSave}
        style={[styles.saveBtn, { backgroundColor: theme.primary }]}
      >
        <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 15 }}>
          {bookId ? 'Update Book' : 'Save Book'}
        </Text>
      </TouchableOpacity>

      {/* Searchable Dropdown Modal for Author, Genre, Publication */}
      <SearchableSelectModal
        visible={pickerModal !== null}
        title={
          pickerModal === 'author'
            ? 'Select Author'
            : pickerModal === 'genre'
              ? 'Select Genre'
              : 'Select Publisher'
        }
        value={
          pickerModal === 'author'
            ? author
            : pickerModal === 'genre'
              ? genre
              : publication
        }
        options={
          pickerModal === 'author'
            ? authorOptions
            : pickerModal === 'genre'
              ? genreOptions
              : pubOptions
        }
        categories={pickerModal === 'genre' ? GENRE_CATEGORIES : undefined}
        searchPlaceholder={
          pickerModal === 'author'
            ? 'Search author or type new...'
            : pickerModal === 'genre'
              ? 'Search genre or type new...'
              : 'Search publisher or type new...'
        }
        onSelect={(val) => {
          if (pickerModal === 'author') setAuthor(val);
          else if (pickerModal === 'genre') setGenre(val);
          else if (pickerModal === 'publication') setPublication(val);
        }}
        onAddNew={(val) => {
          if (pickerModal === 'author') {
            setAuthorOptions((prev) => [{ label: val, category: 'New' }, ...prev]);
          } else if (pickerModal === 'genre') {
            setGenreOptions((prev) => [{ label: val, category: 'Custom' }, ...prev]);
          } else if (pickerModal === 'publication') {
            setPubOptions((prev) => [{ label: val, category: 'New' }, ...prev]);
          }
        }}
        onClose={() => setPickerModal(null)}
      />

      {/* Shelf Picker Modal */}
      <Modal visible={shelfModal} animationType="slide">
        <View style={[styles.container, { backgroundColor: theme.bg, padding: 16, paddingTop: 16 + insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.modalHeader}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>Select Shelf</Text>
            <TouchableOpacity onPress={() => setShelfModal(false)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>
          <TextInput
            value={shelfSearch}
            onChangeText={(t) => {
              setShelfSearch(t);
              setShelfLimit(30);
            }}
            placeholder="Filter shelves..."
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border, marginBottom: 12 }]}
          />
          <FlatList
            data={filteredShelves.slice(0, shelfLimit)}
            keyExtractor={(item) => String(item.shelf_id)}
            initialNumToRender={20}
            maxToRenderPerBatch={15}
            windowSize={5}
            onEndReached={() => {
              if (shelfLimit < filteredShelves.length) setShelfLimit((c) => c + 30);
            }}
            onEndReachedThreshold={0.4}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => {
                  setShelfId(item.shelf_id);
                  setShelfModal(false);
                }}
                style={[styles.shelfOption, { borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '600', flex: 1, marginRight: 8 }}>
                  {formatShelfLabel(item)}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>{item.book_count ?? 0} books</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>

      {/* Web Cover Search Modal */}
      <Modal visible={coverSearchModal} animationType="slide">
        <View style={[styles.container, { backgroundColor: theme.bg, padding: 16, paddingTop: 16 + insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.modalHeader}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>
              Search Cover Image
            </Text>
            <TouchableOpacity onPress={() => setCoverSearchModal(false)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.isbnRow}>
            <TextInput
              value={coverQuery}
              onChangeText={setCoverQuery}
              onSubmitEditing={() => runCoverSearch()}
              placeholder="Book name or author..."
              placeholderTextColor={theme.textMuted}
              returnKeyType="search"
              style={[styles.input, { flex: 1, backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
            />
            <TouchableOpacity
              onPress={() => runCoverSearch()}
              style={[styles.scanBtn, { backgroundColor: theme.primary, width: 48 }]}
            >
              <Ionicons name="search" size={20} color="#FFF" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setPickedGoogleImg(null);
                setCoverSearchModal(false);
                setGoogleImgModal(true);
              }}
              style={[styles.scanBtn, { backgroundColor: theme.cardAlt, width: 48, borderWidth: 1, borderColor: theme.border }]}
            >
              <Ionicons name="logo-google" size={18} color={theme.text} />
            </TouchableOpacity>
          </View>

          {coverLoading ? (
            <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 30 }} />
          ) : (
            <FlatList
              data={coverResults}
              numColumns={2}
              columnWrapperStyle={{ gap: 10 }}
              keyExtractor={(_, idx) => String(idx)}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={async () => {
                    const detailed = await fetchOnlineBookDetails(item);
                    if (detailed.image) setCoverImage(detailed.image);
                    setCoverSearchModal(false);
                  }}
                  style={[styles.coverGridCard, { backgroundColor: theme.card, borderColor: theme.border }]}
                >
                  <Image
                    source={{ uri: item.image }}
                    resizeMode="contain"
                    style={{ width: '100%', height: 150, borderRadius: 6 }}
                  />
                  <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600', marginTop: 6 }} numberOfLines={2}>
                    {item.bookName}
                  </Text>
                  <Text style={{ color: theme.primary, fontSize: 10, marginTop: 2 }}>
                    {item.source}
                  </Text>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
                  Search to pick a cover image from BoiChitro, Google Books, or Open Library.
                </Text>
              }
            />
          )}
        </View>
      </Modal>

      {/* Google Search & Auto-Fill Book Modal */}
      <Modal
        visible={googleBookModal}
        animationType="slide"
        onRequestClose={() => {
          if (googleBookCanGoBack) googleBookWebRef.current?.goBack();
          else setGoogleBookModal(false);
        }}
      >
        <View style={[styles.container, { backgroundColor: theme.bg }]}>
          <View style={[styles.modalHeader, { padding: 14, paddingTop: 14 + insets.top, marginBottom: 0, backgroundColor: theme.card, borderBottomWidth: 1, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {googleBookCanGoBack ? (
                <TouchableOpacity onPress={() => googleBookWebRef.current?.goBack()}>
                  <Ionicons name="arrow-back" size={22} color={theme.text} />
                </TouchableOpacity>
              ) : null}
              <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text }}>
                Open a book page & Auto-Fill
              </Text>
            </View>
            <TouchableOpacity onPress={() => setGoogleBookModal(false)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>

          <GoogleWebView
            ref={googleBookWebRef}
            source={{
              uri: `https://www.google.com/search?q=${encodeURIComponent(
                `${bookName || isbn || ''} book`.trim()
              )}`,
            }}
            javaScriptEnabled
            onNavigationStateChange={(nav: any) => setGoogleBookCanGoBack(Boolean(nav.canGoBack))}
            onMessage={(event: any) => {
              try {
                const msg = JSON.parse(event.nativeEvent.data);
                if (msg.type === 'bookExtract' && msg.data) {
                  const d = msg.data;
                  if (d.bookName) setBookName(d.bookName);
                  if (d.bookNameInEnglish) setBookNameEng(d.bookNameInEnglish);
                  if (d.author) setAuthor(d.author);
                  if (d.publication) setPublication(d.publication);
                  if (d.isbn) setIsbn(d.isbn);
                  if (d.totalPages) setTotalPages(d.totalPages);
                  if (d.year) setYear(d.year);
                  if (d.language) setLanguage(d.language);
                  if (d.format) setFormat(d.format);
                  if (d.genre) setGenre(d.genre);
                  if (d.price) setPrice(d.price);
                  if (d.description) setDescription(d.description);
                  if (d.image) setCoverImage(d.image);
                  setGoogleBookModal(false);
                }
              } catch {}
            }}
            style={{ flex: 1 }}
          />

          <View style={[styles.googlePickBar, { backgroundColor: theme.card, borderColor: theme.border, paddingBottom: 12 + insets.bottom }]}>
            <TouchableOpacity
              onPress={extractBookFromWebView}
              style={[styles.saveBtn, { flex: 1, backgroundColor: theme.primary, paddingVertical: 12 }]}
            >
              <Text style={{ color: '#FFF', fontWeight: '700' }}>Auto-Fill From This Page</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Google Images In-App Picker Modal */}
      <Modal
        visible={googleImgModal}
        animationType="slide"
        onRequestClose={() => {
          if (googleImgCanGoBack) googleImgWebRef.current?.goBack();
          else setGoogleImgModal(false);
        }}
      >
        <View style={[styles.container, { backgroundColor: theme.bg }]}>
          <View style={[styles.modalHeader, { padding: 14, paddingTop: 14 + insets.top, marginBottom: 0, backgroundColor: theme.card, borderBottomWidth: 1, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {googleImgCanGoBack ? (
                <TouchableOpacity onPress={() => googleImgWebRef.current?.goBack()}>
                  <Ionicons name="arrow-back" size={22} color={theme.text} />
                </TouchableOpacity>
              ) : null}
              <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text }}>
                Tap any image in Google
              </Text>
            </View>
            <TouchableOpacity onPress={() => setGoogleImgModal(false)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>

          <GoogleWebView
            ref={googleImgWebRef}
            source={{
              uri: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
                `${coverQuery || bookName || 'book'} book cover`
              )}`,
            }}
            javaScriptEnabled
            onNavigationStateChange={(nav: any) => setGoogleImgCanGoBack(Boolean(nav.canGoBack))}
            injectedJavaScript={`
              document.addEventListener('click', function(e) {
                const img = e.target.closest ? e.target.closest('img') : null;
                if (img && img.src && !img.src.startsWith('data:')) {
                  window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'img', src: img.src }));
                }
              }, true);
              true;
            `}
            onMessage={(event: any) => {
              try {
                const msg = JSON.parse(event.nativeEvent.data);
                if (msg.type === 'img' && msg.src) {
                  setPickedGoogleImg(msg.src);
                }
              } catch {}
            }}
            style={{ flex: 1 }}
          />

          {pickedGoogleImg ? (
            <View style={[styles.googlePickBar, { backgroundColor: theme.card, borderColor: theme.border, paddingBottom: 12 + insets.bottom }]}>
              <Image source={{ uri: pickedGoogleImg }} style={{ width: 44, height: 60, borderRadius: 6 }} />
              <TouchableOpacity
                onPress={async () => {
                  const rawUrl = pickedGoogleImg;
                  setGoogleImgModal(false);
                  if (bookId) {
                    try {
                      const savedWebp = await compressAndSaveImage(rawUrl, 'bookImages');
                      await updateBookCover(bookId, savedWebp);
                      setCoverImage(savedWebp);
                    } catch {
                      setCoverImage(rawUrl);
                    }
                  } else {
                    setCoverImage(rawUrl);
                  }
                }}
                style={[styles.saveBtn, { flex: 1, backgroundColor: theme.primary, paddingVertical: 12 }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>Use This Cover</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* Online Book Search Modal */}
      <Modal visible={onlineModal} animationType="slide">
        <View style={[styles.container, { backgroundColor: theme.bg, padding: 16, paddingTop: 16 + insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.modalHeader}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>
              Search Online Books
            </Text>
            <TouchableOpacity onPress={() => setOnlineModal(false)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.isbnRow}>
            <TextInput
              value={onlineQuery}
              onChangeText={setOnlineQuery}
              onSubmitEditing={() => runOnlineSearch()}
              placeholder="Book name, author, or ISBN..."
              placeholderTextColor={theme.textMuted}
              returnKeyType="search"
              style={[styles.input, { flex: 1, backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
            />
            <TouchableOpacity
              onPress={() => runOnlineSearch()}
              style={[styles.scanBtn, { backgroundColor: theme.primary, width: 54 }]}
            >
              <Ionicons name="search" size={20} color="#FFF" />
            </TouchableOpacity>
          </View>

          {onlineLoading ? (
            <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 30 }} />
          ) : (
            <FlatList
              data={onlineResults}
              keyExtractor={(_, idx) => String(idx)}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => applyOnlineBook(item)}
                  style={[styles.onlineResultRow, { backgroundColor: theme.card, borderColor: theme.border }]}
                >
                  {item.image ? (
                    <Image source={{ uri: item.image }} style={styles.onlineThumb} />
                  ) : (
                    <View style={[styles.onlineThumb, { backgroundColor: theme.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
                      <Ionicons name="book-outline" size={20} color={theme.primary} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }} numberOfLines={2}>
                      {item.bookName}
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                      {item.author || 'Unknown Author'} {item.publication ? `• ${item.publication}` : ''}
                    </Text>
                    <Text style={{ color: theme.primary, fontSize: 11, marginTop: 3 }}>
                      {item.source} {item.isbn ? `• ISBN ${item.isbn}` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <View style={{ alignItems: 'center', marginTop: 40, gap: 12 }}>
                  <Text style={{ color: theme.textMuted, textAlign: 'center' }}>
                    {onlineQuery.trim()
                      ? `No results found on Book Sites for "${onlineQuery.trim()}".`
                      : 'Search by book title, author, or ISBN to auto-fill details.'}
                  </Text>
                  {onlineQuery.trim() ? (
                    <TouchableOpacity
                      onPress={() => {
                        setBookName((prev) => prev || onlineQuery.trim());
                        setOnlineModal(false);
                        setGoogleBookModal(true);
                      }}
                      style={[styles.smallGoogleBtn, { backgroundColor: theme.primary }]}
                    >
                      <Ionicons name="logo-google" size={16} color="#FFF" />
                      <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 13 }}>
                        Search "{onlineQuery.trim()}" in Google
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              }
            />
          )}
        </View>
      </Modal>

      {/* Barcode Scanner Modal */}
      <Modal visible={scannerOpen} animationType="slide">
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a'] }}
            onBarcodeScanned={({ data }) => {
              if (scanLockRef.current) return;
              scanLockRef.current = true;
              setScannerOpen(false);
              setIsbn(data);
              setOnlineQuery(data);
              setOnlineModal(true);
              runOnlineSearch(data);
            }}
          />
          <View style={styles.scanOverlay} pointerEvents="none">
            <View style={styles.scanBox} />
            <Text style={styles.scanHint}>Align ISBN barcode inside the box</Text>
          </View>
          <TouchableOpacity onPress={() => setScannerOpen(false)} style={[styles.closeScan, { bottom: 30 + insets.bottom }]}>
            <Text style={{ color: '#FFF', fontWeight: '700' }}>Close</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  keyboardType,
  multiline,
  theme,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: any;
  multiline?: boolean;
  theme: any;
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        multiline={multiline}
        style={[
          styles.input,
          {
            backgroundColor: theme.card,
            color: theme.text,
            borderColor: theme.border,
            minHeight: multiline ? 80 : 44,
            textAlignVertical: multiline ? 'top' : 'center',
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  pickerBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  row: { flexDirection: 'row', gap: 10 },
  isbnRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  scanBtn: { width: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  saveBtn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  smallGoogleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  onlineSearchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
  },
  onlineResultRow: {
    flexDirection: 'row',
    gap: 12,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
    alignItems: 'center',
  },
  onlineThumb: { width: 46, height: 64, borderRadius: 6 },
  coverActionsRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  coverActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  coverGridCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    padding: 8,
    marginBottom: 10,
  },
  googlePickBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderTopWidth: 1,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  shelfOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  closeScan: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.75)',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
  },
  scanOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  scanBox: {
    width: 260,
    height: 150,
    borderWidth: 2.5,
    borderColor: '#4ADE80',
    borderRadius: 14,
    backgroundColor: 'transparent',
  },
  scanHint: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 14,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
});
