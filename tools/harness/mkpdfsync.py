import json, re, subprocess, sys, unicodedata, importlib.util
spec=importlib.util.spec_from_file_location('mk','tools/mksync.py'); mk=importlib.util.module_from_spec(spec); spec.loader.exec_module(mk)
HAR=re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
BIDI=re.compile(r'[\u200e\u200f\u202a-\u202e\u2066-\u2069\u061c]')
def disp(s):
    s=unicodedata.normalize('NFKC',s); s=BIDI.sub('',s); s=HAR.sub('',s).replace('\u0640','')
    return s
def page_words(p, tol=8.0):
    items=[it for it in p['items'] if it['s']]
    lines=[]
    for it in sorted(items,key=lambda i:-i['y']):
        if lines and abs(lines[-1][0]-it['y'])<tol: lines[-1][1].append(it)
        else: lines.append([it['y'],[it]])
    out=[]
    for y,its in lines:
        its=sorted(its,key=lambda i:i['x'])          # بصري: شمال → يمين
        cur=[]
        for it in its:
            ch=disp(it['s'])
            if ch.strip()=='' or ch=='\x00':
                if cur: out.append(''.join(cur)[::-1]); cur=[]
                continue
            cur.append(ch)
        if cur: out.append(''.join(cur)[::-1])
    # الكلمات في السطر اتجمعت من الشمال لليمين، فترتيب القراءة هو العكس
    # (نجمعها سطر بسطر بترتيب معكوس)
    res=[]; i=0
    return [w for w in out if re.search(r'[\u0621-\u06FFA-Za-z0-9]',w)]

def build_pages(glyphs):
    pages=[]
    for p in glyphs:
        ws=page_words(p)
        pages.append({'n':p['n'],'paras':[ws] if ws else []})
    return pages

def main():
    iid,pdf,audio,glyphs_path=sys.argv[1:5]
    title=sys.argv[5] if len(sys.argv)>5 else ''
    section=sys.argv[6] if len(sys.argv)>6 else ''
    dur=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',audio],capture_output=True,text=True).stdout.strip())
    glyphs=json.load(open(glyphs_path,encoding='utf-8'))
    pages=build_pages(glyphs)
    total=sum(len(mk.letters(w)) for pg in pages for para in pg['paras'] for w in para) or 1
    lead,tail=1.0,0.6
    span=max(1.0,dur-lead-tail)
    t=lead; starts=[]
    for pg in pages:
        pg['words']=[]
        if pg['paras'] and pg['paras'][0]:
            starts.append(t)
        else:
            starts.append(t)
        for para in pg['paras']:
            for w in para:
                d=span*max(1,len(mk.letters(w)))/total
                pg['words'].append({'w':w,'t0':round(t,3),'t1':round(t+d,3)}); t+=d
    pairs=mk.silences(audio); mids=[m for m,_ in pairs]; longp=[m for m,d in pairs if d>=0.8]
    snapped=[0.0]
    for i in range(1,len(starts)):
        est=starts[i]
        pool=[m for m in (longp or mids) if est-45.0<=m<=est+45.0 and m>snapped[-1]+5.0]
        snapped.append(min(pool,key=lambda m:abs(m-est)) if pool else est)
    out_pages=[]
    for i,pg in enumerate(pages):
        p0=snapped[i]; p1=snapped[i+1] if i+1<len(snapped) else dur-0.2
        ws=pg['words']; tot=sum(max(1,len(mk.letters(w['w']))) for w in ws) or 1
        tt=p0; blocks=[]; cur=[]
        for w in ws:
            d=(p1-p0)*max(1,len(mk.letters(w['w'])))/tot
            cur.append({'w':w['w'],'t0':round(tt,3),'t1':round(min(tt+d,p1),3)}); tt+=d
        if cur: blocks.append({'type':'p','words':cur})
        out_pages.append({'n':pg['n'],'blocks':blocks})
    sd={'id':iid,'title':title,'section':section,'audio':audio,'duration':round(dur,1),'aligned':True,'pages':out_pages,
        'syncStats':{'words':sum(len(b['words']) for p in out_pages for b in p['blocks']),'pageStarts':snapped,'silences':len(mids),'snapped':sum(1 for i in range(1,len(snapped)) if snapped[i]!=starts[i])}}
    json.dump(sd,open('sync/%s.json'%iid,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('wrote sync/%s.json pages %d words %d dur %.1f'%(iid,len(out_pages),sd['syncStats']['words'],dur))
    print('p1:', ' '.join(w['w'] for b in out_pages[0]['blocks'][:1] for w in b['words'])[:110])
main()
