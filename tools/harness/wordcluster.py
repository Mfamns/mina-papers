import json,re,sys,unicodedata
HAR=re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
BIDI=re.compile(r'[\u200e\u200f\u202a-\u202e\u2066-\u2069\u061c]')
def clean(s):
    s=unicodedata.normalize('NFKC',s); s=BIDI.sub('',s); s=HAR.sub('',s).replace('\u0640','')
    return s
def words_of_page(p, tol=6.0, gap=1.6):
    items=[it for it in p['items'] if it['s'] and it['s'].strip() and it['s']!='\x00']
    lines=[]
    for it in sorted(items,key=lambda i:-i['y']):
        if lines and abs(lines[-1][0]-it['y'])<tol: lines[-1][1].append(it)
        else: lines.append([it['y'],[it]])
    out=[]
    for y,its in lines:
        its=sorted(its,key=lambda i:i['x'])
        clusters=[]; cur=[]
        for it in its:
            if cur:
                prev=cur[-1]
                g=it['x']-(prev['x']+prev['w'])
                if g>gap: clusters.append(cur); cur=[]
            cur.append(it)
        if cur: clusters.append(cur)
        for cl in clusters:
            s=''.join(clean(i['s']) for i in cl)
            s=s.strip()
            if s and re.search(r'[\u0621-\u06FFA-Za-z0-9]',s): out.append(s[::-1])
    return out
if __name__=='__main__':
    g=json.load(open(sys.argv[1],encoding='utf-8'))
    pg=int(sys.argv[2]) if len(sys.argv)>2 else 1
    ws=words_of_page(g[pg-1])
    print(len(ws)); print(' '.join(ws[:40]))
