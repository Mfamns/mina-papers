#!/usr/bin/env python3
"""يبني issues في data.json من الملفات اللي على الريبو نفسها.

بيقرا: كل <section>-YYYY-MM-DD*.pdf في الجذر + <id>.mp3 + text/<id>.html +
        sync/<id>.json + مجلد sync/<id>/ (أقسام)
وبيحافظ على: title / label / publishAt / updatedAt القديمة لو موجودة
وبيكتب: data.json (issues مرتّبة بالأحدث)

الاستخدام: python3 scripts/build_data.py [--dry]
"""
import json
import os
import re
import subprocess
import sys
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data.json')
SECTIONS = ['daily', 'church', 'science', 'tech', 'economy', 'spiritual', 'hymn', 'culture', 'jobs']
MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
DAYS = ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد']
AR = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')


def ar(n):
    return str(n).translate(AR)


def pdf_pages(path):
    try:
        out = subprocess.run(['pdfinfo', path], capture_output=True, text=True, timeout=20).stdout
        m = re.search(r'^Pages:\s+(\d+)', out, re.M)
        return int(m.group(1)) if m else None
    except Exception:
        return None


def label_for(d):
    y, m, dd = [int(x) for x in d.split('-')]
    w = DAYS[date(y, m, dd).weekday()]
    return '%s %s %s %s' % (w, ar(dd), MONTHS[m - 1], ar(y))


def pick_pdf(cands, iid):
    # أي نسخة معدّلة (-vN أو -full) بتغلب الملف الأصلي، وأعلى رقم إصدار هو اللي بيتنشر
    vers = [c for c in cands if re.match(re.escape(iid) + r'-v\d+\.pdf$', c)]
    if vers:
        return sorted(vers, key=lambda s: int(re.search(r'-v(\d+)\.pdf$', s).group(1)))[-1]
    if iid + '-full.pdf' in cands:
        return iid + '-full.pdf'
    if iid + '.pdf' in cands:
        return iid + '.pdf'
    return sorted(cands)[0]


def main():
    dry = '--dry' in sys.argv
    data = json.load(open(DATA, encoding='utf-8'))
    old = {i['id']: i for i in data.get('issues', [])}
    files = [f for f in os.listdir(ROOT) if f.lower().endswith('.pdf')]
    found = {}
    for f in files:
        m = re.match(r'^(%s)-(\d{4}-\d{2}-\d{2})' % '|'.join(SECTIONS), f)
        if not m:
            continue
        found.setdefault('%s-%s' % (m.group(1), m.group(2)), []).append(f)

    issues, added, changed = [], [], []
    for iid in sorted(found, key=lambda x: (x.rsplit('-', 3)[0], x[-10:]), reverse=True):
        sec, d = iid.rsplit('-', 3)[0], iid[-10:]
        pdf = pick_pdf(found[iid], iid)
        it = dict(old.get(iid) or {})
        it.update({'id': iid, 'section': sec, 'date': d, 'pdf': pdf})
        it['label'] = label_for(d)   # الاسم دايمًا محسوب من التاريخ (التوقيت المحلي) — مفيش ليبل قديم متخزن
        it.setdefault('title', '')
        mp3 = iid + '.mp3'
        it['audio'] = mp3 if os.path.exists(os.path.join(ROOT, mp3)) else ''
        txt = 'text/%s.html' % iid
        it['text'] = txt if os.path.exists(os.path.join(ROOT, txt)) else ''
        if os.path.isdir(os.path.join(ROOT, 'sync', iid)):
            it['sections'] = 'sync/%s' % iid
        else:
            it.pop('sections', None)
        if os.path.exists(os.path.join(ROOT, 'sync', iid + '.json')):
            it['sync'] = iid
        else:
            it.pop('sync', None)
        # عدد الصفحات دايمًا من ملف الـPDF اللي هيتنشر (مش قيمة قديمة متخزنة)
        n_pages = pdf_pages(os.path.join(ROOT, pdf))
        if n_pages:
            it['pages'] = n_pages
        if iid not in old:
            added.append(iid)
        elif old[iid] != it:
            changed.append(iid)
        issues.append(it)

    gone = [k for k in old if k not in found]
    issues.sort(key=lambda i: (i['date'], i.get('at') or ''), reverse=True)
    data['issues'] = issues
    # «آخر تحديث» بيتحسب من أحدث عدد، مش من قيمة ثابتة
    if issues:
        from datetime import datetime, timezone, timedelta
        now = datetime.now(timezone(timedelta(hours=2)))
        newest = issues[0]['date']
        y, m, dd = [int(x) for x in newest.split('-')]
        stamp = '%s %s %s · %s:%s %s' % (
            ar(dd), MONTHS[m - 1], ar(y),
            ar(now.hour % 12 or 12), ar('%02d' % now.minute), 'ص' if now.hour < 12 else 'م')
        data['updatedLabel'] = stamp
        data['updated'] = now.isoformat(timespec='seconds')
        print('updatedLabel:', stamp)
    print('أعداد على الريبو: %d | جديد: %s | اتغيّر: %s | اختفى: %s' % (len(issues), added or '-', changed or '-', gone or '-'))
    for i in issues[:4]:
        print('  %-24s pdf=%-30s صوت=%-26s نص=%s' % (i['id'], i['pdf'], i['audio'] or '—', 'نعم' if i['text'] else '—'))
    if dry:
        return 0
    json.dump(data, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('data.json اتكتب')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
