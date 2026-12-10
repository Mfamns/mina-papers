#!/usr/bin/env python3
"""يبني نسخة نصية لعدد من ملف نص جاهز — من غير صوت.

الاستخدام:
    python3 scripts/build-text.py --id daily-2026-12-10 --text "نص-العدد.txt" \
        [--pdf daily-2026-12-10.pdf] [--title "العدد الرابع"] [--section daily] \
        [--pages 12] [--out sync/]

النص: سطر يبدأ بـ === يبقى عنوان قسم ويفتح صفحة جديدة. سطر فاضي يفصل فقرات.
لو مفيش عناوين، الصفحات بتتقسم كل ~1100 حرف عند حدود الفقرات.

بيطلع sync/<id>.json بنفس شكل ملفات التزامن، بس من غير صوت:
textOnly=true وكل الأوقات صفر. القارئ بيعرضه نص، والتقليب شغال،
ومفتاح PDF بيروح لنفس رقم الصفحة.
"""
import argparse, json, os, re, sys

MAXCHARS = 1100


def parse(text):
    """يرجع (pages, blocks) — كل صفحة ليستة بلوكات."""
    pages, cur = [], []
    buf = ''
    def flush_para():
        nonlocal buf
        if buf.strip():
            cur.append({'type': 'p', 'text': buf.strip()})
        buf = ''

    for raw in text.splitlines():
        line = raw.rstrip()
        if not line.strip():
            flush_para()
            continue
        if line.strip().startswith('==='):
            flush_para()
            if cur:
                pages.append(cur); cur = []
            t = line.strip('= ').strip()
            if t:
                cur.append({'type': 'h2', 'text': t})
            continue
        if buf:
            buf += ' ' + line.strip()
        else:
            buf = line.strip()
    flush_para()
    if cur:
        pages.append(cur)

    if len(pages) <= 1:
        blocks = pages[0] if pages else []
        pages, cur, size = [], [], 0
        for b in blocks:
            if b['type'] == 'h2' and cur:
                pages.append(cur); cur, size = [], 0
            if cur and size + len(b['text']) > MAXCHARS:
                pages.append(cur); cur, size = [], 0
            cur.append(b); size += len(b['text'])
        if cur:
            pages.append(cur)
    return pages


def to_words(blocks):
    out = []
    for b in blocks:
        out.append({'type': b['type'],
                    'words': [{'w': w, 't0': 0, 't1': 0} for w in b['text'].split()]})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--id', required=True)
    ap.add_argument('--text', required=True)
    ap.add_argument('--pdf', default='')
    ap.add_argument('--title', default='')
    ap.add_argument('--section', default='')
    ap.add_argument('--pages', type=int, default=0)
    ap.add_argument('--out', default='sync/')
    a = ap.parse_args()

    raw = open(a.text, encoding='utf-8').read()
    pages = parse(raw)
    doc = {
        'id': a.id,
        'title': a.title,
        'section': a.section,
        'audio': '',
        'duration': 0,
        'textOnly': True,
        'pdf': a.pdf,
        'pdfPages': None,
        'pages': [{'n': i + 1, 'blocks': to_words(p)} for i, p in enumerate(pages)],
    }
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, a.id + '.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    nw = sum(len(b['words']) for p in doc['pages'] for b in p['blocks'])
    print('تم:', path, '|', len(doc['pages']), 'صفحة |', nw, 'كلمة')


if __name__ == '__main__':
    main()
