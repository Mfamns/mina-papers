#!/usr/bin/env python3
"""يحوّل مخرجات متابع صفحات فيسبوك (كل دورة) لـ feed.json اللي التطبيق بيقراه.

بيتقرأ: docs/feed/inbox/*.json   (كل ملف صفحة، أو ملف فيه كل الصفحات)
بيحدّث: feed.json                 (channels + posts — دمج، مش استبدال)
بيحمّل: docs/feed/img/<id>.jpg + النسخة الخفيفة docs/feed/img/t/<id>.jpg

شكل الملف اللي بيتقرأ (مرن — بيقبل الأسماء الشائعة كمان):
{
  "generatedAt": "2026-12-11T01:00:00+02:00",
  "page": {"id": "mina-sa3a", "name": "مينا ساعة", "handle": "https://facebook.com/x"},
  "posts": [
    {"id": "1223...", "at": "2026-12-11T00:05:00+02:00", "text": "...",
     "url": "https://facebook.com/...", "image": "https://...jpg", "type": "image"}
  ]
}
أو {"pages": [ {...}, {...} ]}   أو  [ {...}, {...} ]

الاستخدام: python3 scripts/ingest_pages.py [--dry]
"""
import datetime
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEED = os.path.join(ROOT, 'feed.json')
INBOX = os.path.join(ROOT, 'docs', 'feed', 'inbox')
DONE = os.path.join(INBOX, '_processed')
IMGDIR = os.path.join(ROOT, 'docs', 'feed', 'img')
UA = 'Mozilla/5.0 (compatible; MinaPapersFeed/1.0)'
PALETTE = ['#C8A86E', '#7FA88A', '#B07A5A', '#8A9BB0', '#B08AA8', '#9BB07A']
KEEP_DAYS = 30


def get(url, binary=False):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
    return data if binary else data.decode('utf-8', 'replace')


def strip_tags(s):
    s = re.sub(r'<br\s*/?>', '\n', s)
    s = re.sub(r'<[^>]+>', '', s)
    return html.unescape(s).strip()


def pick(d, *names):
    """أول قيمة موجودة من الأسماء المحتملة."""
    for n in names:
        v = d.get(n)
        if v not in (None, '', []):
            return v
    return None


def iso_at(v):
    """يوحّد التاريخ لـ ISO 8601 بتوقيت +02:00 لو مفيش offset."""
    if not v:
        return None
    if isinstance(v, (int, float)):  # unix seconds/ms
        ts = v / 1000.0 if v > 1e11 else float(v)
        return datetime.datetime.fromtimestamp(ts, datetime.timezone(datetime.timedelta(hours=2))).isoformat()
    s = str(v).strip().replace('Z', '+00:00')
    m = re.match(r'^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$', s)
    if m:  # مفيش offset — نفترض توقيت مصر
        s = '%sT%s%s+02:00' % (m.group(1), m.group(2), m.group(3) or ':00')
    return s


def small_variant(url):
    """لو الصورة من ووردبريس وفيها نسخة أصغر (-300x169) بنستخدمها بدل الأصل.
    الهدف: الكارت على الموبايل مايسحبش ٧٠٠ كيلو عشان صورة. مفيش تنزيل — بس بنشوف
    النسخة الأصغر موجودة (200) وبنحط رابطها."""
    m = re.match(r'^(.*)-\d+x\d+(\.(?:webp|jpg|jpeg|png))$', url or '', re.I)
    if not m:
        return url
    for size in ('300x169', '768x432'):
        cand = '%s-%s%s' % (m.group(1), size, m.group(2))
        try:
            req = urllib.request.Request(cand, headers={'User-Agent': UA}, method='HEAD')
            with urllib.request.urlopen(req, timeout=10) as r:
                if r.status == 200 and str(r.headers.get('Content-Type', '')).startswith('image/'):
                    return cand
        except Exception:
            continue
    return url


def download(url, post_id):
    os.makedirs(IMGDIR, exist_ok=True)
    os.makedirs(os.path.join(IMGDIR, 't'), exist_ok=True)
    full = os.path.join(IMGDIR, post_id + '.jpg')
    thumb = os.path.join(IMGDIR, 't', post_id + '.jpg')
    if os.path.exists(full) and os.path.exists(thumb):
        return 'docs/feed/img/%s.jpg' % post_id, 'docs/feed/img/t/%s.jpg' % post_id
    try:
        raw = get(url, binary=True)
    except Exception as e:
        print('  ! صورة فشلت', post_id, e)
        return None, None
    tmp = full + '.tmp'
    with open(tmp, 'wb') as fh:
        fh.write(raw)
    for out, w, q in ((full, 900, '5'), (thumb, 450, '8')):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-vf', "scale='min(%d,iw)':-2" % w,
                        '-q:v', q, out], check=False)
    try:
        os.remove(tmp)
    except OSError:
        pass
    if not os.path.exists(full):
        return None, None
    return 'docs/feed/img/%s.jpg' % post_id, 'docs/feed/img/t/%s.jpg' % post_id


def page_of(obj):
    """يقبل صفحة واحدة، أو {"page": {...}, "posts": [...]}، أو {"pages": [...]}."""
    if isinstance(obj, list):
        return obj
    if isinstance(obj, dict):
        if isinstance(obj.get('pages'), list):
            return obj['pages']
        if isinstance(obj.get('page'), dict):
            pg = dict(obj['page'])
            pg.setdefault('posts', obj.get('posts') or obj.get('items') or [])
            return [pg]
    return [obj]


