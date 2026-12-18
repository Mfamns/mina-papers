import json,re,subprocess,sys,unicodedata,importlib.util
spec=importlib.util.spec_from_file_location('mk','tools/mksync.py'); mk=importlib.util.module_from_spec(spec); spec.loader.exec_module(mk)
BIDI=re.compile(r'[\u200e\u200f\u202a-\u202e\u2066-\u2069\u061c]')
HAR=re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
FIX=[('لأل','للأ'),('اًل','الاً'),('األ','الأ'),('اإل','الإ'),('اآل','الآ'),('اال','الا')]
KEEP=re.compile(r'[\u0621-\u06FFA-Za-z0-9]')
def clean(t):
    t=unicodedata.normalize('NFKC',t); t=BIDI.sub('',t); t=HAR.sub('',t).replace('\u0640','')
    for a,b in FIX: t=t.replace(a,b)
    return t.strip()
def pages_of(pdf):
    n=int([l for l in subprocess.run(['pdfinfo',pdf],capture_output=True,text=True).stdout.splitlines() if l.startswith('Pages')][0].split()[1])
    out=[]
    for i in range(1,n+1):
        t=subprocess.run(['pdftotext','-f',str(i),'-l',str(i),'-layout',pdf,'-'],capture_output=True,text=True).stdout
        ws=[w for w in (clean(x) for x in t.split()) if w and KEEP.search(w)]
        out.append({'n':i,'words':ws})
    return out
iid,pdf,audio=sys.argv[1:4]
title=sys.argv[4] if len(sys.argv)>4 else ''
section=sys.argv[5] if len(sys.argv)>5 else ''
dur=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',audio],capture_output=True,text=True).stdout.strip())
pages=pages_of(pdf)
total=sum(len(mk.letters(w)) for p in pages for w in p['words']) or 1
lead,tail=1.0,0.6; span=max(1.0,dur-lead-tail); t=lead; starts=[]
for p in pages:
    starts.append(t)
    for w in p['words']:
        t+=span*max(1,len(mk.letters(w)))/total
pairs=mk.silences(audio); mids=[m for m,_ in pairs]; longp=[m for m,d in pairs if d>=0.8]
snapped=[0.0]
for i in range(1,len(starts)):
    est=starts[i]
    pool=[m for m in (longp or mids) if est-45.0<=m<=est+45.0 and m>snapped[-1]+5.0]
    snapped.append(min(pool,key=lambda m:abs(m-est)) if pool else est)
out=[]
for i,p in enumerate(pages):
    p0=snapped[i]; p1=snapped[i+1] if i+1<len(snapped) else dur-0.2
    ws=p['words']; tot=sum(max(1,len(mk.letters(w))) for w in ws) or 1
    tt=p0; cur=[]
    for w in ws:
        d=(p1-p0)*max(1,len(mk.letters(w)))/tot
        cur.append({'w':w,'t0':round(tt,3),'t1':round(min(tt+d,p1),3)}); tt+=d
    out.append({'n':p['n'],'blocks':[{'type':'p','words':cur}] if cur else []})
sd={'id':iid,'title':title,'section':section,'audio':audio,'duration':round(dur,1),'aligned':True,'pages':out,
    'syncStats':{'words':sum(len(b['words']) for p in out for b in p['blocks']),'pageStarts':snapped,'silences':len(mids),'snapped':sum(1 for i in range(1,len(snapped)) if snapped[i]!=starts[i])}}
json.dump(sd,open('sync/%s.json'%iid,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('wrote sync/%s.json pages %d words %d dur %.1f starts %s'%(iid,len(out),sd['syncStats']['words'],dur,[round(x,1) for x in snapped]))
print('p1:',' '.join(w['w'] for w in out[0]['blocks'][0]['words'][:14]))
