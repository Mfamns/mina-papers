# -*- coding: utf-8 -*-
"""Arabic voice script from a content module: no links, no symbols, numbers in words."""
import importlib.util, re, sys, os

path = sys.argv[1]
spec = importlib.util.spec_from_file_location('content', path)
M = importlib.util.module_from_spec(spec); spec.loader.exec_module(M); C = M.C

AR = '٠١٢٣٤٥٦٧٨٩'
def to_latin_digits(s):
    return ''.join(str(AR.index(ch)) if ch in AR else ch for ch in s)

ones = ['','واحد','اتنين','تلاتة','أربعة','خمسة','ستة','سبعة','تمانية','تسعة']
tens = ['','عشرة','عشرين','تلاتين','أربعين','خمسين','ستين','سبعين','تمنين','تسعين']
teens = ['عشرة','حداشر','اتناشر','تلاتاشر','أربعتاشر','خمستاشر','ستاشر','سبعتاشر','تمنتاشر','تسعتاشر']
hund = ['','مية','ميتين','تلتمية','ربعمية','خمسمية','ستمية','سبعمية','تمنمية','تسعمية']
digit_names = ['صفر','واحد','اتنين','تلاتة','أربعة','خمسة','ستة','سبعة','تمانية','تسعة']

def below1000(n):
    h, t, u = n // 100, (n // 10) % 10, n % 10
    parts = []
    if h: parts.append(hund[h])
    if t == 1:
        parts.append(teens[u] if u else 'عشرة')
    else:
        if t: parts.append(tens[t])
        if u: parts.append(ones[u])
    return ' و'.join(parts)

def int_words(n):
    if n == 0: return 'صفر'
    parts = []
    for div, name, dual in ((10**9,'مليار','مليارين'), (10**6,'مليون','مليونين'), (1000,'ألف','ألفين')):
        q = n // div
        if q:
            if q in (1, 2): parts.append(dual)
            else: parts.append(below1000(q) + ' ' + name)
            n %= div
    if n: parts.append(below1000(n))
    return ' و'.join(parts)

def units_tens(n):
    if n < 11: return int_words(n)
    if n < 20: return teens[n - 10]
    t, u = n // 10, n % 10
    return (ones[u] + ' و' + tens[t]) if u else tens[t]

def hour_words(h, m):
    hh = int(to_latin_digits(h)); mm = int(to_latin_digits(m))
    hw = 'واحدة' if hh == 1 else int_words(hh)
    if mm == 0: return hw + ' بالظبط'
    return hw + ' و' + units_tens(mm) + ' دقيقة'

def num_words(tok):
    t = to_latin_digits(tok).replace('٬', '').replace(',', '')
    if '٫' in t or '.' in t:
        a, b = re.split('[٫.]', t, 1)
        out = int_words(int(a or 0)) + ' فاصلة'
        for d in b:
            if d.isdigit(): out += ' ' + digit_names[int(d)]
        return out
    if t.isdigit(): return int_words(int(t))
    return tok

LATIN = {
 'MIT':'إم آي تي','RNA':'آر إن إيه','DNA':'دي إن إيه','siRNA':'إس آي آر إن إيه',
 'shRNA':'إس إتش آر إن إيه','CRISPR':'كريسبر','API':'إيه بي إي','GPU':'جي بي يو','CPU':'سي بي يو',
 'AI':'إي آي','NASA':'ناسا','ESA':'إيسا','GPT':'جي بي تي','LLM':'إل إل إم','USB':'يو إس بي',
 'CVE':'سي في إي','TB':'تيرابايت','GB':'جيجابايت','nM':'نانومولار',
 'CAR':'كار','T':'تي','CAR-T':'كار تي','EGFRvIII':'إي جي إف آر في تلاتة','GD2':'جي دي اتنين','MUSE':'ميوز',
 'NASA':'ناسا','ESA':'إيسا',
 'RRN3':'آر آر إن تلاتة','TLR3':'تي إل آر تلاتة','IRF3':'آي آر إف تلاتة',
 'cGAS':'سي جي إيه إس','XP':'إكس بي','NF-κB':'إن إف كابا بي',
 'mRNA':'إم آر إن إيه','mRNA-LNP':'إم آر إن إيه إل إن بي',
}
LETTERS = {'A':'إيه','B':'بي','C':'سي','D':'دي','E':'إي','F':'إف','G':'جي','H':'إتش',
           'I':'آي','J':'جيه','K':'كيه','L':'إل','M':'إم','N':'إن','O':'أو','P':'بي',
           'Q':'كيو','R':'آر','S':'إس','T':'تي','U':'يو','V':'في','W':'دبليو','X':'إكس',
           'Y':'واي','Z':'زد'}
