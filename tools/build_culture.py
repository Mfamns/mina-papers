#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build the daily paper: issue JSON -> vocalised HTML -> PDF via headless Chrome."""
import json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocal

BASE = '/workspace/papers-23'
DATE = os.environ.get('CULT_DATE','2026-12-23')
ISSUE = os.path.join(BASE, f'culture-issue-{DATE}.json')
HTML = os.path.join(BASE, f'culture-{DATE}.html')
PDF = os.path.join(BASE, f'culture-{DATE}.pdf')

AR_DIGITS = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')


MONTHS = {'01': 'يناير', '02': 'فبراير', '03': 'مارس', '04': 'أبريل', '05': 'مايو', '06': 'يونيو',
          '07': 'يوليو', '08': 'أغسطس', '09': 'سبتمبر', '10': 'أكتوبر', '11': 'نوفمبر', '12': 'ديسمبر'}



NAME_FIX = {"الأنبا": "الْأَنْبَا", "باخوميوس": "بَاخُومِيُوس", "بلامون": "بِلَامُون",
            "إسنا": "إِسْنَا", "المطرزي": "الْمُطَرِّزِي", "الفيومي": "الْفَيُّومِي",
            "ابن منظور": "ابْن مَنْظُور", "المغرب في ترتيب المعرب": "الْمَغْرِب فِي تَرْتِيب الْمُعْرِب",
            "المصباح المنير": "الْمِصْبَاح الْمُنِير", "لسان العرب": "لِسَان الْعَرَب",
            "المعجم العربي الجامع": "الْمُعْجَم الْعَرَبِيّ الْجَامِع", "رابط الخبر": "رَابِط الْخَبَر", "الخبر": "الْخَبَر", "خبر": "خَبَر", "العدد": "الْعَدَد", "ديسمبر": "دِيسَمْبِر", "الله": "اللَّه", "الثقافية": "الثَّقَافِيَّة", "مينا": "مِينَا", "اليومية": "الْيَوْمِيَّة", "في": "فِي", "يتحننوا": "يَتَحَنَّنُوا", "ديورة": "دُيُورَة", "الواو": "الْوَاو", "وهاواي": "وَهَاوَاي"}

URL_RE = re.compile(r'https?://[^\s"<]+')
HAR = re.compile('[\u064B-\u0652\u0670]')


def fix_names(html):
    for bare, voc in sorted(NAME_FIX.items(), key=lambda kv: -len(kv[0])):
        html = re.sub(r'(?<![\u0621-\u064A])' + re.escape(bare) + r'(?![\u0621-\u064A])', voc, html)
    return html


def clean_urls(html):
    """Links must stay byte-identical to the source: harakat inside a URL break it."""
    html = URL_RE.sub(lambda m: HAR.sub('', m.group(0)), html)
    html = re.sub(r'href="([^"]+)"', lambda m: 'href="%s"' % HAR.sub('', m.group(1)), html)
    return html

def _short(s, n=95):
    """Cut a listing line on a word boundary — never mid-word."""
    if len(s) <= n:
        return s
    cut = s[:n].rsplit(' ', 1)[0]
    return cut + ' …'

def ar_num(s):
    return str(s).translate(AR_DIGITS)


def ar_dt(date, time):
    try:
        y, m, d = date.split('-')
        hh, mm = time.split(':')
        h = int(hh)
        suffix = 'ص' if h < 12 else 'م'
        h12 = h % 12 or 12
        return '%s %s %s، %s:%s %s' % (ar_num(d.lstrip('0') or '0'), MONTHS[m], ar_num(y),
                                       ar_num(h12), ar_num(mm), suffix)
    except Exception:
        return date + ' ' + time


