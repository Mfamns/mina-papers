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
SPLIT = [int(x) for x in os.environ.get('JOBS_SPLIT', '').split(',') if x.strip()]
SEGS = [float(x) for x in os.environ.get('JOBS_SEGS', '').split(',') if x.strip()]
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
    # page grouping: SPLIT gives block counts per page (from the paper's own pagination),
    # SEGS gives each page's audio duration. Without them everything is one page.
    if SPLIT and sum(SPLIT) == len(flat) and SEGS and len(SEGS) == len(SPLIT):
        groups, i = [], 0
        for n in SPLIT:
            groups.append(flat[i:i + n])
            i += n
        seg = SEGS
    else:
        groups, seg = [flat], [DURATION]
    pages = []
    t = 0.0
    for pi, grp in enumerate(groups):
        dur = seg[pi]
        wsum = sum(weight(w) for _, b in grp for w in b.split()) or 1.0
        cum, bounds = 0.0, []
        for _, b in grp:
            cum += sum(weight(w) for w in b.split())
            bounds.append(t + dur * cum / wsum)
        snapped = []
        for bt in bounds:
            cand = [s for s in sil if abs(s - bt) <= 2.5]
            s = min(cand, key=lambda x: abs(x - bt)) if cand else bt
            if snapped and s <= snapped[-1]:
                s = snapped[-1] + 0.05
            snapped.append(s)
        snapped[-1] = t + dur
        words_out = []
        tt = t
        for (kind, b), end in zip(grp, snapped):
            words = b.split()
            bw = sum(weight(w) for w in words) or 1.0
            span = max(0.0, end - tt)
            wl, wtt = [], tt
            for w in words:
                d = span * weight(w) / bw
                wl.append({'w': w, 't0': round(wtt, 2), 't1': round(wtt + d, 2)})
                wtt += d
            if wl:
                wl[-1]['t1'] = round(end, 2)
            words_out.append({'type': kind, 'words': wl})
            tt = end
        pages.append({'n': pi + 1, 'blocks': words_out})
        t += dur
    for n in range(len(pages) + 1, NPAGES + 1):
        pages.append({'n': n, 'blocks': []})
    allw = [w for p in pages for b in p['blocks'] for w in b['words']]
    back = sum(1 for a, b in zip(allw, allw[1:]) if b['t0'] < a['t0'] - 0.001)
    sync = {'id': f'jobs-{DATE}', 'title': TITLE, 'section': 'jobs',
            'audio': f'jobs-{DATE}.mp3', 'duration': DURATION, 'pages': pages,
            'syncStats': {'words': len(allw), 'pages': len(pages), 'backwards': back,
                          'endsAt': allw[-1]['t1']}}
    os.makedirs(os.path.join(BASE, 'sync'), exist_ok=True)
    out = os.path.join(BASE, 'sync', f'jobs-{DATE}.json')
    json.dump(sync, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('written', out, os.path.getsize(out), 'bytes')
    print('stats', sync['syncStats'])


if __name__ == '__main__':
    main()
