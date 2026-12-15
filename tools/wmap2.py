#!/usr/bin/env python3
"""wmap بمطابقة متسامحة: كلمات المزامنة النظيفة → مواضعها في طبقة حروف الـPDF.
زي pdfwordmap لكن بيسامح فروق رسم الحروف (تشكيل/أشكال) بمطابقة جزئية.
الاستخدام: python3 tools/wmap2.py --glyphs g.json --sync sync/x.json
"""
import argparse, difflib, json, re, unicodedata

HAR = re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
OK = re.compile(r'[0-9A-Za-z\u0621-\u06FF]')

def norm(s):
    s = unicodedata.normalize('NFKC', s)
    s = HAR.sub('', s)
    for a, b in (('أ','ا'),('إ','ا'),('آ','ا'),('ى','ي'),('ة','ه'),('ؤ','و'),('ئ','ي'),('ﻻ','لا')):
        s = s.replace(a, b)
    return s

def letters(s):
    return ''.join(c for c in norm(s) if OK.match(c))

def page_stream(p, tol=8.0):
    seen, items = set(), []
    for it in p['items']:
        k = (round(it['x'],1), round(it['y'],1), it['s'])
        if k in seen: continue
        seen.add(k); items.append(it)
    lines = []
    for it in sorted(items, key=lambda i: -i['y']):
        if lines and abs(lines[-1][0]-it['y']) < tol: lines[-1][1].append(it)
        else: lines.append([it['y'], [it]])
    out = []
    for y, its in lines:
        its = sorted(its, key=lambda i: i['x'], reverse=True)
        for it in its:
            for ch in norm(it['s'])[::-1]:
                if OK.match(ch):
                    out.append((ch, it['x'], it['y'], it['a'], it['w']))
    return out

def rect(chars, page_of, q, n):
    x0=y0=1e9; x1=y1=-1e9; pg=page_of[q]
    for j in range(q, min(q+n, len(chars))):
        ch,x,y,size,cw = chars[j]
        x0=min(x0,x); x1=max(x1,x+cw); y0=min(y0,y-size*0.82); y1=max(y1,y-size*0.82+size*1.12)
    return [pg, round(x0,1), round(y0,1), round(x1-x0,1), round(y1-y0,1)]

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--glyphs',required=True); ap.add_argument('--sync',required=True)
    a=ap.parse_args()
    g=json.load(open(a.glyphs,encoding='utf-8')); sd=json.load(open(a.sync,encoding='utf-8'))
    stream=[]; chars=[]; page_of=[]
    for p in g:
        for c in page_stream(p):
            stream.append(c[0]); chars.append(c); page_of.append(p['n'])
    S=''.join(stream)
    words=[letters(w['w']) for pg in sd['pages'] for b in pg['blocks'] for w in b['words']]
    res=[None]*len(words); p=0; hit=0
    for k,w in enumerate(words):
        if not w: continue
        q=S.find(w,p,p+800)
        if q<0 and len(w)>=6:
            q=S.find(w[:6],p,p+800)
        if q<0:
            win=S[p:p+len(w)*3+80]
            m=difflib.SequenceMatcher(None,win,w,autojunk=False).find_longest_match(0,len(win),0,len(w))
            if m.size >= max(3, int(0.6*len(w))):
                q=p+m.a
        if q>=0:
            res[k]=q; p=q+len(w); hit+=1
    wmap=[rect(chars,page_of,q,len(words[i])) if q is not None else None for i,q in enumerate(res)]
    reg=sum(1 for i in range(1,len(wmap)) if wmap[i] and wmap[i-1] and wmap[i][0]<wmap[i-1][0])
    sd['wmap']=wmap
    sd['wmapStats']={'words':len(words),'hit':hit,'pct':round(100.0*hit/max(1,len(words)),1),'pageRegressions':reg}
    json.dump(sd,open(a.sync,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('coverage: %d/%d (%.1f%%), pageRegressions %d' % (hit,len(words),100.0*hit/len(words),reg))

if __name__=='__main__': main()
