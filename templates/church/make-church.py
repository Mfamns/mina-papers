#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import json, subprocess, sys, pymupdf
J=sys.argv[1]; OUT=sys.argv[2]
d=json.load(open(J,encoding='utf-8'))
def build(tag):
    subprocess.run(['python3','/downloads/build-church.py',J,'/tmp/%s.html'%tag],check=True,capture_output=True)
    subprocess.run(['google-chrome','--headless=new','--no-pdf-header-footer','--print-to-pdf=/tmp/%s.pdf'%tag,'file:///tmp/%s.html'%tag],check=True,capture_output=True)
    return '/tmp/%s.pdf'%tag
def linkmap(pdf):
    doc=pymupdf.open(pdf); m={}
    for i,p in enumerate(doc,1):
        for l in p.get_links():
            u=l.get('uri')
            if u: m.setdefault(u,i)
    return m,doc.page_count
for it in range(2):
    pdf=build('c%d'%it); m,n=linkmap(pdf)
    _h=d['lead']['head']; toc=[['١','أهم خبر: '+(_h[:34]+'…' if len(_h)>34 else _h)]]
    for i,s in enumerate(d['sections'],1):
        pg=m.get('https://minapapers.surge.sh/x#sec%d'%i,1)
        last=m.get(s['items'][-1]['url'],pg)
        end=max(last,pg)
        toc.append([str(pg) if end<=pg else '%d–%d'%(pg,end), s['name']])
    dio=m.get('https://minapapers.surge.sh/x#dio',n); src=m.get('https://minapapers.surge.sh/x#src',n)
    toc.append([str(dio) if src-1<=dio else '%d–%d'%(dio,src-1),'جدول الإيبارشيات'])
    toc.append([str(src) if src==n else '%d–%d'%(src,n),'صفحة المصادر'])
    d['toc']=toc
    json.dump(d,open(J,'w',encoding='utf-8'),ensure_ascii=False,indent=1)
    print('iter',it,'pages',n,toc)
pdf=build('cfinal')
doc=pymupdf.open(pdf); H=doc[0].rect.height
for i,p in enumerate(doc,1):
    bl=[b for b in p.get_text('blocks') if b[3]<H-70]
    print(i,'fill %.1f'%(100*(max(b[3] for b in bl)-33)/(H-67)) if bl else 'empty')
doc.save(OUT,garbage=3,deflate=True)
print('saved',OUT,doc.page_count)
