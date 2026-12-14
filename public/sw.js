// Lerni PWA Service Worker
//
// Strategy:
//   - Navigations / index.html: network-first (revalidated, bypasses HTTP cache), cache fallback offline.
//   - Hashed build assets (assets/*): cache-first (immutable filenames).
//   - Other same-origin static files (icons, manifest): stale-while-revalidate.
//   - Google Fonts: CSS stale-while-revalidate, font files cache-first, in a long-lived cache.
//   - sw.js itself, non-GET, opaque and error responses are never cached.
//
// BUILD_ID and PRECACHE_ASSETS are replaced at build time by scripts/stamp-sw.mjs (run from `npm run build`). Every deploy with
// different output yields a byte-different sw.js, which is what triggers the browser update flow.
const BUILD_ID = '__LERNI_BUILD_ID__';
// Every hashed file in dist/assets (relative to scope), injected at build time so lazy-loaded
// chunks work offline too. Left empty when unstamped; install then falls back to parsing index.html.
const PRECACHE_ASSETS = [/*__LERNI_PRECACHE__*/];

const PREFIX = 'lerni-';
const SHELL_CACHE = `${PREFIX}shell-${BUILD_ID}`;
const ASSET_CACHE = `${PREFIX}assets-${BUILD_ID}`;
const FONT_CACHE = `${PREFIX}fonts-v1`; // cross-deploy; font URLs are versioned by Google
const KEEP_CACHES = [SHELL_CACHE, ASSET_CACHE, FONT_CACHE];

// Resolve everything against the SW scope so the app works under any deploy base path.
const SCOPE = new URL(self.registration.scope);
const scoped = (path) => new URL(path, SCOPE).href;
const INDEX_URL = scoped('index.html');
const SW_URL = new URL(self.location.href);
SW_URL.search = '';

const SHELL_URLS = [scoped('manifest.json'), scoped('icon.svg')];
const FONT_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Vazirmatn:wght@100..900&display=swap';
const FONT_ORIGINS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

const isGoodResponse = (response) =>
  !!response && response.ok && response.status === 200 && response.type !== 'opaque' && response.type !== 'opaqueredirect';

const isHtml = (response) => (response.headers.get('content-type') || '').includes('text/html');

// A navigation request has redirect mode "manual"; a followed redirect can't be returned to it as-is.
const cleanRedirect = async (response) => {
  if (!response.redirected) return response;
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
};

const putSafe = async (cacheName, key, response) => {
  if (!isGoodResponse(response)) return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response);
  } catch {
    // Quota or other storage errors must never break the response path.
  }
};

// ---------- Install: pre-cache app shell + the hashed assets index.html references ----------
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);

      // index.html is required for the offline fallback; fetch it fresh, bypassing the HTTP cache.
      const indexResponse = await fetch(INDEX_URL, { cache: 'no-cache', credentials: 'same-origin' });
      if (!isGoodResponse(indexResponse)) throw new Error('index.html precache failed');
      const html = await indexResponse.clone().text();
      await shell.put(INDEX_URL, await cleanRedirect(indexResponse));

      await Promise.all(
        SHELL_URLS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'no-cache', credentials: 'same-origin' });
            await putSafe(SHELL_CACHE, url, res);
          } catch {}
        })
      );

      // Hashed build assets (all chunks, including lazy ones) so the app works fully offline.
      const assetUrls = new Set(PRECACHE_ASSETS.map(scoped));
      if (assetUrls.size === 0) for (const match of html.matchAll(/(?:src|href)=["']([^"']*assets\/[^"']+)["']/g)) {
        const url = new URL(match[1], INDEX_URL);
        if (url.origin === self.location.origin) assetUrls.add(url.href);
      }
      // A few at a time, not all at once: a burst of parallel origin fetches makes the CDN time out.
      const queue = [...assetUrls];
      const worker = async () => {
        for (let url = queue.shift(); url; url = queue.shift()) {
          try {
            const cached = await caches.match(url); // reuse unchanged hashed files from the previous build
            const res = cached || (await fetch(url, { credentials: 'same-origin' }));
            await putSafe(ASSET_CACHE, url, res);
          } catch {}
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));

      try {
        const fontCss = await fetch(FONT_CSS_URL, { mode: 'cors' });
        await putSafe(FONT_CACHE, FONT_CSS_URL, fontCss);
      } catch {}
      // No skipWaiting() here: the page decides when to activate (see SKIP_WAITING below),
      // so a running tab never has its old lazy chunks pulled from under it.
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// ---------- Activate: drop caches from previous builds, take control ----------
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          // Delete our old versioned caches plus the legacy 'lerni-pwa-v1' cache.
          .filter((name) => name.startsWith(PREFIX) && !KEEP_CACHES.includes(name))
          .map((name) => caches.delete(name))
      );
      // Navigation preload is deliberately not used: it goes through the HTTP cache
      // (GitHub Pages sends max-age=600), which would reintroduce stale index.html.
      if (self.registration.navigationPreload) {
        try { await self.registration.navigationPreload.disable(); } catch {}
      }
      await self.clients.claim();
    })()
  );
});

