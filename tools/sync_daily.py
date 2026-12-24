#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build sync/daily-<date>.json from the narration script + recorded audio."""
import json, os, re

BASE = '/workspace/papers-23'
DATE = os.environ.get('DAILY_DATE', '2026-12-24')
AUDIO = os.environ.get('DAILY_AUDIO', '/downloads/daily-2026-12-24-4e4a3545.mp3')
DURATION = float(os.environ.get('DAILY_DURATION', '314.20'))
# item -> page
PAGEMAP = json.loads(os.environ.get('DAILY_PAGEMAP', '{"i1":1,"i2":1,"i3":2,"i4":2,"i5":2}'))
NPAGES = int(os.environ.get('DAILY_PAGES', '4'))
HAR = re.compile('[\u064B-\u0652\u0670]')

def weight(w):
    return max(1.0, len(HAR.sub('', w))) + 0.6

def silences(path='/tmp/sil.txt'):
    ev = [l.split(': ') for l in open(path) if l.strip()]
    out, cur = [], None
    for k, v in ev:
        if k.endswith('start'): cur = float(v)
        elif cur is not None: out.append((cur, float(v))); cur = None
    return out

def main():
    text = open(os.path.join(BASE, f'daily-narration-{DATE}.txt'), encoding='utf-8').read()
    blocks = [b.strip() for b in re.split(r'\n\s*\n', text) if b.strip()]
    iss = json.load(open(os.path.join(BASE, f'daily-issue-{DATE}.json'), encoding='utf-8'))
    # consume blocks: per item 1 title + one per sentence
    seq, bi = [], 0
    for it in iss['items']:
        nsent = len([s for s in it['body'].split('. ') if s.strip()])
        grp = [('head', blocks[bi])] + [('p', blocks[bi + 1 + k]) for k in range(nsent)]
        bi += 1 + nsent
        seq.append((it['id'], grp))
    if bi != len(blocks):
        raise SystemExit(f'block mismatch: used {bi} of {len(blocks)}')
    W = sum(weight(w) for _, g in seq for _, b in g for w in b.split())
    sil = [(s + e) / 2 for s, e in silences()]
    # block boundaries -> times, snapped to nearest silence
    flat = [(iid, kind, b) for iid, g in seq for kind, b in g]
    cum, bounds = 0.0, []
    for _, _, b in flat:
        cum += sum(weight(w) for w in b.split())
        bounds.append(DURATION * cum / W)
    snapped = []
    for t in bounds:
        cand = [s for s in sil if abs(s - t) <= 2.5]
        s = min(cand, key=lambda x: abs(x - t)) if cand else t
        if snapped and s <= snapped[-1]: s = snapped[-1] + 0.05
        snapped.append(s)
    snapped[-1] = DURATION
    pages = {n: [] for n in range(1, NPAGES + 1)}
    t = 0.0
    for (iid, kind, b), end in zip(flat, snapped):
        words = b.split()
        bw = sum(weight(w) for w in words)
        span = max(0.0, end - t)
        wl, tt = [], t
        for w in words:
            d = span * weight(w) / bw
            wl.append({'w': w, 't0': round(tt, 2), 't1': round(tt + d, 2)})
            tt += d
        if wl: wl[-1]['t1'] = round(end, 2)
        pages[PAGEMAP[iid]].append({'type': kind, 'words': wl})
        t = end
    allw = [w for n in pages for b in pages[n] for w in b['words']]
    back = sum(1 for a, b in zip(allw, allw[1:]) if b['t0'] < a['t0'] - 0.001)
    sync = {'id': f'daily-{DATE}', 'title': 'العدد ١٧', 'section': 'daily',
            'audio': f'daily-{DATE}.mp3', 'duration': DURATION,
            'pages': [{'n': n, 'blocks': pages[n]} for n in range(1, NPAGES + 1)],
            'syncStats': {'words': len(allw), 'pages': NPAGES, 'backwards': back,
                          'endsAt': allw[-1]['t1']}}
    os.makedirs(os.path.join(BASE, 'sync'), exist_ok=True)
    out = os.path.join(BASE, 'sync', f'daily-{DATE}.json')
    json.dump(sync, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('written', out, os.path.getsize(out), 'bytes')
    print('stats', sync['syncStats'])
    for p in sync['pages']:
        ws = [w for b in p['blocks'] for w in b['words']]
        print(' p%d blocks=%d words=%d %s' % (p['n'], len(p['blocks']), len(ws),
              ('%.2f→%.2f' % (ws[0]['t0'], ws[-1]['t1'])) if ws else 'no audio'))

if __name__ == '__main__':
    main()
