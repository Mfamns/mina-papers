#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build a church issue: issue JSON -> vocalised HTML -> PDF via headless Chrome."""
import json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocal
import build as daily



NAME_FIX = {"الأنبا": "الْأَنْبَا", "إيبارشية": "إِيْبَارِشِيَّة", "الإيبارشيات": "الْإِيْبَارِشِيَّات", "الإيبارشية": "الْإِيْبَارِشِيَّة", "رابط الخبر": "رَابِط الْخَبَر", "ديسمبر": "دِيسَمْبِر", "مكاريوس": "مَكَارْيُوس", "دوماديوس": "دُومَادْيُوس", "بضابا": "بَضَابَا", "مارجرجس": "مَارْجِرْجِس", "ميخائيل": "مِيخَائِيل", "تواضروس": "تَوَاضْرُوس", "بيشوي": "بِيشَوِي", "صموئيل": "صَمُوئِيل", "مكسيموس": "مَكْسِيمُوس", "نيقولاوس": "نِيقُولَاوُس", "سرابيون": "سَرَابْيُون", "دميانة": "دَمْيَانَة", "أنجيلوس": "أَنْجِيلُوس", "انجلوس": "أَنْجِلُوس", "أنجلوس": "أَنْجِلُوس", "سيداروس": "سِيدَارُوس", "أجنيس": "أَجْنِيس", "مارتيروس": "مَارْتِيرُوس", "إبصالتس": "إِبْصَالْتِس", "مريوط": "مَرْيُوط", "الوفد": "الْوَفْد", "بكينج": "بِكِينْج", "باريس": "بَارِيس", "الألماني": "الْأَلْمَانِيّ", "أخبار": "أَخْبَار", "الكنيسة": "الْكَنِيسَة", "اليومية": "الْيَوْمِيَّة", "العدد": "الْعَدَد", "مينا": "مِينَا", "وأوسيم": "وَأُوسِيم", "الله": "اللَّه", "لا": "لَا", "الإسكندرية": "الْإِسْكَنْدَرِيَّة", "اليوم": "الْيَوْم", "السابع": "السَّابِع", "الأقباط": "الْأَقْبَاط", "متحدون": "مُتَّحِدُون", "مارمرقس": "مَارْمَرْقُس", "ومارمينا": "وَمَارْمِينَا", "إرميا": "إِرْمِيَا", "أغناطيوس": "إِغْنَاطْيُوس", "الليتورجي": "اللِّيتُورْجِي", "ودقادوس": "وَدَقَادُوس", "بالأنبا": "بِالْأَنْبَا", "والأنبا": "وَالْأَنْبَا", "يترقي": "يَتَرَقَّى", "وهاواي": "وَهَاوَاي", "أكسيوس": "أَكْسْيوس", "بالسنبلاوين": "بِالسَّنْبَلاوِين"}


def fix_names(html):
    for bare, voc in sorted(NAME_FIX.items(), key=lambda kv: -len(kv[0])):
        html = re.sub(r'(?<![\u0621-\u064A])' + re.escape(bare) + r'(?![\u0621-\u064A])', voc, html)
    return html

BASE = '/workspace/papers-23'
DATE = os.environ.get('CHURCH_DATE','2026-12-23')
ISSUE = os.path.join(BASE, f'church-issue-{DATE}.json')
HTML = os.path.join(BASE, f'church-{DATE}.html')
PDF = os.path.join(BASE, f'church-{DATE}.pdf')

AR = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')


