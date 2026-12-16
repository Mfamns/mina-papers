import json,re,subprocess
URL=re.compile(r'(https?://|www\.|\.com|\.net|\.org|%[0-9A-Fa-f]{2})',re.I)
sd=json.load(open('sync/daily-2026-12-15.json',encoding='utf-8'))
dur=float(sd['duration'])
pages=[]
for p in sd['pages']:
    blocks=[]
    for b in p['blocks']:
        ws=[w for w in b['words'] if not URL.search(w['w']) and not re.fullmatch(r'[0-9A-Za-z]+', w['w'])]
        if ws: blocks.append({'type':'p','words':ws})
    pages.append({'n':p['n'],'blocks':blocks})
# أوزان: الصفحات ١..٩ بالنص، والصفحة الأخيرة ذيل قصير لو أغلبها مصادر
def wlen(p): return sum(max(1,len(w['w'])) for b in p['blocks'] for w in b['words'])
print('weights per page:',[wlen(p) for p in pages])
# سكتات
r=subprocess.run(['ffmpeg','-hide_banner','-i','daily-2026-12-15.mp3','-af','silencedetect=noise=-32dB:d=0.30','-f','null','-'],capture_output=True,text=True)
st=[float(x) for x in re.findall(r'silence_start: ([\d.]+)',r.stderr)]
en=[float(x) for x in re.findall(r'silence_end: ([\d.]+)',r.stderr)]
du=[float(x) for x in re.findall(r'silence_duration: ([\d.]+)',r.stderr)]
longp=[(a+b)/2 for a,b,d in zip(st,en,du) if d>=0.5]
# الصفحة الأخيرة: لو نصها أقل من ١٥٪ من المتوسط → ذيل
ws=[wlen(p) for p in pages]
avg=sum(ws)/len(ws)
tail=0.0
if ws[-1] < 0.5*avg: tail=min(40.0, dur*0.06)
body=dur-0.5-tail
tot=sum(ws[:-1]) if tail else sum(ws)
acc=0.0; starts=[0.0]
for i in range(1,len(pages)):
    if tail and i==len(pages)-1: starts.append(dur-tail); break
    acc+=ws[i-1]; est=body*acc/tot
    pool=[m for m in longp if abs(m-est)<=10 and m>starts[-1]+5]
    starts.append(min(pool,key=lambda m:abs(m-est)) if pool else est)
print('page starts:',[round(s,1) for s in starts])
for i,p in enumerate(pages):
    p0=starts[i]; p1=starts[i+1] if i+1<len(starts) else dur-0.2
    words=[w for b in p['blocks'] for w in b['words']]
    t_tot=sum(max(1,len(w['w'])) for w in words) or 1
    t=p0
    for b in p['blocks']:
        for w in b['words']:
            d=(p1-p0)*max(1,len(w['w']))/t_tot
            w['t0']=round(t,3); w['t1']=round(min(t+d,p1),3); t+=d
sd['pages']=pages
sd['syncStats']={'words':sum(len(b['words']) for p in pages for b in p['blocks']),'pageStarts':[round(s,1) for s in starts]}
json.dump(sd,open('sync/daily-2026-12-15.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('words now',sd['syncStats']['words'])
