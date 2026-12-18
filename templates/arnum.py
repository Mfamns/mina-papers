# -*- coding: utf-8 -*-
"""تحويل الأرقام إلى كلمات عربية."""
ONES=['صفر','واحد','اثنان','ثلاثة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','عشرة',
      'أحد عشر','اثنا عشر','ثلاثة عشر','أربعة عشر','خمسة عشر','ستة عشر','سبعة عشر','ثمانية عشر','تسعة عشر']
TENS=['','','عشرون','ثلاثون','أربعون','خمسون','ستون','سبعون','ثمانون','تسعون']
HUND=['','مئة','مئتان','ثلاثمئة','أربعمئة','خمسمئة','ستمئة','سبعمئة','ثمانمئة','تسعمئة']
def _u99(n):
    if n<20: return ONES[n]
    t,o=divmod(n,10)
    return (ONES[o]+' و'+TENS[t]) if o else TENS[t]
def _u999(n):
    h,r=divmod(n,100)
    s=HUND[h] if h else ''
    if r: s=(s+' و' if s else '')+_u99(r)
    return s
def words(n):
    n=int(n)
    if n==0: return 'صفر'
    parts=[]; th,rest=divmod(n,1000)
    if th:
        if th==1: parts.append('ألف')
        elif th==2: parts.append('ألفان')
        elif th<=10: parts.append(_u99(th)+' آلاف')
        else: parts.append(_u999(th)+' ألف')
    if rest: parts.append(_u999(rest))
    return ' و'.join(parts)
def year(n):
    n=int(n); th,rest=divmod(n,1000)
    if th==2 and rest: return 'ألفان و'+_u999(rest)
    if th==2: return 'ألفان'
    return words(n)
