// Service worker. vite.config.ts fills in PRECACHE and VERSION at build time.
// A new version installs in the background and takes over once every window of
// the app is closed, so a running page never loses the files it was built with.
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const CACHE = 'app-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // The page itself: the network when it answers quickly, else the cached shell.
    event.respondWith(
      Promise.race([fetch(req), timeout(3000)])
        .then((res) => (res.ok ? res : Promise.reject(new Error(String(res.status)))))
        .catch(() => caches.match('./index.html', { cacheName: CACHE }).then((r) => r || caches.match('./'))),
    );
    return;
  }
  // Build files are hashed and never change: cache first. Anything else: cached
  // copy now, refreshed in the background.
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      const net = fetch(req).then((res) => {
        if (res.ok && res.headers.get('content-type') !== 'text/html') cache.put(req, res.clone());
        return res;
      });
      if (hit) {
        event.waitUntil(net.catch(() => {}));
        return hit;
      }
      return net;
    }),
  );
});
