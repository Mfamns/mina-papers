import sys, re, html as H
src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()
s = re.sub(r'<span[^>]*class="tk"[^>]*>(.*?)</span>', r'\1', s, flags=re.S)
s = re.sub(r'<(script|style)[^>]*>.*?</\1>', ' ', s, flags=re.S)
s = re.sub(r'<(h1|h2|h3|h4)[^>]*>', '\n=== ', s)
s = re.sub(r'</(h1|h2|h3|h4)>', '\n', s)
s = re.sub(r'<br\s*/?>|</p>|</div>|</li>|</figcaption>|</tr>|</td>|</th>', '\n', s)
s = re.sub(r'<[^>]+>', '', s)
s = H.unescape(s)
lines = []
for ln in s.split('\n'):
    ln = re.sub(r'\s+', ' ', ln).strip(' \u200f\u200e')
    if not ln: continue
    if ln.startswith('==='):
        t = ln[3:].strip()
        if not t: continue
        lines.append('=== ' + t)
    else:
        lines.append(ln)
out = []
for ln in lines:
    if out and ln == out[-1]: continue
    out.append(ln)
open(dst, 'w', encoding='utf-8').write('\n\n'.join(out))
print('lines', len(out), 'chars', sum(len(x) for x in out))
