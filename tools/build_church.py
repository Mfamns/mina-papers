#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build a church issue: issue JSON -> vocalised HTML -> PDF via headless Chrome."""
import json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocal
import build as daily

BASE = '/workspace/papers-23'
DATE = '2026-12-23'
ISSUE = os.path.join(BASE, f'church-issue-{DATE}.json')
HTML = os.path.join(BASE, f'church-{DATE}.html')
PDF = os.path.join(BASE, f'church-{DATE}.pdf')

AR = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')


def ar(s):
    return str(s).translate(AR)


def _trim(t, limit=88):
    if len(t) <= limit:
        return t
    cut = t[:limit].rsplit(' ', 1)[0]
    return cut.rstrip('،.,') + ' …'


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


CH_CSS = """
.masthead { border-top:3px solid #8a1c1c; border-bottom:1px solid #c9a227; padding:2mm 0 2mm; margin-bottom:2mm; text-align:center; }
.masthead h1 { font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:30pt; color:#111; margin:0; line-height:1.25; }
.masthead .sub { font-family:'Amiri',serif; font-size:11.5pt; color:#8a1c1c; margin-top:1mm; }
.mastline { display:flex; justify-content:space-between; font-size:9.5pt; color:#333;
            border-top:1px solid #c9a227; border-bottom:1px solid #c9a227; padding:1.2mm 0; margin-bottom:3mm; }
.toc { border:1px solid #c9a227; background:#fbf7ec; padding:2.5mm 3mm; margin-bottom:3.5mm; }
.toc h4 { font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:11.5pt; color:#8a1c1c; margin:0 0 1.5mm; }
.toc .row { display:flex; justify-content:space-between; font-size:9.6pt; line-height:1.85; }
.toc .row .nm { max-width:150mm; }
.item p { font-size:9.4pt; line-height:1.5; margin-bottom:0.8mm; }
.item h3 { font-size:10.8pt; line-height:1.4; margin-bottom:0.8mm; }
.item.lead h3 { font-size:15.5pt; line-height:1.35; }
.item.lead p { font-size:10.8pt; line-height:1.68; }
.toc { padding:1.8mm 2.5mm; margin-bottom:2.2mm; }
.toc h4 { font-size:10.5pt; margin-bottom:1mm; }
.toc .row { font-size:8.6pt; line-height:1.5; }
.item { margin-bottom:1.8mm; }
.masthead h1 { font-size:26pt; }
.masthead { padding:1.5mm 0 1.5mm; margin-bottom:1.5mm; }
.mastline { margin-bottom:2.2mm; }
.item .note { font-size:9.6pt; color:#8a1c1c; margin:0 0 1mm; font-weight:700; }
.foot { color:#8a1c1c; }
"""

JS_EXTRA = """
(function(){
  const orig = window.layoutPaper;
})();
"""


