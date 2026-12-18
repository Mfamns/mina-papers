#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""narration-gate.py <issue.json> <narration.txt> — PASS/FAIL"""
import json, re, sys
HARAKAT=re.compile(r'[\u064B-\u0652\u0670\u0640\u0653-\u0655]')
DIGITS=re.compile(r'[0-9٠-٩]')
URL=re.compile(r'https?://|www\.')
LATIN=re.compile(r'[A-Za-z]')
NUMWORDS=set('صفر واحد واحدة اثنان اثنين اثنا اثنتا أحد إحدى اثني اثنتي ثلاثة ثلاث أربعة أربع خمسة خمس ستة ست سبعة سبع ثمانية ثماني تسعة تسع عشرة عشر أحد عشرون ثلاثون أربعون خمسون ستون سبعون ثمانون تسعون مئة مائة مئتان مئتين ثلاثمئة ثلاثمائة أربعمئة أربعمائة خمسمئة خمسمائة ستمئة ستمائة سبعمئة سبعمائة ثمانمئة ثمانمائة تسعمئة تسعمائة ألف ألفان ألفين آلاف و'.split())
def norm(t):
    t=str(t).replace('■',' ')
    t=HARAKAT.sub('',t); t=DIGITS.sub(' ',t)
    t=re.sub(r'[«»"“”\(\)\[\]\.,،؛:!\?؟\-–—٪%٬/■]',' ',t)
    def isnum(w): return w in NUMWORDS or (w.startswith('و') and w[1:] in NUMWORDS)
    return ' '.join(w for w in t.split() if not isnum(w)).strip()
def head_tail(t,n=5):
    w=norm(t).split()
    return [' '.join(w)] if len(w)<=n*2 else [' '.join(w[:n]),' '.join(w[-n:])]
d=json.load(open(sys.argv[1],encoding='utf-8'))
nar=open(sys.argv[2],encoding='utf-8').read(); nn=norm(nar); fails=[]
if DIGITS.search(nar): fails.append('أرقام رقمية في السكريبت')
if URL.search(nar): fails.append('روابط في السكريبت')
if LATIN.search(nar): fails.append('حروف لاتينية في السكريبت')
if HARAKAT.search(nar): fails.append('تشكيل في السكريبت')
def head4(t):
    return ' '.join(norm(t).split()[:4])
items=[]
L=d.get('lead')
if L: items.append(L)
for s in d.get('sections',[]):
    if norm(s['name']) not in nn: fails.append('قسم ناقص: '+s['name'][:40])
    items.extend(s.get('items') or [])
for it in items:
    for p in it.get('paras',[]):
        for frag in head_tail(p):
            if frag and frag not in nn: fails.append('فقرة ناقصة: '+frag[:50]); break
    if it.get('head') and head4(it['head']) not in nn: fails.append('عنوان ناقص: '+it['head'][:50])
for s in (d.get('sections') or []):
    if 'jobs' in s:
        for j in s['jobs']:
            _role=j.get('role_ar') or j['role']
            for frag in head_tail(_role):
                if frag and frag not in nn: fails.append('وظيفة ناقصة: '+_role[:40]); break
            if norm(j.get('company_ar',j['company'])) not in nn: fails.append('شركة ناقصة: '+j.get('company_ar',j['company'])[:40])
            if norm(j['salary']) not in nn: fails.append('راتب ناقص: '+j['salary'][:30])
for n,v in (d.get('dioceses') or []):
    if str(v).strip()!='—' and norm(n) not in nn: fails.append('إيبارشية ناقصة: '+n)
for r in d.get('posts',[]):
    if head4(r['title']) not in nn: fails.append('بوست ناقص: '+r['title'][:50])
for r in d.get('sources',[]):
    if head4(r['title']) not in nn: fails.append('مصدر ناقص: '+r['title'][:40])
if fails:
    print('FAIL'); [print(' -',f) for f in fails[:20]]; sys.exit(1)
print('PASS — كل الفقرات والعناوين والأقسام والبوستات والمصادر موجودة، بلا أرقام أو روابط أو تشكيل')
