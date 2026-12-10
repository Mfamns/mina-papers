#!/usr/bin/env python3
"""إضافة عدد جديد لجرايد مينا.

الاستخدام:
    python3 add-issue.py <القسم> <التاريخ> <ملف PDF> [ملف MP3] [--title "العدد ٤"] [--pages 16]

مثال:
    python3 add-issue.py spiritual 2026-12-11 spiritual-2026-12-11.pdf spiritual-2026-12-11.mp3 --title "العدد ٥" --pages 16

الأقسام: daily, church, science, economy, spiritual, hymn
"""
import json, os, shutil, sys, datetime

AR_DIGITS = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')
AR_MONTHS = {1:'يناير',2:'فبراير',3:'مارس',4:'أبريل',5:'مايو',6:'يونيو',7:'يوليو',
             8:'أغسطس',9:'سبتمبر',10:'أكتوبر',11:'نوفمبر',12:'ديسمبر'}
AR_DAYS = ['الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت','الأحد']

def ar(v):
    return str(v).translate(AR_DIGITS)

def label(date_str):
    d = datetime.date.fromisoformat(date_str)
    return f"{AR_DAYS[d.weekday()]} {ar(d.day)} {AR_MONTHS[d.month]} {ar(d.year)}"

def main():
    args = [a for a in sys.argv[1:]]
    opts = {}
    rest = []
    i = 0
    while i < len(args):
        if args[i].startswith('--'):
            opts[args[i][2:]] = args[i + 1] if i + 1 < len(args) else ''
            i += 2
        else:
            rest.append(args[i]); i += 1
    if len(rest) < 3:
        print(__doc__); sys.exit(1)
    section, date_str, pdf = rest[0], rest[1], rest[2]
    audio = rest[3] if len(rest) > 3 else ''

    root = os.path.dirname(os.path.abspath(__file__))
    data_path = os.path.join(root, 'data.json')
    data = json.load(open(data_path, encoding='utf-8'))
    ids = [s['id'] for s in data['sections']]
    if section not in ids:
        print('قسم غير معروف:', section, '| المتاح:', ', '.join(ids)); sys.exit(1)
    datetime.date.fromisoformat(date_str)

    base = f"{section}-{date_str}"
    shutil.copy(os.path.join(os.path.dirname(pdf) or '.', os.path.basename(pdf)), os.path.join(root, base + '.pdf'))
    entry = {
        "id": base, "section": section, "date": date_str, "label": label(date_str),
        "title": opts.get('title', ''), "pdf": base + '.pdf', "audio": "", "pages": None,
    }
    if opts.get('pages'):
        entry['pages'] = int(opts['pages'])
    else:
        entry.pop('pages')
    if audio:
        shutil.copy(os.path.join(os.path.dirname(audio) or '.', os.path.basename(audio)), os.path.join(root, base + '.mp3'))
        entry['audio'] = base + '.mp3'

    data['issues'] = [i for i in data['issues'] if i['id'] != base] + [entry]
    data['issues'].sort(key=lambda i: i['date'], reverse=True)
    now = datetime.datetime.now()
    data['updated'] = now.isoformat(timespec='seconds')
    data['updatedLabel'] = f"{ar(now.day)} {AR_MONTHS[now.month]} {ar(now.year)} · {ar(now.hour % 12 or 12)}:{ar(now.minute):0>2} {'ص' if now.hour < 12 else 'م'}"
    json.dump(data, open(data_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print('تمت الإضافة:', entry['id'], '→', entry['pdf'])

if __name__ == '__main__':
    main()