def _shortlink(u):
    m = re.match(r'https?://([^/]+)/(.*)', u or '')
    if not m:
        return u or ''
    host, path = m.group(1), m.group(2)
    if len(u) <= 62:
        return u
    seg = [x for x in path.split('/') if x]
    tail = seg[-1] if seg else ''
    if len(tail) > 22 and not re.search(r'[^\x00-\x7f]', tail) is None:
        pass
    return (host + '/…/' + tail) if tail else host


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
.item p { font-size:8.6pt; line-height:1.38; margin-bottom:0.4mm; }
.item h3 { font-size:10.4pt; line-height:1.35; margin-bottom:0.6mm; }
.item.lead h3 { font-size:15.5pt; line-height:1.35; }
.item.lead p { font-size:13.9pt; line-height:2.16; }
.toc { padding:1.8mm 2.5mm; margin-bottom:2.2mm; }
.toc h4 { font-size:10.5pt; margin-bottom:1mm; }
.toc .row { font-size:8.2pt; line-height:1.35; }
.item .txt p { font-size:11.9pt; line-height:1.96; }
.item.wide { display:block; }
.item.wide .shot { flex:none; margin:0 0 2mm; }
.item.wide .shot img { max-height:54mm; }
.item { margin-bottom:2.6mm; padding-bottom:1.6mm; border-bottom:0.3pt solid #eadfc6; break-inside:auto; page-break-inside:auto; }
.item.lead { border-bottom:0.6pt solid #d9c9a4; padding-bottom:2.4mm; margin-bottom:3.2mm; }
.masthead h1 { font-size:26pt; }
.masthead { padding:1.5mm 0 1.5mm; margin-bottom:1.5mm; }
.mastline { margin-bottom:2.2mm; }
.item .note { font-size:9.6pt; color:#8a1c1c; margin:0 0 1mm; font-weight:700; }
.foot { color:#8a1c1c; }
.page::before { content:''; position:absolute; left:42.4mm; top:72.6mm; width:136.3mm; height:136.3mm;
                background:url('church-img/wm.png') no-repeat center/contain; opacity:0.055; pointer-events:none; }
/* keep the watermark behind the text */
.page .content { position:relative; z-index:1; }
.masthead { position:relative; }
.masthead .logo { position:absolute; left:0; top:0; width:20mm; height:20mm; object-fit:contain; }
.item .shot { margin:0 0 1.6mm; text-align:center; }
.item .shot img { width:100%; max-height:48mm; object-fit:contain; border:1px solid #e3d6b8; }
.item.lead .shot { flex:0 0 62mm; }
.item.lead .shot img { max-height:80mm; }
.item { display:flex; gap:3mm; align-items:flex-start; }
.item .shot { flex:0 0 48mm; margin:0; }
.item .txt { flex:1; min-width:0; }
.srcpage h2 { font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:13pt; color:#8a1c1c;
              border-bottom:1px solid #c9a227; padding-bottom:1mm; margin:0 0 2mm; }
.srcpage .srow { display:flex; gap:2mm; font-size:{FS}; line-height:{LH}; margin-bottom:{MB}; }
.srcpage .srow .n { color:#8a1c1c; font-weight:700; min-width:5mm; }
.srcpage .srow .t { flex:1; }
.srcpage .srow .t .lnk { font-size:9pt; }
.srcpage table.dio { width:100%; border-collapse:collapse; font-size:8.8pt; margin-top:1mm; }
.srcpage table.dio th { background:#fbf7ec; color:#8a1c1c; font-family:'Noto Sans Arabic',sans-serif;
                        font-size:9pt; border:1px solid #e3d6b8; padding:1mm 1.5mm; text-align:right; }
.srcpage table.dio td { border:1px solid #e3d6b8; padding:1mm 1.5mm; line-height:1.5; vertical-align:top; }
"""

JS_EXTRA = """
(function(){
  const orig = window.layoutPaper;
})();
"""


def main():
    global CH_CSS
    if os.environ.get('SRC_TIGHT'):
        CH_CSS = CH_CSS.replace('{FS}','10.4pt').replace('{LH}','1.9').replace('{MB}','3.4mm')
    else:
        CH_CSS = CH_CSS.replace('{FS}','13.2pt').replace('{LH}','2.55').replace('{MB}','6.2mm')
    CH_CSS += ("\n.srcpage .srow{font-size:15.5pt;line-height:2.5;margin-bottom:12mm}\n"
               ".srcpage h2{font-size:14pt}\n.srcpage table.dio{font-size:9.4pt}\n")
    d = json.load(open(ISSUE, encoding='utf-8'))
    items = d['items']
    no = d['issue_no']
    weekday = d['weekday']
    date_ar = d.get('date_ar','٢٣ ديسمبر ٢٠٢٦')

    # ---- page-1 head -------------------------------------------------------
    toc_rows = ''.join('<div class="row"><span class="nm">%s</span><span><b id="pg%d">—</b> ص</span></div>'
                       % (esc(_trim(vocal.vocalise(it['title']))), k + 1) for k, it in enumerate(items))
    toc_rows += ('<div class="row"><span class="nm">%s</span><span><b>%s</b> ص</span></div>'
                 '<div class="row"><span class="nm">%s</span><span><b>%s</b> ص</span></div>'
                 % (esc(vocal.vocalise('جدول الإيبارشيات')), ar(3),
                    esc(vocal.vocalise('صفحة المصادر')), ar(4)))
    p1head = (
        '<div class="masthead"><img class="logo" src="church-img/logo.png">'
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
        # full vocalisation in the body too (template rule): every paragraph
        paras = ''.join('<p>%s</p>' % esc(ar(vocal.vocalise(p))) for p in it['body'])
        note = '<div class="note">%s</div>' % esc(ar(vocal.vocalise(it['note']))) if it.get('note') else ''
        src = 'الْمَصْدَر: %s — %s' % (it['source'], it['src_date'])
        cls = 'item lead' if it.get('lead') else ('item wide' if it.get('wide') else 'item')
        shot = ('<div class="shot"><img src="%s"></div>' % esc(it['img'])) if it.get('img') else ''
        blocks.append(
            '<div class="%s" data-kind="item" data-id="%d">'
            '%s<div class="txt"><h3>%s</h3>%s%s'
            '<div class="src">%s</div><a class="lnk" href="%s">رابط الخبر</a></div></div>'
            % (cls, k + 1, shot, esc(title), note, paras, esc(ar(src)), esc(it['link'])))

    js = daily.JS.replace('__ISSUE_NO__', json.dumps(ar(no), ensure_ascii=False))
    js = js.replace("'<span>أخبار مينا اليومية — العدد ' + toAr(ISSUE_NO) + '</span>'",
                    "'<span>أخبار الكنيسة اليومية - مينا — العدد ' + toAr(ISSUE_NO) + '</span>'")
    js = js.replace('<title>أخبار مينا اليومية — العدد ', '<title>أخبار الكنيسة اليومية — العدد ')
    js = js.replace("  // sources page", "  // diocese table page (not narrated)\n  const tp = document.getElementById('tabpage');\n  if (tp){\n    const pg = newPage(false);\n    pg.content.innerHTML = tp.innerHTML;\n  }\n  // sources page")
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

    # ---- sources page + diocese table (not narrated) ----------------------
    srows = []
    for k, it in enumerate(items):
        kind = 'إِعْلَان' if it.get('note') else ('رَسْمِيّ' if it.get('official') else 'صِحَافَة قِبْطِيَّة')
        srows.append('<div class="srow"><span class="n">%s</span><div class="t"><b>%s</b><br>'
                     'الْمَصْدَر: %s · التَّارِيخ: %s · النَّوْع: %s<br>'
                     '<a class="lnk" href="%s">%s</a></div></div>'
                     % (ar(k + 1), esc(vocal.vocalise(it['title'])), esc(vocal.vocalise(it['source'])),
                        esc(vocal.vocalise(it['src_date'])),
                        esc(kind), esc(it['link']),
                        esc(it.get('link_label') or (re.match(r'https?://([^/]+)/', it['link'] or '').group(1) + ' — رابط الخبر'))))
    # diocese rows: entity -> headline (first item for that entity)
    dio = []
    for it in items:
        ent = it.get('entity') or it.get('section', '')
        hit = next((d for d in dio if d[0] == ent), None)
        if hit:
            hit[1].append(it['title'])
            hit[2].append(it['source'])
            hit[3].append(it['src_date'])
        else:
            dio.append([ent, [it['title']], [it['source']], [it['src_date']]])
    # widen the table with every diocese that had verified news in the last week
    try:
        extra = json.load(open(os.path.join(BASE, '_roster_recent.json'), encoding='utf-8'))
    except Exception:
        extra = []
    seen = {d[0] for d in dio}
    for e in extra[:16]:
        nm = e['dio']
        if any(nm in s0 or s0 in nm for s0 in seen):
            continue
        seen.add(nm)
        MON = {'01':'يناير','02':'فبراير','03':'مارس','04':'أبريل','05':'مايو','06':'يونيو',
               '07':'يوليو','08':'أغسطس','09':'سبتمبر','10':'أكتوبر','11':'نوفمبر','12':'ديسمبر'}
        try:
            yy, mm, dd = e['date'].split('-')
            d_ar = '%s %s %s' % (ar(dd.lstrip('0')), MON[mm], ar(yy))
        except Exception:
            d_ar = ar(e['date'])
        dio.append([nm, [e['title']], ['صحافة قبطية'], [d_ar]])
    drow = ''.join('<tr><td>%s</td><td>%s</td><td>%s</td></tr>'
                   % (esc(vocal.vocalise(e)), '<br>'.join(esc(vocal.vocalise(x)) for x in t),
                      '<br>'.join('%s — %s' % (esc(vocal.vocalise(a)), esc(vocal.vocalise(b)))
                                  for a, b in zip(src, dt)))
                   for e, t, src, dt in dio)
    # page 3: the diocese table on its own (like issue 14 page 5)
    tabpage = ('<div class="srcpage">'
               '<h2>جَدْوَل الإِيْبَارِشِيَّات — آخِر خَبَر مُتَحَقِّق الْيَوْم</h2>'
               '<p style="font-size:9.2pt;line-height:1.7;margin:0 0 2.5mm">'
               'كُلّ إِيْبَارِشِيَّة ظَهَرَ لَهَا خَبَرٌ فِي هَذَا الْعَدَد، وَالْخَبَر وَمَصْدَرُهُ. '
               'الشَّرْطَة «—» مَعْنَاهَا عَدَمُ وُجُودِ خَبَرٍ مُتَحَقِّقٍ لِلْإِيْبَارِشِيَّةِ فِي آخِرِ ٢٤ سَاعَة.</p>'
               '<table class="dio"><thead><tr><th style="width:30%%">الْجِهَة</th>'
               '<th>آخِر خَبَر</th><th style="width:26%%">الْمَصْدَر</th></tr></thead><tbody>%s</tbody></table>'
               '</div>' % drow)
    # page 4: the sources page on its own (like issue 14 page 6)
    srcpage = ('<div class="srcpage">'
               '<h2>صَفْحَة الْمَصَادِر</h2>'
               '<p style="font-size:9.4pt;line-height:1.7;margin:0 0 2.5mm">'
               'هَذَا الْعَدَد بُنِيَ مِنْ %s أَخْبَار مِنْ %s مَصَادِر، كُلّ خَبَرٍ مَنْسُوبٌ إِلَى مَصْدَرِهِ '
               'وَرَابِطِهِ. التَّغْطِيَة: مِنْ %s إِلَى %s.</p>'
               '%s</div>'
               % (ar(len(items)), ar(len({i['source'] for i in items})),
                  d.get('cover_from', '٢٢ ديسمبر ٢٠٢٦'), d.get('cover_to', '٢٣ ديسمبر ٢٠٢٦'), ''.join(srows)))

    html = ('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
            '<title>أخبار الكنيسة اليومية — العدد %s</title><style>%s%s</style></head><body>'
            '<div id="p1head" style="display:none">%s</div>'
            '<div id="pagemap" style="display:none"></div>'
            '<div id="tabpage" style="display:none">%s</div>'
            '<div id="srcpage" style="display:none">%s</div>'
            '<div id="flow">%s</div>'
            '<script>%s</script></body></html>'
            % (ar(no), daily.CSS, CH_CSS, p1head, tabpage, srcpage, ''.join(blocks), js))
    open(HTML, 'w', encoding='utf-8').write(fix_names(html))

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
