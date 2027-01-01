const CACHE = 'mina-papers-v494';
const SHELL = ['./', './index.html', './styles.css?v=173', './app-v469.js?v=475', './sync.js?v=473', './manifest.webmanifest?v=173',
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
  const req = e.request;
  if (req.method !== 'GET') return;
  let url; try { url = new URL(req.url); } catch (err) { return; }
  if (isBlocked(url.hostname, url.pathname)) {
    e.respondWith(new Response('', { status: 204, statusText: 'blocked' }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  /* الصوت والفيديو: منعديش عليهم خالص عشان الـRange يشتغل */
  if (/\.(mp3|m4a|aac|wav|ogg|mp4|m4v|webm)$/i.test(url.pathname)) return;

  /* الشبكة الأول لكل طلب GET من نفس الأصل — الكاش احتياطي بس لو الشبكة فشلت */
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      if (url.pathname.endsWith('/feed.json')) return new Response('{"channels":[],"posts":[]}', { headers: { 'content-type': 'application/json; charset=utf-8' } });
      if (url.pathname.endsWith('/docs/hourly/index.json')) return new Response('[]', { headers: { 'content-type': 'application/json; charset=utf-8' } });
      if (req.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    }))
  );
});
