#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Culture sync from the parent's recorded segments + their durations."""
import json, os, re

BASE = '/workspace/papers-23'
DATE = os.environ.get('CULT_DATE', '2026-12-24')
TITLE = os.environ.get('CULT_TITLE', 'العدد السابع عشر')
DURS = [float(x) for x in os.environ['CULT_SEG_DURS'].split(',')]
SEGF = [os.environ['CULT_SEG%d' % i] for i in range(1, len(DURS) + 1)]
ISSUE = os.path.join(BASE, 'culture-issue-%s.json' % DATE)
HAR = re.compile('[\u064B-\u0652\u0670]')


def weight(w):
    return max(1.0, len(HAR.sub('', w))) + 0.6


def main():
    d = json.load(open(ISSUE, encoding='utf-8'))
    order = [iid for s in d['sections'] for iid in s['items']]
    # narration blocks per segment, in order
    seg_blocks = []
    for f in SEGF:
        t = open(f, encoding='utf-8').read()
        seg_blocks.append([p.strip().split() for p in re.split(r'\n\s*\n', t) if p.strip()])
    # blocks expected per item: title + one per sentence
    plan = []
    for iid in order:
        it = next(x for x in d['items'] if x['id'] == iid)
        plan.append((iid, 1 + len([s for s in it['body'].split('. ') if s.strip()])))
    # flatten blocks with their segment index
    blocks = []
    for si, bl in enumerate(seg_blocks, 1):
        for ws in bl:
            blocks.append((si, ws))
    # timing tables per segment
    seg_times = {}
    acc = 0.0
    for si in range(1, len(DURS) + 1):
        words = [w for s2, ws in blocks if s2 == si for w in ws]
        tw = sum(weight(w) for w in words) or 1.0
        tt = acc
        q = {}
        for w in words:
            d2 = DURS[si - 1] * weight(w) / tw
            q.setdefault(w, []).append((tt, tt + d2))
            tt += d2
        seg_times[si] = q
        acc += DURS[si - 1]
    pages = {1: [], 2: [], 3: []}
    bi = 0
    for iid, n in plan:
        for k in range(n):
            if bi >= len(blocks):
                break
            si, ws = blocks[bi]
            kind = 'head' if k == 0 else 'p'
            if iid == order[0]:
                page = 1
            elif iid == order[-1]:
                page = 2 if k == 0 else 3
            else:
                page = 2
            wl = []
            for w in ws:
                a, b = seg_times[si][w].pop(0)
                wl.append({'w': w, 't0': round(a, 2), 't1': round(b, 2)})
            pages[page].append({'type': kind, 'words': wl})
            bi += 1
    allw = [w for p in (1, 2, 3) for b in pages[p] for w in b['words']]
    back = sum(1 for a, b in zip(allw, allw[1:]) if b['t0'] < a['t0'] - 0.001)
    sync = {'id': 'culture-%s' % DATE, 'title': TITLE, 'section': 'culture',
            'audio': 'culture-%s.mp3' % DATE, 'duration': round(sum(DURS), 2),
            'pages': [{'n': n, 'blocks': pages[n]} for n in (1, 2, 3)],
            'syncStats': {'words': len(allw), 'pages': 3, 'backwards': back,
                          'endsAt': allw[-1]['t1'] if allw else 0}}
    os.makedirs(os.path.join(BASE, 'sync'), exist_ok=True)
    out = os.path.join(BASE, 'sync', 'culture-%s.json' % DATE)
    json.dump(sync, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('written', out, os.path.getsize(out))
    print('stats', sync['syncStats'])
    for p in sync['pages']:
        ws = [w for b in p['blocks'] for w in b['words']]
        print(' p%d blocks=%d words=%d %s' % (p['n'], len(p['blocks']), len(ws),
              ('%.2f→%.2f' % (ws[0]['t0'], ws[-1]['t1'])) if ws else 'no audio'))


if __name__ == '__main__':
    main()