// ---------- Strategies ----------
const networkFirstNavigation = async (event) => {
  try {
    // no-cache: revalidate with the server (cheap 304), never serve a stale HTTP-cached index.html.
    let response = await fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' });
    response = await cleanRedirect(response);
    const url = new URL(event.request.url);
    const isShellUrl = url.pathname === SCOPE.pathname || url.href.split(/[?#]/)[0] === INDEX_URL;
    if (isShellUrl && isGoodResponse(response) && isHtml(response)) {
      await putSafe(SHELL_CACHE, INDEX_URL, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(INDEX_URL);
    if (cached) return cached;
    return new Response(
      '<!doctype html><meta charset="utf-8"><title>Offline</title><p style="font-family:sans-serif;padding:2rem">Lerni is offline and has not been cached yet. Reconnect and reload.</p>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
};

const cacheFirst = async (request, cacheName) => {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  await putSafe(cacheName, request, response.clone());
  return response;
};

const staleWhileRevalidate = async (event, cacheName) => {
  const { request } = event;
  const cached = await caches.match(request);
  const network = fetch(request)
    .then(async (response) => {
      await putSafe(cacheName, request, response.clone());
      return response;
    })
    .catch(() => undefined);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const response = await network;
  if (response) return response;
  if (request.destination === 'image') {
    const fallback = await caches.match(scoped('icon.svg'));
    if (fallback) return fallback;
  }
  return Response.error();
};

// ---------- Fetch routing ----------
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  // Range requests (media) are not handled by the cache API correctly.
  if (request.headers.has('range')) return;

  if (url.origin === self.location.origin) {
    // Outside our scope, or the SW script itself: let the browser handle it.
    if (!url.href.startsWith(SCOPE.href)) return;
    if (url.pathname === SW_URL.pathname) return;
    // Dev server internals (SW isn't registered in dev, but be defensive).
    if (url.pathname.includes('/@') || url.pathname.includes('/src/') || url.pathname.includes('/node_modules/')) return;

    if (request.mode === 'navigate') {
      event.respondWith(networkFirstNavigation(event));
      return;
    }
    if (url.href.startsWith(scoped('assets/'))) {
      event.respondWith(cacheFirst(request, ASSET_CACHE));
      return;
    }
    event.respondWith(staleWhileRevalidate(event, SHELL_CACHE));
    return;
  }

  if (FONT_ORIGINS.includes(url.origin)) {
    if (url.origin === 'https://fonts.gstatic.com') {
      event.respondWith(cacheFirst(request, FONT_CACHE));
    } else {
      event.respondWith(staleWhileRevalidate(event, FONT_CACHE));
    }
  }
  // All other cross-origin requests (AI endpoints etc.) pass through untouched.
});
