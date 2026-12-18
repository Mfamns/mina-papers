#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""narration-church.py <issue.json> <out.txt>"""
import json, re, sys, arnum
AR='٠١٢٣٤٥٦٧٨٩'
def _n(x): return int(''.join(str(AR.index(c)) if c in AR else c for c in x))
_H={1:'الواحدة',2:'الثانية',3:'الثالثة',4:'الرابعة',5:'الخامسة',6:'السادسة',7:'السابعة',8:'الثامنة',9:'التاسعة',10:'العاشرة',11:'الحادية عشرة',12:'الثانية عشرة'}
def fix_time(t):
    def rep(m):
        h=_n(m.group(1))%12 or 12; mi=_n(m.group(2)); ap='مساء' if m.group(3)=='م' else 'صباحا'
        if mi==0: mins=''
        elif mi==1: mins=' ودقيقة واحدة'
        elif mi==2: mins=' ودقيقتين'
        else: mins=' و%s دقيقة'%arnum.words(mi)
        return 'الساعة %s%s %s'%(_H.get(h,arnum.words(h)),mins,ap)
    return re.sub(r'([٠-٩0-9]{1,2}):([٠-٩0-9]{2})\s*([صم])\b',rep,t)
def conv(t):
    t=str(t).replace('٩٠٩٠','تسعة صفر تسعة صفر')
    t=fix_time(t)
    t=re.sub(r'\(ص\s*([٠-٩0-9]+)\s*[–-]\s*([٠-٩0-9]+)\)',lambda m:'في الصفحتين '+arnum.words(_n(m.group(1)))+' و'+arnum.words(_n(m.group(2))),t)
    t=re.sub(r'\(ص\s*([٠-٩0-9]+)\)',lambda m:'في صفحة '+arnum.words(_n(m.group(1))),t)
    def rep(m): return arnum.words(int(re.sub(r'[٬,]','',m.group(0))))
    return re.sub(r'[٠-٩0-9][٠-٩0-9٬,]*',rep,t)
d=json.load(open(sys.argv[1],encoding='utf-8'))
o=['أخبار الكنيسة.','العدد %s.'%conv(d['issue']),'%s — %s.'%(conv(d['date_ar']),conv(d['coptic']))]
L=d['lead']; o.append(conv(L['head']))
for p in L['paras']: o.append(conv(p))
o.append('المصدر: %s، %s.'%(conv(L['source'][0]),conv(L['source'][1])))
for s in d['sections']:
    o.append(conv(s['name']))
    for it in s['items']:
        o.append(conv(it['head']))
        for p in it['paras']: o.append(conv(p))
        o.append('المصدر: %s، %s.'%(conv(it['source'][0]),conv(it['source'][1])))
if d.get('dioceses'):
    tp=None
    for r in (d.get('toc') or []):
        if 'جدول' in r[1]: tp=r[0]
    if tp:
        parts=re.split(r'[–-]',str(tp))
        if len(parts)==2:
            a,b=arnum.words(_n(parts[0])),arnum.words(_n(parts[1]))
            if _n(parts[1])-_n(parts[0])==1:
                o.append('جدول الإيبارشيات في الصفحتين %s و%s. الشرطة معناها إنه مفيش خبر متحقق للإيبارشية خلال آخر أربعة وعشرين ساعة.'%(a,b))
            else:
                o.append('جدول الإيبارشيات في الصفحات %s إلى %s. الشرطة معناها إنه مفيش خبر متحقق للإيبارشية خلال آخر أربعة وعشرين ساعة.'%(a,b))
        else:
            o.append('جدول الإيبارشيات في صفحة %s. الشرطة معناها إنه مفيش خبر متحقق للإيبارشية خلال آخر أربعة وعشرين ساعة.'%arnum.words(_n(parts[0])))
    else:
        o.append('جدول الإيبارشيات. الشرطة معناها إنه مفيش خبر متحقق للإيبارشية خلال آخر أربعة وعشرين ساعة.')
    for n,news in d['dioceses']:
        if news.strip()!='—':
            o.append('إيبارشية %s: %s.'%(conv(n),conv(news)))
txt='\n'.join(o)+'\n'
txt=re.sub(r'[\u064B-\u0652\u0670\u0640]','',txt)
open(sys.argv[2],'w',encoding='utf-8').write(txt)
print('words',len(txt.split()))
