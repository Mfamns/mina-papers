#!/usr/bin/env python3
"""قاعدة الحجم الثابتة (من ١٥ ديسمبر ٢٠٢٦):
- أي فيديو أقدم من ٣ أيام: يتستثنى من النشر (الملف يفضل في الريبو) وحقل video يتشال من data.json
  ويتسجل في data/video-archive.json.
- لو الحجم المنشور عدّى ٩٥٠ ميجا: الاستثناء يتوسّع لفيديوهات أقدم من يومين.
- إنذار عند ٩٠٠ ميجا (exit 3) عشان الوكيل يبلّغ فورًا.
الاستخدام: python3 /downloads/size-rule.py [--dry]
"""
import json, os, re, subprocess, sys
from datetime import date, datetime, timezone, timedelta

ROOT = '/downloads/mina-papers'
ALERT = 900.0
WIDEN_AT = 950.0
os.chdir(ROOT)

def published_files():
    ex = set(re.findall(r'^\s*-\s*(\S+)\s*$', open('_config.yml').read(), re.M))
    tracked = [f for f in subprocess.run(['git','ls-files'],capture_output=True,text=True).stdout.split('\n') if f]
    def isex(f): return f in ex or any(f == e or f.startswith(e.rstrip('/') + '/') for e in ex)
    def keep(f): return not any(p.startswith('_') or p.startswith('.') for p in f.split('/'))
    pub = [f for f in tracked if not isex(f) and keep(f)]
    size = sum(os.path.getsize(f) for f in pub if os.path.exists(f)) / 1048576.0
    return ex, tracked, pub, size

def main():
    dry = '--dry' in sys.argv
    force_days = None
    for i, a in enumerate(sys.argv):
        if a == '--days' and i + 1 < len(sys.argv): force_days = int(sys.argv[i + 1])
    ex, tracked, pub, before = published_files()
    today = date.today()
    days = force_days if force_days is not None else (2 if before > WIDEN_AT else 3)
    vids = []
    for f in tracked:
        m = re.match(r'videos/([a-z]+)-(\d{4}-\d{2}-\d{2})(?:-v\d+)?\.mp4$', f)
        if not m or f in ex: continue
        if (today - date.fromisoformat(m.group(2))).days > days: vids.append(f)
    vids.sort()
    print('published before: %.1f MiB | keep videos of last %d days | to exclude now: %d' % (before, days, len(vids)))
    if vids and not dry:
        s = open('_config.yml', encoding='utf-8').read().rstrip('\n').split('\n')
        for f in vids:
            if ('  - ' + f) not in s: s.append('  - ' + f)
        open('_config.yml', 'w', encoding='utf-8').write('\n'.join(s) + '\n')
        data = json.load(open('data.json', encoding='utf-8'))
        arch = json.load(open('data/video-archive.json', encoding='utf-8')) if os.path.exists('data/video-archive.json') else {}
        drop = set(vids)
        n = 0
        for i in data['issues']:
            v = i.get('video') or ''
            if v and v in drop:
                arch[i['id']] = v; del i['video']; n += 1
        os.makedirs('data', exist_ok=True)
        json.dump(arch, open('data/video-archive.json','w',encoding='utf-8'), ensure_ascii=False, indent=1)
        json.dump(data, open('data.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
        print('excluded %d videos, removed %d video fields (archived in data/video-archive.json)' % (len(vids), n))
        for f in vids: print('   -', f)
    ex2, _, pub2, after = published_files()
    print('published after: %.1f MiB in %d files' % (after, len(pub2)))
    if after >= ALERT:
        print('ALERT: published size >= %.0f MiB — بلّغ فورًا' % ALERT); return 3
    print('OK')
    return 0

if __name__ == '__main__':
    sys.exit(main())
