#!/usr/bin/env python3
"""يبني/يعيد بناء ملف تزامن (صوت + كلمات) مبني على الصوت نفسه.

الطريقة (من ٢٦ ديسمبر ٢٠٢٦):
1) silencedetect على الـmp3 (noise=-35dB, d=0.18) => الوقفات الحقيقية.
2) حدود الكلام (أول/آخر كلام) والمقاطع الصوتية بين الوقفات.
3) DP: كل بلوك (فقرة/عنوان) يتطابق مع مجموعة مقاطع صوتية متتالية، بترتيب،
   بأقل خطأ في المدة مقابل الوزن المتوقع (طول الكلمات من غير تشكيل).
4) جوه البلوك: كل وقفة داخلية تتثبت على حد كلمة => فاصل زمني حقيقي في السينك.
5) الكلمات بين وقفتين تتوزع بحسب طولها على مدة الكلام المقيسة (مش على طول الملف).

وضعان:
  أ) بناء عدد جديد من سكريبت نصي:
     python3 build-sync.py --id spiritual-2026-12-13 --audio nashra.mp3 --script script.txt \
         --title "العدد السادس" --section spiritual [--pages 1400] [--out sync/]
  ب) إعادة توقيت ملف سينك موجود بنفس بنيته (بدون لمس الـPDF ولا الصوت):
     python3 build-sync.py --id economy-2026-12-26 --audio economy.mp3 \
         --sync sync/economy-2026-12-26.json [--out sync/]
"""
import argparse, json, os, re, subprocess, sys
import numpy as np

TASHKEEL = re.compile(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]')
PUNCT = re.compile(r'[\.،,؛;:!?؟\-—–«»()\[\]…·]')
END_PUNCT = set('.؟!…،:؛')
NOISE = '-35dB'
MIN_PAUSE = 0.18


def norm_len(w):
    return max(1, len(PUNCT.sub('', TASHKEEL.sub('', w))))


def silences(path, noise=NOISE, dur=MIN_PAUSE):
    cmd = ['ffmpeg', '-hide_banner', '-i', path, '-af',
           'silencedetect=noise=%s:d=%s' % (noise, dur), '-f', 'null', '-']
    err = subprocess.run(cmd, capture_output=True, text=True).stderr
    st = [float(m) for m in re.findall(r'silence_start: ([\d.]+)', err)]
    en = [float(m) for m in re.findall(r'silence_end: ([\d.]+)', err)]
    return [[s, (en[i] if i < len(en) else None)] for i, s in enumerate(st)]


def duration(path):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                                 '-of', 'csv=p=0', path], capture_output=True, text=True).stdout.strip())


def speech_region(pauses, total):
    ps = [[s, (e if e is not None else total)] for s, e in pauses]
    ss, se = 0.0, total
    if ps and ps[0][0] < 0.6:
        ss = ps[0][1]; ps = ps[1:]
    if ps and ps[-1][1] >= total - 0.6:
        se = ps[-1][0]; ps = ps[:-1]
    ps = [p for p in ps if p[0] >= ss - 1e-6 and p[1] <= se + 1e-6 and p[1] - p[0] > 0]
    merged = []
    for p in ps:
        if merged and p[0] - merged[-1][1] < 0.12:   # نقر/ضوضاء قصيرة بين وقفتين
            merged[-1][1] = p[1]
        else:
            merged.append([p[0], p[1]])
    return ss, se, merged


def segments(ss, se, ps):
    segs = []; cur = ss
    for s, e in ps:
        segs.append((cur, s)); cur = e
    segs.append((cur, se))
    return segs


