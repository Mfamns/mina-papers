#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import json, re, sys, arnum
def conv(t):
    def rep(m): return arnum.words(int(re.sub(r'[٬,]','',m.group(0))))
    return re.sub(r'[٠-٩0-9][٠-٩0-9٬,]*',rep,str(t))
d=json.load(open(sys.argv[1],encoding='utf-8'))
o=['الثقافية - مينا اليومية.','العدد %s.'%conv(d['issue']),'%s.'%conv(d['date_ar'])]
L=d['lead']; o.append(conv(L['sec'])); o.append(conv(L['title']))
for p in L['paras']: o.append(conv(p))
for s in L.get('sources',[]): o.append('المصدر: %s، %s.'%(conv(s[0]),conv(s[2])))
for it in d['items']:
    o.append(conv(it['sec'])); o.append(conv(it['title']))
    for p in it['paras']: o.append(conv(p))
    for s in it.get('sources',[]): o.append('المصدر: %s، %s.'%(conv(s[0]),conv(s[2])))
if d.get('story'):
    S=d['story']; o.append(conv(S['sec'])); o.append(conv(S['title']))
    for p in S['paras']: o.append(conv(p))
    for s in S.get('sources',[]): o.append('المصدر: %s، %s.'%(conv(s[0]),conv(s[2])))
txt='\n'.join(o)+'\n'
txt=re.sub(r'[\u064B-\u0652\u0670\u0640]','',txt)
open(sys.argv[2],'w',encoding='utf-8').write(txt)
print('words',len(txt.split()))