FALLBACK = set()

def spell_latin(tok):
    tok = tok.rstrip('.،')
    if tok in LATIN: return LATIN[tok]
    if tok.upper() in LATIN: return LATIN[tok.upper()]
    FALLBACK.add(tok)
    out = []
    for ch in tok:
        if ch.upper() in LETTERS: out.append(LETTERS[ch.upper()])
        elif ch.isdigit(): out.append(digit_names[int(ch)])
        elif ch in '-.': out.append(' ')
    return ' '.join(x for x in out if x)

GREEK = {'κ':'كابا','α':'ألفا','β':'بيتا','γ':'جاما','δ':'دلتا','Δ':'دلتا','μ':'ميو','π':'باي','σ':'سيجما'}

def speak(text):
    for g, a in GREEK.items(): text = text.replace(g, ' ' + a + ' ')
    text = text.replace('٪', ' في المية').replace('%', ' في المية')
    text = re.sub(r'([٠-٩]{1,2}):([٠-٩]{2})', lambda m: hour_words(m.group(1), m.group(2)), text)
    out = []; pos = 0
    pat = re.compile(r"[A-Za-z][A-Za-z0-9\.\-]*|[٠-٩0-9][٠-٩0-9٬٫]*")
    for m in pat.finditer(text):
        out.append(text[pos:m.start()])
        tok = m.group(0)
        if re.match(r'[A-Za-z]', tok):
            tail = '.' if tok.endswith('.') else ''
            out.append(' ' + spell_latin(tok) + tail + ' ')
        else: out.append(' ' + num_words(tok) + ' ')
        pos = m.end()
    out.append(text[pos:])
    s = ''.join(out)
    s = re.sub(r'ـ\s*', '', s).replace('«',' ').replace('»',' ').replace('(',' ').replace(')',' ')
    s = re.sub(r'[؛:،,]', '،', s)
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'،\s*،', '،', s)
    return s

lines = []
lines.append('نشرة أخبار العلوم والتكنولوجيا اليومية، مينا، عدد %s.' % int_words(int(to_latin_digits(str(C['issue'])))))
if C.get('standfirst'): lines.append(speak(C['standfirst']))
lines.append('أهم تلات أخبار.')
for it in C['top3']:
    lines.append(speak(it[0]) + '.')
    lines.append(speak(it[1]))
    lines.append('ليه يهمك؟ ' + speak(it[2]))
    if it[4]: lines.append('التعليق: ' + speak(it[4]))
for sec, items in C['sections']:
    lines.append('باب ' + speak(sec) + '.')
    for it in items:
        lines.append(speak(it[0]) + '.')
        lines.append(speak(it[1]))
        lines.append('ليه يهمك؟ ' + speak(it[2]))
        if it[4]: lines.append('التعليق: ' + speak(it[4]))
lines.append('ده كل حاجة في عدد النهاردة. نشوفكم بكرة.')
script = '\n\n'.join(x for x in lines if x.strip())
outdir = sys.argv[2] if len(sys.argv) > 2 else '.'
os.makedirs(outdir, exist_ok=True)
open(os.path.join(outdir, 'script.txt'), 'w', encoding='utf-8').write(script)
print('chars', len(script))
if FALLBACK: print('FALLBACK:', sorted(FALLBACK))
