#!/usr/bin/env python3
"""يحوّل مزامنة بصيغة segments/chunks (وقتات لكل كلمة) لصيغة التطبيق pages/blocks/words.
الاستخدام: python3 tools/harness/convert_segments.py --in sync/economy-x.json --out sync/economy-x-app.json \
   [--id economy-2026-12-18] [--title ...] [--section economy] [--audio economy-x.mp3]
كل segment بيبقى صفحة، والتطبيق بيعيد تقسيمها على عدد صفحات الـPDF لوحده."""
import argparse,json
ap=argparse.ArgumentParser()
ap.add_argument('--in',dest='inp',required=True); ap.add_argument('--out',required=True)
ap.add_argument('--id'); ap.add_argument('--title',default=''); ap.add_argument('--section',default='')
ap.add_argument('--audio')
a=ap.parse_args()
s=json.load(open(a.inp,encoding='utf-8'))
if 'segments' not in s: raise SystemExit('مفيش segments في الملف')
pages=[]
for seg in s['segments']:
    words=[{'w':w['w'],'t0':round(float(w['s']),3),'t1':round(float(w['e']),3)} for w in seg['words'] if w.get('w')]
    pages.append({'n':len(pages)+1,'blocks':[{'type':'p','words':words}] if words else []})
ws=[w for p in pages for b in p['blocks'] for w in b['words']]
out={'id':a.id or s.get('issue',''),'title':a.title,'section':a.section,
     'audio':a.audio or s.get('audio',''),'duration':round(float(s['duration']),1),'aligned':True,
     'pages':pages,'syncStats':{'words':len(ws),'sections':len(pages),'pageStarts':[round(pages[0]['blocks'][0]['words'][0]['t0'],3)] if ws else [],'source':'segments'}}
json.dump(out,open(a.out,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('wrote %s — pages %d words %d dur %.2f last %.2f'%(a.out,len(pages),len(ws),out['duration'],ws[-1]['t1'] if ws else 0))
print('first words:',[w['w'] for w in ws[:8]])
