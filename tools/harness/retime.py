import json,re,subprocess,unicodedata,sys
HAR=re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
OK=re.compile(r'[0-9A-Za-z\u0621-\u06FF]')
def norm(s):
    s=unicodedata.normalize('NFKC',s); s=HAR.sub('',s).replace('\u0640','')
    for a,b in (('أ','ا'),('إ','ا'),('آ','ا'),('ى','ي'),('ة','ه'),('ؤ','و'),('ئ','ي'),('ﻻ','لا')): s=s.replace(a,b)
    return ''.join(c for c in s if OK.match(c))
tr=norm(open('/tmp/tr.txt',encoding='utf-8').read())
sd=json.load(open('sync/daily-2026-12-15.json',encoding='utf-8'))
dur=float(sd['duration'])
pages=sd['pages']
# أول ٤ كلمات لكل صفحة كبصمة
anchors=[]
pos=0
for p in pages:
    ws=[w['w'] for b in p['blocks'] for w in b['words']]
    key=norm(''.join(ws[:4]))
    q=tr.find(key[:40], pos) if key else -1
    if q<0 and key:
        q=tr.find(key[:22], pos)
    if q<0 and key:
        q=tr.find(key[:12], pos)
    anchors.append(q)
    if q>=0: pos=q+1
print('anchor positions:',anchors)
# سكتات طويلة
r=subprocess.run(['ffmpeg','-hide_banner','-i','daily-2026-12-15.mp3','-af','silencedetect=noise=-32dB:d=0.30','-f','null','-'],capture_output=True,text=True)
st=[float(x) for x in re.findall(r'silence_start: ([\d.]+)',r.stderr)]
en=[float(x) for x in re.findall(r'silence_end: ([\d.]+)',r.stderr)]
du=[float(x) for x in re.findall(r'silence_duration: ([\d.]+)',r.stderr)]
pairs=[((a+b)/2,c) for a,b,c in zip(st,en,du)]
longp=[m for m,d in pairs if d>=0.6]
total=len(tr)
starts=[0.0]
for i in range(1,len(pages)):
    q=anchors[i]
    est=dur*q/total if q>=0 else dur*i/len(pages)
    pool=[m for m in longp if abs(m-est)<=12 and m>starts[-1]+5]
    starts.append(min(pool,key=lambda m:abs(m-est)) if pool else est)
print('page starts:',[round(s,1) for s in starts])
# إعادة توزيع التوقيت داخل كل صفحة
out=[]
for i,p in enumerate(pages):
    p0=starts[i]; p1=starts[i+1] if i+1<len(starts) else dur-0.2
    ws=[w for b in p['blocks'] for w in b['words']]
    tot=sum(max(1,len(norm(w['w']))) for w in ws) or 1
    t=p0
    for b in p['blocks']:
        for w in b['words']:
            d=(p1-p0)*max(1,len(norm(w['w'])))/tot
            w['t0']=round(t,3); w['t1']=round(min(t+d,p1),3); t+=d
    out.append({'n':p['n'],'blocks':p['blocks']})
sd['pages']=out
sd['syncStats']=sd.get('syncStats',{}); sd['syncStats']['pageStarts']=[round(s,1) for s in starts]
json.dump(sd,open('sync/daily-2026-12-15.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('retimed; last page start',round(starts[-1],1),'dur',dur)
