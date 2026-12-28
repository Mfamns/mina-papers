#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""sync-retime.py <issue-id> --transcripts FILE [--plan FILE] [--dry]

بيعيد توقيت كلمات المزامنة على الصوت الحقيقي:
 1) بيقيس إزاحة التزامن عند نقاط القياس (plan.json من sync-probe.py + نصوص التفريغ).
 2) بيعمل منحنى إزاحة خطّي بين النقاط ويزحزح كل كلمة بيه.
 3) بيوزّع الكلمات جوه مقاطع الكلام الحقيقية (الفواصل من silencedetect) بحيث
    كل كلمة تقع في المقطع اللي بتتقال فيه فعلًا.
مش بيلمس غير t0/t1. الصفحات المعلنة في untimedPages بتتساب زي ما هي.
"""
import argparse, bisect, importlib.util, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location('probe', os.path.join(ROOT, 'tools', 'harness', 'sync-probe.py'))
probe = importlib.util.module_from_spec(spec); spec.loader.exec_module(probe)

def silences(audio, noise='-35dB', d=0.45):
    err = subprocess.run(['ffmpeg', '-v', 'info', '-i', audio, '-af',
                          'silencedetect=noise=%s:d=%s' % (noise, d), '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    A = []; cur = None
    for line in err.splitlines():
        m = re.search(r'silence_start: ([\d.]+)', line)
        if m: cur = float(m.group(1)); continue
        m = re.search(r'silence_end: ([\d.]+)', line)
        if m and cur is not None: A.append((cur, float(m.group(1)))); cur = None
    return A

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('issue')
    ap.add_argument('--transcripts', required=True)
    ap.add_argument('--plan')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    plan_path = a.plan or os.path.join('/tmp/syncprobe', a.issue, 'plan.json')
    plan = json.load(open(plan_path, encoding='utf-8'))
    tr = json.load(open(a.transcripts, encoding='utf-8'))
    sync_path = os.path.join(ROOT, 'sync', a.issue + '.json')
    S, ws, J, idx = probe.load_sync(sync_path)
    dur = float(S.get('duration') or max(w[1] for w in ws))
    untimed = set(S.get('untimedPages') or [])
    # 1) إزاحات
    anch = []
    for p in plan['points']:
        tk = probe.toks(tr.get(str(p['n'])) or '')
        if len(tk) < 3: continue
        t_sync = probe.locate(ws, J, idx, p['t'], tk)
        if t_sync is None: continue
        anch.append((p['t'], round(p['t'] - t_sync, 2)))
    anch.sort()
    print('anchors:', anch)
    if len(anch) < 3:
        sys.exit('مفيش قياسات كفاية (%d)' % len(anch))
    xs = [x for x, _ in anch]; ys = [y for _, y in anch]
    def delta(t):
        if t <= xs[0]: return ys[0]
        if t >= xs[-1]: return ys[-1]
        i = bisect.bisect_right(xs, t) - 1
        x0, x1, y0, y1 = xs[i], xs[i+1], ys[i], ys[i+1]
        return y0 if x1 == x0 else y0 + (y1 - y0) * (t - x0) / (x1 - x0)
    # 2) زحزحة
    timed = []
    for p in S['pages']:
        if p.get('n') in untimed: continue
        for b in (p.get('blocks') or []):
            for w in (b.get('words') or []):
                if isinstance(w.get('t0'), (int, float)) and isinstance(w.get('t1'), (int, float)) and w['t1'] > w['t0']:
                    timed.append(w)
    timed.sort(key=lambda w: w['t0'])
    for w in timed:
        w['_t0'] = w['t0'] + delta(w['t0'])
    # 3) توزيع جوه مقاطع الكلام
    A = silences(plan['audio'])
    pstarts = [x for x, _ in A]
    segs = [(0.0, A[0][0])] + [(A[i][1], A[i+1][0]) for i in range(len(A) - 1)] + [(A[-1][1], dur)]
    def seg_of(t):
        i = bisect.bisect_right(pstarts, t) - 1
        return max(0, min(i + 1, len(segs) - 1))
    cur = -1; assign = []
    for w in timed:
        s = seg_of(w['_t0'])
        if s < cur: s = cur
        cur = s; assign.append(s)
    groups = {}
    for k, s in enumerate(assign): groups.setdefault(s, []).append(k)
    for s, ks in groups.items():
        a0, b0 = segs[s]; span = max(0.15, b0 - a0)
        L = sum(max(2, len(str(w['w']))) for w in (timed[k] for k in ks)); t = a0
        for k in ks:
            w = timed[k]
            d = span * max(2, len(str(w['w']))) / L
            w['t0'] = round(t, 3); w['t1'] = round(min(t + d, b0), 3); t += d
    prev = 0.0
    for w in timed:
        if w['t0'] < prev: w['t0'] = round(prev + 0.001, 3)
        if w['t1'] <= w['t0']: w['t1'] = round(w['t0'] + 0.03, 3)
        prev = w['t0']; w.pop('_t0', None)
    for p in S['pages']:
        pw = [w for b in p['blocks'] for w in b['words']]
        print('p%-2d start %8.2f' % (p['n'], pw[0]['t0'] if pw else -1))
    if a.dry:
        print('(dry run — not written)')
        return
    json.dump(S, open(sync_path, 'w', encoding='utf-8'), ensure_ascii=False)
    print('written', sync_path)

if __name__ == '__main__':
    main()
