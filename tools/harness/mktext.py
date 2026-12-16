import json,re,subprocess,unicodedata,sys
iid=sys.argv[1]; pdf=sys.argv[2]; starts=[float(x) for x in sys.argv[3].split(',')]
HAR=re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
def clean(s):
    s=unicodedata.normalize('NFKC',s); s=HAR.sub('',s).replace('\u0640','')
    return s.strip()
sd=json.load(open('sync/%s.json'%iid,encoding='utf-8'))
dur=float(sd['duration']); npages=len(sd['pages'])
pages=[]
for n in range(1,npages+1):
    txt=subprocess.run(['pdftotext','-f',str(n),'-l',str(n),'-layout',pdf,'-'],capture_output=True,text=True).stdout
    blocks=[]
    for para in re.split(r'\n\s*\n', txt):
        lines=[clean(l) for l in para.split('\n')]
        lines=[l for l in lines if l and re.search(r'[\u0621-\u06FFA-Za-z0-9]',l)]
        if not lines: continue
        ws=' '.join(lines).split()
        ws=[w for w in ws if not re.fullmatch(r'https?://\S*|www\.\S*|\S+\.(com|net|org)\S*', w)]
        if ws: blocks.append({'type':'p','words':[{'w':w} for w in ws]})
    pages.append({'n':n,'blocks':blocks})
for i,p in enumerate(pages):
    p0=starts[i]; p1=starts[i+1] if i+1<len(starts) else dur-0.2
    words=[w for b in p['blocks'] for w in b['words']]
    tot=sum(max(1,len(w['w'])) for w in words) or 1
    t=p0
    for b in p['blocks']:
        for w in b['words']:
            d=(p1-p0)*max(1,len(w['w']))/tot
            w['t0']=round(t,3); w['t1']=round(min(t+d,p1),3); t+=d
sd['pages']=pages
sd['syncStats']={'words':sum(len(b['words']) for p in pages for b in p['blocks']),'pageStarts':starts}
json.dump(sd,open('sync/%s.json'%iid,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('words',sd['syncStats']['words'])
for p in pages[:1]:
    for b in p['blocks'][:3]: print('  block:',' '.join(w['w'] for w in b['words'])[:100])
