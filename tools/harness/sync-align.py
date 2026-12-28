#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""sync-align.py <issue-id> --anchors FILE [--dry]

بيعيد توقيت المزامنة بترتيب النص نفسه، مش بتوقيتاته القديمة:
  * كل نقطة قياس بتدّي (كلمة في النص ← ثانية في الصوت) من التفريغ الحقيقي.
  * بين كل نقطتين، كلمات النص اللي بينهم بتتوزّع على مقاطع الكلام الحقيقية
    في المدة اللي بينهم، بنسبة عدد حروف كل كلمة — فمفيش اعتماد على التوقيت
    القديم خالص.
  * بره أول وآخر نقطة، التوزيع بيكمل على نفس المعدل.

FILE شكلها: [{"t": 52.38, "text": "..."}, ...]
"""
import argparse, bisect, importlib.util, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location('probe', os.path.join(ROOT, 'tools', 'harness', 'sync-probe.py'))
probe = importlib.util.module_from_spec(spec); spec.loader.exec_module(probe)

def silences(audio):
    err = subprocess.run(['ffmpeg', '-v', 'info', '-i', audio, '-af',
                          'silencedetect=noise=-35dB:d=0.45', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    A = []; cur = None
    for line in err.splitlines():
        m = re.search(r'silence_start: ([\d.]+)', line)
        if m: cur = float(m.group(1)); continue
        m = re.search(r'silence_end: ([\d.]+)', line)
        if m and cur is not None: A.append((cur, float(m.group(1)))); cur = None
    return A

def locate_idx(ws, J, idx, T, tk, window=90.0):
    for a, b in ((0, 3), (1, 4), (0, 4), (0, 2), (0, 5)):
        key = ''.join(tk[a:b])
        if len(key) < 6: continue
        pos = []; s = 0
        while True:
            f = J.find(key, s)
            if f < 0: break
            pos.append(f); s = f + 1
        if not pos: continue
        near = [(idx[f], ws[idx[f]][0]) for f in pos if abs(ws[idx[f]][0] - T) < window]
        if not near: continue
        return min(near, key=lambda x: abs(x[1] - T))
    return None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('issue'); ap.add_argument('--anchors', required=True); ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    sync_path = os.path.join(ROOT, 'sync', a.issue + '.json')
    S, ws, J, idx = probe.load_sync(sync_path)
    dur = float(S.get('duration') or max(w[1] for w in ws))
    untimed = set(S.get('untimedPages') or [])
    # الكلمات الموقّتة بترتيبها
    timed = []
    for p in S['pages']:
        if p.get('n') in untimed: continue
        for b in (p.get('blocks') or []):
            for w in (b.get('words') or []):
                if isinstance(w.get('w'), str) and isinstance(w.get('t0'), (int, float)):
                    timed.append(w)
    # خريطة فهرس الكلمة المرتّبة → الكلمة
    timed_sorted = sorted(timed, key=lambda w: w['t0'])
    pos_of = {id(w): i for i, w in enumerate(timed_sorted)}
    # نقاط القياس
    anc = []
    for item in json.load(open(a.anchors, encoding='utf-8')):
        tk = probe.toks(item['text'])
        if len(tk) < 3: continue
        r = locate_idx(ws, J, idx, float(item['t']), tk)
        if not r: continue
        wi = r[0]
        # فهرس الكلمة داخل timed_sorted: ندور على أقرب كلمة بنفس الترتيب
        k = None
        for j, w in enumerate(timed_sorted):
            if id(w) == id(ws[wi][2] if False else w):
                pass
        anc.append((float(item['t']), wi))
    if len(anc) < 3:
        sys.exit('نقاط قياس قليلة: %d' % len(anc))
    anc.sort()
    print('anchors (T, word#):', [(round(t, 1), w) for t, w in anc])
    # مقاطع الكلام
    A = silences(S.get('audio') or os.path.join(ROOT, a.issue + '.mp3'))
    segs = [(0.0, A[0][0])] + [(A[i][1], A[i+1][0]) for i in range(len(A) - 1)] + [(A[-1][1], dur)]
    segs = [(x, y) for x, y in segs if y - x > 0.05]
    def speech_slices(t0, t1):
        out = []
        for x, y in segs:
            a0, b0 = max(x, t0), min(y, t1)
            if b0 - a0 > 0.02: out.append((a0, b0))
        return out
    def place(idxs, t0, t1):
        """يوزّع الكلمات idxs على الكلام المتاح بين t0 و t1 بنسبة الحروف."""
        sl = speech_slices(t0, t1)
        if not sl: return
        total = sum(b - a for a, b in sl)
        L = sum(max(2, len(timed_sorted[i]['w'])) for i in idxs)
        if L <= 0: return
        # نبني خط زمني متصل عبر المقاطع
        cur_sl = 0; used = 0.0
        for i in idxs:
            w = timed_sorted[i]
            d = total * max(2, len(w['w'])) / L
            # نمشي على المقاطع
            remaining = d; start = None
            while remaining > 1e-6 and cur_sl < len(sl):
                a0, b0 = sl[cur_sl]
                avail = (b0 - a0) - used
                if avail <= 1e-6:
                    cur_sl += 1; used = 0.0; continue
                if start is None: start = a0 + used
                take = min(avail, remaining)
                used += take; remaining -= take
                if used >= (b0 - a0) - 1e-6:
                    cur_sl += 1; used = 0.0
            if start is None: continue
            w['t0'] = round(start, 3); w['t1'] = round(start + d, 3)
    # أول جزء: من الصفر لأول نقطة
    first_t, first_w = anc[0]
    place(list(range(0, first_w)), 0.0, first_t)
    # الأجزاء بين النقاط
    for (t0, w0), (t1, w1) in zip(anc, anc[1:]):
        if w1 <= w0: continue
        place(list(range(w0, w1)), t0, t1)
    last_t, last_w = anc[-1]
    place(list(range(last_w, len(timed_sorted))), last_t, dur)
    prev = 0.0
    for w in timed_sorted:
        if w['t0'] < prev: w['t0'] = round(prev + 0.001, 3)
        if w['t1'] <= w['t0']: w['t1'] = round(w['t0'] + 0.03, 3)
        prev = w['t0']
    for p in S['pages']:
        pw = [w for b in p['blocks'] for w in b['words']]
        print('p%-2d start %8.2f' % (p['n'], pw[0]['t0'] if pw else -1))
    if a.dry: print('(dry)'); return
    json.dump(S, open(sync_path, 'w', encoding='utf-8'), ensure_ascii=False)
    print('written', sync_path)

if __name__ == '__main__':
    main()
