#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يبني data.json من ملفات الجرايد المستقلة.

كل عدد في ملف لوحده: data/issues/<id>.json
إعدادات الموقع: data/site.json · الأقسام: data/sections.json · تيك توك: data/tiktok.json

الاستخدام:
    python3 tools/build-data.py            # يبني data.json ويكتبه
    python3 tools/build-data.py --check    # يبني في الذاكرة ويقارن بـ data.json (يفشل لو فيه فرق)
    python3 tools/build-data.py --quiet    # بدون طباعة التفاصيل

الفحص: عدد الأعداد في data.json لازم يساوي عدد ملفات data/issues/*.json،
ولو أقل (أو فيه ملف مش مقروء أو id مش مطابق لاسم الملف أو قسم مش معروف) البناء يفشل
ويقول السبب بالظبط.
"""
import json, os, sys, datetime, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
OUT = os.path.join(ROOT, 'data.json')

AR = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')
MONTHS = {1:'يناير',2:'فبراير',3:'مارس',4:'أبريل',5:'مايو',6:'يونيو',7:'يوليو',
          8:'أغسطس',9:'سبتمبر',10:'أكتوبر',11:'نوفمبر',12:'ديسمبر'}
DAYS = ['الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت','الأحد']


def die(msg, code=1):
    print('✗ ' + msg, file=sys.stderr)
    sys.exit(code)


def load(path):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:
        die(f'مش قادر أقرأ {os.path.relpath(path, ROOT)}: {e}')


def stamp(now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    local = now.astimezone(datetime.timezone(datetime.timedelta(hours=2)))  # القاهرة
    ampm = 'ص' if local.hour < 12 else 'م'
    label = '%s %s %s %s · %s:%s %s' % (
        DAYS[local.weekday()], str(local.day).translate(AR), MONTHS[local.month],
        str(local.year).translate(AR), str(local.hour % 12 or 12).translate(AR),
        str(local.minute).zfill(2).translate(AR), ampm)
    return now.strftime('%Y-%m-%dT%H:%M:%SZ'), label


def build(now=None):
    site = load(os.path.join(DATA, 'site.json'))
    sections = load(os.path.join(DATA, 'sections.json'))
    tiktok = load(os.path.join(DATA, 'tiktok.json'))
    if not isinstance(sections, list) or not sections:
        die('data/sections.json لازم يكون ليست فيها الأقسام')
    known = [s.get('id') for s in sections]

    files = sorted(glob.glob(os.path.join(DATA, 'issues', '*.json')))
    if not files:
        die('مفيش أي ملف في data/issues/ — البناء مش هيكتب data.json فاضي')

    issues, seen, problems = [], set(), []
    for path in files:
        name = os.path.basename(path)[:-5]
        obj = load(path)
        if not isinstance(obj, dict):
            problems.append(f'{name}: الملف مش كائن JSON')
            continue
        iid = obj.get('id') or name
        if iid != name:
            problems.append(f'{name}: id جوه الملف = {iid} ومش مطابق لاسم الملف')
        if iid in seen:
            problems.append(f'{iid}: مكرر في أكتر من ملف')
        seen.add(iid)
        sec = obj.get('section')
        if sec not in known:
            problems.append(f'{name}: القسم «{sec}» مش موجود في data/sections.json')
        if not obj.get('date'):
            problems.append(f'{name}: مفيش تاريخ')
        issues.append(obj)

    if problems:
        die('مشاكل في ملفات الأعداد:\n  - ' + '\n  - '.join(problems[:40]) +
            (f'\n  … و{len(problems)-40} مشكلة كمان' if len(problems) > 40 else ''))

    order = {sid: i for i, sid in enumerate(known)}
    issues.sort(key=lambda i: (order.get(i.get('section'), 999), i.get('date', ''), i.get('id')))

    upd, upd_label = stamp(now)
    out = {
        'site': site.get('site', site),
        'updated': upd,
        'updatedLabel': upd_label,
        'sections': sections,
        'issues': issues,
        'tiktok': tiktok,
    }
    # فحص العدد: لازم يساوي عدد الملفات
    if len(out['issues']) != len(files):
        die(f'عدد الأعداد في الفهرس ({len(out["issues"])}) مش مطابق لعدد الملفات ({len(files)})')
    return out, len(files)


def main(argv):
    check = '--check' in argv
    quiet = '--quiet' in argv
    out, nfiles = build()
    if check:
        try:
            with open(OUT, encoding='utf-8') as f:
                cur = json.load(f)
        except Exception as e:
            die(f'data.json مش موجود أو مش مقروء: {e}')
        a, b = dict(cur), dict(out)
        a.pop('updated', None); a.pop('updatedLabel', None)
        b.pop('updated', None); b.pop('updatedLabel', None)
        if a != b:
            ci = {i['id'] for i in cur.get('issues', [])}
            ni = {i['id'] for i in out['issues']}
            missing, extra = sorted(ci - ni), sorted(ni - ci)
            msg = ['data.json مش مطابق لملفات الجرايد.']
            if missing:
                msg.append('أعداد موجودة في data.json ومش موجودة كملفات: ' + ', '.join(missing[:20]))
            if extra:
                msg.append('أعداد ليها ملفات ومش موجودة في data.json: ' + ', '.join(extra[:20]))
            if not missing and not extra:
                msg.append('عدد الأعداد نفسه، لكن فيه فرق في المحتوى (حقل أو قيمة).')
            msg.append(f'عدد ملفات الأعداد {nfiles} · عدد الأعداد في data.json {len(cur.get("issues", []))}')
            die('\n  '.join(msg))
        if not quiet:
            print(f'✓ data.json مطابق ({nfiles} عدد)')
        return
    tmp = OUT + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    os.replace(tmp, OUT)
    if not quiet:
        print(f'✓ اتبنى data.json من {nfiles} ملف عدد')


if __name__ == '__main__':
    main(sys.argv[1:])