def align_blocks(bw, segdur, S, A=8, B=24):
    """DP: بلوكات <-> مجموعات مقاطع متتالية، بترتيب، أقل خطأ في المدة."""
    N = len(bw); T = len(segdur)
    W = float(sum(bw)) or 1.0
    d = np.array(bw, float) * S / W
    D = np.concatenate([[0.0], np.cumsum(d)])
    U = np.concatenate([[0.0], np.cumsum(segdur)])
    INF = 1e18
    f = np.full((N + 1, T + 1), INF)
    f[0, 0] = 0.0
    code = np.zeros((N + 1, T + 1), dtype=np.int32)
    for k in range(1, N + 1):
        best = np.full(T + 1, INF); bestc = np.zeros(T + 1, dtype=np.int32)
        for a in range(1, min(A, k) + 1):
            dk = D[k] - D[k - a]
            prev = f[k - a]
            for b in range(1, min(B, T) + 1):
                uu = U[b:] - U[:T + 1 - b]
                cost = (dk - uu) ** 2 / max(0.5, abs(dk))
                cand = prev[:T + 1 - b] + cost
                upd = cand < best[b:]
                best[b:] = np.where(upd, cand, best[b:])
                bestc[b:] = np.where(upd, a * 100 + b, bestc[b:])
        f[k] = best; code[k] = bestc
    k, t = N, T
    blocks = []
    while k > 0:
        c = code[k, t]
        if c == 0:
            return None
        a, b = int(c) // 100, int(c) % 100
        blocks.append((k - a, k, t - b, t))
        k -= a; t -= b
    blocks.reverse()
    return blocks


def distribute(wlens, spans, pauses):
    """كل وقفة على حد كلمة؛ الكلمات بين وقفتين على مدة الكلام المقيسة."""
    n = len(wlens)
    if n == 0:
        return []
    segdur = np.array([b - a for a, b in spans], float)
    Sblk = float(segdur.sum())
    Wt = float(sum(wlens)) or 1.0
    cumw = np.concatenate([[0.0], np.cumsum(wlens, dtype=float)])
    targets = []
    for p in pauses:
        off = 0.0
        for i, (a, b) in enumerate(spans):
            if p[0] <= a:
                break
            if p[0] >= b:
                off += segdur[i]; continue
            off += (p[0] - a); break
        frac = off / Sblk if Sblk > 0 else 0
        j = int(np.searchsorted(cumw, frac * Wt))
        j = min(max(j, 1), n - 1) if n > 1 else 0
        targets.append(j)
    fixed = []; prev = 0
    for j in targets:
        j = max(j, prev + 1)
        if j >= n:
            break
        fixed.append(j); prev = j
    cuts = [0] + fixed + [n]
    times = [None] * n
    for ci in range(len(cuts) - 1):
        i0, i1 = cuts[ci], cuts[ci + 1]
        t_start = spans[0][0] if ci == 0 else pauses[ci - 1][1]
        t_end = spans[-1][1] if ci == len(cuts) - 2 else pauses[ci][0]
        if t_end <= t_start:
            t_end = t_start + 0.01
        wsum = sum(wlens[i0:i1]) or 1
        ngrp = i1 - i0
        span = t_end - t_start
        min_d = min(0.05, span / max(1, ngrp))
        free = max(0.0, span - min_d * ngrp)
        acc = t_start
        for i in range(i0, i1):
            dur = min_d + free * wlens[i] / wsum
            times[i] = (acc, acc + dur)
            acc += dur
        times[i1 - 1] = (times[i1 - 1][0], t_end)
    for i in range(n):
        if times[i] is None:
            times[i] = (spans[-1][1], spans[-1][1])
    return times


def parse_script(text):
    blocks = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith('===') or (line.startswith('---') and line.endswith('---')):
            t = line.strip('=- ').strip()
            if t:
                blocks.append({'type': 'head', 'text': t})
            continue
        blocks.append({'type': 'p', 'text': line})
    return blocks


def retime(doc, audio, total):
    pauses = silences(audio)
    ss, se, ps = speech_region(pauses, total)
    segs = segments(ss, se, ps)
    segdur = [b - a for a, b in segs]
    blocks = []
    for pi, p in enumerate(doc['pages']):
        for bi, b in enumerate(p['blocks']):
            blocks.append((pi, bi, b.get('words', [])))
    bw = [sum(norm_len(w['w']) for w in b[2]) for b in blocks]
    groups = align_blocks(bw, segdur, float(sum(segdur)))
    if groups is None:
        raise SystemExit('DP فشل: مفيش تطابق')
    for (k0, k1, t0, t1) in groups:
        spans = segs[t0:t1]
        inner = [ps[i] for i in range(t0, t1 - 1)]
        words = []; wlens = []; idx = []
        for k in range(k0, k1):
            pi, bi, ws = blocks[k]
            for wi, w in enumerate(ws):
                words.append(w['w']); wlens.append(norm_len(w['w'])); idx.append((pi, bi, wi))
        times = distribute(wlens, spans, inner)
        for (pi, bi, wi), (a, b) in zip(idx, times):
            w = doc['pages'][pi]['blocks'][bi]['words'][wi]
            w['t0'] = round(a, 3); w['t1'] = round(max(a, b), 3)
    doc['duration'] = round(total, 3)
    return doc, ps


