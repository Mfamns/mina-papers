#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Refuse a paper whose printed words are not vocalised enough.

Measured on the built HTML — what is actually printed — as the share of Arabic words
that carry at least one haraka. The PDF text layer splits harakat into separate glyph
runs and always under-reports, so it is not used (that is why this gate moved off PDFs).

Out of the denominator, same as preflight.py:
  printed URLs · single-letter markers (م/ص) · «ال»+digit markers · the words the owner
  ruled out on 25 Dec 2026 (آل, and words the source article itself cut).

Usage:  python3 tools/tashkeel-gate.py <built>.html [--min 95]
Exit code 0 = pass, 1 = fail.
"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('preflight', os.path.join(HERE, 'preflight.py'))
pf = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pf)


def main():
    args = sys.argv[1:]
    if not args:
        raise SystemExit('usage: tashkeel-gate.py <built>.html [--min 95]')
    path = args[0]
    mn = 95.0
    if '--min' in args:
        mn = float(args[args.index('--min') + 1])
    if not os.path.exists(path):
        raise SystemExit('no such file: ' + path)
    if path.lower().endswith('.pdf'):
        raise SystemExit('pass the built HTML, not the PDF — the PDF text layer '
                         'splits harakat into fake words and under-reports')
    _raw, text = pf.html_text(path)
    n, m, pct, skipped = pf.tashkeel(text)
    print('%s | words %d | marked %d | excluded %d' % (os.path.basename(path), n, m, skipped))
    print('  word tashkeel %.1f%% | minimum %.1f%%' % (pct, mn))
    ok = pct >= mn
    print('TASHKEEL-GATE: %s' % ('PASS' if ok else 'FAIL — the printed words are under-vocalised'))
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
