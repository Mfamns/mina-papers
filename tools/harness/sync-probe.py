#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""sync-probe.py — قياس تزامن الملف الصوتي مع ملف المزامنة (probe check).

الفكرة: ناخد لحظات متفرقة على الصوت، نسمع اللي بيتقال فيها بالظبط، وندور على
نفس الجملة في ملف المزامنة. لو المزامنة مظبوطة، الجملة اللي بتتقال عند الثانية T
لازم تكون موقّتة عند T كمان. الفرق بينهم هو «إزاحة التزامن» عند النقطة دي.

الاستخدام على مرحلتين (لأن التفريغ الصوتي مش متاح جوه السكربت):

  1) python3 tools/harness/sync-probe.py plan <issue-id> [--probes 6]
     بيقصّ مقاطع ٨ ثواني في /tmp/syncprobe/<id>/ ويكتب خطة فيها رقم المقطع
     والثانية. بعدها لازم كل مقطع يتفرّغ نصًا (أي أداة تفريغ) وتتحفظ
     النتائج في JSON بالشكل: {"1": "نص المقطع الأول", "2": "..."} — رقم المقطع
     كمفتاح نصي.

  2) python3 tools/harness/sync-probe.py score <issue-id> --transcripts FILE
     بيقارن كل نص بالجملة المقابلة في المزامنة، ويكتب الدليل في
     sync/<id>.probe.json فيه كل نقطة وإزاحتها، وpass = كل الإزاحات ≤ الحد.

