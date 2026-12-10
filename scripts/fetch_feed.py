#!/usr/bin/env python3
"""بيجيب بوستات قنوات تيليجرام العامة ويحدّث feed.json + الصور.

بيتقرأ: sources.json  ({"telegram": ["name1","name2"]})
بيحدّث: feed.json     (بوستات تيليجرام بس؛ بوستات فيسبوك/تيك توك بتفضل زي ما هي)
بيحمّل: docs/feed/img/<id>.jpg  + النسخة الخفيفة docs/feed/img/t/<id>.jpg

الاستخدام: python3 scripts/fetch_feed.py [--dry]
"""
import json, os, re, sys, html, hashlib, subprocess, urllib.request, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEED = os.path.join(ROOT, 'feed.json')
SOURCES = os.path.join(ROOT, 'sources.json')
IMGDIR = os.path.join(ROOT, 'docs', 'feed', 'img')
UA = 'Mozilla/5.0 (compatible; MinaPapersFeed/1.0)'
PALETTE = ['#C8A86E', '#7FA88A', '#B07A5A', '#8A9BB0', '#B08AA8', '#9BB07A']


def get(url, binary=False):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
    return data if binary else data.decode('utf-8', 'replace')


def strip_tags(s):
    s = re.sub(r'<br\s*/?>', '\n', s)
    s = re.sub(r'<[^>]+>', '', s)
    return html.unescape(s).strip()


def parse(htmltext, name):
    posts = []
    for block in htmltext.split('<div class="tgme_widget_message_wrap')[1:]:
        m = re.search(r'data-post="[^"]*/(\d+)"', block)
        if not m:
            continue
        pid = m.group(1)
        t = re.search(r'<time[^>]*datetime="([^"]+)"', block)
        txt = re.search(r'<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)</div>', block)
        img = re.search(r"background-image:url\('([^']+)'\)", block)
        posts.append({
            'id': 'tg_' + name + '_' + pid,
            'channel_name': name,
            'at': t.group(1) if t else None,
            'text': strip_tags(txt.group(1)) if txt else '',
            'image_url': img.group(1) if img else None,
            'url': 'https://t.me/%s/%s' % (name, pid),
        })
    return posts[-30:]


def download(url, post_id):
    os.makedirs(IMGDIR, exist_ok=True)
    os.makedirs(os.path.join(IMGDIR, 't'), exist_ok=True)
    full = os.path.join(IMGDIR, post_id + '.jpg')
    thumb = os.path.join(IMGDIR, 't', post_id + '.jpg')
    try:
        raw = get(url, binary=True)
    except Exception as e:
        print('  ! صورة فشلت', post_id, e)
        return None, None
    tmp = full + '.tmp'
    open(tmp, 'wb').write(raw)
    for out, w, q in ((full, 900, '5'), (thumb, 450, '8')):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-vf', "scale='min(%d,iw)':-2" % w,
                        '-q:v', q, out], check=False)
    os.remove(tmp)
    if not os.path.exists(full):
        return None, None
    return 'docs/feed/img/%s.jpg' % post_id, 'docs/feed/img/t/%s.jpg' % post_id


def main():
    dry = '--dry' in sys.argv
    src = json.load(open(SOURCES, encoding='utf-8'))
    chans = [c.strip().lstrip('@') for c in src.get('telegram', []) if c.strip()]
    feed = json.load(open(FEED, encoding='utf-8'))
    feed.setdefault('channels', [])
    feed.setdefault('posts', [])
    if not chans:
        print('مفيش قنوات تيليجرام في sources.json — مفيش حاجة تتحدث')
        return 0

    by_name = {c['name']: c for c in feed['channels']}
    added = 0
    known = {p['id'] for p in feed['posts']}
    for name in chans:
        try:
            posts = parse(get('https://t.me/s/' + name), name)
        except Exception as e:
            print('! قناة فشلت', name, e)
            continue
        print(name, len(posts), 'بوست')
        if name not in by_name:
            cid = 'ch' + hashlib.md5(name.encode()).hexdigest()[:6]
            ch = {'id': cid, 'name': name, 'handle': 'https://t.me/' + name,
                  'color': PALETTE[len(feed['channels']) % len(PALETTE)]}
            feed['channels'].append(ch)
            by_name[name] = ch
        cid = by_name[name]['id']
        for p in posts:
            if p['id'] in known:
                continue
            img = thumb = None
            if p['image_url'] and not dry:
                img, thumb = download(p['image_url'], p['id'])
            feed['posts'].append({'id': p['id'], 'channel': cid, 'at': p['at'], 'text': p['text'],
                                  'image': img, 'thumb': thumb, 'url': p['url'], 'type': 'photo'})
            known.add(p['id'])
            added += 1

    # احتفظ بآخر ٣٠ يوم
    cut = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=30)).isoformat()
    feed['posts'] = [p for p in feed['posts'] if (p.get('at') or '') >= cut[:10]]
    feed['posts'].sort(key=lambda p: p.get('at') or '', reverse=True)
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2)))
    feed['updatedLabel'] = now.strftime('%-d/%m/%Y · %-I:%M %p').replace('AM', 'ص').replace('PM', 'م')
    feed['generatedAt'] = now.isoformat()

    if dry:
        print('dry: هيضيف', added, 'بوست')
        return 0
    json.dump(feed, open(FEED, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('اتحدث feed.json — بوستات جديدة:', added, '| الإجمالي:', len(feed['posts']))
    return 0


if __name__ == '__main__':
    sys.exit(main())
