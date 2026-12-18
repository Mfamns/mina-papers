#!/usr/bin/env python3
"""فحص طبقة نص الـPDF قبل النشر — يتأكد إن النص المستخرَج بيقرأ بترتيب صح (وضع النص في التطبيق بيقرأ منه).
الاستخدام: python3 tools/harness/textcheck.py <file.pdf> [--quiet]
بيرجع 0 لو سليم، 1 لو فيه علامة خطر، وبيطبع أول سطور صفحة ١ وآخر صفحة (المصادر) للمراجعة بالعين.

العلامات:
  • حروف صورية (U+FB50–FDFF / FE70–FEFF) = طبقة النص مخزّنة حروف مرسومة مش نص منطقي.
  • لام-ألف مقطوع («األ»، «اإل»، «اآل»، «اًل») = الورقة بترسم حرف حرف، النص بيتقرأ مقلوب.
  • الكلام مقلوب = «ال» في آخر الكلمة أكتر من أولها.
  • روابط مقطوعة = «s://» أو «.www» جوه الرابط.
  • حروف شاردة = كلمات من حرف/حرفين (حركات أو حروف مقطوعة) أكتر من ٣٪ من الكلمات: طبقة النص متفككة.
  • أرقام مقلوبة = رقم متخزّن بالعكس («٦٢٠٢» بدل «٢٠٢٦»، «٪٠٢» بدل «٢٠٪»).
"""
import os,re,subprocess,sys
PRES=re.compile(r'[\uFB50-\uFDFF\uFE70-\uFEFF]')
BIDI=re.compile(r'[\u200e\u200f\u202a-\u202e\u2066-\u2069\u061c]')
LAMALEF=('األ','اإل','اآل','اًل')
def pages(pdf):
    if not os.path.exists(pdf):
        print('مفيش ملف بالاسم ده: '+pdf); sys.exit(2)
    n=int([l for l in subprocess.run(['pdfinfo',pdf],capture_output=True,text=True).stdout.splitlines() if l.startswith('Pages')][0].split()[1])
    out=[]
    for i in range(1,n+1):
        out.append(BIDI.sub('',subprocess.run(['pdftotext','-f',str(i),'-l',str(i),'-layout',pdf,'-'],capture_output=True,text=True).stdout))
    return out
def analyse(text):
    toks=[t for t in text.split() if re.search(r'[\u0621-\u06FF]',t)]
    if not toks: return None
    start=sum(1 for t in toks if t.startswith('ال')); end=sum(1 for t in toks if t.endswith('ال'))
    lam=sum(text.count(x) for x in LAMALEF)
    pres=len(PRES.findall(text))
    broken=len(re.findall(r'(?<![a-z])s://|[a-z]\.www\.',text))
    ARD=re.compile(r'[\u0660-\u0669]+')
    rev=0
    for d in ARD.findall(text):
        r=d[::-1]
        if d.startswith('٠'): continue   # ٠٩ مش مقلوبة، دي صفر بادئة
        if re.fullmatch(r'٢٠\d\d',r) or re.fullmatch(r'[١-٩]٠٠',r) or re.fullmatch(r'[١-٩]٠',r): rev+=1
    f=[]
    if pres>0: f.append('حروف صورية %d'%pres)
    if lam>3: f.append('لام-ألف مقطوع %d'%lam)
    if len(toks)>=40 and start*2<end: f.append('الكلام مقلوب (ال في الآخر %d مقابل %d)'%(end,start))
    if broken: f.append('روابط مقطوعة %d'%broken)
    if rev>2: f.append('أرقام مقلوبة %d'%rev)
    return f
pdf=sys.argv[1]; quiet='--quiet' in sys.argv
ps=pages(pdf); bad=[]
res=[analyse(t) for t in ps]
STRAY=re.compile(r'[\u0621-\u064A\u064B-\u0655\u0670]{1,2}$')
HARONLY=re.compile(r'^[\u064B-\u0655\u0670]+$')
BASE=re.compile(r'[\u064B-\u0655\u0670]')
alltok=[]; stray=[]
for t in ps:
    for x in t.split():
        if re.search(r'[\u0621-\u06FF]',x):
            alltok.append(x)
            if HARONLY.match(x) or len(BASE.sub('',x))==1: stray.append(x)
if len(alltok)>80 and len(stray)/len(alltok)>0.03:
    bad.append((0,['حروف شاردة %.1f%% (%d من %d)'%(100*len(stray)/len(alltok),len(stray),len(alltok))]))
has_text=sum(1 for a in res if a)
for i,a in enumerate(res,1):
    if a is None:
        if has_text: bad.append((i,['صفحة بدون نص (صورة أو فاضية)']))
    elif a: bad.append((i,a))
if not quiet:
    print('== صفحة ١ ==');  [print('  ',l.strip()) for l in [x for x in ps[0].splitlines() if x.strip()][:6]]
    print('== صفحة %d =='%len(ps)); [print('  ',l.strip()) for l in [x for x in ps[-1].splitlines() if x.strip()][:6]]
print(('فشل: ' if bad else 'سليم: ')+pdf+(' — '+'; '.join('ص%d: %s'%(i,', '.join(f)) for i,f in bad) if bad else ''))
sys.exit(1 if bad else 0)