CSS = """
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin:0; direction: rtl; font-family: 'Amiri', 'Noto Naskh Arabic', serif; color:#111; }
.page { width:210mm; height:290mm; padding:13mm 15mm 12mm; position:relative; overflow:hidden;
        background:#fff; page-break-after:always; break-after:page; }
.page.last { page-break-after:auto; break-after:auto; }
.page::before { content:''; position:absolute; left:36.8mm; top:76.8mm; width:136.3mm; height:136.3mm;
                background:url('church-img/wm.png') no-repeat center/contain; opacity:0.055; pointer-events:none; }
.page .content { position:relative; z-index:1; }
.page .foot { z-index:1; }
.content { height:265mm; overflow:hidden; }
.masthead { text-align:center; border-top:3px solid #8a1c1c; padding-top:3mm; }
.masthead h1 { font-family:'Noto Sans Arabic','Amiri',sans-serif; font-weight:800; font-size:40pt;
               color:#8a1c1c; margin:0; line-height:1.25; letter-spacing:0; }
.masthead .sub { font-size:12pt; color:#8a1c1c; opacity:.75; margin-top:1mm; }
.meta { display:flex; justify-content:space-between; align-items:center; font-size:10pt; color:#222;
        border-top:1.5px solid #8a1c1c; border-bottom:1px solid #bbb; margin-top:3mm; padding:1.5mm 0; }
.toc { border:1.2px solid #8a1c1c; padding:2.5mm 3mm; margin:4mm 0 4mm; }
.toc h4 { font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:12pt; color:#8a1c1c;
          margin:0 0 1.5mm; text-align:left; }
.toc .row { display:flex; justify-content:space-between; font-size:10.5pt; line-height:1.6; color:#111; }
.toc .row .nm { font-weight:700; }
.toc .lead { font-size:10.5pt; line-height:1.7; margin-bottom:1.5mm; }
h2.sec { break-after:avoid; page-break-after:avoid; font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:18pt; color:#8a1c1c;
         border-bottom:2px solid #8a1c1c; margin:0 0 3mm; padding-bottom:1mm; }
.item { margin-bottom:2.8mm; break-inside:avoid; page-break-inside:avoid; }
.item h3 { font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:15.5pt; color:#8a1c1c;
           margin:0 0 1mm; line-height:1.55; }
.item.lead h3 { font-size:19pt; line-height:1.5; text-align:center; margin-bottom:2.5mm; }
.item.lead p { font-size:12.5pt; line-height:1.9; }
.item p { font-size:13.6pt; line-height:1.62; text-align:justify; margin:0 0 1mm; }
.item .src { font-size:9.5pt; color:#666; }
.item .lnk { font-size:9.5pt; color:#1565c0; }
.foot { position:absolute; bottom:7mm; left:15mm; right:15mm; display:flex; justify-content:space-between;
        font-size:9pt; color:#8a1c1c; border-top:1px solid #ccc; padding-top:1.5mm; }
#flow { position:absolute; left:-9999px; top:0; width:180mm; }
"""

