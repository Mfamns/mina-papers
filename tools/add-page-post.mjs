#!/usr/bin/env node
/*
  إضافة بوست لصفحة في «أخبار الصفحات» جوه جرايد مينا.

  التشغيل:
    node tools/add-page-post.mjs '<json>'
    node tools/add-page-post.mjs @post.json

  الحقول: { page, hashtag, ts, image, text, caption, link }
  - image: لينك http(s) → السكربت ينزّله في assets/pages/ ويحط المسار النسبي،
    أو مسار نسبي موجود أصلاً في الريبو.
  - ts: ISO 8601 (مثال 2026-12-11T20:15:00+02:00). لو فاضي ياخد وقت التشغيل.
  البوست بيتحط أول المصفوفة (بحد أقصى ٥٠)، وبعدين commit + push على main
  (نفس مسار النشر بتاع GitHub Pages).
*/
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FEED = path.join(ROOT, 'data/pages-feed.json');
const IMGDIR = path.join(ROOT, 'assets/pages');
const SITE = 'https://mfamns.github.io/mina-papers/';
const MAX = 50;

const die = (m) => { console.error('✖ ' + m); process.exit(1); };
const clean = (v, n) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, n || 4000));

let arg = process.argv.slice(2).join(' ').trim();
if (!arg) die("محتاج البوست: node tools/add-page-post.mjs '<json>'");
if (arg.startsWith('@')) arg = fs.readFileSync(arg.slice(1), 'utf8');
let post;
try { post = JSON.parse(arg); } catch (e) { die('JSON غير صالح: ' + e.message); }
if (Array.isArray(post)) post = post[0];
if (!post || typeof post !== 'object') die('لازم عنصر واحد');

post = {
  page: clean(post.page, 80),
  hashtag: clean(post.hashtag || post.page, 60),
  ts: clean(post.ts, 40) || new Date().toISOString(),
  image: clean(post.image, 600),
  text: clean(post.text, 4000),
  caption: clean(post.caption, 4000),
  link: clean(post.link, 800)
};
if (!post.text && !post.caption && !post.image) die('البوست فاضي: لازم text أو caption أو image');

if (/^https?:\/\//i.test(post.image)) {
  const url = post.image;
  const ext = ((url.split('?')[0].match(/\.(jpe?g|png|webp|gif)$/i) || [0, 'jpg'])[1] || 'jpg').toLowerCase();
  const slug = ((post.page || 'page').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'page').toLowerCase() + '-' + Date.now() + '.' + ext;
  fs.mkdirSync(IMGDIR, { recursive: true });
  const res = await fetch(url);
  if (!res.ok) die('فشل تحميل الصورة: HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 500) die('الملف اللي رجع صغير أوي/مش صورة (' + buf.length + ' بايت)');
  fs.writeFileSync(path.join(IMGDIR, slug), buf);
  post.image = 'assets/pages/' + slug;
} else if (post.image && !/^https?:/i.test(post.image)) {
  if (!fs.existsSync(path.join(ROOT, post.image))) die('الصورة مش موجودة في الريبو: ' + post.image);
}

let feed = [];
if (fs.existsSync(FEED)) {
  try { feed = JSON.parse(fs.readFileSync(FEED, 'utf8')); } catch (e) { die('data/pages-feed.json تالف: ' + e.message); }
  if (!Array.isArray(feed)) feed = Array.isArray(feed.posts) ? feed.posts : [];
}
const key = (p) => String(p.ts || '') + '|' + String(p.link || p.image || p.text || '').slice(0, 80);
const k = key(post);
feed = feed.filter((p) => key(p) !== k);
feed.unshift(post);
feed.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
feed = feed.slice(0, MAX);
fs.mkdirSync(path.dirname(FEED), { recursive: true });
fs.writeFileSync(FEED, JSON.stringify(feed, null, 2) + '\n');

const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: 'pipe' }).toString();
git('add', '-A');
try {
  git('-c', 'user.name=Mina Pages Bot', '-c', 'user.email=pages@users.noreply.github.com',
      'commit', '-m', 'pages-feed: بوست جديد — ' + (post.page || 'صفحة'));
} catch (e) { console.error('⚠ مفيش تغيير يتكمّت (يمكن البوست مكرر).'); }
let pushed = true;
const pushTry = (env) => execFileSync('git', ['push', 'origin', 'HEAD:main'], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, ...env } }).toString();
try { pushTry({}); }
catch (e1) {
  // لو مفيش بيانات دخول في البيئة: نجرّب توكن الريبو المحفوظ في الڤولت (لو موجود)
  const tokFile = process.env.MINA_GIT_TOKEN_FILE || path.join(process.env.HOME || '', '.vault/github-token-mina-papers-7be182/password');
  try {
    if (!fs.existsSync(tokFile)) throw e1;
    const ap = path.join(require('node:os').tmpdir(), 'mina-askpass.sh');
    fs.writeFileSync(ap, '#!/bin/sh\ncase "$1" in\n  *[Uu]sername*) echo x-access-token ;;\n  *) cat "' + tokFile + '" ;;\nesac\n');
    fs.chmodSync(ap, 0o700);
    pushTry({ GIT_ASKPASS: ap, GIT_TERMINAL_PROMPT: '0' });
  } catch (e2) {
    pushed = false;
    console.error('⚠ الدفع فشل: ' + ((e2.stderr && e2.stderr.toString()) || e2.message));
  }
}

console.log(JSON.stringify({ ok: true, page: post.page, ts: post.ts, image: post.image, count: feed.length, pushed, link: SITE + '#pages' }, null, 2));
