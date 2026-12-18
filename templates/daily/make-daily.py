#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import json, subprocess, sys, pymupdf
J=sys.argv[1]; OUT=sys.argv[2]
d=json.load(open(J,encoding='utf-8'))
def build(tag):
    subprocess.run(['python3','/downloads/build-daily.py',J,'/tmp/%s.html'%tag],check=True,capture_output=True)
    subprocess.run(['google-chrome','--headless=new','--no-pdf-header-footer','--print-to-pdf=/tmp/%s.pdf'%tag,'file:///tmp/%s.html'%tag],check=True,capture_output=True)
    return '/tmp/%s.pdf'%tag
def linkmap(pdf):
    doc=pymupdf.open(pdf); m={}
    for i,p in enumerate(doc,1):
        for l in p.get_links():
            u=l.get('uri')
            if u:
                m.setdefault(u,i)
                try:
                    import urllib.parse as _up
                    m.setdefault(_up.unquote(u),i)
                except Exception: pass
    return m,doc.page_count
for it in range(2):
    pdf=build('t%d'%it); m,n=linkmap(pdf)
    L=d['lead']; _h=L['head']; toc=[['١','أهم خبر: '+(_h[:26]+'…' if len(_h)>26 else _h)]]
    for s in d['sections']:
        toc.append([str(m.get(s['items'][0]['url'],1)),s['name'].replace('■ ','')])
    if d.get('posts'): toc.append([str(m.get(d['posts'][0]['url'],1)),'أخبار الصفحات'])
    if d.get('sources'): toc.append([str(m.get(d['sources'][-1]['url']+'#s',n)),'صفحة المصادر'])
    d['toc']=toc
    json.dump(d,open(J,'w',encoding='utf-8'),ensure_ascii=False,indent=1)
    print('iter',it,'pages',n,toc)
pdf=build('final')
doc=pymupdf.open(pdf); H=doc[0].rect.height
for i,p in enumerate(doc,1):
    bl=[b for b in p.get_text('blocks') if b[3]<H-113]
    print(i,'fill %.1f'%(100*(max(b[3] for b in bl)-33)/(H-33-34)) if bl else 'empty')
doc.save(OUT,garbage=3,deflate=True)
print('saved',OUT,doc.page_count)
