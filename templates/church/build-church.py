#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""build-church.py <issue.json> <out.html> — «أخبار الكنيسة»"""
import json, sys, html as H
AR=str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')
def esc(t): return H.escape(str(t).translate(AR))
def tk(t):
    return ''.join('<tk class="tk">%s</tk>'%c if '\u064B'<=c<='\u0652' or c=='\u0670' else H.escape(c) for c in str(t).translate(AR))
CSS='''
@page { size:A4; margin:12mm 12mm 46mm 12mm; }
body{font-family:'Noto Naskh Arabic',serif;direction:rtl;color:#1c1a17;margin:0;font-size:13.6pt;line-height:1.95}
.topbar{height:4pt;background:#6e1b27;margin:-12mm -12mm 0 -12mm}
.mastwrap{position:relative;padding:6mm 0 3mm;text-align:center}
.mastwrap .name{font-family:'Noto Naskh Arabic',serif;font-size:33pt;font-weight:700;color:#14110f;text-align:center;margin:0;line-height:1.15}
.mastwrap .tag{text-align:center;font-size:10.7pt;color:#8a6d2f;margin:1.6mm 0 0}
.mastwrap .icon{position:absolute;top:4mm;right:0;width:22mm;height:22mm;border:1.2pt solid #c9a227;padding:1.2mm;background:#fbf7ee}
.mastwrap .icon img{width:100%;height:100%;object-fit:contain;display:block}
.rule1{height:2pt;background:#c9a227;margin:2mm 0 0}
.meta{display:flex;justify-content:space-between;align-items:center;padding:2mm 1mm 1.6mm;font-size:12.4pt;color:#1c1a17}
.meta b{color:#6e1b27;font-weight:700}
.rule2{height:2pt;background:#c9a227;margin:0 0 3mm}
.toc{background:#fbf7ee;border:.75pt solid #c9a227;margin:0 0 3mm;padding:2.4mm 3mm 2.8mm}
.toc .t{font-size:12.4pt;font-weight:700;color:#6e1b27;margin:0 0 1.6mm}
.toc .row{display:flex;justify-content:space-between;font-size:8.9pt;color:#1c1a17;padding:.3mm 0}
.toc .row b{font-weight:700}
.lead{margin:4mm 0 0}
.lead h1{font-size:22.3pt;font-weight:700;color:#14110f;text-align:center;line-height:1.35;margin:2mm 0 3mm}
.sec{margin:4.5mm 0 0}
.sec h2{font-size:14.6pt;font-weight:700;color:#6e1b27;margin:0 0 2mm;border-bottom:.9pt solid #c9a227;padding:0 0 1.2mm;break-after:avoid}
.item{margin:0 0 4mm}
.item h3{font-size:14.2pt;font-weight:700;color:#6e1b27;margin:1mm 0 1.5mm;line-height:1.5}
.item p{margin:0 0 2mm;text-align:justify}
.src{font-size:10.4pt;color:#5d5346;margin-top:1mm;break-inside:avoid}
.src a{color:#6e1b27;text-decoration:none;font-size:10.6pt}
table{width:100%;border-collapse:collapse;font-size:10pt;line-height:1.4}
th{background:#6e1b27;color:#fbf7ee;font-size:10.2pt;font-weight:700;padding:.9mm;text-align:right}
td{border-bottom:.5pt solid #e3d9c2;padding:.6mm;vertical-align:top}
tr{break-inside:avoid}
thead{display:table-header-group}
tr:nth-child(even) td{background:#fbf7ee}
.diosec{break-before:page}
.diobreak{break-before:page}
table{font-size:10.8pt!important}
td{padding:.9mm!important}
.srcpage{break-before:page}
.tk{color:#6e1b27}
.wm{position:absolute;top:190pt;left:85pt;width:425pt;opacity:.10;z-index:-1}
.foot{position:fixed;bottom:24mm;left:0;right:0;height:13.8mm;background:#6e1b27;color:#f0ddb4;font-size:12.8pt;display:flex;align-items:center;justify-content:center;border-top:1pt solid #c9a227}
.foot .ttl{color:#f0ddb4}
.foot .dt{color:#e3c99a;font-size:11pt;margin-right:6mm}
.foot img{position:absolute;left:8mm;top:2.4mm;height:8.6mm}
'''

