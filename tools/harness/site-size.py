#!/usr/bin/env python3
# الحجم المنشور على GitHub Pages + بوابة الحجم
# الاستخدام: site-size.py [حجم الدفعة بالميجا]
# قواعد: دفعة واحدة > 50 ميجا = منع. الحجم المنشور >= 1500 ميجا = تنبيه.
import os, re, subprocess, sys
ROOT = '/downloads/mina-papers'
BATCH_LIMIT = 50.0
ALERT = 900.0
os.chdir(ROOT)
cfg = open('_config.yml').read() if os.path.exists('_config.yml') else ''
ex = set(re.findall(r'^\s*-\s*(\S+)\s*$', cfg, re.M))
tracked = [f for f in subprocess.run(['git', 'ls-files'], capture_output=True, text=True).stdout.split('\n') if f]
def excluded(f):
    if f in ex: return True
    for e in ex:
        if e.endswith('/') or True:
            if f == e or f.startswith(e.rstrip('/') + '/'): return True
    return False
pub = [f for f in tracked if not excluded(f) and not any(p.startswith('_') or p.startswith('.') for p in f.split('/'))]
size = sum(os.path.getsize(f) for f in pub if os.path.exists(f)) / 1048576.0
batch = float(sys.argv[1]) if len(sys.argv) > 1 else 0.0
print('published: %.1f MB in %d files | excluded: %d | batch: %.1f MB' % (size, len(pub), len(ex), batch))
rc = 0
if batch > BATCH_LIMIT:
    print('BLOCK: الدفعة أكبر من %.0f ميجا — محتاجة موافقة' % BATCH_LIMIT); rc = 2
if size >= ALERT:
    print('ALERT: الحجم المنشور عدّى %.0f ميجا' % ALERT); rc = max(rc, 3)
if rc == 0: print('OK')
sys.exit(rc)