def norm_page(p):
    return {
        'id': str(pick(p, 'id', 'page_id', 'slug', 'username') or ''),
        'name': str(pick(p, 'name', 'page_name', 'title') or ''),
        'handle': str(pick(p, 'handle', 'url', 'link', 'page_url') or ''),
    }


def norm_post(p):
    pid = str(pick(p, 'id', 'post_id', 'fbid') or '')
    text = strip_tags(str(pick(p, 'text', 'message', 'caption', 'story') or ''))
    img = pick(p, 'image', 'full_picture', 'picture', 'image_url', 'photo', 'thumb', 'thumbnail')
    typ = str(pick(p, 'type', 'media_type') or ('image' if img else 'text'))
    return {
        'id': pid,
        'at': iso_at(pick(p, 'at', 'created_time', 'date', 'time', 'timestamp', 'published')),
        'text': text,
        'url': pick(p, 'url', 'permalink_url', 'link', 'post_url') or '',
        'image': img or None,
        'type': typ,
    }


def main():
    dry = '--dry' in sys.argv
    # index.json فهرس بيقراه التطبيق، وأي ملف بيبدأ بـ_ مش دفعة
    files = sorted(f for f in os.listdir(INBOX)) if os.path.isdir(INBOX) else []
    files = [f for f in files if f.endswith('.json') and f != 'index.json' and not f.startswith('_')]
    files = [f for f in files if f.lower().endswith('.json')]
    if not files:
        print('مفيش ملفات في docs/feed/inbox — مفيش حاجة تتحدث (لازم متابع الصفحات يكتب ملفاته هنا)')
        return 0

    feed = json.load(open(FEED, encoding='utf-8')) if os.path.exists(FEED) else {}
    feed.setdefault('channels', [])
    feed.setdefault('posts', [])
    by_key = {}
    for c in feed['channels']:
        by_key[(c.get('handle') or '').lower()] = c
        by_key[c.get('name', '').lower()] = c
    known = {p['id'] for p in feed['posts']}
    added = 0

    for fn in files:
        path = os.path.join(INBOX, fn)
        try:
            raw = json.load(open(path, encoding='utf-8'))
        except Exception as e:
            print('! ملف مش JSON', fn, e)
            continue
        for p in page_of(raw):
            pg = norm_page(p)
            if not pg['name']:
                print('! صفحة من غير اسم في', fn)
                continue
            key = (pg['handle'] or pg['name']).lower()
            ch = by_key.get(key) or by_key.get(pg['name'].lower())
            if not ch:
                ch = {
                    'id': 'ch' + hashlib.md5((pg['handle'] or pg['name']).encode()).hexdigest()[:6],
                    'name': pg['name'],
                    'handle': pg['handle'] or pg['name'],
                    'color': PALETTE[len(feed['channels']) % len(PALETTE)],
                }
                feed['channels'].append(ch)
                by_key[key] = ch
            posts = p.get('posts') or p.get('items') or []
            print(pg['name'], len(posts), 'بوست')
            for raw_post in posts:
                po = norm_post(raw_post)
                if not po['id']:
                    continue
                pid = po['id'] if '_' in po['id'] else '%s_%s' % (ch['id'], po['id'])
                if pid in known:
                    continue
                img = thumb = None
                if po['image'] and not dry:
                    if str(po['image']).startswith('http'):
                        # v454: hotlink — بنسيب رابط الصورة زي ما هو في الكارت
                        # من غير تنزيل على الريبو (المساحة هي القيد).
                        img = thumb = small_variant(str(po['image']))
                    else:  # مسار محلي جوه الريبو
                        img = str(po['image'])
                        cand = img.replace('docs/feed/img/', 'docs/feed/img/t/')
                        thumb = cand if os.path.exists(os.path.join(ROOT, cand)) else img
                feed['posts'].append({
                    'id': pid, 'channel': ch['id'], 'at': po['at'], 'text': po['text'],
                    'image': img, 'thumb': thumb, 'url': po['url'],
                    'type': po['type'], 'src': 'page',
                })
                known.add(pid)
                added += 1
        if not dry:
            os.makedirs(DONE, exist_ok=True)
            os.replace(path, os.path.join(DONE, fn))

    cut = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=KEEP_DAYS)).date().isoformat()
    feed['posts'] = [p for p in feed['posts'] if (p.get('at') or '')[:10] >= cut]
    feed['posts'].sort(key=lambda p: p.get('at') or '', reverse=True)
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2)))
    feed['updatedLabel'] = now.strftime('%d/%m/%Y · %I:%M %p').replace('AM', 'ص').replace('PM', 'م')
    feed['generatedAt'] = now.isoformat()

    if dry:
        print('dry: هيضيف', added, 'بوست')
        return 0
    with open(FEED, 'w', encoding='utf-8') as fh:
        json.dump(feed, fh, ensure_ascii=False, separators=(',', ':'))
    print('اتحدث feed.json — جديد:', added, '| الإجمالي:', len(feed['posts']),
          '| قنوات:', len(feed['channels']))
    # فهرس الدفعات اللي التطبيق بيقراه مباشرة
    try:
        subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'inbox_index.py')], check=False)
    except Exception as e:
        print('inbox_index مشي:', e)
    # النص الكامل من المصدر — لازم سيرفر (المتصفح بيتحجب بـCORS)
    try:
        subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'fetch_full.py')], check=False)
    except Exception as e:
        print('fetch_full مشي:', e)
    return 0


if __name__ == '__main__':
    sys.exit(main())
