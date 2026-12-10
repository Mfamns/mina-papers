#!/usr/bin/env python3
"""يبني ملف تزامن (صوت + كلمات) لعدد واحد.

الاستخدام:
    python3 build-sync.py --id spiritual-2026-12-13 --audio nashra-13dec.mp3 \
        --script "سكريبت-صوتي-13-ديسمبر.txt" --title "العدد السادس" \
        [--section spiritual] [--pages 1400] [--out sync/]

بيطلع: sync/<id>.json  فيه صفحات، كل صفحة فيها بلوكات، كل بلوك فيه كلمات
ولكل كلمة t0/t1 بالثانية. التوقيتات بتتولد من ملف الصوت نفسه (كشف السكتات)
وتوزيع الكلمات جوه الجملة بحسب طولها — مش متثبتة في الكود.

السكريبت: سطر يبدأ بـ === يبقى عنوان قسم (وبيفتح صفحة جديدة).
سطر فاضي يفصل بلوكات. أي سطر تاني فقرة.
"""
import argparse, json, os, re, subprocess, sys

TASHKEEL = re.compile(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]')
PUNCT_ONLY = re.compile(r'^[\s\.،,؛;:!?؟\-—«»()\[\]…]+$')


def norm_len(w):
    """طول الكلمة بعد شيل التشكيل والعلامات — وزن تقريبي لنطقها."""
    w = TASHKEEL.sub('', w)
    w = re.sub(r'[\.،,؛;:!?؟\-—«»()\[\]…]', '', w)
    return max(1, len(w))


def parse_script(text):
    """يرجع [{'type':'h2'|'p', 'text':...}]."""
    blocks = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith('===') or (line.startswith('---') and line.endswith('---')):
            t = line.strip('=- ').strip()
            if t:
                blocks.append({'type': 'h2', 'text': t})
            continue
        blocks.append({'type': 'p', 'text': line})
    return blocks


def split_sentences(block):
    """يقسّم بلوك لجمل، والجملة الطويلة تتقسم كمان عند الفواصل (عشان التزامن يبقى أدق)."""
    out, buf = [], ''
    for ch in block['text']:
        buf += ch
        if ch in '.!?؟…':
            if buf.strip():
                out.append({'type': block['type'], 'text': buf.strip()})
            buf = ''
    if buf.strip():
        out.append({'type': block['type'], 'text': buf.strip()})
    # تقسيم إضافي للجمل الطويلة عند الفواصل
    fine = []
    for s in out:
        if len(s['text']) <= 90:
            fine.append(s); continue
        parts, cur = [], ''
        for ch in s['text']:
            cur += ch
            if ch in '،؛:':
                parts.append(cur.strip()); cur = ''
        if cur.strip():
            parts.append(cur.strip())
        # لمّ الأجزاء الصغيرة جدًا
        merged = []
        for p in parts:
            if merged and len(merged[-1]) < 45:
                merged[-1] += ' ' + p
            else:
                merged.append(p)
        for p in merged:
            fine.append({'type': s['type'], 'text': p})
    return fine


def silences(path, noise='-35dB', dur='0.30'):
    """يرجع [(start,end)] للسكتات في الملف."""
    cmd = ['ffmpeg', '-hide_banner', '-i', path, '-af',
           'silencedetect=noise=%s:d=%s' % (noise, dur), '-f', 'null', '-']
    err = subprocess.run(cmd, capture_output=True, text=True).stderr
    starts = [float(m) for m in re.findall(r'silence_start: ([\d.]+)', err)]
    ends = [float(m) for m in re.findall(r'silence_end: ([\d.]+)', err)]
    pairs = []
    for i, s in enumerate(starts):
        e = ends[i] if i < len(ends) else s + 0.2
        pairs.append((s, e))
    return pairs


def duration(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                          '-of', 'csv=p=0', path], capture_output=True, text=True).stdout.strip()
    return float(out)


def align(sentences, gaps, total, parts=None):
    """يحط حدود الجمل على السكتات الحقيقية (تصاعدي، الأقرب للوقت المتوقع)."""
    weights = [sum(norm_len(w) for w in s['text'].split()) for s in sentences]
    cum, run = [], 0
    for w in weights:
        run += w
        cum.append(run)
    totalw = run or 1
    # مركز كل سكتة = وقت مناسب لحد جملة
    centers = [(s + e) / 2.0 for (s, e) in gaps if (e - s) >= 0.12]
    used = -1
    bounds = []
    for k in range(1, len(sentences)):
        ideal = total * cum[k - 1] / totalw
        best, bestd = None, None
        for idx in range(used + 1, len(centers)):
            d = abs(centers[idx] - ideal)
            if bestd is None or d < bestd:
                best, bestd, besti = centers[idx], d, idx
            if centers[idx] > ideal + 25:      # بعد كده بيسوء
                break
        if best is not None and bestd is not None and bestd <= 12:
            used = besti
            bounds.append(best)
        else:
            bounds.append(ideal)
    starts = [0.0] + bounds
    ends = bounds + [total]
    # لو في صمت في أول الملف، أول كلمة تبدأ بعد ما الكلام يبدأ
    lead = 0.0
    if gaps and gaps[0][1] <= 5.0:      # صمت أو تمهيد في أول الملف
        lead = gaps[0][1]
    if lead:
        starts = [max(lead, t) for t in starts]
    return list(zip(starts, ends))


def build(args):
    script = open(args.script, encoding='utf-8').read()
    blocks = parse_script(script)
    if not blocks:
        sys.exit('السكريبت فاضي')

    sentences = []
    for b in blocks:
        if b['type'] == 'h2':
            sentences.append({'type': 'h2', 'text': b['text']})
        else:
            sentences.extend(split_sentences(b))

    total = duration(args.audio)
    gaps = silences(args.audio)
    times = align(sentences, gaps, total)

    # تقسيم لصفحات: عنوان جديد = صفحة جديدة، وإلا حد أقصى للحروف
    pages, cur, curlen = [], [], 0
    for s, (t0, t1) in zip(sentences, times):
        if s['type'] == 'h2' and cur:
            pages.append(cur); cur, curlen = [], 0
        words = s['text'].split()
        wl = [norm_len(w) for w in words]
        tot = sum(wl) or 1
        span = max(0.05, t1 - t0)
        acc, wtimes = t0, []
        for w, l in zip(words, wl):
            d = span * l / tot
            wtimes.append({'w': w, 't0': round(acc, 3), 't1': round(acc + d, 3)})
            acc += d
        cur.append({'type': s['type'], 'words': wtimes})
        curlen += sum(wl)
        if curlen >= args.pages:
            pages.append(cur); cur, curlen = [], 0
    if cur:
        pages.append(cur)

    out = {
        'id': args.id, 'title': args.title, 'section': args.section,
        'audio': os.path.basename(args.audio), 'duration': round(total, 3),
        'pages': [{'n': i + 1, 'blocks': p} for i, p in enumerate(pages)],
    }
    os.makedirs(args.out, exist_ok=True)
    path = os.path.join(args.out, args.id + '.json')
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    words = sum(len(b['words']) for p in out['pages'] for b in p['blocks'])
    print('تم:', path, '|', len(out['pages']), 'صفحة |', words, 'كلمة |', round(total, 1), 'ثانية')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--id', required=True)
    ap.add_argument('--audio', required=True)
    ap.add_argument('--script', required=True)
    ap.add_argument('--title', default='')
    ap.add_argument('--section', default='spiritual')
    ap.add_argument('--pages', type=int, default=1400)
    ap.add_argument('--out', default='sync')
    build(ap.parse_args())
