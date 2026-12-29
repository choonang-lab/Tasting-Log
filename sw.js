/* Tasting Log service worker.
   Bump CACHE together with BUILD in index.html on every release.
   Own files: network first (fresh online, cached offline). Icons and the title font: cache first.
   api.github.com is never touched. Only this app's own old caches are cleared. */
const CACHE = 'tl-v4';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(FILES.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k.startsWith('tl-')).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  const own = url.origin === self.location.origin, font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (req.method !== 'GET' || !(own || font)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const keep = (r) => { if (r.ok || r.type === 'opaque') cache.put(req, r.clone()); return r; };
    if (font || /\.png$/.test(url.pathname)) {
      const hit = await cache.match(req);
      return hit || keep(await fetch(req));
    }
    try { return keep(await fetch(req)); }
    catch (err) {
      const hit = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' && (await cache.match('./index.html')));
      if (hit) return hit;
      throw err;
    }
  })());
});
