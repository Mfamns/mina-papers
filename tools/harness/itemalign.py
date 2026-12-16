import json,re,unicodedata
def norm(s):
    s=unicodedata.normalize('NFKC',s)
    s=re.sub(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]','',s)
    for a,b in (('أ','ا'),('إ','ا'),('آ','ا'),('ى','ي'),('ة','ه'),('ؤ','و'),('ئ','ي')): s=s.replace(a,b)
    return ''.join(c for c in s if c.isalnum() or '\u0621'<=c<='\u06FF')
tr=open('/tmp/tr.txt',encoding='utf-8').read()
parts=re.split(r'المصدر[:：]?', tr)
print('transcript parts',len(parts))
seglen=[len(norm(p)) for p in parts]
sd=json.load(open('sync/daily-2026-12-15.json',encoding='utf-8'))
dur=float(sd['duration'])
# items in pdf
items=[]; cur=[]
for p in sd['pages']:
    for b in p['blocks']:
        for w in b['words']:
            cur.append((p['n'],w))
            if norm(w['w']).startswith('المصد'):
                items.append(cur); cur=[]
items.append(cur)   # الذيل
print('pdf items',len(items),'sizes',[len(i) for i in items])
assert len(items)==len(parts), 'mismatch'
tot=sum(seglen)
t=0.0
newpages={}
for it,ln in zip(items,seglen):
    letters=[max(1,len(norm(w['w']))) for _,w in it]
    L=sum(letters) or 1
    span=dur*ln/tot
    tt=t
    for (pg,w),l in zip(it,letters):
        d=span*l/L
        w['t0']=round(tt,3); w['t1']=round(tt+d,3); tt+=d
        newpages.setdefault(pg,[]).append(w)
    t+=span
starts=[]
for p in sd['pages']:
    ws=[w for b in p['blocks'] for w in b['words']]
    starts.append(ws[0]['t0'])
print('page starts:',[round(s,1) for s in starts])
sd['syncStats']={'words':sum(len(b['words']) for p in sd['pages'] for b in p['blocks']),'pageStarts':[round(s,1) for s in starts],'items':len(items)}
json.dump(sd,open('sync/daily-2026-12-15.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
