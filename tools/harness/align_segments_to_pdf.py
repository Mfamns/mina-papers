#!/usr/bin/env python3
"""يحوّل مزامنة segments لصيغة التطبيق، ويقسّمها على صفحات الـPDF بمحاذاة الكلمات.
الاستخدام: python3 tools/harness/align_segments_to_pdf.py --sync IN.json --pdf X.pdf --out OUT.json \
  [--id ...] [--title ...] [--section ...] [--audio ...]"""
import argparse,json,re,subprocess,unicodedata
HAR=re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640\u200e\u200f\u202a-\u202e\u2066-\u2069]')
def norm(w):
    w=unicodedata.normalize('NFKC',w); w=HAR.sub('',w)
    for a,b in (('أ','ا'),('إ','ا'),('آ','ا'),('ى','ي'),('ة','ه'),('ؤ','و'),('ئ','ي')):
        w=w.replace(a,b)
    return re.sub(r'[^\u0621-\u064A0-9A-Za-z]','',w)
ap=argparse.ArgumentParser()
ap.add_argument('--sync',required=True); ap.add_argument('--pdf',required=True); ap.add_argument('--out',required=True)
ap.add_argument('--id',default=''); ap.add_argument('--title',default=''); ap.add_argument('--section',default=''); ap.add_argument('--audio',default='')
a=ap.parse_args()
s=json.load(open(a.sync,encoding='utf-8'))
n=int([l for l in subprocess.run(['pdfinfo',a.pdf],capture_output=True,text=True).stdout.splitlines() if l.startswith('Pages')][0].split()[1])
pdfpages=[]
for i in range(1,n+1):
    t=subprocess.run(['pdftotext','-f',str(i),'-l',str(i),'-layout',a.pdf,'-'],capture_output=True,text=True).stdout
    pdfpages.append([norm(x) for x in t.split() if norm(x)])
# تدفّق كلمات التسجيل
words=[]
for seg in s['segments']:
    for w in seg['words']:
        words.append({'w':w['w'],'t0':float(w['s']),'t1':float(w['e'])})
# محاذاة جشعة على صفحات الـPDF
pi=0; wi=0; assign=[]
for k,w in enumerate(words):
    tgt=norm(w['w'])
    best=None
    for look in range(0,45):
        j=wi+look
        if j>=len(pdfpages[pi]): break
        if pdfpages[pi][j]==tgt and tgt: best=j; break
    if best is None and pi+1<len(pdfpages):
        for look in range(0,12):
            if look<len(pdfpages[pi+1]) and pdfpages[pi+1][look]==tgt and tgt:
                pi+=1; wi=look; best=look; break
    if best is not None: wi=best+1
    assign.append(pi)
# تنعيم: أي قفزة لصفحة واحدة وسط صفحة تتلغى
for k in range(1,len(assign)-1):
    if assign[k]!=assign[k-1] and assign[k]!=assign[k+1]: assign[k]=assign[k-1]
groups=[]
for k,pg in enumerate(assign):
    if not groups or groups[-1][0]!=pg: groups.append([pg,[k]])
    else: groups[-1][1].append(k)
pages=[]
for pgidx,idxs in groups:
    ws=[{'w':words[k]['w'],'t0':round(words[k]['t0'],3),'t1':round(words[k]['t1'],3)} for k in idxs]
    pages.append({'n':len(pages)+1,'pdfPage':pgidx+1,'blocks':[{'type':'p','words':ws}] if ws else []})
out={'id':a.id or s.get('issue',''),'title':a.title,'section':a.section,'audio':a.audio or s.get('audio',''),
     'duration':round(float(s['duration']),1),'aligned':True,'pages':pages,
     'syncStats':{'words':len(words),'segments':len(s['segments']),'pdfPages':n,'groups':len(pages)}}
json.dump(out,open(a.out,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('wrote %s — groups %d, words %d'%(a.out,len(pages),len(words)))
for p in pages:
    ws=p['blocks'][0]['words']
    print('  page %d <- pdf p%d: %d كلمة | %s ... %s | %.1f→%.1f'%(p['n'],p['pdfPage'],len(ws),ws[0]['w'],ws[-1]['w'],ws[0]['t0'],ws[-1]['t1']))
