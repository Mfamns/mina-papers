#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Church sync from one recorded audio file (blocks -> pages by section head)."""
import json, os, re

BASE = '/workspace/papers-23'
DATE = os.environ.get('CHURCH_DATE', '2026-12-24')
SCRIPT = os.environ.get('CHURCH_SCRIPT', os.path.join(BASE, f'church-{DATE}-script.txt'))
DURATION = float(os.environ['CHURCH_DURATION'])
NPAGES = int(os.environ.get('CHURCH_PAGES', '4'))
TITLE = os.environ.get('CHURCH_TITLE', 'العدد السابع عشر')
SIL = os.environ.get('CHURCH_SIL', '/tmp/sil.txt')
SPLIT = os.environ.get('CHURCH_SPLIT', 'الإيبارشيات')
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
            out.append((cur + float(v)) / 2)
            cur = None
    return out


def main():
    text = open(SCRIPT, encoding='utf-8').read()
    blocks = [b.strip() for b in re.split(r'\n\s*\n', text) if b.strip()]
    flat, page, seen_split = [], 1, False
    for b in blocks:
        plain = HAR.sub('', b)
        if not seen_split and SPLIT in plain and len(plain) < 40:
            page, seen_split = 2, True
            flat.append((page, 'head', b))
            continue
        kind = 'head' if len(b.split()) <= 14 else 'p'
        flat.append((page, kind, b))
    W = sum(weight(w) for _, _, b in flat for w in b.split())
    cum, bounds = 0.0, []
    for _, _, b in flat:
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
    pages = {n: [] for n in range(1, NPAGES + 1)}
    t = 0.0
    for (pg, kind, b), end in zip(flat, snapped):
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
        pages[pg].append({'type': kind, 'words': wl})
        t = end
    allw = [w for n in pages for b in pages[n] for w in b['words']]
    back = sum(1 for a, b in zip(allw, allw[1:]) if b['t0'] < a['t0'] - 0.001)
    sync = {'id': f'church-{DATE}', 'title': TITLE, 'section': 'church',
            'audio': f'church-{DATE}.mp3', 'duration': DURATION,
            'pages': [{'n': n, 'blocks': pages[n]} for n in range(1, NPAGES + 1)],
            'syncStats': {'words': len(allw), 'pages': NPAGES, 'backwards': back,
                          'endsAt': allw[-1]['t1']}}
    os.makedirs(os.path.join(BASE, 'sync'), exist_ok=True)
    out = os.path.join(BASE, 'sync', f'church-{DATE}.json')
    json.dump(sync, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('written', out, os.path.getsize(out))
    print('stats', sync['syncStats'])
    for p in sync['pages']:
        ws = [w for b in p['blocks'] for w in b['words']]
        print(' p%d blocks=%d words=%d %s' % (p['n'], len(p['blocks']), len(ws),
              ('%.2f→%.2f' % (ws[0]['t0'], ws[-1]['t1'])) if ws else 'no audio'))


if __name__ == '__main__':
    main()
