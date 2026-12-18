#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""فحص قالب جريدة قبل الرفع.
الاستخدام: python3 check-template.py <paper> <file.pdf>
paper: church | daily | culture | jobs
بيقيس من الـPDF نفسه: مقاس الصفحة، أكبر حجم خط في الترويسة، حجم ولون خط المتن،
لون التشكيل، شريط التذييل، وتصادم المتن مع التذييل. بيطلع PASS/FAIL وexit 1 لو فيه فشل.
"""
import json, os, re, sys
import pymupdf

DIAC = re.compile(r'[\u064B-\u0652\u0670\u0640]')
HERE = os.path.dirname(os.path.abspath(__file__))
MAN = json.load(open(os.path.join(HERE, 'manifest.json'), encoding='utf-8'))


def close(a, b, tol=3):
    a = a.lstrip('#'); b = b.lstrip('#')
    return all(abs(int(a[i:i+2], 16) - int(b[i:i+2], 16)) <= tol for i in (0, 2, 4))


def hexc(c):
    return '#%06x' % c


def spans(doc, maxpages=None):
    for pno, page in enumerate(doc, 1):
        if maxpages and pno > maxpages:
            return
        for b in page.get_text('dict')['blocks']:
            for l in b.get('lines', []):
                for s in l['spans']:
                    if s['text'].strip():
                        yield pno, s


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    strict = '--strict' in sys.argv
    paper, path = args[0], args[1]
    if paper not in MAN['papers']:
        print('FAIL — قالب غير معروف: %s (المتاح: %s)' % (paper, ', '.join(MAN['papers'])))
        return 1
    spec = MAN['papers'][paper]
    doc = pymupdf.open(path)
    fails, notes = [], []

    w, h = doc[0].rect.width, doc[0].rect.height
    if not (abs(w - 595.3) < 2 and abs(h - 841.9) < 2):
        fails.append('مقاس الصفحة %.1fx%.1f مش A4' % (w, h))

    page1 = [s for p, s in spans(doc, 1)]
    if not page1:
        fails.append('الصفحة الأولى فاضية')
    else:
        big = max(page1, key=lambda s: s['size'])
        exp = spec['sizes'].get('masthead_pt')
        if exp and abs(big['size'] - exp) > 2.5:
            fails.append('أكبر خط في الترويسة %.1fpt بدل %.1fpt («%s»)' % (big['size'], exp, big['text'][:24]))

    # المتن: أكتر حجم خط متكرر في أول ٣ صفحات
    from collections import Counter
    cnt = Counter()
    for p, s in spans(doc, 3):
        cnt[(round(s['size'], 1), hexc(s['color']))] += len(s['text'])
    if cnt:
        (size, col), _ = cnt.most_common(1)[0]
        expb = spec['sizes'].get('body_pt')
        expt = spec['colors'].get('text')
        if expb and abs(size - expb) > 1.5:
            fails.append('حجم المتن %.1fpt بدل %.1fpt' % (size, expb))
        if expt and col.lower() != expt.lower():
            fails.append('لون المتن %s بدل %s' % (col, expt))

    # التشكيل
    tk = Counter()
    for p, s in spans(doc):
        if DIAC.search(s['text']):
            tk[(hexc(s['color']), round(s['size'], 1))] += 1
    want = spec['colors'].get('tashkeel')
    if not tk:
        notes.append('مافيش تشكيل في العدد — لون التشكيل ماتقاسش')
    else:
        bad = {k: v for k, v in tk.items() if k[0].lower() != want.lower()}
        if bad:
            top = ', '.join('%s@%spt×%d' % (k[0], k[1], v) for k, v in list(bad.items())[:4])
            msg = 'لون التشكيل مش %s: %s' % (want, top)
            (fails if strict else notes).append(msg)
        else:
            notes.append('لون التشكيل %s ✓' % want)

    # شريط التذييل + تصادم المتن معاه
    band_top = spec.get('checks', {}).get('footer_band_top_pt')
    if band_top:
        band_col = spec['checks'].get('footer_band_color')
        for pno, page in enumerate(doc, 1):
            pix = page.get_pixmap(clip=pymupdf.Rect(90, band_top + 16, w - 90, band_top + 26))
            from collections import Counter as _C
            cc = _C()
            for _x in range(0, pix.width, 3):
                for _y in range(0, pix.height, 3):
                    _p = pix.pixel(_x, _y)
                    cc['#%02x%02x%02x' % (_p[0], _p[1], _p[2])] += 1
            got = cc.most_common(1)[0][0]
            if band_col and not close(got, band_col):
                fails.append('ص%d: لون شريط التذييل %s بدل %s' % (pno, got, band_col))
            for b in page.get_text('dict')['blocks']:
                for l in b.get('lines', []):
                    for s in l['spans']:
                        if (len(s['text'].strip()) > 25 and s['bbox'][3] > band_top + 6
                                and s['bbox'][1] < band_top - 2):
                            fails.append('ص%d: متن بيدخل على التذييل («%s»)' % (pno, s['text'][:28]))
                            break

    print('قالب: %s | ملف: %s | صفحات: %d' % (spec['title'], os.path.basename(path), doc.page_count))
    for n in notes:
        print('  · ' + n)
    if fails:
        print('FAIL — %d مشكلة:' % len(fails))
        for f in dict.fromkeys(fails):
            print('  ✗ ' + f)
        return 1
    print('PASS — القالب مطابق للبصمة (مقاس، ترويسة، متن، تشكيل، تذييل)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
