# -*- coding: utf-8 -*-
"""أصغر حجم نص فعلي + سطور تبدأ أو تنتهي بشرطة. usage: measure.py <pdf>"""
import subprocess, sys, re, xml.etree.ElementTree as ET
pdf = sys.argv[1]
xml = subprocess.run(['pdftotext', '-bbox', pdf, '-'], capture_output=True, text=True).stdout
root = ET.fromstring(xml)
ns = {'x': 'http://www.w3.org/1999/xhtml'}
words = []
for w in root.iter('{http://www.w3.org/1999/xhtml}word'):
    x0, y0, x1, y1 = (float(w.get(k)) for k in ('xMin', 'yMin', 'xMax', 'yMax'))
    words.append(((y1 - y0), w.text or '', y0, x0))
words.sort()
small = words[0]
print('أصغر bbox (نقاط): %.1f | الكلمة: %s' % (small[0], small[1]))
print('توزيع أصغر ٥:', ['%.1f' % w[0] for w in words[:5]])
# hyphen lines
txt = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True).stdout
bad = [l.strip() for l in txt.splitlines() if l.strip().startswith('-') or l.strip().endswith('-')]
print('سطور تبدأ أو تنتهي بشرطة:', len(bad))
for b in bad[:5]: print('   ', b[:80])
