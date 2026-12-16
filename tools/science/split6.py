# -*- coding: utf-8 -*-
"""split script.txt into k01..kNN <= MAX chars at sentence boundaries"""
import re, sys, os
src, outdir = sys.argv[1], sys.argv[2]
MAX = int(sys.argv[3]) if len(sys.argv) > 3 else 1400
text = open(src, encoding='utf-8').read()
paras = [p.strip() for p in text.split('\n\n') if p.strip()]
units = []
for p in paras:
    if len(p) <= MAX:
        units.append(p); continue
    buf = ''
    for s in re.split(r'(?<=[\.؟!])\s+', p):
        if len(buf) + len(s) + 1 <= MAX:
            buf = (buf + ' ' + s).strip()
        else:
            if buf: units.append(buf)
            if len(s) <= MAX: buf = s
            else:
                buf = ''
                for q in re.split(r'(?<=،)\s+', s):
                    if len(buf) + len(q) + 1 <= MAX: buf = (buf + ' ' + q).strip()
                    else:
                        if buf: units.append(buf)
                        buf = q
    if buf: units.append(buf)
chunks, cur = [], ''
for u in units:
    if len(cur) + len(u) + 2 <= MAX: cur = (cur + '\n\n' + u).strip()
    else:
        if cur: chunks.append(cur)
        cur = u
if cur: chunks.append(cur)
os.makedirs(outdir, exist_ok=True)
for f in os.listdir(outdir):
    if re.match(r'k\d+\.txt$', f): os.remove(os.path.join(outdir, f))
for i, c in enumerate(chunks, 1):
    open(os.path.join(outdir, 'k%02d.txt' % i), 'w', encoding='utf-8').write(c)
print('chunks', len(chunks), [len(c) for c in chunks])
