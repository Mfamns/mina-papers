#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Append one narrated page to an existing sync file (daily papers)."""
import json, os, re, sys
BASE = '/workspace/papers-23'
DATE = os.environ.get('SYNC_DATE', '2026-12-25')
TEXT = os.environ.get('SYNC_TEXT', '')          # blocks separated by blank lines
START = float(os.environ.get('SYNC_START', '0'))  # where the new audio starts
DUR = float(os.environ.get('SYNC_DUR', '0'))      # duration of the new audio
PAGE = int(os.environ.get('SYNC_PAGE', '0'))      # page number to append (0 = next)
SIL = os.environ.get('SYNC_SIL', '/tmp/sil2.txt')
HAR = re.compile('[\u064B-\u0652\u0670]')

def weight(w):
    return max(1.0, len(HAR.sub('', w))) + 0.6

def silences(path):
    if not os.path.exists(path):
        return []
    ev = [l.split(': ') for l in open(path) if l.strip()]
    out, cur = [], None
    for k, v in ev:
        if k.endswith('start'):
            cur = float(v)
        elif cur is not None:
            out.append((cur + float(v)) / 2)
            cur = None
    return out

def main():
    if not TEXT or DUR <= 0:
        raise SystemExit('set SYNC_TEXT and SYNC_DUR')
    path = os.path.join(BASE, 'sync', f'daily-{DATE}.json')
    sync = json.load(open(path, encoding='utf-8'))
    blocks = [b.strip() for b in re.split(r'\n\s*\n', open(TEXT, encoding='utf-8').read()) if b.strip()]
    pno = PAGE or (max(p['n'] for p in sync['pages']) + 1)
    sil = [s for s in silences(SIL) if s > START - 1]
    wsum = sum(weight(w) for b in blocks for w in b.split()) or 1.0
    cum, bounds = 0.0, []
    for b in blocks:
        cum += sum(weight(w) for w in b.split())
        bounds.append(START + DUR * cum / wsum)
    snapped = []
    for bt in bounds:
        cand = [s for s in sil if abs(s - bt) <= 2.0]
        s = min(cand, key=lambda x: abs(x - bt)) if cand else bt
        if snapped and s <= snapped[-1]:
            s = snapped[-1] + 0.05
        snapped.append(s)
    snapped[-1] = START + DUR
    out, tt = [], START
    for i, (b, end) in enumerate(zip(blocks, snapped)):
        words = b.split()
        bw = sum(weight(w) for w in words) or 1.0
        span = max(0.0, end - tt)
        wl, wt = [], tt
        for w in words:
            d = span * weight(w) / bw
            wl.append({'w': w, 't0': round(wt, 2), 't1': round(wt + d, 2)})
            wt += d
        if wl:
            wl[-1]['t1'] = round(end, 2)
        out.append({'type': 'head' if i == 0 else 'p', 'words': wl})
        tt = end
    sync['pages'] = [p for p in sync['pages'] if p['n'] != pno]
    sync['pages'].append({'n': pno, 'blocks': out})
    sync['pages'].sort(key=lambda p: p['n'])
    sync['duration'] = round(START + DUR, 2)
    flat = [w for p in sync['pages'] for b in p['blocks'] for w in b['words']]
    sync['syncStats'] = {'words': len(flat), 'pages': len(sync['pages']),
                         'backwards': sum(1 for a, b in zip(flat, flat[1:]) if b['t0'] < a['t0'] - 0.001),
                         'endsAt': flat[-1]['t1'] if flat else 0}
    json.dump(sync, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('wrote', path, os.path.getsize(path), 'bytes')
    print('stats', sync['syncStats'], 'page', pno, 'blocks', len(out))

if __name__ == '__main__':
    main()
