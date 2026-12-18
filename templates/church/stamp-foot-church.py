#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""stamp-foot-church.py <in.pdf> <out.pdf> <date_ar> <coptic>
بيرسم شريط التذييل النبيتي في مكانه بالظبط زي قالب ١٤ ديسمبر:
الشريط من y=734 لـ 774، خط ذهبي 1pt فوقه، الشعار يمين عند 504، العنوان في الوسط،
التاريخ على الشمال، ورقم الصفحة أقصى الشمال عند 35.
الشريط بيترندر بـChrome (عشان تشكيل الحروف العربية يطلع صح) وبعدين بيتحط على كل صفحة.
"""
import os, subprocess, sys
import pymupdf

BAND_TOP, BAND_H = 734.0, 40.0
W = 595.28

HTML = """<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@page{size:210mm 14.11mm;margin:0}
html,body{margin:0;padding:0}
body{width:595.28pt;height:40pt;background:#6e1b27;position:relative;
     font-family:'Noto Naskh Arabic',serif;color:#f0ddb4}
.gold{position:absolute;top:0;left:0;right:0;height:1pt;background:#c9a227}
.logo{position:absolute;top:7pt;left:504.5pt;height:22.5pt}
.ttl{position:absolute;top:1pt;left:330pt;width:172pt;font-size:12.4pt;white-space:nowrap;text-align:center;color:#f0ddb4;line-height:1.35}
.dt{position:absolute;top:5pt;left:56pt;width:190pt;font-size:11pt;white-space:nowrap;color:#e3c99a;text-align:right;line-height:1.3}
.num{position:absolute;top:9pt;left:28pt;width:26pt;font-size:10.5pt;font-family:'Noto Naskh Arabic',serif;color:#f0ddb4;text-align:center}
</style></head><body>
<div class="gold"></div>
<img class="logo" src="file:///downloads/logo-church-foot.png">
<div class="ttl">أخبار الكنيسة اليومية - مينا</div>
<div class="dt">%s، %s</div>
<div class="num">%s</div>
</body></html>"""


AR="٠١٢٣٤٥٦٧٨٩"


def render_band(n, date_ar, coptic, tag):
    n="".join(AR[int(c)] for c in str(n))
    html = '/tmp/band_%s.html' % tag
    pdf = '/tmp/band_%s.pdf' % tag
    open(html, 'w', encoding='utf-8').write(HTML % (date_ar, coptic, n))
    subprocess.run(['google-chrome', '--headless=new', '--no-pdf-header-footer',
                    '--print-to-pdf=%s' % pdf, 'file://%s' % html],
                   check=True, capture_output=True)
    return pdf


def main():
    src, out, date_ar, coptic = sys.argv[1:5]
    doc = pymupdf.open(src)
    for i, page in enumerate(doc, 1):
        band = pymupdf.open(render_band(i, date_ar, coptic, str(i)))
        page.show_pdf_page(pymupdf.Rect(0, BAND_TOP, W, BAND_TOP + BAND_H), band, 0)
        band.close()
    doc.save(out, garbage=3, deflate=True)
    print('saved', out, doc.page_count)


if __name__ == '__main__':
    main()
