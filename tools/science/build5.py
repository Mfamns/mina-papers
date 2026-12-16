# -*- coding: utf-8 -*-
"""بناء عدد العلوم والتكنولوجيا: content module -> news5.html + sources5.html"""
import importlib.util, os, re, sys, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
HARAKAT = '\u064B-\u0652\u0670\u0640'
AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'

COPTIC_MONTHS = ['توت','بابه','هاتور','كيهك','طوبه','أمشير','برمهات','برموده','بشنس','بؤونه','أبيب','مسرى','نسيء']
COPTIC_NY = {2026: datetime.date(2026, 9, 11), 2027: datetime.date(2027, 9, 11)}

def coptic_date(iso):
    d = datetime.date.fromisoformat(iso)
    start = COPTIC_NY[d.year] if d.month >= 9 else COPTIC_NY[d.year - 1]
    year = 1743 if d >= COPTIC_NY[2026] else 1742
    off = (d - start).days
    if off < 0:
        off += 365; year -= 1
    m, day = divmod(off, 30)
    if m >= 12:
        return '%s نسيء' % ar_digits(str(day + 1)), year
    return '%s %s' % (ar_digits(str(day + 1)), COPTIC_MONTHS[m]), year

def ar_digits(text):
    out = []
    for tok in re.split(r'(\s+)', str(text)):
        if re.search(r'[A-Za-z]', tok):
            out.append(tok)
        else:
            out.append(tok.translate({ord(str(i)): AR_DIGITS[i] for i in range(10)}))
    return ''.join(out)

def isolate_latin(html):
    def rep(m):
        return '<span class="lat">%s</span>' % m.group(0)
    parts = re.split(r'(<[^>]+>)', html)
    for i, p in enumerate(parts):
        if p and not p.startswith('<'):
            parts[i] = re.sub(r'[A-Za-z\u0370-\u03FF][A-Za-z0-9\u0370-\u03FF\.\-_/\u2010\u2011\u2013]*', rep, p)
    return ''.join(parts)

def tashkeel_two_colour(html):
    from mishkal.tashkeel import TashkeelClass
    T = TashkeelClass(); cache = {}
    parts = re.split(r'(<[^>]+>)', html)
    for i, p in enumerate(parts):
        if not p or p.startswith('<'):
            continue
        if not re.search(r'[\u0621-\u064A]', p):
            continue
        out = []
        for tok in re.split(r'(\s+)', p):
            if not tok or tok.isspace():
                out.append(tok); continue
            if not re.fullmatch(r'[\u0621-\u064A]{3,}', tok):
                out.append(tok); continue
            if tok in cache:
                d = cache[tok]
            else:
                try:
                    d = T.tashkeel(tok).strip()
                except Exception:
                    d = tok
                d = re.sub('[' + HARAKAT + ']+$', '', d)
                if re.sub('[' + HARAKAT + ']', '', d) != tok:
                    d = tok
                cache[tok] = d
            out.append(d)
        txt = ''.join(out)
        parts[i] = re.sub('([' + HARAKAT + '])', r'<span class="tk">\1</span>', txt)
    return ''.join(parts)

def wrap_nums(html):
    parts = re.split(r'(<[^>]+>)', html)
    for i, p in enumerate(parts):
        if p and not p.startswith('<'):
            parts[i] = re.sub(r'([٠-٩]+(?:٫[٠-٩]+)?)', r'<span class="num">\1</span>', p)
    return ''.join(parts)

def fmt(html):
    return wrap_nums(tashkeel_two_colour(isolate_latin(html)))