الحد الافتراضي ٢ ثانية (--max 2.0). بوابة النشر بتقرا الملف ده.
"""
import argparse, json, os, re, subprocess, sys, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FRACTIONS = (0.08, 0.22, 0.38, 0.52, 0.68, 0.82, 0.93)

def norm(x):
    if isinstance(x, dict):
        x = x.get('w', '')
    if not isinstance(x, str):
        x = ''
    x = unicodedata.normalize('NFKC', x)
    x = re.sub(r'[\u064B-\u0652\u0670\u06D6-\u06ED\u0640]', '', x)
    for a, b in (('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه'),
                 ('ؤ', 'و'), ('ئ', 'ي')):
        x = x.replace(a, b)
    return re.sub(r'[^\u0621-\u064A0-9A-Za-z]', '', x)

def toks(t):
    return [norm(x) for x in re.split(r'[\s،.:؛·,]+', t) if norm(x)]

def load_sync(path):
    S = json.load(open(path, encoding='utf-8'))
    ws = sorted((w.get('t0', 0.0), w.get('t1', 0.0), norm(w.get('w')), p.get('n'))
                for p in (S.get('pages') or [])
                for b in (p.get('blocks') or [])
                for w in (b.get('words') or []))
    J = ''; idx = []
    for i, (a, b, nw, _) in enumerate(ws):
        J += nw; idx += [i] * len(nw)
    return S, ws, J, idx

def locate(ws, J, idx, T, tk, window=60.0):
    """ثانية المزامنة المنسوبة لأول كلمة في المقطع، وإلا None."""
    for a, b in ((0, 3), (1, 4), (0, 4), (0, 2), (0, 5)):
        key = ''.join(tk[a:b])
        if len(key) < 6:
            continue
        pos = []; s = 0
        while True:
            f = J.find(key, s)
            if f < 0:
                break
            pos.append(f); s = f + 1
        if not pos:
            continue
        near = [ws[idx[f]][0] for f in pos if abs(ws[idx[f]][0] - T) < window]
        if not near:
            continue
        return min(near, key=lambda x: abs(x - T))
    return None

def audio_of(issue_id, sync_path):
    S = json.load(open(sync_path, encoding='utf-8'))
    a = S.get('audio') or (issue_id + '.mp3')
    if a.startswith('http'):
        return None
    for cand in (a, os.path.join(ROOT, a), os.path.join(ROOT, 'audio', os.path.basename(a))):
        if os.path.exists(cand):
            return cand
    return None

def cmd_plan(args):
    sync_path = os.path.join(ROOT, 'sync', args.issue + '.json')
    if not os.path.exists(sync_path):
        sys.exit('مفيش ملف مزامنة: %s' % sync_path)
    audio = audio_of(args.issue, sync_path)
    if not audio:
        sys.exit('مفيش ملف صوت محلي للعدد %s' % args.issue)
    S, ws, J, idx = load_sync(sync_path)
    if not ws:
        sys.exit('المزامنة مفيهاش كلمات')
    a0, a1 = ws[0][0], max(w[1] for w in ws)
    fr = ([float(x) for x in args.fractions.split(',')] if args.fractions
          else FRACTIONS[:max(2, args.probes)])
    outdir = os.path.join('/tmp/syncprobe', args.issue)
    os.makedirs(outdir, exist_ok=True)
    plan = []
    for i, f in enumerate(fr, 1):
        T = round(a0 + f * (a1 - a0), 2)
        clip = os.path.join(outdir, 'p%02d.mp3' % i)
        subprocess.run(['ffmpeg', '-v', 'error', '-i', audio, '-ss', str(T), '-t', '8',
                        '-c:a', 'libmp3lame', '-b:a', '64k', '-ac', '1', clip, '-y'], check=True)
        plan.append({'n': i, 't': T, 'clip': clip})
    out = os.path.join(outdir, 'plan.json')
    json.dump({'issue': args.issue, 'sync': sync_path, 'audio': audio, 'points': plan},
              open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(out)
    for p in plan:
        print('  %d  T=%8.2f  %s' % (p['n'], p['t'], p['clip']))

def cmd_score(args):
    plan = json.load(open(args.plan or os.path.join('/tmp/syncprobe', args.issue, 'plan.json'),
                          encoding='utf-8'))
    tr = json.load(open(args.transcripts, encoding='utf-8'))
    S, ws, J, idx = load_sync(plan['sync'])
    rows = []
    for p in plan['points']:
        txt = tr.get(str(p['n'])) or tr.get(p['n']) or ''
        tk = toks(txt)
        if len(tk) < 3:
            rows.append({'n': p['n'], 't': p['t'], 'residual': None, 'note': 'مفيش نص كافي'})
            continue
        t_sync = locate(ws, J, idx, p['t'], tk)
        rows.append({'n': p['n'], 't': p['t'],
                     'residual': None if t_sync is None else round(p['t'] - t_sync, 2),
                     'heard': ' '.join(tk[:5])})
    got = [abs(r['residual']) for r in rows if r['residual'] is not None]
    worst = max(got) if got else None
    ok = len(got) >= 3 and worst <= args.max
    ev = {'issue': plan['issue'], 'sync': plan['sync'], 'max': args.max,
          'points': rows, 'measured': len(got), 'worst': worst, 'pass': ok}
    dst = os.path.join(ROOT, 'sync', plan['issue'] + '.probe.json')
    json.dump(ev, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(dst)
    for r in rows:
        print('  %d  T=%8.2f  residual %s' % (r['n'], r['t'],
              'n/a' if r['residual'] is None else '%+.2f' % r['residual']))
    print('worst %s  -> %s' % (worst, 'PASS' if ok else 'FAIL'))
    sys.exit(0 if ok else 1)

def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    p1 = sub.add_parser('plan')
    p1.add_argument('issue')
    p1.add_argument('--probes', type=int, default=6)
    p1.add_argument('--fractions', default='')
    p1.set_defaults(func=cmd_plan)
    p2 = sub.add_parser('score')
    p2.add_argument('issue')
    p2.add_argument('--transcripts', required=True)
    p2.add_argument('--plan')
    p2.add_argument('--max', type=float, default=2.0)
    p2.set_defaults(func=cmd_score)
    args = ap.parse_args()
    args.func(args)

if __name__ == '__main__':
    main()
