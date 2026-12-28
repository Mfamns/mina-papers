#!/usr/bin/env python3
"""يحدّث feed.json بأخبار المواقع (RSS) — بديل تلقائي لدفعات الـinbox.

بيتقرأ: feed.json
بيضيف: بوستات جديدة من RSS اليوم السابع ومصراوي (وأي مصدر في SOURCES)
الاستخدام: python3 scripts/feed_news.py [--dry]
"""
import datetime, hashlib, html, json, os, re, sys
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEED = os.environ.get('FEED_FILE') or os.path.join(ROOT, 'feed.json')
UA = 'Mozilla/5.0 (compatible; MinaPapersFeed/1.0)'
TZ = datetime.timezone(datetime.timedelta(hours=2))
KEEP_POSTS = 5000  # سقف أمان عالي
KEEP_DAYS = 5  # الأخبار الأقدم من ٥ أيام بتتشال من الفيد (قاعدة مينا)
SNIP = 90

# --- فلتر المحتوى الإسلامي (قاعدة مينا الثابتة: مفيش أي مادة إسلامية في الموجز) ---
# بيطبق على البنود الجديدة الجاية من RSS. أسماء البنوك مستثناة.
BLOCK_RE = re.compile('|'.join([
    r'مفتي', r'مفتى', r'شيخ الأزهر', r'الأزهر الشريف', r'الجامع الأزهر', r'جامعة الأزهر',
    r'(?<!حي )(?<!بحي )الأزهر',
    r'دار الإفتاء', r'الإفتاء المصرية', r'أوقاف', r'الأوقاف',
    r'مسجد', r'مساجد', r'قرآن', r'القرآن', r'تلاوة', r'التلاوة', r'التجويد',
    r'خطبة الجمعة', r'خطيب الجمعة', r'فتوى', r'فتاوى', r'الصوفية', r'التصوف',
    r'الإسراء والمعراج', r'المولد النبوي', r'دولة التلاوة', r'إسلامي', r'إسلامية',
]))
BANK_OK = re.compile(r'بنك[^\n]{0,30}الإسلامي|مصرف[^\n]{0,30}الإسلامي|البنك الإسلامي للتنمية|بنك فيصل الإسلامي')


def is_islamic(text):
    t = text or ''
    if not BLOCK_RE.search(t):
        return False
    return bool(BLOCK_RE.search(BANK_OK.sub(' ', t)))

# القناة -> (id في feed.json، الاسم، الرابط، مصادر RSS)
SOURCES = [
    ('ch713e7d', 'اليوم السابع', 'https://www.youm7.com',
     ['https://www.youm7.com/rss/SectionRss?SectionID=65&v=' + __import__('time').strftime('%Y%m%d%H')]),
    ('ch6134f7', 'مصراوي', 'https://www.masrawy.com',
     ['https://www.masrawy.com/rss/feed/25/%D8%A3%D8%AE%D8%A8%D8%A7%D8%B1',
      'https://www.masrawy.com/rss/feed/35/%D9%85%D8%B5%D8%B1']),
]

AR_MONTHS = {'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4, 'مايو': 5,
             'يونيو': 6, 'يونيه': 6, 'يوليو': 7, 'يوليه': 7, 'أغسطس': 8, 'اغسطس': 8,
             'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12}


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    return urllib.request.urlopen(req, timeout=30).read()


def clean(s):
    s = html.unescape(s or '')
    s = re.sub(r'<br\s*/?>', '\n', s)
    s = re.sub(r'<[^>]+>', '', s)
    s = re.sub(r'[ \t]+', ' ', s)
    return s.strip()


def parse_date(s):
    s = clean(s)
    if not s:
        return None
    # 12/14/2026 6:02:17 PM
    m = re.match(r'^(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?', s, re.I)
    if m:
        mo, d, y, hh, mm = int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4)), int(m.group(5))
        ap = (m.group(7) or '').upper()
        if ap == 'PM' and hh != 12:
            hh += 12
        if ap == 'AM' and hh == 12:
            hh = 0
        return datetime.datetime(y, mo, d, hh, mm, tzinfo=TZ)
    # الإثنين، 14 ديسمبر 2026 06:21 م
    m = re.search(r'(\d{1,2})\s+([^\s،]+)\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*([صم]|AM|PM)?', s)
    if m:
        d = int(m.group(1)); mon = AR_MONTHS.get(m.group(2)); y = int(m.group(3))
        hh = int(m.group(4)); mm = int(m.group(5)); ap = m.group(6)
        if mon:
            if ap in ('م', 'PM') and hh != 12:
                hh += 12
            if ap in ('ص', 'AM') and hh == 12:
                hh = 0
            return datetime.datetime(y, mon, d, hh, mm, tzinfo=TZ)
    return None



def at_dt(s):
    """تاريخ البوست كـdatetime — None لو مش مقروء."""
    try:
        d = datetime.datetime.fromisoformat(s or '')
    except Exception:
        return None
    return d if d.tzinfo else d.replace(tzinfo=TZ)

