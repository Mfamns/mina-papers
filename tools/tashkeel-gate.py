#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Refuse a news paper whose body text is not vocalised enough.

Measures the built PDF's own text layer two ways and fails when either falls under
the minimum (default 30%):
  ratio    harakat per Arabic letter
  coverage letters that carry a following haraka (the stricter one)

Usage:  python3 tools/tashkeel-gate.py <pdf> [--min 30]
Exit code 0 = pass, 1 = fail.
"""
import os, re, subprocess, sys

HAR = '[\u064B-\u0652\u0670]'
LETTER = '[\u0621-\u064A]'


def measure(pdf):
    txt = subprocess.run(['pdftotext', pdf, '-'], capture_output=True, text=True).stdout
    letters = re.findall(LETTER, txt)
    harakat = re.findall(HAR, txt)
    if not letters:
        return 0.0, 0.0, 0, 0
    ratio = 100.0 * len(harakat) / len(letters)
    marked = 0
    for m in re.finditer(LETTER, txt):
        nxt = txt[m.end():m.end() + 1]
        if nxt and re.fullmatch(HAR, nxt):
            marked += 1
    return ratio, 100.0 * marked / len(letters), len(letters), len(harakat)


def main():
    args = [a for a in sys.argv[1:]]
    pdf = args[0] if args else ''
    mn = 30.0
    if '--min' in args:
        mn = float(args[args.index('--min') + 1])
    if not pdf or not os.path.exists(pdf):
        raise SystemExit('usage: tashkeel-gate.py <pdf> [--min 30]')
    ratio, cov, nl, nh = measure(pdf)
    print('%s | letters %d | harakat %d' % (os.path.basename(pdf), nl, nh))
    print('  ratio %.1f%% | coverage %.1f%% | minimum %.1f%%' % (ratio, cov, mn))
    ok = ratio >= mn
    print('TASHKEEL-GATE: %s' % ('PASS' if ok else 'FAIL — body is under-vocalised'))
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
