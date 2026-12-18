#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import json, re, sys, arnum
def conv(t):
    def rep(m): return arnum.words(int(re.sub(r'[٬,]','',m.group(0))))
    return re.sub(r'[٠-٩0-9][٠-٩0-9٬,]*',rep,str(t))
def count_phrase(n, one, two, many, acc):
    if n==1: return one
    if n==2: return two
    if 3<=n<=10: return arnum.words(n)+' '+many
    return arnum.words(n)+' '+acc
ORD=['الأول','الثاني','الثالث','الرابع','الخامس','السادس']
d=json.load(open(sys.argv[1],encoding='utf-8'))
secs=d['sections']; total=sum(len(s['jobs']) for s in secs)
o=['أخبار وظائف مينا اليومية.','العدد %s.'%conv(d['issue']),'%s.'%conv(d['date_ar']),
   'العدد فيه %s في %s.'%(count_phrase(total,'وظيفة واحدة','وظيفتين','وظائف','وظيفة'),count_phrase(len(secs),'قسم واحد','قسمين','أقسام','قسمًا'))]
n=0
for i,s in enumerate(secs):
    o.append('القسم %s: %s. عدد الوظائف: %s.'%(ORD[i],s['name'],arnum.words(len(s['jobs']))))
    if s.get('note'): o.append(conv(s['note']))
    for j in s['jobs']:
        n+=1
        o.append('الوظيفة رقم %s: %s، في %s، %s. الراتب: %s.'%(arnum.words(n),conv(j.get('role_ar') or j['role']),j.get('company_ar',j['company']),conv(j['location']),conv(j['salary'])))
if d.get('note'): o.append('ملاحظة: %s'%conv(d['note']))
txt='\n'.join(o)+'\n'
txt=re.sub(r'[\u064B-\u0652\u0670\u0640]','',txt)
txt=re.sub(r'[A-Za-z][A-Za-z0-9\-\.&/]*','',txt)
txt=re.sub(r'[0-9٠-٩]','',txt)
txt=re.sub(r'\s+',' ',txt)
open(sys.argv[2],'w',encoding='utf-8').write(txt)
print('words',len(txt.split()))
