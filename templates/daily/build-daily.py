#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""build-daily.py <issue.json> <out.html> — «أخبار مينا اليومية»"""
import json, sys, html as H, os
CSS=('/home/sandbox/papers-tools/refs/daily-design.css' if os.path.exists('/home/sandbox/papers-tools/refs/daily-design.css') else '/downloads/refs/daily-design.css')
AR=str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')
def esc(t): return H.escape(str(t).translate(AR))
def tk(t):
    out=[]
    for ch in str(t).translate(AR):
        out.append('<tk class="tk">%s</tk>'%ch if '\u064B'<=ch<='\u0652' or ch=='\u0670' else H.escape(ch))
    return ''.join(out)
d=json.load(open(sys.argv[1],encoding='utf-8'))
o=['<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>%s</style></head><body>'%open(CSS,encoding='utf-8').read()]
o.append('<div class="mast"><div class="name">%s</div><div class="tag">%s</div></div>'%(tk(d['name']),esc(d.get('tag',''))))
o.append('<div class="meta"><span>%s</span><span>%s</span><span>%s</span></div>'%(esc(d['meta_left']),esc(d['meta_mid']),esc(d['meta_right'])))
toc=d.get('toc') or []
if toc:
    half=(len(toc)+1)//2
    o.append('<div class="toc"><div class="t">في العدد</div><div class="rows">')
    for col in [toc[:half],toc[half:]]:
        o.append('<div class="col">')
        for r in col: o.append('<div class="row"><span>%s</span><b>ص %s</b></div>'%(esc(r[1]),esc(r[0])))
        o.append('</div>')
    o.append('</div></div>')
def item(it):
    b=[]
    if it.get('head'): b.append('<h3>%s</h3>'%tk(it['head']))
    for p in it.get('paras',[]): b.append('<p>%s</p>'%esc(p))
    if it.get('source'): b.append('<div class="src">المصدر: %s — %s</div>'%(esc(it['source'][0]),esc(it['source'][1])))
    if it.get('url'): b.append('<div class="src"><a href="%s">رابط الخبر</a></div>'%H.escape(it['url']))
    return ''.join(b)
L=d.get('lead')
if L:
    o.append('<div class="lead"><h1>%s</h1>'%tk(L['head']))
    for p in L.get('paras',[]): o.append('<p>%s</p>'%esc(p))
    if L.get('source'): o.append('<div class="src">المصدر: %s — %s</div>'%(esc(L['source'][0]),esc(L['source'][1])))
    if L.get('url'): o.append('<div class="src"><a href="%s">رابط الخبر</a></div>'%H.escape(L['url']))
    o.append('</div>')
for s in d.get('sections',[]):
    o.append('<div class="sec"><h2>%s</h2>'%esc(s['name']))
    for it in s['items']: o.append('<div class="item">%s</div>'%item(it))
    o.append('</div>')
if d.get('posts'):
    o.append('<div class="sec posts"><h2>%s</h2>'%esc(d.get('posts_title','أخبار الصفحات')))
    for r in d['posts']:
        o.append('<div class="row"><span class="t">%s</span><span><a href="%s">%s</a></span></div>'%(esc(r['time']),H.escape(r['url']),esc(r['title'])))
    o.append('</div>')
if d.get('sources'):
    o.append('<div class="sec"><h2>%s</h2>'%esc(d.get('sources_title','صفحة المصادر')))
    for r in d['sources']:
        o.append('<div class="item"><div class="src">%s — %s — <a href="%s#s">رابط المصدر</a></div></div>'%(esc(r['title']),esc(r['source']),H.escape(r['url'])))
    o.append('</div>')

o.append('</body></html>')
open(sys.argv[2],'w',encoding='utf-8').write('\n'.join(o))
print('built',sys.argv[2])
