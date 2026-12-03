// Foam Shop POS — Service Worker for Reliable Offline Shell & Static Caching
const CACHE_VERSION = 'v3';
const PAGE_CACHE = `foam-shop-pos-pages-${CACHE_VERSION}`;
const RSC_CACHE = `foam-shop-pos-rsc-${CACHE_VERSION}`;
const ASSET_CACHE = `foam-shop-pos-assets-${CACHE_VERSION}`;
const ACTIVE_CACHES = new Set([PAGE_CACHE, RSC_CACHE, ASSET_CACHE]);

const STATIC_PRECACHE = [
  '/manifest.json',
  '/favicon.ico',
];

const SHELL_ROUTES = ['/pos', '/pos/history'];

async function cacheRouteIfAuthenticated(urlPath) {
  try {
    const res = await fetch(urlPath, {
      cache: 'no-cache',
      credentials: 'same-origin',
      redirect: 'manual',
    });
    // Only store true 200 HTML shell responses, never 307/opaqueredirect to /login
    if (res && res.status === 200 && !res.redirected && res.type !== 'opaqueredirect') {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html') || urlPath.endsWith('.json') || urlPath.endsWith('.ico')) {
        const cache = await caches.open(PAGE_CACHE);
        await cache.put(urlPath, res.clone());
      }
    }
  } catch {
    // Ignore when offline or unauthenticated
  }
}

// 1. Install Event: Precache static files and authenticated shell routes safely
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const assetCache = await caches.open(ASSET_CACHE);
      await Promise.allSettled(
        STATIC_PRECACHE.map((url) =>
          fetch(url, { cache: 'no-cache' })
            .then((res) => {
              if (res.ok && !res.redirected) return assetCache.put(url, res);
            })
            .catch(() => {})
        )
      );
      await Promise.allSettled(SHELL_ROUTES.map((route) => cacheRouteIfAuthenticated(route)));
    })()
  );
});

// 2. Activate Event: Clean old caches (including poisoned v2 caches) and claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (!ACTIVE_CACHES.has(key)) {
              return caches.delete(key);
            }
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

// Allow authenticated pages (like /pos) to refresh their cached offline shell after login or SPA nav
self.addEventListener('message', (event) => {
  if (event?.data?.type === 'CACHE_POS_SHELL') {
    event.waitUntil(
      Promise.allSettled(SHELL_ROUTES.map((route) => cacheRouteIfAuthenticated(route)))
    );
  }
});

function offlineFallbackHtml() {
  return new Response(
    `<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>Foam Shop POS — Offline</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>
          body { font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f8fafc; color: #1e293b; text-align: center; }
          .card { background: white; padding: 2rem; border-radius: 1rem; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1); max-width: 400px; }
          h1 { font-size: 1.25rem; color: #0f172a; margin-bottom: 0.5rem; }
          p { font-size: 0.875rem; color: #64748b; margin-bottom: 1.5rem; }
          a { display: inline-block; background: #0f9d58; color: white; padding: 0.625rem 1.25rem; border-radius: 0.5rem; text-decoration: none; font-weight: bold; font-size: 0.875rem; }
        </style>
      </head>
      <body>
        <div class="card">
          <h1>Offline Mode</h1>
          <p>Internet connection is currently unavailable.</p>
          <a href="/pos">Retry POS</a>
        </div>
      </body>
    </html>`,
    { headers: { 'Content-Type': 'text/html' } }
  );
}

// 3. Fetch Event: Separate HTML shell caching, Next RSC flights, and immutable static chunks
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only handle same-origin HTTP(S) GET requests
  if (request.method !== 'GET') return;
  if (!url.protocol.startsWith('http')) return;
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls, SSE streams, or HMR sockets
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.includes('/_next/webpack-hmr') || url.pathname.includes('/_next/hmr')) return;

  // Keep Next.js App Router RSC payload requests out of the HTML page cache,
  // but cache /pos RSC payloads in their own RSC_CACHE so soft offline redirects succeed too.
  const isRscRequest =
    request.headers.get('RSC') === '1' || url.searchParams.has('_rsc');
  if (isRscRequest) {
    if (url.pathname === '/pos') {
      event.respondWith(
        caches.open(RSC_CACHE).then(async (cache) => {
          try {
            const networkResponse = await fetch(request);
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              !networkResponse.redirected
            ) {
              await cache.put('/pos?_rsc', networkResponse.clone());
            }
            return networkResponse;
          } catch {
            const cachedRsc = await cache.match('/pos?_rsc');
            if (cachedRsc) return cachedRsc;
            return new Response('', { status: 503 });
          }
        })
      );
    }
    return;
  }

  // A. HTML Navigation Requests: Network-First, never cache redirects (e.g., to /login)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            !networkResponse.redirected
          ) {
            const contentType = networkResponse.headers.get('content-type') || '';
            const finalPath = new URL(networkResponse.url).pathname;
            if (contentType.includes('text/html') && !finalPath.startsWith('/login')) {
              const cache = await caches.open(PAGE_CACHE);
              await cache.put(finalPath, networkResponse.clone());
            }
          }
          return networkResponse;
        })
        .catch(async () => {
          const pageCache = await caches.open(PAGE_CACHE);
          const pathnameMatch = await pageCache.match(url.pathname);
          if (pathnameMatch) return pathnameMatch;

          if (url.pathname.startsWith('/pos')) {
            const posFallback = await pageCache.match('/pos');
            if (posFallback) return posFallback;
          }

          return offlineFallbackHtml();
        })
    );
    return;
  }

  // B. Versioned Immutable Next.js Static Chunks (/_next/static/*): Cache-First
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })
    );
    return;
  }

  // C. Other Same-Origin Static Assets (images, fonts, icons, manifest): Stale-While-Revalidate
  const dest = request.destination;
  if (['style', 'script', 'font', 'image', 'manifest'].includes(dest)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cachedResponse = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => cachedResponse);

        return cachedResponse || fetchPromise;
      })
    );
  }
});
