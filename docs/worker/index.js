/**
 * Worker جرايد مينا — جاهز للنشر، مش منشور.
 * ثلاث خدمات في Worker واحد:
 *   1) GET  /channels?list=name1,name2   → بوستات قنوات تيليجرام العامة (t.me/s/<name>) كـJSON فيها CORS
 *   2) GET  /sync/<key>   PUT /sync/<key> → تخزين صغير في KV (تظليلات/محفوظات لكل مستخدم)
 *   3) POST /count        GET /stats      → عداد: فتحات + دقايق سماع + الدول
 *
 * خطوات النشر (على حساب مينا، مش من هنا):
 *   wrangler kv namespace create MINA_KV      → حط الـid في wrangler.toml
 *   wrangler deploy
 *   وبعدها غيّر FEED_API في التطبيق لرابط الـWorker.
 */
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
  'access-control-allow-headers': 'content-type',
  'content-type': 'application/json; charset=utf-8'
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: CORS });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    try {
      if (url.pathname === '/channels') return await channels(url);
      if (url.pathname.startsWith('/sync/')) return await sync(req, env, url.pathname.slice(6));
      if (url.pathname === '/count' && req.method === 'POST') return await count(req, env);
      if (url.pathname === '/stats') return await stats(url, env);
      return json({ ok: true, service: 'mina-papers-worker', routes: ['/channels', '/sync/<key>', '/count', '/stats'] });
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e) }, 500);
    }
  }
};

/* ---------- 1) قنوات تيليجرام ---------- */
async function channels(url) {
  const list = (url.searchParams.get('list') || '').split(',').map(s => s.trim().replace(/^@/, '')).filter(Boolean);
  if (!list.length) return json({ ok: false, error: 'list فاضية' }, 400);
  const out = [];
  for (const name of list.slice(0, 12)) {
    try {
      const res = await fetch('https://t.me/s/' + encodeURIComponent(name), {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; MinaPapers/1.0)' }
      });
      if (!res.ok) { out.push({ channel: name, ok: false, error: 'HTTP ' + res.status }); continue; }
      const html = await res.text();
      out.push({ channel: name, ok: true, posts: parseTelegram(html, name) });
    } catch (e) {
      out.push({ channel: name, ok: false, error: String(e.message || e) });
    }
  }
  return json({ ok: true, generated_at: new Date().toISOString(), channels: out });
}

function decode(s) {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').trim();
}

function parseTelegram(html, name) {
  const posts = [];
  const blocks = html.split('<div class="tgme_widget_message_wrap').slice(1);
  for (const b of blocks) {
    const idm = b.match(/data-post="[^"]*\/(\d+)"/);
    if (!idm) continue;
    const tm = b.match(/<time[^>]*datetime="([^"]+)"/);
    const txt = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const img = b.match(/background-image:url\('([^']+)'\)/);
    posts.push({
      id: 'tg_' + name + '_' + idm[1],
      channel: name,
      at: tm ? tm[1] : null,
      text: txt ? decode(txt[1]) : '',
      image: img ? img[1] : null,
      url: 'https://t.me/' + name + '/' + idm[1]
    });
  }
  return posts.slice(-30);
}

/* ---------- 2) تخزين KV صغير ---------- */
async function sync(req, env, key) {
  if (!env.MINA_KV) return json({ ok: false, error: 'KV مش مربوط' }, 500);
  if (!/^[a-zA-Z0-9_-]{6,80}$/.test(key)) return json({ ok: false, error: 'مفتاح غير صالح' }, 400);
  if (req.method === 'GET') {
    const v = await env.MINA_KV.get(key);
    return json({ ok: true, key, value: v ? JSON.parse(v) : null });
  }
  if (req.method === 'PUT') {
    const body = await req.text();
    if (body.length > 200000) return json({ ok: false, error: 'كبير أوي' }, 413);
    JSON.parse(body); // لازم JSON صالح
    await env.MINA_KV.put(key, body);
    return json({ ok: true, key, saved: true });
  }
  return json({ ok: false, error: 'method' }, 405);
}

/* ---------- 3) عداد ---------- */
async function count(req, env) {
  if (!env.MINA_KV) return json({ ok: false, error: 'KV مش مربوط' }, 500);
  const b = await req.json().catch(() => ({}));
  const issue = String(b.issue || 'unknown').slice(0, 80);
  const country = String(b.country || 'unknown').slice(0, 4).toUpperCase();
  const mins = Math.max(0, Math.min(600, Number(b.minutes) || 0));
  const day = new Date().toISOString().slice(0, 10);
  const bump = async (k, by = 1) => {
    const cur = Number(await env.MINA_KV.get(k)) || 0;
    await env.MINA_KV.put(k, String(cur + by));
  };
  await bump('opens:' + day + ':' + issue);
  await bump('opens:' + day);
  if (mins) await bump('minutes:' + day + ':' + issue, Math.round(mins));
  if (b.open) await bump('country:' + day + ':' + country);
  return json({ ok: true });
}

async function stats(url, env) {
  if (!env.MINA_KV) return json({ ok: false, error: 'KV مش مربوط' }, 500);
  const day = url.searchParams.get('day') || new Date().toISOString().slice(0, 10);
  const list = await env.MINA_KV.list({ prefix: 'opens:' + day });
  const rows = [];
  for (const k of list.keys) {
    rows.push({ key: k.name, value: Number(await env.MINA_KV.get(k.name)) || 0 });
  }
  return json({ ok: true, day, rows });
}
