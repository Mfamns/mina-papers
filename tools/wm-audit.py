#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Render-based watermark audit (asset-agnostic).

The watermark is CSS/vector art, not an embedded image, so counting images proves
nothing. This renders the built HTML twice — once as-is and once with the watermark
layer switched off — and compares the central band of every page. If the page really
carries a watermark the two renders differ there; a bare page renders identically.

    python3 tools/wm-audit.py <built>.html [--min-delta 3] [--dpi 60]
"""
import os, re, subprocess, sys, tempfile
from PIL import Image

WM_RULE = re.compile(r'\.page::before\s*\{[^}]*\}', re.S)
CHROME = ['google-chrome', '--headless=new', '--no-sandbox', '--disable-gpu',
          '--no-pdf-header-footer', '--virtual-time-budget=15000']


def render(html_path, pdf_path):
    subprocess.run(CHROME + ['--print-to-pdf=' + pdf_path, 'file://' + html_path],
                   capture_output=True)


def central_mean(pdf, dpi):
    out = []
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(['pdftoppm', '-r', str(dpi), '-gray', '-png', pdf, os.path.join(td, 'p')],
                       check=True, capture_output=True)
        for name in sorted(os.listdir(td)):
            im = Image.open(os.path.join(td, name)).convert('L')
            w, h = im.size
            c = im.crop((int(w * .22), int(h * .25), int(w * .78), int(h * .78)))
            px = list(c.getdata())
            out.append(sum(px) / len(px))
    return out


def main():
    args = sys.argv[1:]
    mn = 3.0
    dpi = 60
    if '--min-delta' in args:
        i = args.index('--min-delta'); mn = float(args[i + 1]); args = args[:i] + args[i + 2:]
    if '--dpi' in args:
        i = args.index('--dpi'); dpi = int(args[i + 1]); args = args[:i] + args[i + 2:]
    if not args:
        raise SystemExit('usage: wm-audit.py <built>.html> [--min-delta 3] [--dpi 60]')
    html = os.path.abspath(args[0])
    src = open(html, encoding='utf-8').read()
    stripped = WM_RULE.sub('.page::before{content:none;display:none}', src)
    if stripped == src:
        print('WARNING: no .page::before rule found — template may draw the watermark another way')
    with tempfile.TemporaryDirectory() as td:
        off = os.path.join(td, 'off.html')
        open(off, 'w', encoding='utf-8').write(stripped)
        on_pdf = os.path.join(td, 'on.pdf')
        off_pdf = os.path.join(td, 'off.pdf')
        render(html, on_pdf)
        render(off, off_pdf)
        a = central_mean(on_pdf, dpi)
        b = central_mean(off_pdf, dpi)
    rows, thin = [], []
    for i, (x, y) in enumerate(zip(a, b), 1):
        d = y - x
        rows.append('p%d=%.1f' % (i, d))
        if d < mn:
            thin.append(i)
    print('%-28s pages %d | central-grey delta %s' % (os.path.basename(html), len(a), ' '.join(rows)))
    print('%-28s watermark %d/%d%s' % ('', len(a) - len(thin), len(a),
                                       '' if not thin else ' — missing on: %s' % thin))
    sys.exit(1 if thin else 0)


if __name__ == '__main__':
    main()
