#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Arabic numbers in words for the narration script."""
import re

ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة',
        'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر',
        'سبعة عشر', 'ثمانية عشر', 'تسعة عشر']
TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
HUNDREDS = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة']


def below100(n):
    if n < 20:
        return ONES[n]
    t, o = divmod(n, 10)
    if o:
        return ONES[o] + ' و' + TENS[t]
    return TENS[t]


def below1000(n):
    h, r = divmod(n, 100)
    parts = []
    if h:
        parts.append(HUNDREDS[h])
    if r:
        parts.append(below100(r))
    return ' و'.join(parts)


def int_words(n):
    if n == 0:
        return 'صفر'
    parts = []
    for div, one, two, many in ((10 ** 9, 'مليار', 'ملياران', 'مليارات'),
                                (10 ** 6, 'مليون', 'مليونان', 'ملايين'),
                                (1000, 'ألف', 'ألفان', 'آلاف')):
        q, n = divmod(n, div)
        if not q:
            continue
        if q == 1:
            parts.append(one)
        elif q == 2:
            parts.append(two)
        elif q <= 10:
            parts.append(below1000(q) + ' ' + many)
        else:
            parts.append(below1000(q) + ' ' + one)
    if n:
        parts.append(below1000(n))
    return ' و'.join(parts)


AR2EN = str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789')


def to_words_text(text):
    """Rewrite numbers in a text into words, keeping the following noun."""
    t = text.translate(AR2EN)
    # thousands separators inside numbers
    t = re.sub(r'(?<=\d)[,\u066C\u060C](?=\d{3})', '', t)

    # decimals with milliard/million: 1.155 مليار -> مليار ومئة وخمسة وخمسون مليونًا
    def dec(m):
        whole, frac, unit = m.group(1), m.group(2), m.group(3)
        if unit.startswith('مليار'):
            n = int(frac.ljust(3, '0'))
            out = ('مليار' if whole == '1' else int_words(int(whole)) + ' مليار')
            if n:
                out += ' و' + below1000(n) + ' مليون'
            return out
        if int(frac or 0):
            return int_words(int(whole)) + ' فاصلة ' + int_words(int(frac)) + ' ' + unit.split()[0]
        return int_words(int(whole))
    t = re.sub(r'(\d+)\.(\d{1,3})\s*(مليار|مليون)', dec, t)
    t = re.sub(r'(\d+)\.(\d+)\s*%', lambda m: int_words(int(m.group(1))) + ' فاصلة ' + int_words(int(m.group(2))) + ' في المئة', t)

    # other decimals (9.2 / 2.5 / 0.1): keep both parts, read the point as فاصلة
    def dec2(m):
        return int_words(int(m.group(1))) + ' فاصلة ' + int_words(int(m.group(2)))
    t = re.sub(r'(\d+)\.(\d+)(?!\s*(?:مليار|مليون))', dec2, t)

    # percentages
    t = re.sub(r'(\d+)\s*%', lambda m: int_words(int(m.group(1))) + ' في المئة', t)

    # years (1900-2099) read as ألفين و...
    def year(m):
        n = int(m.group(0))
        if 1900 <= n <= 2099:
            rest = n - 2000
            if rest == 0:
                return 'ألفين'
            if rest < 20:
                return 'ألفين و' + ONES[rest]
            return 'ألفين و' + below100(rest)
        return int_words(n)
    t = re.sub(r'\b(19|20)\d{2}\b', year, t)
    # plain integers
    t = re.sub(r'\d+', lambda m: int_words(int(m.group(0))), t)
    return t
