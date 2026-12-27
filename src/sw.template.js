// Cache-first service worker. The build fills in the version and the file list.
// It only ever touches its own caches, never IndexedDB, so an update cannot erase entries.
const PREFIX = 'daily-planner:' + self.registration.scope + ':';
const CACHE = PREFIX + '__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await fillCache(); // if any file fails, the install fails and the old version stays
    await self.skipWaiting();
  })());
});

const LOOSE = { ignoreSearch: true, ignoreVary: true };
const address = file => new URL(file, self.registration.scope).href;

/** Downloads whatever is missing. Run at install and at every start, because iOS may clear stored files. */
async function fillCache() {
  const cache = await caches.open(CACHE);
  const missing = [];
  for (const f of FILES) if (!await cache.match(address(f), LOOSE)) missing.push(f);
  // 'reload' skips the HTTP cache
  if (missing.length) await cache.addAll(missing.map(f => new Request(address(f), { cache: 'reload' })));
}

// The page asks "can you start offline?" and gets an answer based on the files really stored.
self.addEventListener('message', event => {
  if (event.data !== 'check-offline') return;
  event.waitUntil(fillCache().then(
    () => event.ports[0].postMessage({ ready: true }),
    err => event.ports[0].postMessage({ ready: false, reason: String(err && err.message || err) })));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys())
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = request.mode === 'navigate'
      ? await cache.match(address('index.html'), LOOSE)
      : await cache.match(request, LOOSE);
    return hit || fetch(request);
  })());
});