def main():
    d = json.load(open(ISSUE, encoding='utf-8'))
    items = d['items']
    no = d['issue_no']
    weekday = d['weekday']
    date_ar = '٢٣ ديسمبر ٢٠٢٦'

    # ---- page-1 head -------------------------------------------------------
    toc_rows = ''.join('<div class="row"><span class="nm">%s</span><span><b id="pg%d">—</b> ص</span></div>'
                       % (esc(_trim(vocal.vocalise(it['title']))), k + 1) for k, it in enumerate(items))
    p1head = (
        '<div class="masthead">'
        '<h1>أَخْبَار الْكَنِيسَة الْيَوْمِيَّة - مِينَا</h1>'
        '<div class="sub">صَفْحَة لِكُلّ إِيْبَارِشِيَّة · أَخْبَار الْكَنِيسَة الْقِبْطِيَّة الْأُرْثُوذُكْسِيَّة</div>'
        '</div>'
        '<div class="mastline"><span>الْعَدَد %s</span><span>%s %s</span><span>تَغْطِيَة آخِر ٢٤ سَاعَة</span></div>'
        '<div class="toc"><h4>فِي هَذَا الْعَدَد</h4>%s</div>'
        % (ar(no), esc(weekday), esc(date_ar), toc_rows)
    )

    # ---- flow blocks -------------------------------------------------------
    blocks = []
    cur_sec = None
    for k, it in enumerate(items):
        sec = it['section']
        if sec != cur_sec:
            cur_sec = sec
            blocks.append('<div data-kind="sec" data-name="%s"><h2 class="sec">%s</h2></div>'
                          % (esc(sec), esc(vocal.vocalise(sec))))
        title = ar(vocal.vocalise(it['title']))
        # bodies stay plain (church template): harakat on titles/heads only
        paras = ''.join('<p>%s</p>' % esc(ar(p)) for p in it['body'])
        note = '<div class="note">%s</div>' % esc(ar(vocal.vocalise(it['note']))) if it.get('note') else ''
        src = 'الْمَصْدَر: %s — %s' % (it['source'], it['src_date'])
        cls = 'item lead' if it.get('lead') else 'item'
        blocks.append(
            '<div class="%s" data-kind="item" data-id="%d">'
            '<h3>%s</h3>%s%s'
            '<div class="src">%s</div><a class="lnk" href="%s">رابط الخبر</a></div>'
            % (cls, k + 1, esc(title), note, paras, esc(ar(src)), esc(it['link'])))

    js = daily.JS.replace("أخبار مينا اليومية — العدد ١٧", "أخبار الكنيسة اليومية - مينا اليومية — العدد %s" % ar(no))
    js = js.replace("""  const pmEl = document.getElementById('pagemap');""",
                    """  // never leave a section head orphaned at the foot of a page
  for (let i = 0; i < pages.length; i++){
    const c = pages[i].content;
    const last = c.lastElementChild;
    if (last && last.getAttribute && last.getAttribute('data-kind') === 'sec' && c.children.length > 1){
      c.removeChild(last);
      if (!pages[i+1]) newPage(false);
      pages[i+1].content.insertBefore(last, pages[i+1].content.firstChild);
    }
  }
  // fill the on-page TOC with real page numbers
  for (const id in itemPage){
    const el = pages[0].el.querySelector('#pg' + id);
    if (el) el.textContent = toAr(itemPage[id]);
  }
  const pmEl = document.getElementById('pagemap');""")

    html = ('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
            '<title>أخبار الكنيسة اليومية — العدد %s</title><style>%s%s</style></head><body>'
            '<div id="p1head" style="display:none">%s</div>'
            '<div id="pagemap" style="display:none"></div>'
            '<div id="flow">%s</div>'
            '<script>%s</script></body></html>'
            % (ar(no), daily.CSS, CH_CSS, p1head, ''.join(blocks), js))
    open(HTML, 'w', encoding='utf-8').write(html)

    cmd = ['google-chrome', '--headless=new', '--no-sandbox', '--disable-gpu',
           '--no-pdf-header-footer', '--font-render-hinting=none',
           '--virtual-time-budget=20000', '--run-all-compositor-stages-before-draw',
           '--print-to-pdf=' + PDF, 'file://' + HTML]
    r = subprocess.run(cmd, capture_output=True, text=True)
    print('chrome rc', r.returncode)
    if r.returncode != 0:
        print(r.stderr[-1200:])
    if os.path.exists(PDF):
        print('pdf bytes', os.path.getsize(PDF))
    # vocalisation of the narration source (titles + bodies + notes)
    tot_l = tot_m = 0
    for it in items:
        for txt in [it['title']] + it['body'] + ([it['note']] if it.get('note') else []):
            c, n = vocal.coverage(vocal.vocalise(txt))
            tot_l += n
            tot_m += round(c * n)
    print('paper vocalisation %d/%d = %.1f%%' % (tot_m, tot_l, 100.0 * tot_m / tot_l if tot_l else 0))


if __name__ == '__main__':
    main()
