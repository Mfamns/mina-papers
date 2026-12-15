#!/usr/bin/env python3
"""خريطة «كل كلمة في ملف المزامنة → مكانها على صفحة الـPDF».

الخطوة ١ (مرة واحدة لكل PDF): node tools/dumpglyphs.js <pdf> /tmp/g.json
   (بيطلع نص كل صفحة من pdf.js — نفس اللي التطبيق بيرسمه)
الخطوة ٢: python3 tools/pdfwordmap.py --glyphs /tmp/g.json --sync sync/x.json

بيضيف للـsync: "wmap": [[page,x,y,w,h] | null, ...] بنفس ترتيب الكلمات في الملف
(صفحات → بلوكات → كلمات). الإحداثيات بنقط الـPDF وأصلها من تحت (baseline)،
والارتفاع جاهز: top = pageHeight - (y + h).
"""
import argparse, bisect, json, re, sys, unicodedata

HAR = re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
OK = re.compile(r'[0-9A-Za-z\u0621-\u06FF]')


def norm(s):
    s = unicodedata.normalize('NFKC', s)
    s = HAR.sub('', s)
    for a, b in (('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه'),
                 ('ؤ', 'و'), ('ئ', 'ي'), ('ﻻ', 'لا')):
        s = s.replace(a, b)
    return s


def letters(s):
    return ''.join(c for c in norm(s) if OK.match(c))


def page_stream(p, tol=8.0):
    lines = []
    seen = set()                      # بعض الـPDF بيرسم الحرف مرتين في نفس المكان (تغميق وهمي)
    items = []
    for it in p['items']:
        k = (round(it['x'], 1), round(it['y'], 1), it['s'])
        if k in seen:
            continue
        seen.add(k)
        items.append(it)
    for it in sorted(items, key=lambda i: -i['y']):
        if lines and abs(lines[-1][0] - it['y']) < tol:
            lines[-1][1].append(it)
        else:
            lines.append([it['y'], [it]])
    out = []
    for y, its in lines:
        its = sorted(its, key=lambda i: i['x'], reverse=True)   # منطقي: يمين → شمال
        for it in its:
            for ch in norm(it['s'])[::-1]:
                if OK.match(ch):
                    out.append((ch, it['x'], it['y'], it['a'], it['w']))
    return out


def build(glyphs):
    stream, chars, page_of = [], [], []
    for p in glyphs:
        for c in page_stream(p):
            stream.append(c[0]); chars.append(c); page_of.append(p['n'])
    return ''.join(stream), chars, page_of


def lis(cand):
    """أطول سلسلة متزايدة (حسب موضع الكلمة في الـPDF) — عشان نقط التثبيت تبقى متتابعة صح."""
    seq = [p for k, p in cand]
    tails, idx, prev = [], [], [-1] * len(cand)
    for i, p in enumerate(seq):
        j = bisect.bisect_left(tails, p)
        if j == len(tails):
            tails.append(p); idx.append(i)
        else:
            tails[j] = p; idx[j] = i
        prev[i] = idx[j - 1] if j > 0 else -1
    chain = []
    i = idx[-1] if idx else -1
    while i >= 0:
        chain.append(cand[i]); i = prev[i]
    chain.reverse()
    return chain


def align(stream, words, window=120):
    cand = []
    for k, w in enumerate(words):
        if len(w) >= 5:
            q = stream.find(w)
            if q >= 0:
                cand.append((k, q))
    chain = lis(cand)
    res = [None] * len(words)

    def fill(k0, k1, p0):
        p = p0
        for k in range(k0, k1):
            w = words[k]
            if not w:
                continue
            q = stream.find(w, p, min(len(stream), p + window))
            if q < 0:
                continue
            res[k] = q
            p = q + len(w)
        return p

    prevk, prevp = -1, 0
    for k, p in chain:
        fill(prevk + 1, k, prevp)
        res[k] = p
        prevk, prevp = k, p + len(words[k])
    fill(prevk + 1, len(words), prevp)
    return res


def rect(chars, page_of, q, n):
    x0 = y0 = 1e9
    x1 = y1 = -1e9
    pg = page_of[q]
    for j in range(q, q + n):
        ch, x, y, size, cw = chars[j]
        x0 = min(x0, x); x1 = max(x1, x + cw)
        y0 = min(y0, y - size * 0.82); y1 = max(y1, y - size * 0.82 + size * 1.12)
    return [pg, round(x0, 1), round(y0, 1), round(x1 - x0, 1), round(y1 - y0, 1)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--glyphs', required=True)
    ap.add_argument('--sync', required=True)
    ap.add_argument('--window', type=int, default=120)
    a = ap.parse_args()
    glyphs = json.load(open(a.glyphs, encoding='utf-8'))
    sd = json.load(open(a.sync, encoding='utf-8'))
    stream, chars, page_of = build(glyphs)
    words = [letters(w['w']) for pg in sd['pages'] for b in pg['blocks'] for w in b['words']]
    res = align(stream, words, a.window)
    wmap = [rect(chars, page_of, q, len(words[i])) if q is not None else None for i, q in enumerate(res)]
    hit = sum(1 for v in wmap if v)
    reg = sum(1 for i in range(1, len(wmap)) if wmap[i] and wmap[i - 1] and wmap[i][0] < wmap[i - 1][0])
    sd['wmap'] = wmap
    sd['wmapStats'] = {'words': len(words), 'hit': hit, 'pct': round(100.0 * hit / max(1, len(words)), 1), 'pageRegressions': reg}
    json.dump(sd, open(a.sync, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('%s: %d/%d كلمة (%.1f%%), انقلابات صفحة: %d, حجم الملف: %.0f KB'
          % (a.sync, hit, len(words), 100.0 * hit / max(1, len(words)), reg,
             __import__('os').path.getsize(a.sync) / 1024.0))


if __name__ == '__main__':
    main()
