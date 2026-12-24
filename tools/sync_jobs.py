#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build sync/jobs-<date>.json from the recorded narration (single audio file)."""
import json, os, re

BASE = '/workspace/papers-23'
DATE = os.environ.get('JOBS_DATE', '2026-12-24')
SCRIPT = os.environ.get('JOBS_SCRIPT', os.path.join(BASE, f'jobs-{DATE}-script.txt'))
DURATION = float(os.environ.get('JOBS_DURATION', '0') or 0)
NPAGES = int(os.environ.get('JOBS_PAGES', '1'))
TITLE = os.environ.get('JOBS_TITLE', 'العدد الخامس عشر')
SIL = os.environ.get('JOBS_SIL', '/tmp/sil.txt')
HAR = re.compile('[\u064B-\u0652\u0670]')


def weight(w):
    return max(1.0, len(HAR.sub('', w))) + 0.6


def silences(path):
    ev = [l.split(': ') for l in open(path) if l.strip()]
    out, cur = [], None
    for k, v in ev:
        if k.endswith('start'):
            cur = float(v)
        elif cur is not None:
            out.append((cur, float(v)))
            cur = None
    return [(a + b) / 2 for a, b in out]


def main():
    if DURATION <= 0:
        raise SystemExit('set JOBS_DURATION')
    text = open(SCRIPT, encoding='utf-8').read()
    blocks = [b.strip() for b in re.split(r'\n\s*\n', text) if b.strip()]
    flat = []
    for i, b in enumerate(blocks):
        flat.append(('head' if i % 4 == 0 else 'p', b))
    W = sum(weight(w) for _, b in flat for w in b.split())
    cum, bounds = 0.0, []
    for _, b in flat:
        cum += sum(weight(w) for w in b.split())
        bounds.append(DURATION * cum / W)
    sil = silences(SIL) if os.path.exists(SIL) else []
    snapped = []
    for t in bounds:
        cand = [s for s in sil if abs(s - t) <= 2.5]
        s = min(cand, key=lambda x: abs(x - t)) if cand else t
        if snapped and s <= snapped[-1]:
            s = snapped[-1] + 0.05
        snapped.append(s)
    snapped[-1] = DURATION
    words_out = []
    t = 0.0
    for (kind, b), end in zip(flat, snapped):
        words = b.split()
        bw = sum(weight(w) for w in words)
        span = max(0.0, end - t)
        wl, tt = [], t
        for w in words:
            d = span * weight(w) / bw
            wl.append({'w': w, 't0': round(tt, 2), 't1': round(tt + d, 2)})
            tt += d
        if wl:
            wl[-1]['t1'] = round(end, 2)
        words_out.append({'type': kind, 'words': wl})
        t = end
    allw = [w for b in words_out for w in b['words']]
    back = sum(1 for a, b in zip(allw, allw[1:]) if b['t0'] < a['t0'] - 0.001)
    pages = [{'n': 1, 'blocks': words_out}]
    for n in range(2, NPAGES + 1):
        pages.append({'n': n, 'blocks': []})
    sync = {'id': f'jobs-{DATE}', 'title': TITLE, 'section': 'jobs',
            'audio': f'jobs-{DATE}.mp3', 'duration': DURATION, 'pages': pages,
            'syncStats': {'words': len(allw), 'pages': NPAGES, 'backwards': back,
                          'endsAt': allw[-1]['t1']}}
    os.makedirs(os.path.join(BASE, 'sync'), exist_ok=True)
    out = os.path.join(BASE, 'sync', f'jobs-{DATE}.json')
    json.dump(sync, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('written', out, os.path.getsize(out), 'bytes')
    print('stats', sync['syncStats'])


if __name__ == '__main__':
    main()
