#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""build-culture.py <issue.json> <out.html> — «الثقافية - مينا اليومية»"""
import json, sys, html as H, os
HERE=os.path.dirname(os.path.abspath(__file__))
CSS=os.path.join(HERE,'refs','culture-design.css')
if not os.path.exists(CSS): CSS='/downloads/refs/culture-design.css'
LOGO=os.path.join(HERE,'logos','logo-daily.png')
if not os.path.exists(LOGO): LOGO='/downloads/logo-daily.png'
AR=str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')
def esc(t): return H.escape(str(t).translate(AR))
css=open(CSS,encoding='utf-8').read()
d=json.load(open(sys.argv[1],encoding='utf-8'))
o=['<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>%s</style></head><body>'%css]
o.append('<img class="wm" src="file://%s">'%LOGO)
o.append('<div class="clogo"><img src="file://%s"></div>'%LOGO)
o.append('<div class="mast"><h1 class="name">%s</h1><div class="tag">%s</div></div>'%(esc(d['name']),esc(d.get('tag',''))))
o.append('<div class="meta"><span>%s</span><span>العدد %s</span><span>%s</span></div>'%(esc(d.get('kicker','')),esc(d['issue']),esc(d['date_ar'])))
def item(it):
    b=['<div class="item"><h3>%s</h3>'%esc(it['title'])]
    for p in it['paras']: b.append('<p>%s</p>'%esc(p))
    for s in it.get('sources',[]):
        b.append('<div class="src">المصدر: %s — %s — <a href="%s">رابط الخبر</a></div>'%(esc(s[0]),esc(s[2]),H.escape(s[1])))
    b.append('</div>')
    return ''.join(b)
L=d['lead']
o.append('<div class="sec"><h2>%s</h2>'%esc(L['sec'])); o.append(item(L)); o.append('</div>')
for it in d['items']:
    o.append('<div class="sec"><h2>%s</h2>'%esc(it['sec'])); o.append(item(it)); o.append('</div>')
if d.get('story'):
    S=d['story']
    o.append('<div class="sec story"><h2>%s</h2>'%esc(S['sec'])); o.append(item(S)); o.append('</div>')
o.append('</body></html>')
open(sys.argv[2],'w',encoding='utf-8').write('\n'.join(o))
print('built',sys.argv[2])
