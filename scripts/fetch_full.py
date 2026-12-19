#!/usr/bin/env python3
"""يجيب النص الكامل للخبر من مصدره ويخزّنه في feed.json (حقل full).

المتصفح مش قادر يجيب نص من موقع تاني (CORS)، فالخطوة دي بتتنفذ على السيرفر
جوه نفس دورة الـingest. بتشتغل على أي رابط مش فيسبوك (فيسبوك بيرجّع
تسجيل دخول للسيرفر — 302)، والبوست اللي عنده full مش بيتجاب تاني.

الاستخدام: python3 scripts/fetch_full.py [--dry] [--limit N]
"""
import datetime
import html as htmllib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEED = os.path.join(ROOT, 'feed.json')
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120.0 Safari/537.36')
SKIP_HOSTS = ('facebook.com', 'fb.watch', 'fb.com', 'instagram.com')
MAXLEN = 6000
SHORT = 400
# نصوص عامة من المواقع مش نص الخبر — تترفض
BAD = ('يمكنك الاستمتاع بالفيديوهات', 'Enjoy the videos and music you love',
       'This video isn\'t available', 'يستخدم هذا الموقع ملفات تعريف الارتباط')          # البوست اللي نصه أطول من كده مش محتاج جلب


def get(url, timeout=20):
    # v454: روابط المواقع العربية فيها حروف غير مُرمّزة — urllib بيرمي
    # UnicodeEncodeError ('ascii' codec) وبيوقف الدورة كلها. الترميز هنا بيحلها.
    url = urllib.parse.quote(url, safe=':/?&=#%+,;@!$*()~')
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'ar,en;q=0.8'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8', 'replace')


def host_of(url):
    m = re.match(r'https?://([^/]+)/', (url or '') + '/')
    return (m.group(1) if m else '').lower().replace('www.', '')


def jstr(s):
    """يفكّ سلسلة JSON مهرّبة جوه HTML."""
    try:
        return json.loads('"' + s + '"')
    except Exception:
        return s


def clean(t):
    t = re.sub(r'<br\s*/?>', '\n', t or '')
    t = re.sub(r'<[^>]+>', ' ', t)
    t = htmllib.unescape(t)
    t = re.sub(r'[ \t]+', ' ', t)
    t = re.sub(r'\n\s*\n+', '\n\n', t)
    return t.strip()


def from_youtube(h):
    # الوصف الحقيقي بس (shortDescription) — الـmeta description بيبقى كلام يوتيوب العام
    m = re.search(r'"shortDescription":"((?:[^"\\]|\\.)*)"', h)
    return jstr(m.group(1)) if m else ''


def from_tiktok(h):
    m = re.search(r'"desc":"((?:[^"\\]|\\.)*)"', h)
    return jstr(m.group(1)) if m else ''


def from_generic(h):
    body = re.sub(r'(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>', ' ', h)
    art = re.search(r'(?is)<article[^>]*>(.*?)</article>', body)
    scope = art.group(1) if art else body
    ps = re.findall(r'(?is)<p[^>]*>(.*?)</p>', scope)
    txt = '\n\n'.join(clean(p) for p in ps if len(clean(p)) > 40)
    if len(txt) < 120:
        m = re.search(r'<meta[^>]+property="og:description"[^>]+content="([^"]*)"', h)
        txt = htmllib.unescape(m.group(1)) if m else txt
    return txt


def extract(url, h):
    host = host_of(url)
    if 'youtube.com' in host or host == 'youtu.be':
        return from_youtube(h)
    if 'tiktok.com' in host:
        return from_tiktok(h)
    return from_generic(h)


def main():
    dry = '--dry' in sys.argv
    limit = 60
    if '--limit' in sys.argv:
        limit = int(sys.argv[sys.argv.index('--limit') + 1])
    d = json.load(open(FEED, encoding='utf-8'))
    posts = d.get('posts', [])
    # تنضيف: أي full مش أطول من نص البوست أو فيه كلام موقع عام بيتشال
    cleaned = 0
    for p in posts:
        fu = p.get('full') or ''
        if fu and (any(b in fu for b in BAD) or len(fu) <= len(p.get('text') or '') + 20):
            for k in ('full', 'fullFrom', 'fullAt'):
                p.pop(k, None)
            cleaned += 1
    if cleaned:
        print('اتشال %d نص مش مفيد' % cleaned)
    todo = [p for p in posts
            if p.get('url') and p.get('full') in (None, '')
            and not any(s in host_of(p['url']) for s in SKIP_HOSTS)
            and len(p.get('text') or '') < SHORT]
    print('بوستات محتاجة نص كامل: %d' % len(todo))
    got = skipped = failed = 0
    for p in todo[:limit]:
        try:
            h = get(p['url'])
            t = (extract(p['url'], h) or '').strip()
            if len(t) < 120 or any(b in t for b in BAD):
                skipped += 1
                continue
            p['full'] = t[:MAXLEN]
            p['fullFrom'] = host_of(p['url'])
            p['fullAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
            got += 1
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as e:
            failed += 1
            print('  فشل %s — %s' % (p['url'][:70], e))
        time.sleep(0.6)
    print('اتجاب: %d | مصدر مفيهوش نص: %d | فشل: %d' % (got, skipped, failed))
    if (got or cleaned) and not dry:
        d['fullUpdatedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
        json.dump(d, open(FEED, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print('feed.json اتحدّث')
    return 0


if __name__ == '__main__':
    sys.exit(main())
