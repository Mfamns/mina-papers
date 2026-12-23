#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""layout-gate — blocks publishing when a paper's layout is broken.

Usage:
  python3 layout-gate.py <file.pdf> [--pages N] [--json]

Checks (any problem = exit 1):
  1. |left margin - right margin| <= 2 pt, measured from the page's design
     rules (the horizontal rules span the text column) with a text fallback.
  2. no clipped text: nothing crosses the page edge and no content block runs
     into the bottom footer strip.
  3. every page except the last is at least 50% full.
  4. page count equals --pages when given.
"""
import sys, json
import pymupdf

FOOTER_STRIP = 45.0
MARGIN_TOL = 2.0
MIN_FILL = 0.50


def column_edges(page):
    """x0/x1 of the widest horizontal rules on the page (the text column)."""
    W = page.rect.width
    rules = []
    try:
        for d in page.get_drawings():
            r = d['rect']
            if r.height <= 3 and r.width > 0.35 * W:
                rules.append(r)
    except Exception:
        pass
    if rules:
        return min(r.x0 for r in rules), max(r.x1 for r in rules), 'rules'
    # fallback: widest text lines
    lines = []
    for b in page.get_text('dict')['blocks']:
        if b['type'] != 0:
            continue
        for l in b['lines']:
            lines.append(l['bbox'])
    lines = [l for l in lines if (l[2] - l[0]) > 0.35 * W]
    if not lines:
        return None, None, 'none'
    return min(l[0] for l in lines), max(l[2] for l in lines), 'text'


def is_footer(txt, y0=None, H=None):
    t = txt.replace('\n', ' ')
    if y0 is not None and H is not None and y0 < H - 50:
        return False
    return (('صفحة' in t and 'من' in t) or 'أخبار مينا اليومية' in t
            or 'أَخْبَار مِينَا الْيَوْمِيَّة' in t or 'الْعَدَد ١٧' in t)


def text_lines(page):
    out = []
    for b in page.get_text('dict')['blocks']:
        if b['type'] != 0:
            continue
        for l in b['lines']:
            out.append((l['bbox'], ''.join(sp['text'] for sp in l['spans'])))
    return out


def analyse(path, expected_pages=None):
    doc = pymupdf.open(path)
    problems, pages = [], []
    W, H = doc[0].rect.width, doc[0].rect.height

    # document column: widest design rules across the whole paper, text fallback
    doc_x0, doc_x1 = None, None
    for page in doc:
        r = [d['rect'] for d in page.get_drawings()
             if d['rect'].height <= 3 and d['rect'].width > 0.35 * W
             and d['rect'].x0 > -0.5 and d['rect'].x1 < W + 0.5]
        if r:
            # clamp decorative rules to the page box: a rule drawn past the edge
            # is clipped by the renderer and must not skew the margin maths
            x0 = max(0.0, min(x.x0 for x in r)); x1 = min(W, max(x.x1 for x in r))
            doc_x0 = x0 if doc_x0 is None else min(doc_x0, x0)
            doc_x1 = x1 if doc_x1 is None else max(doc_x1, x1)
    if doc_x0 is None:
        for page in doc:
            for bbox, txt in text_lines(page):
                if (bbox[2] - bbox[0]) > 0.35 * W:
                    doc_x0 = bbox[0] if doc_x0 is None else min(doc_x0, bbox[0])
                    doc_x1 = bbox[2] if doc_x1 is None else max(doc_x1, bbox[2])
    if doc_x0 is not None:
        left, right = doc_x0, W - doc_x1
        if abs(left - right) > MARGIN_TOL:
            problems.append('paper margins unequal: left %.1f right %.1f' % (left, right))
        # page-edge clipping is judged on TEXT only (parent, 23 Dec): decorative
        # rules may be drawn past the edge without affecting the rendered page

    for i, page in enumerate(doc):
        all_lines = text_lines(page)
        for bbox, txt in all_lines:
            if bbox[0] < -0.5 or bbox[2] > W + 0.5:
                problems.append('page %d text crosses the page edge (%.1f..%.1f of %.0f)'
                                % (i + 1, bbox[0], bbox[2], W))
                break
        fr = [d['rect'] for d in page.get_drawings()
              if d['rect'].height <= 3 and d['rect'].width > 80 and d['rect'].y0 > H - 75]
        footer_top = min(r.y0 for r in fr) if fr else H - 55.0
        lines = [(bb, t) for bb, t in all_lines if bb[1] < footer_top]
        content = [bb for bb, t in lines]
        if not content:
            pages.append({'n': i + 1, 'empty': True})
            problems.append('page %d has no content text' % (i + 1))
            continue
        y0 = min(b[1] for b in content)
        y1 = max(b[3] for b in content)
        fill = (y1 - y0) / (H - FOOTER_STRIP - 20.0)
        pages.append({'n': i + 1, 'fill': round(fill, 3), 'y0': round(y0, 1), 'y1': round(y1, 1)})
        for bb, t in lines:
            if bb[0] < 0 or bb[2] > W:
                problems.append('page %d text crosses the page edge (%.1f..%.1f)' % (i + 1, bb[0], bb[2]))
                break
        if y1 > footer_top + 3:
            problems.append('page %d content runs into the footer (y %.1f, footer at %.1f)' % (i + 1, y1, footer_top))
        if y0 < 8:
            problems.append('page %d content touches the top edge (y %.1f)' % (i + 1, y0))
        if i < len(doc) - 1 and fill < MIN_FILL:
            problems.append('page %d only %.0f%% full' % (i + 1, fill * 100))
    if expected_pages is not None and len(doc) != expected_pages:
        problems.append('page count %d, expected %d' % (len(doc), expected_pages))
    return {'file': path, 'pages': len(doc), 'detail': pages, 'problems': problems,
            'column': [round(doc_x0, 1) if doc_x0 is not None else None,
                       round(doc_x1, 1) if doc_x1 is not None else None]}


def main():
    if len(sys.argv) < 2:
        print('usage: layout-gate.py <pdf> [--pages N] [--json]')
        return 2
    path = sys.argv[1]
    expected = int(sys.argv[sys.argv.index('--pages') + 1]) if '--pages' in sys.argv else None
    res = analyse(path, expected)
    if '--json' in sys.argv:
        print(json.dumps(res, ensure_ascii=False, indent=1))
    else:
        print('FILE', res['file'], '| pages', res['pages'], '| column', res['column'])
        for p in res['detail']:
            if p.get('empty'):
                continue
            print('  p%d fill %.0f%% (y %.0f..%.0f)' % (p['n'], p['fill'] * 100, p['y0'], p['y1']))
        if res['problems']:
            print('LAYOUT-GATE: FAIL')
            for pr in res['problems']:
                print('  -', pr)
        else:
            print('LAYOUT-GATE: PASS')
    return 1 if res['problems'] else 0


if __name__ == '__main__':
    sys.exit(main())
