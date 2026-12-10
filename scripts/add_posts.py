#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""بيضيف دفعة بوستات (فيسبوك/تيك توك/أي مصدر) على feed.json + الصور.

شكل الدفعة (ملف نصي، بين كل بوست والتاني سطر ---):
    المصدر: CopticSP
    الوقت: 2026-12-10T16:15:00+02:00
    اللينك: https://www.facebook.com/CopticSP/posts/123456
    النوع: صورة
    الصورة: 123456.jpg
    النص: النص كامل
    ---

الاستخدام:
    python3 scripts/add_posts.py batch.txt --img-dir /path/to/images
    python3 scripts/add_posts.py batch.txt --img-dir imgs --dry
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEED = os.path.join(ROOT, 'feed.json')
IMGDIR = os.path.join(ROOT, 'docs', 'feed', 'img')
THUMBDIR = os.path.join(IMGDIR, 't')

AR_DIGITS = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')
MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
          'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
KEYS = {'المصدر': 'handle', 'الاسم': 'name', 'الوقت': 'at', 'اللينك': 'url',
        'النوع': 'type', 'الصورة': 'image', 'النص': 'text'}


def ar(x):
    return str(x).translate(AR_DIGITS)


def label(when):
    h = when.hour % 12 or 12
    return '%s %s %s · %s:%s %s' % (ar(when.day), MONTHS[when.month - 1], ar(when.year),
                                    ar(h), ar('%02d' % when.minute), 'ص' if when.hour < 12 else 'م')


LINE_RE = re.compile('^(' + '|'.join(KEYS) + r')\s*[:：]\s*(.*)$')


def parse_batch(path):
    raw = open(path, encoding='utf-8-sig').read().replace('\r\n', '\n')
    blocks, cur = [], {}
    key = None
    for line in raw.split('\n'):
        s = line.strip()
        if s in ('---', '***', '==='):
            if cur:
                blocks.append(cur)
            cur, key = {}, None
            continue
        if not s:
            continue
        m = LINE_RE.match(s)
        if m:
            key = KEYS[m.group(1)]
            cur[key] = m.group(2).strip()
        elif key:
            cur[key] += '\n' + s
    if cur:
        blocks.append(cur)
    return [b for b in blocks if b.get('url') or b.get('text')]


def norm_handle(h):
    h = str(h or '').strip().lower()
    h = re.sub(r'^https?://(www\.)?(facebook|fb)\.com/', '', h)
    h = re.sub(r'^https?://(www\.)?t\.me/', '', h)
    return h.strip('/').split('?')[0]


def post_id(url, text):
    nums = re.findall(r'(\d{8,})', str(url or ''))
    if nums:
        return 'p' + max(nums, key=len)
    return 'p' + hashlib.md5((str(url) + str(text)).encode('utf-8')).hexdigest()[:16]


def prep_image(src, pid):
    """ينسخ الصورة لـdocs/feed/img ويصغّرها + ثمبنيل 450px. بيرجّع (مسار كامل، مسار ثمبنيل)."""
    from PIL import Image
    full = os.path.join(IMGDIR, pid + '.jpg')
    thumb = os.path.join(THUMBDIR, pid + '.jpg')
    im = Image.open(src)
    if im.mode not in ('RGB', 'L'):
        im = im.convert('RGB')
    big = im.copy()
    if big.width > 1400:
        big = big.resize((1400, round(big.height * 1400 / big.width)), Image.LANCZOS)
    big.save(full, 'JPEG', quality=82, optimize=True, progressive=True)
    th = im.copy()
    if th.width > 450:
        th = th.resize((450, round(th.height * 450 / th.width)), Image.LANCZOS)
    th.save(thumb, 'JPEG', quality=55, optimize=True)
    return 'docs/feed/img/%s.jpg' % pid, 'docs/feed/img/t/%s.jpg' % pid


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('batch')
    ap.add_argument('--img-dir', default=None, help='فولدر الصور اللي أسماءها في سطر «الصورة»')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()

    feed = json.load(open(FEED, encoding='utf-8'))
    chans = feed.setdefault('channels', [])
    posts = feed.setdefault('posts', [])
    have = {p.get('id') for p in posts} | {p.get('url') for p in posts if p.get('url')}
    by_handle = {norm_handle(c.get('handle')): c for c in chans}

    added, skipped, imgs, newch, missing = 0, 0, 0, [], []
    for b in parse_batch(a.batch):
        handle = norm_handle(b.get('handle'))
        ch = by_handle.get(handle)
        if not ch:
            cid = 'ch' + hashlib.md5(handle.encode('utf-8')).hexdigest()[:6]
            ch = {'id': cid, 'name': b.get('name') or b.get('handle') or handle,
                  'handle': b.get('handle') or handle, 'color': '#C8A86E'}
            if re.search(r'(facebook|fb)\.com', str(b.get('handle', '')), re.I):
                ch['kind'] = 'facebook'
            chans.append(ch)
            by_handle[handle] = ch
            newch.append(ch['name'])
        if b.get('name'):
            ch['name'] = b['name']

        pid = post_id(b.get('url'), b.get('text'))
        if pid in have or (b.get('url') and b['url'] in have):
            skipped += 1
            continue

        try:
            when = dt.datetime.fromisoformat(b['at'].replace('Z', '+00:00'))
        except Exception:
            when = dt.datetime.now(dt.timezone(dt.timedelta(hours=2)))
            print('!! وقت مش مقروء للبوست %s — استخدمت الوقت الحالي' % pid)

        kind = (b.get('type') or '').strip()
        typ = 'video' if 'فيديو' in kind else ('text' if ('نص' in kind or not b.get('image')) else 'image')
        post = {'id': pid, 'channel': ch['id'], 'at': when.isoformat(timespec='seconds'),
                'text': (b.get('text') or '').strip(), 'url': b.get('url') or '', 'type': typ}

        img = (b.get('image') or '').strip()
        if img and img not in ('—', '-', 'لا', 'بدون'):
            src = img if os.path.isabs(img) else os.path.join(a.img_dir or os.path.dirname(a.batch), img)
            if os.path.exists(src):
                if not a.dry:
                    post['image'], post['thumb'] = prep_image(src, pid)
                else:
                    post['image'], post['thumb'] = 'docs/feed/img/%s.jpg' % pid, 'docs/feed/img/t/%s.jpg' % pid
                imgs += 1
            else:
                missing.append('%s (%s)' % (img, pid))
                typ = post['type'] = 'text'

        posts.append(post)
        have.add(pid)
        if b.get('url'):
            have.add(b['url'])
        added += 1

    if a.dry:
        print('DRY: هيتضاف %d · مكرر %d · صور %d · قنوات جديدة %s' % (added, skipped, imgs, newch or '—'))
        return

    for c in chans:
        if c.get('soon') and any(p['channel'] == c['id'] for p in posts):
            c.pop('soon', None)
    posts.sort(key=lambda p: str(p.get('at')), reverse=True)
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=2)))
    feed['generatedAt'] = now.isoformat(timespec='seconds')
    feed['updatedLabel'] = label(now)
    json.dump(feed, open(FEED, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('اتضاف %d بوست · مكرر %d · صور %d · إجمالي %d' % (added, skipped, imgs, len(posts)))
    if newch:
        print('قنوات جديدة:', '، '.join(newch))
    if missing:
        print('!! صور مش موجودة (اتساب البوست من غير صورة):', '، '.join(missing))
        print('   شغّل تاني بنفس --img-dir الصح لو الصور في مكان تاني.')


if __name__ == '__main__':
    sys.exit(main())