JS = """
const ISSUE_NO = __ISSUE_NO__;
async function layoutPaper(){
  if (document.fonts && document.fonts.ready) { await document.fonts.ready; }
  const flow = document.getElementById('flow');
  const nodes = Array.from(flow.children);
  const pages = [];
  function newPage(first){
    const p = document.createElement('div');
    p.className = 'page';
    const c = document.createElement('div');
    c.className = 'content';
    if (first) {
      c.innerHTML = document.getElementById('p1head').innerHTML;
    }
    p.appendChild(c);
    document.body.appendChild(p);
    pages.push({el:p, content:c});
    return {el:p, content:c};
  }
  let cur = newPage(true);
  const secPage = {};
  const itemPage = {};
  let curSec = null;
  function overflow(el){
    return el.scrollHeight > el.clientHeight + 1;
  }
  for (const n of nodes){
    const kind = n.getAttribute('data-kind');
    const id = n.getAttribute('data-id');
    if (kind === 'sec') curSec = n.getAttribute('data-name');
    const probe = n.cloneNode(true);
    cur.content.appendChild(probe);
    if (overflow(cur.content) && cur.content.children.length > 1){
      cur.content.removeChild(probe);
      cur = newPage(false);
      cur.content.appendChild(probe);
    }
    if (kind === 'sec' && !(curSec in secPage)) secPage[curSec] = pages.length;
    if (kind === 'item') itemPage[id] = pages.length;
  }
  // fill TOC
  const toc = pages[0].el.querySelector('#tocrows');
  if (toc){
    let html = '';
    for (const k in secPage) html += '<div class="row"><span class="nm">' + k + '</span><span>' + toAr(secPage[k]) + ' ص</span></div>';
    html += '<div class="row"><span class="nm">صفحة المصادر</span><span>' + toAr(pages.length + 1) + ' ص</span></div>';
    toc.innerHTML = html;
  }
  // reflow fix: push blocks that paint past the content box onto the next page
  function overflows(c){
    const box = c.getBoundingClientRect();
    const kids = Array.from(c.children);
    if (!kids.length) return false;
    const lastEl = kids[kids.length-1];
    const last = lastEl.getBoundingClientRect();
    const mb = parseFloat(getComputedStyle(lastEl).marginBottom) || 0;
    return (last.bottom - mb) > box.bottom - 1;
  }
  for (let pass = 0; pass < 60; pass++){
    let moved = false;
    for (let i = 0; i < pages.length; i++){
      const c = pages[i].content;
      let guard = 0;
      while (overflows(c) && c.children.length > 1 && guard++ < 50){
        const last = c.lastElementChild;
        c.removeChild(last);
        if (!pages[i+1]) newPage(false);
        pages[i+1].content.insertBefore(last, pages[i+1].content.firstChild);
        moved = true;
      }
    }
    if (!moved) break;
  }
  // never leave a section heading orphaned at the foot of a page
  for (let pass = 0; pass < 10; pass++){
    let moved = false;
    for (let i = 0; i < pages.length; i++){
      const c = pages[i].content;
      const last = c.lastElementChild;
      if (last && last.getAttribute && last.getAttribute('data-kind') === 'sec' && c.children.length > 1){
        c.removeChild(last);
        if (!pages[i+1]) newPage(false);
        pages[i+1].content.insertBefore(last, pages[i+1].content.firstChild);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const pmEl = document.getElementById('pagemap');
  if (pmEl) pmEl.textContent = JSON.stringify({items: itemPage, secs: secPage, pages: pages.length});
  document.title = 'PAGES=' + pages.length + ' ' + pages.map(function(p,i){
    return (i+1) + ':' + (overflows(p.content) ? 'OVER' : 'ok');
  }).join(',');
  // sources page
  const sp = document.getElementById('srcpage');
  if (sp){
    const pg = newPage(false);
    pg.content.innerHTML = sp.innerHTML;
  }
  // footers + last page marker
  pages.forEach(function(p, i){
    const f = document.createElement('div');
    f.className = 'foot';
    f.innerHTML = '<span>الثقافية - مينا اليومية — العدد ' + ISSUE_NO + '</span><span>صفحة ' + toAr(i+1) + ' من ' + toAr(pages.length) + '</span>';
    p.el.appendChild(f);
  });
  pages[pages.length-1].el.classList.add('last');
  window.__pages = pages.length;
  window.__secPage = secPage;
  window.__itemPage = itemPage;
}
layoutPaper().catch(function(e){ document.title='ERR '+e.message; });
function toAr(n){ return String(n).replace(/[0-9]/g, function(d){ return '٠١٢٣٤٥٦٧٨٩'[+d]; }); }
"""