def rss_items(url):
    raw = get(url).decode('utf-8', 'replace')
    cut = raw.rfind('</rss>')
    if cut > 0:
        raw = raw[:cut + 6]
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []
    out = []
    for it in root.findall('.//item'):
        link = (it.findtext('link') or '').strip()
        title = clean(it.findtext('title'))
        if not link or not title:
            continue
        desc = clean(it.findtext('description'))
        if 'المصدر:' in desc:
            desc = desc.split('المصدر:')[0].strip()
        if desc.endswith(title):
            desc = desc[:-len(title)].strip()
        out.append({'link': link, 'title': title, 'desc': desc,
                    'at': parse_date(it.findtext('pubDate'))})
    return out


def main():
    dry = '--dry' in sys.argv
    feed = json.load(open(FEED, encoding='utf-8'))
    posts = feed.setdefault('posts', [])
    before = len(posts)  # حارس: ممنوع العدد يقلّ
    chans = {c['id']: c for c in feed.setdefault('channels', [])}
    have_url = {p.get('url') for p in posts if p.get('url')}
    added = 0
    skipped_islamic = 0
    for cid, name, handle, feeds in SOURCES:
        ch = chans.get(cid)
        if not ch:
            ch = {'id': cid, 'name': name, 'handle': handle, 'color': '#C8A86E'}
            feed['channels'].append(ch); chans[cid] = ch
        newest = None
        for u in feeds:
            try:
                items = rss_items(u)
            except Exception as e:
                print('! مصدر فشل', name, u, e)
                continue
            print(name, len(items), 'خبر')
            for it in items:
                if it['link'] in have_url or not it['at']:
                    continue
                if is_islamic(it['title'] + ' ' + it['desc']):
                    skipped_islamic += 1
                    continue
                stamp = it['at'].strftime('%Y-%m-%d %H:%M')
                text = it['title']
                if it['desc'] and it['desc'] != it['title']:
                    text += '\n\n' + it['desc'][:SNIP]
                text += '\n\nالمصدر: %s · %s' % (name, stamp)
                posts.append({
                    'id': 'nw' + hashlib.md5(it['link'].encode()).hexdigest()[:12],
                    'channel': cid,
                    'at': it['at'].isoformat(),
                    'text': text,
                    'image': None,
                    'thumb': None,
                    'url': it['link'],
                    'type': 'text',
                })
                have_url.add(it['link'])
                added += 1
                if newest is None or it['at'] > newest:
                    newest = it['at']
        if newest:
            ch['lastAt'] = newest.isoformat()
    now = datetime.datetime.now(TZ)
    cut = now - datetime.timedelta(days=KEEP_DAYS)
    kept, dropped, undated = [], [], 0
    for p in posts:
        d = at_dt(p.get('at'))
        if d is None:
            undated += 1
            kept.append(p)
            continue
        if d < cut:
            dropped.append(p)
        else:
            kept.append(p)
    feed['posts'] = sorted(kept, key=lambda p: p.get('at') or '', reverse=True)[:KEEP_POSTS]
    for p in feed['posts']:
        parts = (p.get('text') or '').split('\n\n')
        if len(parts) >= 3 and len(parts[1]) > 90:
            parts[1] = parts[1][:90].rstrip() + '…'
            p['text'] = '\n\n'.join(parts)
    now = datetime.datetime.now(TZ)
    feed['updatedLabel'] = now.strftime('%-d/%m/%Y · %-I:%M %p').replace('AM', 'ص').replace('PM', 'م')
    feed['generatedAt'] = now.isoformat()
    feed['fullUpdatedAt'] = now.astimezone(datetime.timezone.utc).isoformat()
    print('اتضاف', added, 'بوست — الاجمالي', len(feed['posts']))
    if skipped_islamic:
        print('اتخطى', skipped_islamic, 'بند إسلامي (قاعدة مينا)')
    # حارس: ممنوع يقلّ عدد أي بوست جوّه نافذة الـ٥ أيام (المسموح بس خروج الأقدم من كده)
    before_window = sum(1 for p in posts if (at_dt(p.get('at')) is None or at_dt(p.get('at')) >= cut))
    after_window = sum(1 for p in feed['posts'] if (at_dt(p.get('at')) is None or at_dt(p.get('at')) >= cut))
    print('اتشال', len(dropped), 'بوست أقدم من', KEEP_DAYS, 'أيام — جوّه النافذة', after_window, '(قبل', before_window, ')')
    if after_window < before_window:
        print('! توقف: بوستات جوّه نافذة الـ', KEEP_DAYS, 'أيام كانت هتضيع (', before_window, '->', after_window, ') — مفيش كتابة')
        return 2
    if undated:
        print('! بوستات من غير تاريخ اتسابت زي ما هي:', undated)
    if not dry:
        json.dump(feed, open(FEED, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
