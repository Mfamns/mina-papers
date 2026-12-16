import json,sys,bisect
sys.path.insert(0,'tools')
from pdfwordmap import build, letters
glyphs=json.load(open('/tmp/g_all.json'))
sd=json.load(open('sync/spiritual-2026-12-15-v2.json'))
stream,chars,page_of=build(glyphs)
words=[letters(w['w']) for pg in sd['pages'] for b in pg['blocks'] for w in b['words']]
N=len(words)
# anchors
cand=[]
for k,w in enumerate(words):
    if len(w)<5: continue
    if stream.count(w)==1: cand.append((k,stream.find(w)))
# longest increasing subsequence on pos
import bisect
seq=[p for k,p in cand]; idx=[]
tails=[];prev=[-1]*len(cand)
for i,p in enumerate(seq):
    j=bisect.bisect_left(tails,p)
    if j==len(tails): tails.append(p); idx.append(i)
    else: tails[j]=p; idx[j]=i
    prev[i]= idx[j-1] if j>0 else -1
# rebuild
chain=[]
i=idx[-1]
while i>=0: chain.append(cand[i]); i=prev[i]
chain.reverse()
print('anchors kept',len(chain))
# local fill
res=[None]*N
pos=0
def fill(k0,k1,p0,p1):
    p=p0
    for k in range(k0,k1):
        w=words[k]
        if not w: continue
        q=stream.find(w,p,min(len(stream),p+120))
        if q<0: continue
        res[k]=q; p=q+len(w)
    return p
prevk,prevp=-1,0
for k,p in chain:
    fill(prevk+1,k,prevp,p)
    res[k]=p
    prevk,prevp=k,p+len(words[k])
fill(prevk+1,N,prevp,len(stream))
hit=sum(1 for v in res if v is not None)
print('hit %d/%d = %.1f%%'%(hit,N,100*hit/N))
# rects + page map
out=[]
for k,v in enumerate(res):
    if v is None: out.append(None); continue
    w=words[k]
    x0=y0=1e9;x1=y1=-1e9;pg=page_of[v]
    for j in range(v,v+len(w)):
        ch,x,y,size,cw=chars[j]
        x0=min(x0,x);x1=max(x1,x+cw);y0=min(y0,y-size*0.82);y1=max(y1,y-size*0.82+size*1.12)
    out.append([pg,round(x0,1),round(y0,1),round(x1-x0,1),round(y1-y0,1)])
reg=sum(1 for i in range(1,N) if out[i] and out[i-1] and out[i][0]<out[i-1][0])
print('page regressions',reg)
pgmap={}
refs=[(pi+1) for pi,pg in enumerate(sd['pages']) for b in pg['blocks'] for w in b['words']]
for i,v in enumerate(out):
    if v: pgmap.setdefault(refs[i],set()).add(v[0])
print({k:sorted(v) for k,v in list(pgmap.items())[:10]})
json.dump(out,open('/tmp/wmap.json','w'))
