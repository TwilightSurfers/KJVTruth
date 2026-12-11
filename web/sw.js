// sw.js - Offline-first PWA Service Worker for KJV Truth (kjvtruth.org).
// Caches the immutable Bible corpus (KJV.txt + xrefs.bin) separately from the app shell
// so updates never re-download 7.2 MB, and bypasses /api/* for future auth & D1 sync.

const SHELL_CACHE = 'kjvtruth-shell-v264';
const DATA_CACHE = 'kjvtruth-data-v1';

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/theme.css?v=264',
  './js/boot-theme.js?v=264',
  './js/app.js?v=264',
  './js/settings.js?v=264',
  './js/local-store.js?v=264',
  './js/highlighter.js?v=264',
  './js/verseofday.js?v=264',
  './js/tiles.js?v=264',
  './js/engine.worker.js?v=264',
  './js/pdf-export.js?v=264',
  './js/share-image.js?v=264',
  './js/reference.js?v=264'
];

const IMMUTABLE_DATA_ASSETS = [
  './favicon.ico',
  './icons/pwa-192.png',
  './icons/pwa-512.png',
  './data/KJV.txt',
  './data/xrefs.bin'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const [shellCache, dataCache] = await Promise.all([
      caches.open(SHELL_CACHE),
      caches.open(DATA_CACHE)
    ]);
    await shellCache.addAll(SHELL_ASSETS).catch(() => {});
    // Only fetch immutable data assets that are not already cached
    await Promise.all(IMMUTABLE_DATA_ASSETS.map(async url => {
      const existing = await dataCache.match(url);
      if (!existing) {
        try { await dataCache.add(url); } catch {}
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k.startsWith('kjvtruth-shell-') && k !== SHELL_CACHE)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

function isImmutablePath(pathname) {
  return (
    pathname.startsWith('/data/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/img/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/favicon.ico'
  );
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never intercept or cache future Worker auth / D1 sync / billing API calls
  if (url.pathname.startsWith('/api/')) return;

  // Dynamic Cloudflare Pages Function share links (/v/<book>/<chap>/<verse>?s=XX):
  // let Cloudflare serve dynamic OG tags online, and fall back to the local SPA hash route offline
  if (url.pathname.startsWith('/v/')) {
    event.respondWith((async () => {
      try {
        return await fetch(req);
      } catch {
        try {
          const rest = url.pathname.slice(3);
          const safePath = /^[a-z0-9\-/]{1,120}$/i.test(rest) ? rest : '';
          const safeSearch = url.search.length <= 256 ? url.search : '';
          const target = new URL(safePath ? `/#/${safePath}${safeSearch}` : '/', self.location.origin);
          return Response.redirect(target.href, 302);
        } catch {
          return Response.redirect(`${self.location.origin}/`, 302);
        }
      }
    })());
    return;
  }

  if (isImmutablePath(url.pathname)) {
    // Cache-First for immutable Bible text, xrefs, fonts, images & icons
    event.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      const cached = await cache.match(req, { ignoreSearch: false });
      if (cached) return cached;
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // Network-First with Cache Fallback for HTML navigations, CSS, JS, and manifest
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      const cached = await cache.match(req);
      if (cached) return cached;
      if (req.mode === 'navigate') {
        const indexFallback = await cache.match('./index.html') || await cache.match('./');
        if (indexFallback) return indexFallback;
      }
      throw new Error('Offline and resource not cached');
    }
  })());
});
