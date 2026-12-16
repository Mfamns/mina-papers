import re, json, glob, os
DOM = re.compile(r'(https?://|www\.)', re.I)
TLD = re.compile(r'\.(com|net|org|io|gov|eg|info|co|ai|dev)\b', re.I)
def bad(w):
    w = w.strip()
    if not w: return True
    if DOM.search(w): return True
    if TLD.search(w): return True
    if w.lower() in ('com', 'net', 'org', 'io', 'gov', 'eg', 'info', 'co', 'ai', 'dev') : return True
    return False

def clean_words(words):
    out = []
    for w in words:
        if bad(w.get('w', '')): continue
        out.append(w)
    return out

def walk(d):
    n = 0
    for p in d['pages']:
        for b in p['blocks']:
            before = len(b['words'])
            b['words'] = clean_words(b['words'])
            n += before - len(b['words'])
    return n

total = 0
for f in sorted(glob.glob('sync/*.json')) + sorted(glob.glob('sync/*/[0-9]*.json')):
    try:
        d = json.load(open(f, encoding='utf-8'))
    except Exception:
        continue
    if 'pages' not in d: continue
    n = walk(d)
    if n:
        json.dump(d, open(f, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print('cleaned', f, n)
        total += n
print('total words removed', total)
