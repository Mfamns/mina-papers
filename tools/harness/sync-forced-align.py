#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""sync-forced-align.py <issue-id> --asr FILE [--dry]

محاذاة قسرية: بناخد كلمات التفريغ الصوتي بتوقيتاتها (faster-whisper)، وبنحاذيها
مع كلمات المزامنة (نص العدد المعروف) بمحاذاة تسلسلية رتيبة (DP)، وبعدين كل كلمة
في المزامنة بتاخد توقيت الكلمة اللي اتحاذت معاها؛ والكلمات اللي مالقيتش ليها
مقابل بتتوزّع بالتساوي بين جيرانها.

FILE: [[start, end, "word"], ...]
"""
import argparse, json, os, sys, difflib, importlib.util
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location('probe', os.path.join(ROOT, 'tools', 'harness', 'sync-probe.py'))
probe = importlib.util.module_from_spec(spec); spec.loader.exec_module(probe)

def sim(a, b):
    if not a or not b: return 0.0
    if a == b: return 1.0
    if a in b or b in a:
        return 0.85 if min(len(a), len(b)) >= 3 else 0.5
    return difflib.SequenceMatcher(None, a, b).ratio()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('issue'); ap.add_argument('--asr', required=True)
    ap.add_argument('--dry', action='store_true'); ap.add_argument('--band', type=int, default=80)
    a = ap.parse_args()
    sync_path = os.path.join(ROOT, 'sync', a.issue + '.json')
    S, ws, J, idx = probe.load_sync(sync_path)
    untimed = set(S.get('untimedPages') or [])
    timed = []
    for p in S['pages']:
        if p.get('n') in untimed: continue
        for b in (p.get('blocks') or []):
            for w in (b.get('words') or []):
                if isinstance(w.get('w'), str) and isinstance(w.get('t0'), (int, float)):
                    timed.append(w)
    timed.sort(key=lambda w: w['t0'])
    A = json.load(open(a.asr, encoding='utf-8'))
    A = [x for x in A if probe.norm(x[2])]
    print('sync words %d, asr words %d' % (len(timed), len(A)))
    n, m = len(timed), len(A)
    INF = float('inf')
    SKIP = 0.55
    prev = [INF] * (m + 1); prev[0] = 0.0
    bt = [bytearray(m + 1) for _ in range(n + 1)]   # 0 diag, 1 up, 2 left
    for j in range(1, m + 1):
        prev[j] = prev[j-1] + SKIP
        bt[0][j] = 2
    for i in range(1, n + 1):
        cur = [INF] * (m + 1)
        cur[0] = prev[0] + SKIP
        bt[i][0] = 1
        sw = probe.norm(timed[i-1]['w'])
        lo = max(1, i - a.band); hi = min(m, i + a.band)
        for j in range(lo, hi + 1):
            c = 1.0 - sim(sw, probe.norm(A[j-1][2]))
            best, bd = prev[j-1] + c, 0
            if prev[j] + SKIP < best: best, bd = prev[j] + SKIP, 1
            if cur[j-1] + SKIP < best: best, bd = cur[j-1] + SKIP, 2
            cur[j] = best; bt[i][j] = bd
        prev = cur
    bestj = min(range(m + 1), key=lambda j: prev[j])
    i, j = n, bestj; pairs = []
    while i > 0 and j >= 0:
        d = bt[i][j]
        if d == 0: pairs.append((i-1, j-1)); i -= 1; j -= 1
        elif d == 1: i -= 1
        else: j -= 1
    matched = {i: j for i, j in pairs}
    print('matched %d / %d sync words' % (len(matched), n))
    # توقيتات
    for i, w in enumerate(timed):
        if i in matched:
            s, e, _ = A[matched[i]]
            w['t0'] = round(float(s), 3); w['t1'] = round(max(float(e), float(s) + 0.05), 3)
    # الكلمات اللي مالقيتش ليها مقابل: توزيع بين الجيران
    i = 0
    while i < n:
        if i in matched: i += 1; continue
        j = i
        while j < n and j not in matched: j += 1
        t0 = timed[i-1]['t1'] if i > 0 else 0.0
        t1 = timed[j]['t0'] if j < n else (timed[j-1]['t1'] if j > 0 else 0.0)
        k = j - i
        if t1 <= t0: t1 = t0 + 0.2 * k
        step = (t1 - t0) / max(1, k)
        for x in range(k):
            timed[i+x]['t0'] = round(t0 + step * x, 3)
            timed[i+x]['t1'] = round(t0 + step * (x + 1), 3)
        i = j
    p = 0.0
    for w in timed:
        if w['t0'] < p: w['t0'] = round(p + 0.001, 3)
        if w['t1'] <= w['t0']: w['t1'] = round(w['t0'] + 0.03, 3)
        p = w['t0']
    for pg in S['pages']:
        pw = [w for b in pg['blocks'] for w in b['words']]
        print('p%-2d start %8.2f' % (pg['n'], pw[0]['t0'] if pw else -1))
    if a.dry: print('(dry)'); return
    json.dump(S, open(sync_path, 'w', encoding='utf-8'), ensure_ascii=False)
    print('written', sync_path)

if __name__ == '__main__':
    main()