def esc(s):
    return (s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;'))


def main():
    d = json.load(open(ISSUE, encoding='utf-8'))
    byid = {i['id']: i for i in d['items']}
    sections = d['sections']
    lead_id = sections[0]['items'][0]
    lead = byid[lead_id]

    blocks = []
    for s in sections:
        blocks.append('<div data-kind="sec" data-name="%s"><h2 class="sec">%s</h2></div>'
                      % (esc(s['name']), esc(vocal.vocalise(s['name']))))
        for iid in s['items']:
            it = byid[iid]
            t = ar_num(vocal.vocalise(it['title']))
            b = ar_num(vocal.vocalise(it['body']))
            cls = 'item lead' if iid == lead_id else 'item'
            src = 'الْمَصْدَر: %s — %s' % (it['src'], ar_dt(it['src_date'], it['src_time']))
            blocks.append(
                '<div class="%s" data-kind="item" data-id="%s">'
                '<h3>%s</h3><p>%s</p>'
                '<div class="src">%s</div><a class="lnk" href="%s">رابط الخبر</a></div>'
                % (cls, iid, esc(t), esc(b), esc(vocal.vocalise(src)), esc(it['url'])))

    meta = ('<div class="meta"><span>الْعَدَد %s</span><span>%s</span>'
            '<span>%s</span><span>الثَّقَافَة وَالتُّرَاث</span></div>'
            % (ar_num(d.get('issue_no','١٦')), esc(d.get('weekday_ar','الْأَرْبِعَاء ٢٣ دِيسَمْبِر ٢٠٢٦')),
               esc(d.get('coptic_ar','١٤ كِيهْك ١٧٤٣'))))

    p1head = ('<div class="masthead"><h1>الثَّقَافِيَّة - مِينَا الْيَوْمِيَّة</h1>'
              '<div class="sub">مَعْلُومَة، وَقِصَّة، وَحِكْمَة، وَأَصْلُ كَلِمَة — كُلٌّ بِمَصْدَرِهِ</div></div>'
              + meta +
              '<div class="toc"><h4>في العدد</h4>'
              '<div class="lead">أَهَمّ خَبَر: ' + esc(vocal.vocalise(lead['title'])) + '</div>'
              '<div id="tocrows"></div></div>')

    from collections import Counter, OrderedDict
    src_count = OrderedDict()
    for it in d['items']:
        src_count.setdefault(it['src'], []).append(it)
    srows = []
    for name, its in src_count.items():
        srows.append('<div style="margin-bottom:6mm"><div class="row" style="font-size:15pt"><span class="nm">%s</span>'
                     '<span>%s خبر</span></div>' % (esc(vocal.vocalise(name)), ar_num(len(its))))
        for it in its:
            srows.append('<div style="font-size:13.5pt;line-height:2;margin-bottom:4.5mm">'
                         '• %s <span style="color:#1565c0;direction:ltr;display:inline-block">%s</span></div>'
                         % (esc(_short(ar_num(vocal.vocalise(it['title'])))), esc(it['url'])))
        srows.append('</div>')
    srcpage = ('<h2 class="sec">صَفْحَة الْمَصَادِر</h2>'
               '<p class="src" style="font-size:15pt;line-height:2.1">'
               'هَذَا الْعَدَد بُنِيَ مِنْ %s أَخْبَار مِنْ %s مَصَادِر، كُلّ خَبَرٍ مَنْسُوبٌ إِلَى '
               'مَصْدَرِهِ وَرَابِطِهِ. التَّغْطِيَة: مِنْ %s إِلَى %s.'
               '</p><div class="toc" style="margin-top:4mm">%s</div>'
               % (ar_num(len(d['items'])), ar_num(len(src_count)),
                  d.get('cover_from', '٢٢ ديسمبر ٢٠٢٦'), d.get('cover_to', '٢٣ ديسمبر ٢٠٢٦'), ''.join(srows)))

    html = ('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
            '<title>الثقافية - مينا اليومية — العدد ' + ar_num(d.get('issue_no', 16)) + '</title><style>' + CSS + '</style></head><body>'
            '<div id="p1head" style="display:none">' + p1head + '</div>'
            '<div id="srcpage" style="display:none">' + srcpage + '</div>'
            '<div id="pagemap" style="display:none"></div>'
            '<div id="flow">' + ''.join(blocks) + '</div>'
            '<script>' + JS.replace('__ISSUE_NO__', json.dumps(ar_num(d.get('issue_no', 16)), ensure_ascii=False)) + '</script></body></html>')
    open(HTML, 'w', encoding='utf-8').write(clean_urls(fix_names(html)))

    cmd = ['google-chrome', '--headless=new', '--no-sandbox', '--disable-gpu',
           '--no-pdf-header-footer', '--font-render-hinting=none',
           '--virtual-time-budget=20000', '--run-all-compositor-stages-before-draw',
           '--print-to-pdf=' + PDF, 'file://' + HTML]
    r = subprocess.run(cmd, capture_output=True, text=True)
    print('chrome rc', r.returncode)
    if r.returncode != 0:
        print(r.stderr[-1500:])
    if os.path.exists(PDF):
        print('pdf bytes', os.path.getsize(PDF))
    # vocalisation report
    tot_l = tot_m = 0
    for it in d['items']:
        for txt in (vocal.vocalise(it['title']), vocal.vocalise(it['body'])):
            c, n = vocal.coverage(txt)
            tot_l += n
            tot_m += round(c * n)
    print('vocalisation letters %d/%d = %.1f%%' % (tot_m, tot_l, 100.0 * tot_m / tot_l))


if __name__ == '__main__':
    main()
