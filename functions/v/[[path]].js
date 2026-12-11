// functions/v/[[path]].js - Cloudflare Pages Function for KJV Truth verse share links.
//
// URL format:
//   https://kjvtruth.org/v/<book-slug>/<chapter>/<verse>?s=<2-char-code>
//   (also supports legacy ?img=<id>&font=<id>&size=<id>&scrim=<dark|light>)
//
// Why this exists:
//   Social media & messaging link-preview crawlers strip URL hash fragments (#/...),
//   so a hash-only link like /#/john/3/16?s=em always previews the root homepage og-share.jpg.
//   This edge function receives the clean /v/... path, validates the verse & opaque ?s=XX code
//   strictly against hardcoded pre-approved allowlists, looks up the verbatim KJV verse from
//   the immutable /data/KJV.txt asset, returns dynamic Open Graph / Twitter Card metadata
//   pointing og:image to the exact selected share photo, and sends human browsers directly
//   into /#/<book-slug>/<chapter>/<verse>?s=XX with zero inline JS (strict CSP safe).

// Must stay in lockstep with SHARE_PHOTOS, SHARE_FONTS, SHARE_SIZE_KEYS, SHARE_SCRIM_KEYS
// and the base-36 codec in web/js/share-image.js.
const SHARE_PHOTOS = [
  { id: 'autumn-river',    file: '/img/share/autumn-river.jpg',    label: 'Autumn River',    w: 1024, h: 1024 },
  { id: 'lavender-valley', file: '/img/share/lavender-valley.jpg', label: 'Golden Valley',   w: 1200, h: 896  },
  { id: 'coastal-cliffs',  file: '/img/share/coastal-cliffs.jpg',  label: 'Coastal Cliffs',  w: 1200, h: 896  },
  { id: 'winter-pines',    file: '/img/share/winter-pines.jpg',    label: 'Winter Dawn',     w: 1200, h: 896  },
  { id: 'emerald-falls',   file: '/img/share/emerald-falls.jpg',   label: 'Emerald Falls',   w: 1200, h: 896  },
  { id: 'aurora-sky',      file: '/img/share/aurora-sky.jpg',      label: 'Northern Sky',    w: 1200, h: 896  },
  { id: 'redwood-mist',    file: '/img/share/redwood-mist.jpg',    label: 'Redwood Mist',    w: 1200, h: 896  },
  { id: 'canyon-sunset',   file: '/img/share/canyon-sunset.jpg',   label: 'Canyon Sunset',   w: 1200, h: 896  },
  { id: 'tranquil-pond',   file: '/img/share/tranquil-pond.jpg',   label: 'Tranquil Pond',   w: 1024, h: 1024 },
  { id: 'highland-hills',  file: '/img/share/highland-hills.jpg',  label: 'Highland Hills',  w: 1200, h: 896  },
  { id: 'coastal-bay',     file: '/img/share/coastal-bay.jpg',     label: 'Coastal Bay',     w: 1200, h: 896  },
  { id: 'twilight-dusk',   file: '/img/share/twilight-dusk.jpg',   label: 'Twilight Dusk',   w: 1200, h: 896  }
];

const SHARE_FONT_IDS = new Set([
  'cormorant', 'cormorant-i', 'dancing', 'great-vibes',
  'allura', 'alex-brush', 'parisienne', 'sacramento', 'segoe'
]);

const SHARE_FONT_COUNT = SHARE_FONT_IDS.size;
const SHARE_SIZE_COUNT = 3;
const SHARE_SCRIM_COUNT = 2;
const SHARE_CODE_MOD = 1296;
const SHARE_CODE_INV = 1115;
const SHARE_CODE_ADD = 277;

const SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'self'; frame-ancestors 'none'"
});

