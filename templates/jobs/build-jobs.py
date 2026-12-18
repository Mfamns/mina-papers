#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""build-jobs.py <jobs.json> <out.html> — «أخبار وظائف مينا اليومية»"""
import json, sys, html as H
AR=str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')
import re as _re
_PH=_re.compile(r'(?<!\d)(01\d{9})(?!\d)')
_LAT=_re.compile(r'[A-Za-z0-9][A-Za-z0-9\-\.:@/_%&?=+#:]*(?: &?[A-Za-z0-9][A-Za-z0-9\-\.:@/_%&?=+#:]*)*')
LRI='\u2066'; PDI='\u2069'
def _wrap(m):
    t=m.group(0)
    return LRI+t+PDI
def fmt(t, digits=True):
    s=str(t)
    keep=[]
    def _k(m):
        keep.append(m.group(1)); return '\u0001'+chr(0xE000+len(keep)-1)+'\u0001'
    s=_PH.sub(_k,s)
    s=_LAT.sub(_wrap,s)
    if digits: s=s.translate(AR)
    s=_re.sub(r'[٠-٩]+(?:[–\-][٠-٩]+)?',lambda m:LRI+m.group(0)+PDI,s)
    for i,v in enumerate(keep): s=s.replace('\u0001'+chr(0xE000+i)+'\u0001',LRI+v+PDI)
    return H.escape(s)
def esc(t): return fmt(t)
CSS='''
@page { size:A4; margin:10mm 10mm 20mm 10mm; }
body{font-family:'Noto Sans Arabic',sans-serif;direction:rtl;color:#111;margin:0;font-size:13.2pt;line-height:1.66}
.mast{border-top:6pt solid #14314F;padding-top:2.5mm}
.mast .name{font-size:30pt;font-weight:800;color:#14314F;text-align:center;margin:0}
.mast .tag{text-align:center;font-size:12pt;color:#6b6b6b;margin:1mm 0 0}
.meta{display:flex;justify-content:space-between;border-top:1pt solid #14314F;border-bottom:1pt solid #14314F;margin:2.5mm 0 0;padding:1.5mm 1mm;font-size:12pt;font-weight:700;color:#14314F}
.sec{margin:3.6mm 0 0}
.sec h2{font-size:16pt;font-weight:800;color:#14314F;margin:0 0 2mm;border-top:2.2pt solid #14314F;border-bottom:.8pt solid #9a9a9a;padding:1.3mm 0;break-after:avoid}
.secnote{font-size:12.6pt;color:#333;margin:1mm 0 2mm}
.job{margin:0 0 2.0mm;border-bottom:.6pt solid #dcdcdc;padding-bottom:2.0mm}
.jt{font-size:13.9pt;font-weight:800;color:#14314F;line-height:1.4}
.jn{color:#8a1c1c}
.jm{font-size:12.3pt;color:#222;margin-top:.5mm}
.je{font-size:12.2pt;color:#3a3a3a}
.ju{font-size:12.6pt;margin-top:.5mm}
.ju a{color:#1a4d8f;text-decoration:none}
.bignote{margin:4mm 0 0;border:1pt solid #14314F;background:#f2f6fa;padding:2.5mm 3mm;font-size:13.4pt;color:#14314F;font-weight:700}
'''
d=json.load(open(sys.argv[1],encoding='utf-8'))
secs=d['sections']; total=sum(len(s['jobs']) for s in secs)
o=['<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>%s</style></head><body>'%CSS]
o.append('<div class="mast"><div class="name">أخبار وظائف مينا اليومية</div><div class="tag">%s</div></div>'%esc(' · '.join(s['name'] for s in secs)))
def cnt(n):
    if n==1: return 'وظيفة واحدة'
    if n==2: return 'وظيفتان'
    if 3<=n<=10: return '%s وظائف'%n
    return '%s وظيفة'%n
o.append('<div class="meta"><span>العدد %s</span><span>%s</span><span>\u200e%s\u200e</span></div>'%(esc(d['issue']),esc(d['date_ar']),esc(cnt(total))))
n=0
for s in secs:
    o.append('<div class="sec"><h2>%s — \u200e%s\u200e</h2>'%(esc(s['name']),esc(cnt(len(s['jobs'])))))
    if s.get('note'): o.append('<div class="secnote">%s</div>'%esc(s['note']))
    for j in s['jobs']:
        n+=1
        o.append('<div class="job"><div class="jt"><span class="jn">%s</span> %s</div><div class="jm">%s · %s</div><div class="je">%s · الراتب: %s%s</div><div class="ju"><a href="%s">رابط الإعلان</a></div>%s</div>'%(
            esc(n),fmt(j['title'],digits=False),esc(j['company']),esc(j['location']),esc(j.get('role','')),esc(j.get('salary','غير مذكور')),(' · '+esc(j['extra']) if j.get('extra') else ''),H.escape(j['url']),('<div class="ju" dir="ltr" style="text-align:left"><a href="%s">%s</a></div>'%(H.escape(j['url2']),H.escape(j['url2'])) if j.get('url2') else '')))
    o.append('</div>')
if d.get('note'): o.append('<div class="bignote">%s</div>'%esc(d['note']))
o.append('</body></html>')
open(sys.argv[2],'w',encoding='utf-8').write('\n'.join(o))
print('built',total,'jobs')
