#!/usr/bin/env python3
"""يرجّع فيديو عدد اتأرشف من الموقع (الملف نفسه ما اتمسحش أبدًا من الريبو).

الاستخدام:
  python3 /downloads/restore-video.py                 # يرجّع كل الفيديوهات المؤرشفة
  python3 /downloads/restore-video.py --ids a,b,c     # أعداد محددة
  python3 /downloads/restore-video.py --list          # يعرض المؤرشف
بيرجّع: حقل video في data.json + يشيل الملف من exclude في _config.yml.
"""
import argparse, json, os, re, sys
ROOT='/downloads/mina-papers'
os.chdir(ROOT)
ap=argparse.ArgumentParser()
ap.add_argument('--ids', default='')
ap.add_argument('--list', action='store_true')
a=ap.parse_args()
arch=json.load(open('data/video-archive.json',encoding='utf-8'))
if a.list:
    for k,v in sorted(arch.items()): print('%-24s %s'%(k,v))
    print('الإجمالي:', len(arch)); sys.exit(0)
ids=[x.strip() for x in a.ids.split(',') if x.strip()] or list(arch.keys())
d=json.load(open('data.json',encoding='utf-8'))
cfg=open('_config.yml',encoding='utf-8').read().rstrip('\n').split('\n')
restored=0
for iid in ids:
    v=arch.get(iid)
    if not v: print('مش في الأرشيف:', iid); continue
    if not os.path.exists(v): print('الملف مش موجود في الريبو:', v); continue
    it=next((i for i in d['issues'] if i['id']==iid), None)
    if it is None: print('العدد مش في data.json:', iid); continue
    it['video']=v
    cfg=[l for l in cfg if l.strip()!='- '+v]
    restored+=1
json.dump(d,open('data.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
open('_config.yml','w',encoding='utf-8').write('\n'.join(cfg)+'\n')
print('اترجّع %d فيديو. شغّل: git add data.json _config.yml && git commit && git push'%restored)
