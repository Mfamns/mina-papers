#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Sync for a daily paper recorded as several TTS chunks: script blocks + chunk durations."""
import json, os, re, sys
BASE = '/workspace/papers-23'
DATE = os.environ.get('DAILY_DATE', '2026-12-25')
DURATION = float(os.environ.get('DAILY_DURATION', '0'))
CHUNK_DURS = [float(x) for x in os.environ.get('DAILY_CHUNKS', '').split(',') if x.strip()]
CHUNK_FILES = [x for x in os.environ.get('DAILY_CHUNK_FILES', '').split(',') if x.strip()]
PAGEMAP = os.environ.get('DAILY_PAGEMAP', os.path.join(BASE, f'pagemap-{DATE}.json'))
SIL = os.environ.get('DAILY_SIL', '/tmp/sil.txt')
HAR = re.compile('[\u064B-\u0652\u0670]')

def weight(w):
    return max(1.0, len(HAR.sub('', w))) + 0.6

def norm(s):
    return re.sub(r'\s+', ' ', s).strip()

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
    if DURATION <= 0 or not CHUNK_DURS:
        raise SystemExit('set DAILY_DURATION and DAILY_CHUNKS')
    script = open(os.path.join(BASE, f'daily-{DATE}-script.txt'), encoding='utf-8').read()
    blocks = [b.strip() for b in re.split(r'\n\s*\n', script) if b.strip()]
    chunk_text = [norm(open(f, encoding='utf-8').read()) for f in CHUNK_FILES]
    if not chunk_text:
        raise SystemExit('set DAILY_CHUNK_FILES')
    # how many blocks fall inside each chunk (chunks are consecutive slices of the script)
    sizes = [len(t) for t in chunk_text]
    groups, bi, acc, ci = [], 0, 0, 0
    for si, size in enumerate(sizes):
        grp, used = [], 0
        while bi < len(blocks) and (used < size - 40 or si == len(sizes) - 1):
            grp.append(blocks[bi]); used += len(norm(blocks[bi])) + 1; bi += 1
        groups.append(grp)
    if bi != len(blocks):
        raise SystemExit(f'block mismatch: {bi} of {len(blocks)}')
    sil = silences(SIL)
    pm = json.load(open(PAGEMAP, encoding='utf-8'))['items']
    issue = json.load(open(os.path.join(BASE, f'daily-issue-{DATE}.json'), encoding='utf-8'))
    order = [i for s in issue['sections'] for i in s['items']]
    pages = {}
    t = 0.0
    allw = []
    for ci, (grp, dur) in enumerate(zip(groups, CHUNK_DURS)):
        cstart = t
        wsum = sum(weight(w) for b in grp for w in b.split()) or 1.0
        cum, bounds = 0.0, []
        for b in grp:
            cum += sum(weight(w) for w in b.split())
            bounds.append(cstart + dur * cum / wsum)
        snapped = []
        for bt in bounds:
            cand = [s for s in sil if abs(s - bt) <= 2.0 and s > (snapped[-1] if snapped else cstart - 1)]
            s = min(cand, key=lambda x: abs(x - bt)) if cand else bt
            if snapped and s <= snapped[-1]:
                s = snapped[-1] + 0.05
            snapped.append(s)
        snapped[-1] = cstart + dur
        tt = cstart
        for b, end in zip(grp, snapped):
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
            idx = len(allw) // 2
            iid = order[idx] if idx < len(order) else None
            kind = 'head' if len(allw) % 2 == 0 else 'p'
            allw.append({'type': kind, 'words': wl, 'id': iid})
            tt = end
        t += dur
    for b in allw:
        pno = pm.get(b.pop('id') or '', 1)
        pages.setdefault(pno, []).append(b)
    out_pages = [{'n': n, 'blocks': pages.get(n, [])} for n in range(1, max(pages) + 1)]
    flat = [w for p in out_pages for b in p['blocks'] for w in b['words']]
    back = sum(1 for a, b in zip(flat, flat[1:]) if b['t0'] < a['t0'] - 0.001)
    sync = {'id': f'daily-{DATE}', 'title': 'العدد التاسع عشر', 'section': 'daily',
            'audio': f'daily-{DATE}.mp3', 'duration': DURATION, 'pages': out_pages,
            'syncStats': {'words': len(flat), 'pages': len(out_pages), 'backwards': back,
                          'endsAt': flat[-1]['t1'] if flat else 0}}
    os.makedirs(os.path.join(BASE, 'sync'), exist_ok=True)
    out = os.path.join(BASE, 'sync', f'daily-{DATE}.json')
    json.dump(sync, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('written', out, os.path.getsize(out), 'bytes')
    print('stats', sync['syncStats'])
    print('blocks per page', [len(p['blocks']) for p in out_pages])

if __name__ == '__main__':
    main()
