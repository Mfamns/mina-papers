const CACHE = 'mina-papers-v9';
const SHELL = ['./', './index.html', './styles.css', './app.js', './manifest.webmanifest',
  './pdf.min.js', './pdf.worker.min.js',
  './icon-192.png', './icon-512.png', './favicon.svg', './apple-touch-icon.png',
  './logo-daily.png', './logo-church.png', './logo-science.png', './logo-economy.png', './logo-spiritual.png', './logo-hymn.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith('/data.json')) {
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(new Request('./data.json'), copy));
          return res;
        })
        .catch(() => caches.match('./data.json').then((hit) => hit || caches.match(req)))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