def build_from_script(script_text, audio, title, section, pagechars):
    total = duration(audio)
    blocks = parse_script(script_text)
    if not blocks:
        raise SystemExit('السكريبت فاضي')
    doc = {'pages': [{'n': 1, 'blocks': []}], 'duration': total}
    cur, curlen = [], 0
    pages = []
    for b in blocks:
        words = [{'w': w, 't0': 0.0, 't1': 0.0} for w in b['text'].split()]
        cur.append({'type': b['type'], 'words': words})
        curlen += sum(norm_len(w) for w in b['text'].split())
        if curlen >= pagechars:
            pages.append(cur); cur, curlen = [], 0
    if cur:
        pages.append(cur)
    doc = {'pages': [{'n': i + 1, 'blocks': p} for i, p in enumerate(pages)], 'duration': total}
    doc, ps = retime(doc, audio, total)
    return doc, total, ps


def stats_of(doc, total, ps):
    import bisect
    ws = [w for p in doc['pages'] for b in p['blocks'] for w in b.get('words', [])]
    neg = sum(1 for w in ws if w['t1'] < w['t0'])
    real = sum(1 for a, b in zip(ws, ws[1:]) if b['t0'] - a['t1'] > 0.05)
    inner = [p for p in ps if p[0] > 0.4 and p[1] < total - 0.4]
    edges = sorted([t for w in ws for t in (w['t0'], w['t1'])])
    aligned = 0
    for s, e in inner:
        i = bisect.bisect_left(edges, s)
        dist = min([abs(edges[j] - s) for j in (i - 1, i) if 0 <= j < len(edges)] or [99])
        if dist <= 0.15:
            aligned += 1
    rates = []
    for p in doc['pages']:
        for b in p['blocks']:
            bws = b.get('words', [])
            if not bws:
                continue
            span = bws[-1]['t1'] - bws[0]['t0']
            if span > 0.2:
                rates.append(sum(norm_len(w['w']) for w in bws) / span)
    rates = np.array(rates) if rates else np.array([0.0])
    return dict(words=len(ws), pages=len(doc['pages']), backwards=neg, endsAt=round(total, 3),
                method='audio-pauses', pauses=len(inner), pausesAligned=aligned,
                alignRatio=round(aligned / len(inner), 4) if inner else 0.0, realGaps=real,
                lastWordEnd=ws[-1]['t1'] if ws else None, noise=NOISE, minPause=MIN_PAUSE,
                rateMedian=round(float(np.median(rates)), 2),
                rateP10=round(float(np.percentile(rates, 10)), 2),
                rateP90=round(float(np.percentile(rates, 90)), 2),
                minWordDur=round(min((w['t1'] - w['t0']) for w in ws), 3) if ws else None,
                maxWordDur=round(max((w['t1'] - w['t0']) for w in ws), 3) if ws else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--id', required=True)
    ap.add_argument('--audio', required=True)
    ap.add_argument('--script')
    ap.add_argument('--sync')
    ap.add_argument('--title', default='')
    ap.add_argument('--section', default='spiritual')
    ap.add_argument('--pages', type=int, default=1400)
    ap.add_argument('--out', default='sync')
    a = ap.parse_args()
    if not a.script and not a.sync:
        ap.error('محتاج --script أو --sync')
    if a.sync:
        doc = json.load(open(a.sync, encoding='utf-8'))
        total = duration(a.audio)
        doc, ps = retime(doc, a.audio, total)
    else:
        text = open(a.script, encoding='utf-8').read()
        doc, total, ps = build_from_script(text, a.audio, a.title, a.section, a.pages)
        doc['id'] = a.id
        doc['title'] = a.title
        doc['section'] = a.section
        doc['audio'] = os.path.basename(a.audio)
    doc['syncStats'] = stats_of(doc, total, ps)
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, a.id + '.json')
    json.dump(doc, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('تم:', path, json.dumps(doc['syncStats'], ensure_ascii=False))


if __name__ == '__main__':
    main()
