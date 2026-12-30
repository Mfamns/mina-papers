#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build the jobs paper: material JSON -> vocalised HTML -> PDF (headless Chrome)."""
import json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocal, nums

BASE = '/workspace/papers-23'
DATE = os.environ.get('JOBS_DATE', '2026-12-23')
DATE_LABEL = os.environ.get('JOBS_LABEL', 'الْخَمِيس ٢٤ دِيسَمْبِر ٢٠٢٦')
ISSUE_NO = os.environ.get('JOBS_NO', '١٤')
ONEPAGE = os.environ.get('JOBS_ONE_PAGE', '') == '1'
MAT = os.environ.get('JOBS_MAT', os.path.join(BASE, 'raw', 'jobs_2026-12-22-f3cf69c6.json'))
HTML = os.path.join(BASE, f'jobs-{DATE}.html')
PDF = os.path.join(BASE, f'jobs-{DATE}.pdf')

AR_DIGITS = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')
NAVY = '#1b2a3a'
ACCENT = '#445660'


def ar_num(s):
    return str(s).translate(AR_DIGITS)


CSS = """
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin:0; direction: rtl; font-family: 'Amiri','Noto Naskh Arabic',serif; color:#111; }
.page { width:210mm; height:296mm; padding:12mm 15mm 11mm; position:relative; overflow:hidden;
        background:#fff; page-break-after:always; break-after:page; }
.page.last { page-break-after:auto; break-after:auto; }
.page::before { content:''; position:absolute; left:36.8mm; top:76.8mm; width:136.3mm; height:136.3mm;
                background:url('church-img/wm.png') no-repeat center/contain; opacity:0.055; pointer-events:none; }
.page .content { position:relative; z-index:1; }
.page .foot { z-index:1; }
.content { height:273mm; overflow:hidden; }
.masthead { text-align:center; border-top:3px solid %(navy)s; padding-top:3mm; }
.masthead h1 { font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:30pt; color:%(navy)s; margin:0; line-height:1.3; }
.masthead .sub { font-size:12pt; color:%(accent)s; margin-top:1mm; }
.meta { display:flex; justify-content:space-between; align-items:center; font-size:10.5pt; color:#222;
        border-top:1.5px solid %(navy)s; border-bottom:1.5px solid %(navy)s; margin-top:3mm; padding:1.5mm 0; }
h2.sec { font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:13.5pt; color:%(navy)s;
         border-bottom:1px solid #bbb; margin:0 0 2mm; padding-bottom:1mm; text-align:center; }
.job { padding:0.4mm 0 0.4mm; border-bottom:1px solid #ddd; break-inside:avoid; page-break-inside:avoid; }
.job h3 { font-family:'Noto Sans Arabic',sans-serif; font-weight:800; font-size:11.8pt; color:%(navy)s; margin:0 0 1mm; }
.job .num { color:%(navy)s; font-weight:800; }
.job .line { font-size:9.4pt; line-height:1.32; color:#111; margin:0; }
.job .lnk { font-size:9.2pt; color:%(navy)s; }
.foot { position:absolute; bottom:7mm; left:15mm; right:15mm; display:flex; justify-content:space-between;
        font-size:9pt; color:%(navy)s; border-top:1px solid #ccc; padding-top:1.5mm; }
#flow { position:absolute; left:-9999px; top:0; width:180mm; }
""" % {'navy': NAVY, 'accent': ACCENT}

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
    if (first) c.innerHTML = document.getElementById('p1head').innerHTML;
    p.appendChild(c);
    document.body.appendChild(p);
    pages.push({el:p, content:c});
    return {el:p, content:c};
  }
  let cur = newPage(true);
  const usable = cur.content.clientHeight;
  for (const n of nodes){
    if (n.dataset && n.dataset.newpage === '1' && cur.content.children.length > 0){
      cur = newPage(false);
    }
    const probe = n.cloneNode(true);
    cur.content.appendChild(probe);
    if (cur.content.scrollHeight > usable && cur.content.children.length > 1){
      cur.content.removeChild(probe);
      cur = newPage(false);
      cur.content.appendChild(probe);
    }
  }
  for (let pass = 0; pass < 40; pass++){
    let moved = false;
    for (let i = 0; i < pages.length; i++){
      const c = pages[i].content;
      const box = c.getBoundingClientRect();
      const kids = Array.from(c.children);
      if (!kids.length) continue;
      const last = kids[kids.length-1].getBoundingClientRect();
      if (last.bottom > box.bottom - 1 && c.children.length > 1){
        const el = c.lastElementChild;
        c.removeChild(el);
        if (!pages[i+1]) newPage(false);
        pages[i+1].content.insertBefore(el, pages[i+1].content.firstChild);
        moved = true;
      }
    }
    if (!moved) break;
  }
  pages.forEach(function(p,i){
    const f = document.createElement('div');
    f.className = 'foot';
    f.innerHTML = '<span>أخبار وظائف مينا اليومية — العدد ' + ISSUE_NO + '</span><span>صفحة ' + toAr(i+1) + ' من ' + toAr(pages.length) + '</span>';
    p.el.appendChild(f);
  });
  pages[pages.length-1].el.classList.add('last');
  document.title = 'PAGES=' + pages.length;
}
function toAr(n){ return String(n).replace(/[0-9]/g, function(d){ return '٠١٢٣٤٥٦٧٨٩'[+d]; }); }
layoutPaper().catch(function(e){ document.title='ERR '+e.message; });
"""


HARAKAT = '\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0670'


FIXES = [('سَيَرْفُسُ', 'سِيرْفِس'), ('سَيَرْفُس', 'سِيرْفِس'), ('لِيَدُرْ', 'لِيدَر'), ('فَرَوْع', 'فُرُوع'),
         ('( ', ' ('), (' )', ') '), ('الاِسْتِقْبَال', 'الِاسْتِقْبَال'),
         ('G.R. P', 'G.R.P'), ('جَنِّيَّه', 'جِنِيه'), ('شَهْريا', 'شَهْرِيًّا'),
         ('آلاَف', 'آلَاف'), ('اِثْنَا عَشَّر', 'اِثْنَا عَشَر'), ('سنوَات', 'سَنَوَات')]


BASE_FIX = {'يناير': 'يَنَايِر', 'ألفين': 'أَلْفَيْن', 'ألفان': 'أَلْفَيْن', 'خمس': 'خَمْس', 'أربعمئة': 'أَرْبَعمِئَة', 'جنيه': 'جِنِيه', 'جنيّه': 'جِنِيه', 'جنية': 'جِنِيه', 'عشّر': 'عَشَر', 'عشر': 'عَشَر'}


def _split_salary(exp):
    """حقل الخبرة من المصدر بييجي أحيانًا جوّاه «الراتب : غير مذكور» أو «الراتب: 5000».
    القالب بيضيف سطر الراتب بنفسه، فبنفصل الجزء ده عن الخبرة ونرجّعه لوحده
    (لو حقل الراتب فاضي نستخدمه، ولو مليان نسيب المليان ونرمي المكرر)."""
    exp = (exp or '').strip()
    if 'الراتب' not in exp:
        return exp, ''
    m = re.search(r'\s*[·•\-–—]?\s*الراتب\s*[:\-–—]?\s*(.*)$', exp)
    tail = (m.group(1).strip(' ·•-–—،') if m else '')
    head = re.split(r'\s*[·•\-–—]?\s*الراتب\s*[:\-–—]?', exp)[0]
    return head.strip(' ·•-–—،'), tail


def _fix_words(t):

    for a, b in FIXES:
        t = t.replace(a, b)
    t = re.sub(r'([^\s(])\(', r'\1 (', t)
    out = []
    for w in t.split(' '):
        base = re.sub(r'[\u064B-\u0652\u0670]', '', w)
        if base in BASE_FIX:
            w = BASE_FIX[base]
        out.append(w)
    t = ' '.join(out)
    return re.sub(r'\s{2,}', ' ', t)


def _clean_dash(t):
    t = str(t).replace('—', '، ').replace('–', '، ')
    t = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', t)
    return re.sub(r'\s+', ' ', t).strip()


def _no_final_haraka(t):
    out = []
    for w in t.split(' '):
        i = len(w) - 1
        while i >= 0 and w[i] in HARAKAT:
            i -= 1
        j = i + 1
        while j < len(w) and w[j] in HARAKAT:
            j += 1
        out.append(w[:i + 1] + w[j:])
    t = ' '.join(out)
    return re.sub(r'[\u064B-\u0652\u0670](?=[\u060C.,!?;:\-\)]|$)', '', t)


def esc(s):
    return (s or '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')



def build_html(sections, jobs):
    """sections: [(name, [job,...]), ...] -> writes HTML, prints PDF."""
    def clean(t):
        return _fix_words(_no_final_haraka(vocal.vocalise(nums.to_words_text(_clean_dash(t)))))

    blocks = []
    for si, (name, group) in enumerate(sections):
        if not group:
            continue
        attr = ' data-newpage="1"' if (si > 0 and len(group) and not ONEPAGE) else ''
        blocks.append('<div%s><h2 class="sec">%s</h2></div>' % (attr, esc(clean(name))))
        for j in group:
            sal = (j.get('salary') or '').strip()
            if not sal or sal.lower().startswith('confidential'):
                sal = 'غير مذكور'
            exp, sal_x = _split_salary(j.get('experience'))
            if sal_x and (not sal or sal == 'غير مذكور'):
                sal = sal_x
            body = '<div class="job"><h3>%s</h3>' % esc(clean(j['title']))
            comp = (j.get('company') or '').strip()
            if comp.lower() == 'confidential':
                comp = 'شركة لم تُعلن'
            body += '<p class="line">%s</p>' % esc(clean('%s · %s' % (comp, j.get('location', ''))))
            if exp:
                body += '<p class="line">%s</p>' % esc(clean(exp))
            body += '<p class="line">%s</p>' % esc(clean('الراتب %s' % sal))
            if j.get('link'):
                body += '<a class="lnk" href="%s">%s</a>' % (esc(j['link']), esc(j['link']))
            body += '</div>'
            blocks.append(body)
    meta = ('<div class="meta"><span>الْعَدَد ' + ISSUE_NO + '</span><span>' + DATE_LABEL +
            '</span><span>وَظَائِف مَنْشُورَة الْيَوْم</span></div>')
    p1head = ('<div class="masthead"><h1>أَخْبَار وَظَائِف مِينَا الْيَوْمِيَّة</h1>'
              '<div class="sub">كُلّ وَظِيفَة بِمَصْدَرِهَا وَرَابِطِهَا</div></div>' + meta)
    html = ('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
            '<title>أخبار وظائف مينا اليومية — العدد ' + ISSUE_NO + '</title><style>' + CSS + '</style></head><body>'
            '<div id="p1head" style="display:none">' + p1head + '</div>'
            '<div id="flow">' + ''.join(blocks) + '</div>'
            '<script>' + JS.replace('__ISSUE_NO__', json.dumps(ISSUE_NO, ensure_ascii=False)) + '</script></body></html>')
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
        print('pdf', PDF, os.path.getsize(PDF), 'bytes')


def main():
    mat = json.load(open(MAT, encoding='utf-8'))
    jobs = mat['items'] if isinstance(mat, dict) else mat
    acc = [j for j in jobs if 'القاهرة' in (j.get('city_hashtag') or '')]
    other = [j for j in jobs if 'الغردقة' in (j.get('city_hashtag') or '')]
    if not acc or not other:
        acc = [j for j in jobs if 'القاهرة' in j['location']]
        other = [j for j in jobs if 'البحر الأحمر' in j['location']]
    remote = [j for j in jobs if j not in acc and j not in other]
    sections = [('مُحَاسَبَة وَمَالِيَّة وَتَدْقِيق', acc), ('وَظَائِف الْغَرْدَقَة وَالْبَحْر الْأَحْمَر', other),
                ('وَظَائِف عَنْ بُعْد', remote)]

    def clean(t):
        return _fix_words(_no_final_haraka(vocal.vocalise(nums.to_words_text(_clean_dash(t)))))

    lines = []
    for name, group in sections:
        for j in group:
            lines.append(clean(j['title']))
            comp = j.get('company', '')
            if (comp or '').strip().lower() == 'confidential':
                comp = 'شركة لم تُعلن'
            loc = j.get('location', '')
            city = loc.split('،')[0].strip()
            if city and city in comp:
                comp = comp.split(city)[0].strip(' ،-')
            lines.append(clean('%s · %s' % (comp, loc) if comp else loc))
            sal = (j.get('salary') or '').strip()
            if not sal or sal.lower().startswith('confidential'):
                sal = 'غير مذكور'
            exp, sal_x = _split_salary(j.get('experience'))
            if sal_x and (not sal or sal == 'غير مذكور'):
                sal = sal_x
            if exp:
                lines.append(clean(exp))
            lines.append(clean('الراتب %s' % sal))
    script = '\n\n'.join(lines) + '\n'
    open(os.path.join(BASE, f'jobs-{DATE}-script.txt'), 'w', encoding='utf-8').write(script)
    build_html(sections, jobs)
    cov, tot = vocal.coverage(script)
    print('script words', len(script.split()), '| vocalisation %.1f%%' % (cov * 100))
    # paper vocalisation
    all_text = ' '.join(vocal.vocalise(j['title']) for j in jobs)
    c2, t2 = vocal.coverage(all_text)
    print('paper titles vocalisation %.1f%%' % (c2 * 100))


if __name__ == '__main__':
    main()
