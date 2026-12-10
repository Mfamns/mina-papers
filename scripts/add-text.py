#!/usr/bin/env python3
"""يضيف نص عدد (HTML أو نص عادي) ويوصّله بالعدد في data.json.

الاستخدام:
    python3 scripts/add-text.py <id> <ملف> [--html|--txt]

مثال:
    python3 scripts/add-text.py daily-2026-12-10 "daily-10dec.html"

بينسخ الملف لـ text/<id>.html أو text/<id>.txt (حسب الامتداد أو العلم)
وبيحط "text" في العدد المطابق في data.json. لو مفيش عدد بالـid ده،
بيقول كده وبيقترح أقرب الأعداد من غير ما يعدّل حاجة.
"""
import json, os, shutil, sys, difflib

TEXT_DIR = 'text'


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    flags = [a for a in sys.argv[1:] if a.startswith('--')]
    if len(args) < 2:
        print(__doc__); sys.exit(1)
    iid, src = args[0], args[1]
    if not os.path.exists(src):
        print('مفيش ملف بالمسار ده:', src); sys.exit(1)

    ext = os.path.splitext(src)[1].lower()
    if '--html' in flags: ext = '.html'
    elif '--txt' in flags: ext = '.txt'
    if ext not in ('.html', '.htm', '.txt'):
        print('امتداد مش مدعوم:', ext, '— استخدم --html أو --txt'); sys.exit(1)
    if ext == '.htm': ext = '.html'

    data = json.load(open('data.json', encoding='utf-8'))
    ids = [it['id'] for it in data['issues']]
    hit = [it for it in data['issues'] if it['id'] == iid]
    if not hit:
        print('مفيش عدد بالـid:', iid)
        near = difflib.get_close_matches(iid, ids, n=4, cutoff=0.5)
        if near:
            print('أقرب الأعداد:', ', '.join(near))
        print('الأعداد الموجودة:', ', '.join(ids))
        sys.exit(2)

    os.makedirs(TEXT_DIR, exist_ok=True)
    dest = os.path.join(TEXT_DIR, iid + ext)
    shutil.copyfile(src, dest)
    hit[0]['text'] = dest.replace(os.sep, '/')
    json.dump(data, open('data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    open('data.json', 'a', encoding='utf-8').write('\n')
    print('تم:', dest, '→', hit[0]['text'], '| العدد:', iid)


if __name__ == '__main__':
    main()
