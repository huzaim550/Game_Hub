/**
 * Hand-written service worker — no Workbox, because the caching policy here is
 * two rules and a build-time asset manifest would be more machinery than the
 * problem deserves.
 *
 * - Hashed assets under /assets/ are immutable, so cache-first is always
 *   correct and gives instant repeat loads (including the 358 kB engine).
 * - HTML is network-first, so a deploy reaches people immediately instead of
 *   pinning them to a stale page forever.
 * - /ws is never touched. A WebSocket upgrade must not go anywhere near the
 *   cache.
 */

const VERSION = 'v1';
const ASSET_CACHE = `arcade-assets-${VERSION}`;
const PAGE_CACHE = `arcade-pages-${VERSION}`;

self.addEventListener('install', (event) => {
  // Take over promptly; there is no migration to stage.
  self.skipWaiting();
  event.waitUntil(caches.open(PAGE_CACHE));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== ASSET_CACHE && k !== PAGE_CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/ws')) return;
  if (url.pathname === '/healthz') return;

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(req));
    return;
  }

  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html')) {
    event.respondWith(networkFirst(req));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    // Offline: serve the last copy of this page, or the hub as a fallback.
    return (await cache.match(req)) ?? (await cache.match('/')) ?? Response.error();
  }
}