CSS = """
@page { size: A4; margin: 12mm 11mm 20mm 11mm; }
* { box-sizing: border-box; }
html, body { margin:0; padding:0; }
body { font-family:'Noto Naskh Arabic', serif; direction:rtl; color:#111111; background:#fffdf9;
       font-weight:700; font-size:20pt; line-height:1.72; hyphens:none; }
a { color:#7a1414; text-decoration:underline; text-decoration-style:dotted; }
a .dom, .src a .dom { text-decoration:none; }
.tk { color:#9C3B4A; }
.num { font-family:'Noto Naskh Arabic', serif; font-weight:700; }
.lat { direction:ltr; unicode-bidi:isolate; white-space:nowrap; }
.masthead { border-bottom:3pt double #111111; padding-bottom:4mm; margin-bottom:5mm; }
.kicker { font-family:'Noto Kufi Arabic', sans-serif; font-size:15pt; letter-spacing:0.06em;
          color:#9C3B4A; text-align:center; font-weight:700; }
h1, .hl { color:#1F3864; font-family:'Noto Kufi Arabic', sans-serif; font-weight:800;
          font-size:34pt; line-height:1.22; text-align:center; margin:3mm 0 2mm; }
.masthead h1 { font-size:36pt; margin:1mm 0 2mm; }
.date-line { text-align:center; font-size:15pt; color:#3a332b; margin-top:1mm; }
.standfirst { font-size:16pt; text-align:center; color:#3a332b; margin:3mm 0 0; }
.bar { background:#111111; color:#fffdf9; font-family:'Noto Kufi Arabic', sans-serif;
       font-size:18pt; font-weight:700; padding:1.6mm 3mm; margin:4mm 0 2mm; }
.bar span { color:#fffdf9; }
.sec-title { font-family:'Noto Kufi Arabic', sans-serif; color:#9C3B4A; font-size:22pt;
             font-weight:800; margin:5mm 0 1mm; padding-top:2mm; border-top:2pt solid #111111;
             break-after:avoid; break-inside:avoid; }
h1, h2, h3 { break-inside:avoid; break-after:avoid; }
.item { break-inside:auto; margin-bottom:3mm; }
.body p { margin:0 0 2mm; text-align:justify; }
.why { background:#f4efe6; border-right:3pt solid #9C3B4A; padding:1.2mm 3mm; margin:0 0 1.2mm;
       font-size:18pt; direction:rtl; text-align:right; break-inside:avoid; }
.why-text { direction:rtl; text-align:justify; }
.why-label { display:block; font-family:'Noto Kufi Arabic', sans-serif; font-weight:700;
             color:#9C3B4A; margin:0 0 0.8mm; break-after:avoid; }
.cap { font-size:18pt; margin:0 0 1.4mm; text-align:justify; }
.src { font-size:14.5pt; color:#4a423a; margin:0; font-family:'Noto Kufi Arabic', sans-serif; }
.dom { color:#6a6055; direction:ltr; unicode-bidi:embed; }
.src-title { font-family:'Noto Kufi Arabic', sans-serif; font-size:30pt; color:#111111;
             text-align:right; margin:0 0 2mm; }
.src-intro { font-size:15pt; color:#3a332b; margin:0 0 3mm; }
.colophon { margin-top:6mm; padding-top:2mm; border-top:1pt solid #111111;
            font-family:'Noto Kufi Arabic', sans-serif; font-size:14.5pt; color:#4a423a;
            text-align:left; line-height:1.7; }
table.srcs { width:100%; border-collapse:collapse; font-size:14.5pt; }
table.srcs th { background:#111111; color:#fffdf9; font-family:'Noto Kufi Arabic', sans-serif;
                padding:1.4mm 2mm; font-size:14.5pt; text-align:right; }
table.srcs td { border-bottom:0.6pt solid #c9bfae; padding:1.2mm 2mm; vertical-align:top; }
table.srcs td.u { direction:ltr; unicode-bidi:embed; text-align:left; font-size:14pt;
                  word-break:break-all; }
"""

