#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""narration-daily.py <issue.json> <out.txt>"""
import json, re, sys, arnum
def conv(t):
    def rep(m):
        s=re.sub(r'[٬,]','',m.group(0))
        return arnum.words(int(s))
    return re.sub(r'[٠-٩0-9][٠-٩0-9٬,]*',rep,str(t))
d=json.load(open(sys.argv[1],encoding='utf-8'))
o=['أخبار مينا اليومية.','العدد %s.'%conv(d['meta_left']).replace('العدد رقم ','').replace('العدد ',''),
   '%s.'%conv(d['meta_right'])]
L=d.get('lead')
if L:
    o.append(conv(L['head']))
    for p in L.get('paras',[]): o.append(conv(p))
    o.append('المصدر: %s، %s.'%(conv(L['source'][0]),conv(L['source'][1])))
for s in d.get('sections',[]):
    o.append(conv(s['name'].replace('■ ','')))
    for it in s['items']:
        o.append(conv(it['head']))
        for p in it.get('paras',[]): o.append(conv(p))
        o.append('المصدر: %s، %s.'%(conv(it['source'][0]),conv(it['source'][1])))
for r in d.get('posts',[]):
    o.append(conv(r['title']))
for r in d.get('sources',[]):
    o.append(conv(r['title']))
txt='\n'.join(o)+'\n'
txt=re.sub(r'[\u064B-\u0652\u0670\u0640]','',txt)
open(sys.argv[2],'w',encoding='utf-8').write(txt)
print('words',len(txt.split()))
