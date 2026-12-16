import re, sys, os, json, glob

URL_RE = re.compile(r'(https?://\S+|www\.\S+|\b[a-z0-9][a-z0-9\-]{1,40}\s?\.\s?(com|net|org|io|gov|eg|info|co)\b(?:/\S*)?)', re.I)

def clean_text(t):
    # URLs with spaces around dots (as displayed)
    t2 = re.sub(r'(https?://)\s*', r'\1', t)
    t2 = URL_RE.sub('', t2)
    t2 = re.sub(r'\(\s*\)', '', t2)
    t2 = re.sub(r'[ \t]{2,}', ' ', t2)
    return t2

def clean_html(s):
    parts = re.split(r'(<[^>]+>)', s)
    out = []
    for p in parts:
        if p.startswith('<'):
            out.append(p)
        else:
            out.append(clean_text(p))
    return ''.join(out)

changed = 0
for f in sorted(glob.glob('text/*.html')):
    s = open(f, encoding='utf-8').read()
    n = clean_html(s)
    if n != s:
        open(f, 'w', encoding='utf-8').write(n)
        changed += 1
        print('html cleaned', f)
print('html files changed', changed)