function redirectRoot(origin) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${origin}/`,
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS
    }
  });
}

function methodNotAllowed() {
  return new Response('Method Not Allowed', {
    status: 405,
    headers: {
      Allow: 'GET, HEAD',
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS
    }
  });
}

function parseStrictPositiveInt(raw, max) {
  if (typeof raw !== 'string' || !/^[1-9]\d{0,2}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
}

const KJV_BOOKS = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
  '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalm', 'Proverbs', 'Ecclesiastes', 'Song of Solomon',
  'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah',
  'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians',
  '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians',
  '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon',
  'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation'
];

function slugifyBook(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const BOOK_BY_SLUG = new Map();
for (const name of KJV_BOOKS) {
  BOOK_BY_SLUG.set(slugifyBook(name), name);
}
// Common plural alias for Psalm
BOOK_BY_SLUG.set('psalms', 'Psalm');

const PHOTO_BY_ID = new Map(SHARE_PHOTOS.map(p => [p.id, p]));

function decodeSharePhotoFromCode(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!/^[0-9a-z]{2}$/.test(clean)) return null;
  const mixed = parseInt(clean, 36);
  if (!Number.isInteger(mixed) || mixed < 0 || mixed >= SHARE_CODE_MOD) return null;
  const shifted = (((mixed - SHARE_CODE_ADD) % SHARE_CODE_MOD) + SHARE_CODE_MOD) % SHARE_CODE_MOD;
  const idx = (shifted * SHARE_CODE_INV) % SHARE_CODE_MOD;
  const fontIdx = Math.floor(idx / (SHARE_SCRIM_COUNT * SHARE_SIZE_COUNT)) % SHARE_FONT_COUNT;
  const photoIdx = Math.floor(idx / (SHARE_SCRIM_COUNT * SHARE_SIZE_COUNT * SHARE_FONT_COUNT));
  if (photoIdx < 0 || photoIdx >= SHARE_PHOTOS.length) return null;
  if (fontIdx < 0 || fontIdx >= SHARE_FONT_COUNT) return null;
  return SHARE_PHOTOS[photoIdx];
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Isolate-level cache of the immutable /data/KJV.txt string (~4.3 MB, <1 ms substring lookup)
let kjvTextPromise = null;

async function getKjvText(env, origin) {
  if (!kjvTextPromise) {
    kjvTextPromise = (async () => {
      const assetReq = new Request(`${origin}/data/KJV.txt`, { method: 'GET' });
      const res = await env.ASSETS.fetch(assetReq);
      if (!res.ok) throw new Error(`KJV.txt asset fetch failed (${res.status})`);
      return await res.text();
    })().catch(err => {
      kjvTextPromise = null;
      throw err;
    });
  }
  return kjvTextPromise;
}

function lookupVerseText(kjvText, ref) {
  if (!kjvText || !ref) return null;
  const needle = `\n${ref}\t`;
  const idx = kjvText.indexOf(needle);
  if (idx < 0) return null;
  const start = idx + needle.length;
  const end = kjvText.indexOf('\n', start);
  const raw = end >= 0 ? kjvText.slice(start, end) : kjvText.slice(start);
  return raw.replace(/\r$/, '').trim();
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const method = (request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return methodNotAllowed();
  }

  const url = new URL(request.url);
  const origin = url.origin;
  const segs = Array.isArray(params.path) ? params.path : (params.path ? [params.path] : []);

  // Validate /v/<book-slug>/<chapter>/<verse> with strict length & integer bounds
  if (segs.length < 2 || segs.length > 3 || url.search.length > 512) {
    return redirectRoot(origin);
  }
  const rawSeg0 = String(segs[0] || '');
  const rawSeg1 = String(segs[1] || '');
  const rawSeg2 = segs.length === 3 ? String(segs[2] || '') : '1';
  if (rawSeg0.length === 0 || rawSeg0.length > 64 || rawSeg1.length > 4 || rawSeg2.length > 4) {
    return redirectRoot(origin);
  }

  let bookSlugRaw = '';
  try {
    bookSlugRaw = decodeURIComponent(rawSeg0).toLowerCase().trim();
  } catch {
    return redirectRoot(origin);
  }
  const bookName = BOOK_BY_SLUG.get(bookSlugRaw);
  const chapNum = parseStrictPositiveInt(rawSeg1, 150);
  const verseNum = parseStrictPositiveInt(rawSeg2, 176);

  if (!bookName || chapNum === null || verseNum === null) {
    return redirectRoot(origin);
  }

  const canonicalSlug = slugifyBook(bookName);
  const ref = `${bookName} ${chapNum}:${verseNum}`;

  // Look up exact unaltered KJV Pure Cambridge Edition text from immutable asset
  let verseText = null;
  try {
    const kjvText = await getKjvText(env, origin);
    verseText = lookupVerseText(kjvText, ref);
  } catch {
    verseText = null;
  }

  // Invalid chapter/verse combination for this book -> clean redirect to root
  if (!verseText) {
    return redirectRoot(origin);
  }

  // Strictly resolve optional ?s=XX (or legacy ?img=...) against pre-approved allowlists
  const sCode = (url.searchParams.get('s') || '').trim().toLowerCase();
  const legacyImg = (url.searchParams.get('img') || '').trim();
  let photo = null;
  let cleanQuery = '';

  if (sCode) {
    photo = decodeSharePhotoFromCode(sCode);
    if (photo) cleanQuery = `?s=${encodeURIComponent(sCode)}`;
  } else if (legacyImg && PHOTO_BY_ID.has(legacyImg)) {
    photo = PHOTO_BY_ID.get(legacyImg);
    const qp = new URLSearchParams();
    qp.set('img', photo.id);
    const font = (url.searchParams.get('font') || '').trim().toLowerCase();
    const size = (url.searchParams.get('size') || '').trim().toLowerCase();
    const scrim = (url.searchParams.get('scrim') || '').trim().toLowerCase();
    if (font && SHARE_FONT_IDS.has(font)) qp.set('font', font);
    if (size && /^(square|story|wide)$/.test(size)) qp.set('size', size);
    if (scrim && /^(dark|light)$/.test(scrim)) qp.set('scrim', scrim);
    cleanQuery = `?${qp.toString()}`;
  }

  const canonicalUrl = `${origin}/v/${canonicalSlug}/${chapNum}/${verseNum}${cleanQuery}`;
  const appHashTarget = `/#/${canonicalSlug}/${chapNum}/${verseNum}${cleanQuery}`;

  const ogImageUrl = photo ? `${origin}${photo.file}` : `${origin}/og-share.jpg?v=2`;
  const ogImageW = photo ? photo.w : 1200;
  const ogImageH = photo ? photo.h : 630;
  const ogImageAlt = photo
    ? `${ref} (KJV) — ${photo.label} — KJV Truth`
    : `${ref} (KJV) — KJV Truth`;

  const title = `${ref} — KJV Truth`;
  const description = `“${verseText}” — ${ref} (King James Version, Pure Cambridge Edition)`;

  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    ...SECURITY_HEADERS
  };

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="KJV Truth">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}">
  <meta property="og:image:width" content="${ogImageW}">
  <meta property="og:image:height" content="${ogImageH}">
  <meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@twilightSurfers">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}">
  <meta name="twitter:image:alt" content="${escapeHtml(ogImageAlt)}">
  <meta http-equiv="refresh" content="0;url=${escapeHtml(appHashTarget)}">
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#0b1018;color:#f4f7fb;font-family:"Segoe UI",-apple-system,BlinkMacSystemFont,sans-serif}
    main{max-width:560px;text-align:center}
    h1{font-size:1.35rem;font-weight:600;margin:0 0 12px;color:#1BA1E2}
    blockquote{margin:0 0 20px;font-size:1.08rem;line-height:1.6}
    a{display:inline-block;padding:10px 18px;background:#1BA1E2;color:#fff;text-decoration:none;font-weight:600}
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(ref)} &bull; KJV</h1>
    <blockquote>&ldquo;${escapeHtml(verseText)}&rdquo;</blockquote>
    <a href="${escapeHtml(appHashTarget)}">Open in KJV Truth</a>
  </main>
</body>
</html>`;

  return new Response(html, { status: 200, headers });
}

export const onRequestGet = onRequest;
export const onRequestHead = onRequest;