d=json.load(open(sys.argv[1],encoding='utf-8'))
o=['<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>%s</style></head><body>'%CSS]
o.append('<img class="wm" src="file:///downloads/logo-church-wm.png">')
o.append('<div class="topbar"></div>')
o.append('<div class="foot"><img src="file:///downloads/logo-church-foot.png"><span class="ttl">أخبار الكنيسة اليومية - مينا</span><span class="dt">%s، %s</span></div>'%(esc(d['date_ar']),esc(d['coptic'])))
o.append('<div class="mastwrap"><div class="icon"><img src="file:///downloads/logo-church-icon.png"></div><div class="name">%s</div><div class="tag">%s</div></div>'%(tk(d['name']),esc(d['tag'])))
o.append('<div class="rule1"></div>')
o.append('<div class="meta"><span><b>العدد رقم</b> %s</span><span><b>تغطية آخر ٢٤ ساعة</b></span><span>%s، %s</span></div>'%(esc(d['issue']),esc(d['date_ar']),esc(d['coptic'])))
o.append('<div class="rule2"></div>')
if d.get('toc'):
    o.append('<div class="toc"><div class="t">في العدد</div>')
    for r in d['toc']: o.append('<div class="row"><span>%s</span><b>ص %s</b></div>'%(esc(r[1]),esc(r[0])))
    o.append('</div>')
L=d['lead']
o.append('<div class="lead"><h1>%s</h1>'%tk(L['head']))
for p in L['paras']: o.append('<p>%s</p>'%esc(p))
o.append('<div class="src">المصدر: %s — %s</div>'%(esc(L['source'][0]),esc(L['source'][1])))
o.append('<div class="src"><a href="%s">رابط الخبر</a></div></div>'%H.escape(L['url']))
for s in d['sections']:
    o.append('<div class="sec"><h2><a href="https://minapapers.surge.sh/x#sec%d" style="color:inherit;text-decoration:none">%s</a></h2>'%(len([1 for _ in o if False])+d['sections'].index(s)+1, esc(s['name'])))
    for it in s['items']:
        o.append('<div class="item"><h3>%s</h3>'%tk(it['head']))
        for p in it['paras']: o.append('<p>%s</p>'%esc(p))
        o.append('<div class="src">المصدر: %s — %s</div>'%(esc(it['source'][0]),esc(it['source'][1])))
        o.append('<div class="src"><a href="%s">رابط الخبر</a></div></div>'%H.escape(it['url']))
    o.append('</div>')
if d.get('dioceses'):
    rows=d['dioceses']; half=(len(rows)+1)//2
    o.append('<div class="sec diosec"><h2><a href="https://minapapers.surge.sh/x#dio" style="color:inherit;text-decoration:none">جدول الإيبارشيات — آخر خبر متحقق اليوم</a></h2>')
    if d.get('dio_legend'): o.append('<p style="font-size:12.6pt;color:#444;margin:0 0 2mm">%s</p>'%esc(d['dio_legend']))
    pairs=[]
    for i in range(half):
        a=rows[i]; b=rows[i+half] if i+half<len(rows) else ('','')
        pairs.append('<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>'%(esc(a[0]),esc(a[1]),esc(b[0]),esc(b[1])))
    CH=15
    for ci in range(0,len(pairs),CH):
        if ci: o.append('<div class="diobreak"></div>')
        o.append('<table><thead><tr><th>الإيبارشية</th><th>آخر خبر متحقق</th><th>الإيبارشية</th><th>آخر خبر متحقق</th></tr></thead><tbody>')
        o.extend(pairs[ci:ci+CH])
        o.append('</tbody></table>')
    o.append('</div>')
if d.get('sources'):
    o.append('<div class="sec srcpage"><h2><a href="https://minapapers.surge.sh/x#src" style="color:inherit;text-decoration:none">صفحة المصادر</a></h2>')
    for r in d['sources']:
        u=r['url']; du=u if len(u)<=62 else u.split('//')[1].split('/')[0]+'/…'
        o.append('<div class="item"><div class="src">%s — %s<br><a href="%s">%s</a></div></div>'%(esc(r['title']),esc(r['source']),H.escape(u),H.escape('\u2066'+du+'\u2069')))
    o.append('</div>')
o.append('</body></html>')
open(sys.argv[2],'w',encoding='utf-8').write('\n'.join(o))
print('built')
