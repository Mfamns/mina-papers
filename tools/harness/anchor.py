import json,re,subprocess,unicodedata,difflib,sys
def norm(s):
    s=unicodedata.normalize('NFKC',s)
    s=re.sub(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]','',s)
    for a,b in (('أ','ا'),('إ','ا'),('آ','ا'),('ى','ي'),('ة','ه'),('ؤ','و'),('ئ','ي')): s=s.replace(a,b)
    return ''.join(c for c in s if c.isalnum() or '\u0621'<=c<='\u06FF')
iid=sys.argv[1]; trfile=sys.argv[2]
tr=norm(open(trfile,encoding='utf-8').read())
sd=json.load(open('sync/%s.json'%iid,encoding='utf-8'))
dur=float(sd['duration'])
pages=sd['pages']
starts=[0.0]
pos=0
for p in pages[1:]:
    ws=[w['w'] for b in p['blocks'] for w in b['words']][:4]
    key=norm(''.join(ws))[:24]
    sm=difflib.SequenceMatcher(None,tr,key,autojunk=False)
    m=sm.find_longest_match(0,len(tr),0,len(key))
    q=m.a if m.size>=8 else -1
    est=dur*q/len(tr) if q>=0 else dur*(len(starts))/len(pages)
    starts.append(round(est,1))
    print('page',p['n'],'key',key[:20],'matchsize',m.size,'est',round(est,1))
r=subprocess.run(['ffmpeg','-hide_banner','-i','%s.mp3'%iid,'-af','silencedetect=noise=-32dB:d=0.30','-f','null','-'],capture_output=True,text=True)
st=[float(x) for x in re.findall(r'silence_start: ([\d.]+)',r.stderr)]
en=[float(x) for x in re.findall(r'silence_end: ([\d.]+)',r.stderr)]
du=[float(x) for x in re.findall(r'silence_duration: ([\d.]+)',r.stderr)]
longp=[(a+b)/2 for a,b,d in zip(st,en,du) if d>=0.5]
snapped=[0.0]
for i in range(1,len(starts)):
    pool=[m for m in longp if abs(m-starts[i])<=8 and m>snapped[-1]+5]
    snapped.append(min(pool,key=lambda m:abs(m-starts[i])) if pool else starts[i])
print('snapped:',[round(s,1) for s in snapped])
for i,p in enumerate(pages):
    p0=snapped[i]; p1=snapped[i+1] if i+1<len(snapped) else dur-0.2
    words=[w for b in p['blocks'] for w in b['words']]
    tot=sum(max(1,len(norm(w['w']))) for w in words) or 1
    t=p0
    for b in p['blocks']:
        for w in b['words']:
            d=(p1-p0)*max(1,len(norm(w['w'])))/tot
            w['t0']=round(t,3); w['t1']=round(min(t+d,p1),3); t+=d
sd['syncStats']={'words':sum(len(b['words']) for p in pages for b in p['blocks']),'pageStarts':[round(s,1) for s in snapped]}
json.dump(sd,open('sync/%s.json'%iid,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('done')
