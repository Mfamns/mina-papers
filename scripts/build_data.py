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
    # عناوين الأعداد من data/issues أولاً (وdata.json fallback)
    idir = os.path.join(ROOT, 'data', 'issues')
    entry = {}
    if os.path.isdir(idir):
        for fn in os.listdir(idir):
            if not fn.endswith('.json'):
                continue
            try:
                e = json.load(open(os.path.join(idir, fn), encoding='utf-8'))
            except Exception:
                continue
            entry[e.get('id') or fn[:-5]] = e
    # الموجود على الريبو: PDFات الجذر (زي الأصل)
    found = {}
    for f in [x for x in os.listdir(ROOT) if x.lower().endswith('.pdf')]:
        m = re.match(r'^(%s)-(\d{4}-\d{2}-\d{2})' % '|'.join(SECTIONS), f)
        if m:
            found.setdefault('%s-%s' % (m.group(1), m.group(2)), []).append(f)

    issues, added, changed, gone = [], [], [], []
    for iid in set(found) | set(old):
        d = (entry.get(iid) or {}).get('date') or (old.get(iid) or {}).get('date') or (iid[-10:] if iid in found else None)
        if not d:
            continue
        if iid in old:
            # merge: الإدخال الموجود يفضل زي ما هو حقل بحقل، والعنوان بس من data/issues
            it = dict(old[iid])
            e = entry.get(iid) or {}
            # data/issues هو المصدر: العنوان والصوت والسينك والمدة لما تكون موجودة
            for k in ('title', 'audio', 'sync', 'duration'):
                v = e.get(k)
                if v not in (None, '') and it.get(k) != v:
                    it[k] = v
            if old[iid] != it:
                changed.append(iid)
        else:
            # إدخال جديد: يتبني من ملفات الريبو
            e = entry.get(iid) or {}
            sec = e.get('section') or iid.rsplit('-', 3)[0]
            it = {'id': iid, 'section': sec, 'date': d, 'pdf': pick_pdf(found[iid], iid)}
            it['title'] = e.get('title') or ''
            it['label'] = label_for(d)
            mp3 = iid + '.mp3'
            it['audio'] = mp3 if os.path.exists(os.path.join(ROOT, mp3)) else ''
            txt = 'text/%s.html' % iid
            it['text'] = txt if os.path.exists(os.path.join(ROOT, txt)) else ''
            if os.path.isdir(os.path.join(ROOT, 'sync', iid)):
                it['sections'] = 'sync/%s' % iid
            if os.path.exists(os.path.join(ROOT, 'sync', iid + '.json')):
                it['sync'] = iid
            n_pages = pdf_pages(os.path.join(ROOT, it['pdf']))
            if n_pages:
                it['pages'] = n_pages
            added.append(iid)
        issues.append(it)

    # الترتيب: نحافظ على ترتيب data.json الحالي حرف بحرف، والجديد بس هو اللي بيتضاف
    old_list = data.get('issues') or []
    old_ids = [x['id'] for x in old_list if x.get('id') in {i['id'] for i in issues}]
    by_id = {i['id']: i for i in issues}
    new_ids = [i['id'] for i in issues if i['id'] not in set(old_ids)]
    new_ids.sort(key=lambda k: (by_id[k]['date'], by_id[k].get('at') or ''))
    if old_list:
        asc = (old_list[0].get('date') or '') <= (old_list[-1].get('date') or '')
        final_ids = (old_ids + new_ids) if asc else (list(reversed(new_ids)) + old_ids)
    else:
        final_ids = sorted(new_ids, key=lambda k: by_id[k]['date'], reverse=True)
    issues = [by_id[k] for k in final_ids]
    data['issues'] = issues
    if issues:
        from datetime import datetime, timezone, timedelta
        now = datetime.now(timezone(timedelta(hours=2)))
        # الليبل بيتحسب من تاريخ التشغيل نفسه، مش من تاريخ أحدث عدد (ممكن يكون بكرة)
        y, m, dd = now.year, now.month, now.day
        data['updatedLabel'] = '%s %s %s · %s:%s %s' % (
            ar(dd), MONTHS[m - 1], ar(y), ar(now.hour % 12 or 12), ar('%02d' % now.minute), 'ص' if now.hour < 12 else 'م')
        data['updated'] = now.isoformat(timespec='seconds')
    print('أعداد: %d | جديد: %s | اتغيّر: %s | اختفى: %s' % (len(issues), added or '-', changed or '-', gone or '-'))
    for i in issues[:3]:
        print('  %-24s %s' % (i['id'], i.get('title') or '—'))
    if dry:
        return 0
    json.dump(data, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('data.json اتكتب')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
