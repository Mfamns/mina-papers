#!/usr/bin/env python3
"""يبني مزامنة من نص التسجيل (ملف narration) + الصوت.
كل «### ملف N» قسم واحد = صفحة في المزامنة. التوقيت: توزيع بحسب عدد الحروف،
وبداية كل قسم تتثبّت على أقرب سكوت في الصوت (±١٢ ثانية).
الاستخدام: python3 tools/harness/mksync_narration.py --id daily-2026-12-18-v2 \
   --narration /downloads/narration.txt --audio daily-2026-12-18-audio-v1.mp3 \
   --title "العدد الثاني عشر" --section daily [--skip 18] [--placeholder 18]
"""
import argparse,json,re,subprocess,sys,unicodedata,importlib.util
spec=importlib.util.spec_from_file_location('mk','tools/mksync.py'); mk=importlib.util.module_from_spec(spec); spec.loader.exec_module(mk)
HAR=re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
def parse(path):
    t=open(path,encoding='utf-8').read()
    out=[]
    for part in re.split(r'^### ',t,flags=re.M)[1:]:
        head,body=part.split('\n',1)
        n=int(re.search(r'ملف\s+(\d+)',head).group(1))
        words=[w for w in body.split() if re.search(r'[\u0621-\u06FFA-Za-z0-9]',w)]
        out.append({'n':n,'words':words})
    return out
ap=argparse.ArgumentParser()
ap.add_argument('--id',required=True); ap.add_argument('--narration',required=True)
ap.add_argument('--audio',required=True); ap.add_argument('--title',default=''); ap.add_argument('--section',default='')
ap.add_argument('--skip',default=''); ap.add_argument('--placeholder',default='')
a=ap.parse_args()
dur=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',a.audio],capture_output=True,text=True).stdout.strip())
secs=parse(a.narration)
skip={int(x) for x in a.skip.split(',') if x.strip()}
ph=[int(x) for x in a.placeholder.split(',') if x.strip()]
live=[s for s in secs if s['n'] not in skip]
total=sum(len(HAR.sub('',w)) for s in live for w in s['words']) or 1
lead,tail=0.6,0.4; span=max(1.0,dur-lead-tail); t=lead; starts=[]
for s in live:
    starts.append(t)
    for w in s['words']: t+=span*max(1,len(HAR.sub('',w)))/total
pairs=mk.silences(a.audio); mids=sorted(m for m,_ in pairs)
snapped=[0.0]
for i in range(1,len(starts)):
    est=starts[i]
    pool=[m for m in mids if est-12.0<=m<=est+12.0 and m>snapped[-1]+8.0]
    snapped.append(min(pool,key=lambda m:abs(m-est)) if pool else est)
pages=[]
for i,s in enumerate(live):
    p0=snapped[i]; p1=snapped[i+1] if i+1<len(snapped) else dur-0.15
    ws=s['words']; tot=sum(max(1,len(HAR.sub('',w))) for w in ws) or 1
    tt=p0; cur=[]
    for w in ws:
        d=(p1-p0)*max(1,len(HAR.sub('',w)))/tot
        cur.append({'w':w,'t0':round(tt,3),'t1':round(min(tt+d,p1),3)}); tt+=d
    pages.append({'n':len(pages)+1,'blocks':[{'type':'p','words':cur}] if cur else [],'section':s['n']})
for p in ph:
    pages.append({'n':len(pages)+1,'blocks':[],'section':p,'pending':True})
sd={'id':a.id,'title':a.title,'section':a.section,'audio':a.audio,'duration':round(dur,1),'aligned':True,'pages':pages,
    'syncStats':{'words':sum(len(b['words']) for p in pages for b in p['blocks']),'sections':len(live),'pageStarts':snapped,'pending':ph}}
json.dump(sd,open('sync/%s.json'%a.id,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('wrote sync/%s.json sections %d words %d dur %.1f'%(a.id,len(live),sd['syncStats']['words'],dur))
print('starts',[round(x,1) for x in snapped])
print('durations',[round((snapped[i+1] if i+1<len(snapped) else dur)-snapped[i],1) for i in range(len(snapped))])