def item_html(it):
    head, body, why, srcs, comment = it[0], it[1], it[2], it[3], it[4]
    p = ['<div class="item">']
    p.append('<h2 class="hl">%s</h2>' % fmt(head))
    p.append('<div class="body">')
    for para in [x for x in re.split(r'\n+', body) if x.strip()]:
        p.append('<p>%s</p>' % fmt(para.strip()))
    p.append('</div>')
    p.append('<div class="why"><span class="why-label">ليه يهمك؟</span>'
             '<div class="why-text">%s</div></div>' % fmt(why))
    if comment:
        p.append('<p class="cap">التعليق: %s</p>' % fmt(comment))
    links = ' ، '.join('<a href="%s">%s <span class="dom">%s</span></a>' % (u, n, d) for n, u, d in srcs)
    p.append('<p class="src">المصدر: %s</p>' % links)
    p.append('</div>')
    return ''.join(p)

def build(C):
    cop, cyear = coptic_date(C['iso'])
    date_line = '%s ، %s %s' % (ar_digits(C['date_full']), cop, ar_digits(str(cyear)))
    body = []
    body.append('<div class="masthead">'
                '<div class="kicker">نشرة يومية ، العدد %s</div>' % ar_digits(str(C['issue'])) +
                '<h1>نشرة أخبار العلوم والتكنولوجيا اليومية - مينا</h1>'
                '<div class="date-line">%s</div>' % date_line +
                (('<div class="standfirst">%s</div>' % fmt(C['standfirst'])) if C.get('standfirst') else '') +
                '</div>')
    body.append('<div class="bar"><span>أهم ٣ أخبار</span></div>')
    for it in C['top3']:
        body.append(item_html(it))
    for sec, items in C['sections']:
        body.append('<div class="sec-title">%s</div>' % fmt(sec))
        for it in items:
            body.append(item_html(it))
    doc = ('<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>%s</style>'
           '<body>%s</body></html>' % (CSS, ''.join(body)))

    rows = []
    n = 0
    for it in C['top3']:
        for nm, u, d in it[3]:
            n += 1
            rows.append('<tr><td>%s</td><td>%s</td><td class="u"><a href="%s">%s</a></td></tr>'
                        % (ar_digits(str(n)), fmt(nm), u, u))
    for sec, items in C['sections']:
        for it in items:
            for nm, u, d in it[3]:
                n += 1
                rows.append('<tr><td>%s</td><td>%s</td><td class="u"><a href="%s">%s</a></td></tr>'
                            % (ar_digits(str(n)), fmt(nm), u, u))
    src_inner = ('<div class="src-title">صفحة المصادر</div>'
                 '<div class="src-intro">كل خبر في هذا العدد مكتوب جنبه اسم المصدر واللينك الكامل.</div>'
                 '<table class="srcs"><thead><tr><th>#</th><th>المصدر</th><th>اللينك الكامل</th></tr></thead>'
                 '<tbody>%s</tbody></table>' % ''.join(rows))
    if C.get('audio'):
        colo = ('<div class="colophon"><div>العدد %s: صدر: %s</div><div>الصوت: نحو %s</div></div>'
                % (ar_digits(str(C['issue'])), ar_digits(C['date_full']), C['audio']))
        src_inner += wrap_nums(tashkeel_two_colour(isolate_latin(colo)))
    src_doc = ('<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>%s</style>'
               '<body>%s</body></html>' % (CSS, src_inner))
    full = doc.replace('</body>',
        src_inner.replace('<div class="src-title">',
            '<div class="src-title" style="margin-top:7mm;border-top:2pt solid #111111;padding-top:3mm;">', 1)
        + '</body>')
    open(os.path.join(HERE, 'full5.html'), 'w', encoding='utf-8').write(full)
    open(os.path.join(HERE, 'news5.html'), 'w', encoding='utf-8').write(doc)
    open(os.path.join(HERE, 'sources5.html'), 'w', encoding='utf-8').write(src_doc)
    web = doc.replace('</body>', src_inner + '</body>')
    open('/downloads/tech-out.html', 'w', encoding='utf-8').write(web)
    print('built html ok | coptic:', cop)

if __name__ == '__main__':
    path = sys.argv[1]
    spec = importlib.util.spec_from_file_location('content', path)
    M = importlib.util.module_from_spec(spec); spec.loader.exec_module(M)
    build(M.C)
