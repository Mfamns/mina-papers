const CACHE = 'mina-papers-v488';
const FEED_CACHE = 'mina-feed-v1';
const SHELL = ['./', './index.html', './styles.css?v=173', './app-v469.js?v=469', './sync.js?v=173', './manifest.webmanifest?v=173',
  './pdf.min.js?v=173', './pdf.worker.min.js?v=173',
  './icon-192.png', './mark-96.png', './mark-512.png', './icon-512.png', './favicon.svg', './apple-touch-icon.png',
  './logo-daily.png', './logo-church.png', './logo-science.png', './logo-economy.png', './logo-spiritual.png', './logo-hymn.png'];

self.addEventListener('install', (e) => {
  /* تحديث تلقائي: النسخة الجديدة بتاخد مكان القديمة على طول من غير ما نستنى دوسة من مينا */
  self.skipWaiting();
  /* كل ملف لوحده: لو واحد فشل التحديث بيكمل — النسخة القديمة ما تفضلش متثبتة */
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null)))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k.indexOf('mina-papers-') === 0).map((k) => caches.delete(k))))
      .then(() => caches.open(CACHE).then((c) => c.delete(new Request('./data.json')).catch(() => null)))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

/* حماية من الإعلانات والتتبع: أي دومين إعلانات/تتبع مش بيتحمّل أصلاً */
const BLOCK = ['doubleclick.net','googlesyndication.com','googleadservices.com','google-analytics.com',
  'googletagmanager.com','googletagservices.com','adservice.google.com','amazon-adsystem.com',
  'facebook.net','connect.facebook.net','adsrvr.org','criteo.com','taboola.com','outbrain.com',
  'scorecardresearch.com','quantserve.com','hotjar.com','mixpanel.com','segment.io','sentry.io',
  'adnxs.com','pubmatic.com','rubiconproject.com','openx.net','adform.net','smartadserver.com',
  'yandex.ru/ads','mc.yandex.ru','tiktok.com/api/','analytics.tiktok.com','business-api.tiktok.com'];
function isBlocked(host, path) {
  const h = (host || '').toLowerCase();
  return BLOCK.some((b) => (b.indexOf('/') >= 0 ? (h + path).indexOf(b) >= 0 : h === b || h.endsWith('.' + b)));
}

self.addEventListener('fetch', (e) => {
  /* الصوت والفيديو: منعديش عليهم خالص — عشان الـRange يشتغل والتقديم/الرجوع في الصوت يمشي */
  try {
    const u = new URL(e.request.url);
    if (/\.(mp3|m4a|aac|wav|ogg|mp4|m4v|webm)$/i.test(u.pathname)) return;
  } catch (err) {}

  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (isBlocked(url.hostname, url.pathname)) {
    e.respondWith(new Response('', { status: 204, statusText: 'blocked' }));
    return;
  }
  if (url.origin !== self.location.origin) return;

  /* موجز الأخبار: الشبكة الأول دايماً — الكاش احتياطي بس لو مفيش نت.
     (قبل كده كان بيعرض النسخة المحفوظة الأول، فالعدد الجديد مبيبانش غير لما تفتح تاني) */
  if (url.pathname.endsWith('/feed.json')) {
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          const copy = res.clone();
          caches.open(FEED_CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || new Response('{"channels":[],"posts":[]}', { headers: { 'content-type': 'application/json; charset=utf-8' } })))
    );
    return;
  }
  /* صور الموجز: كاش سريع (مش لازم تكون طازة) */
  if (url.pathname.includes('/docs/feed/img/')) {
    e.respondWith(
      caches.open(FEED_CACHE).then((c) => c.match(req).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res && res.ok) c.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || net;
      }))
    );
    return;
  }

  if (/\/sync\/.*\.json$/.test(url.pathname)) {
    const key = new Request(url.origin + url.pathname);
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          const copy = res.clone();
          caches.open('mina-issues').then((c) => c.put(key, copy));
          return res;
        })
        .catch(() => caches.match(key).then((hit) => hit || caches.match(req)))
    );
    return;
  }

  if (url.pathname.endsWith('/docs/hourly/index.json')) {
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          const copy = res.clone();
          caches.open(FEED_CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || new Response('[]', { headers: { 'content-type': 'application/json; charset=utf-8' } })))
    );
    return;
  }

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

  // القشرة (HTML/JS/CSS): الشبكة الأول، والكاش احتياطي — عشان النسخة الجديدة توصل على طول
  const shell = req.mode === 'navigate' ||
    /(^|\/)(index\.html|app-[\w.-]*\.js|app\.js|styles\.css|sw\.js|sync\.js)?$/.test(url.pathname) ||
    /\.(js|css)$/.test(url.pathname);
  if (shell) {
    e.respondWith(
      fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic' && !/\.(pdf|mp3)$/i.test(url.pathname)) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
