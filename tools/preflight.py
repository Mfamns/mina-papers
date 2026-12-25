#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Preflight gate: refuse to upload or deliver an issue that breaks the template rules.

    python3 tools/preflight.py <built>.html [--pdf X.pdf] [--audio X.mp3] [--sync X.json]
                               [--min 99] [--images-required]

Checks
  1 tashkeel    share of Arabic words in the printed text that carry at least one haraka.
                Measured on the built HTML (what is printed), because a PDF text layer
                splits harakat into separate glyph runs and always under-reports.
  2 template    masthead, footer and page-number markers present in the HTML
  3 images      every item block has an image when --images-required is given
  4 fill        every page is at least 60% full except the sources page (needs --pdf)
  5 audio       24000 Hz, mono, 64 kbps (needs --audio)
  6 sync        sync duration matches the audio duration within 0.2 s (needs --sync + --audio)
  7 pages       every page in data.json's "pages" is either in the sync file or declared in
                "untimedPages" (needs --pages + --sync). Stops the reader promising a page it
                cannot show. `--data data.json` audits every issue in the file.

Exit 0 = PASS, 1 = FAIL.
"""
import argparse, json, os, re, subprocess, sys

HAR = re.compile('[\u064B-\u0652\u0670]')
AR = re.compile('[\u0621-\u064A]')


def html_text(path):
    h = open(path, encoding='utf-8').read()
    h = re.sub(r'<script.*?</script>', ' ', h, flags=re.S)
    h = re.sub(r'<style.*?</style>', ' ', h, flags=re.S)
    return h, re.sub(r'<[^>]+>', ' ', h)


# Words the owner ruled out of the denominator (25 Dec 2026): «آل» cannot carry a haraka
# without breaking the no-haraka-on-the-last-letter rule, and the rest are words the
# source article itself cut («سنو», «الإسك», «الكواد») plus «ال»+digit markers.
ALLOW = {'آل', 'ال١', 'ال٥', 'ال٢٢', 'سنو', 'الإسك', 'الكواد'}


def _bare(w):
    return re.sub(r'[^\u0621-\u064A\u0660-\u0669]', '', w)


def tashkeel(html):
    # count real Arabic words: skip printed URLs and single-letter markers (م/ص)
    words = [w for w in re.split(r'\s+', html)
             if AR.search(w) and '://' not in w
             and len(re.sub(r'[^\u0621-\u064A]', '', w)) > 1]
    kept = [w for w in words if _bare(w) not in ALLOW]
    skipped = len(words) - len(kept)
    marked = [w for w in kept if HAR.search(w)]
    pct = 100.0 * len(marked) / len(kept) if kept else 0.0
    return len(kept), len(marked), pct, skipped


def audio_spec(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0',
                          '-show_entries', 'stream=sample_rate,channels,bit_rate',
                          '-show_entries', 'format=duration', '-of', 'json', path],
                         capture_output=True, text=True).stdout
    d = json.loads(out)
    if not d.get('streams'):
        raise SystemExit('cannot probe audio: ' + path)
    st = d['streams'][0]
    return (int(st['sample_rate']), int(st['channels']), int(st.get('bit_rate') or 0),
            float(d['format']['duration']))


def page_fills(pdf):
    r = subprocess.run(['python3', os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                                'layout-gate.py'), pdf],
                       capture_output=True, text=True)
    fills = [(int(m.group(1)), float(m.group(2)))
             for m in re.finditer(r'p(\d+) fill (\d+)%', r.stdout)]
    return fills, r.stdout


def audit_data(path):
    """يتأكد إن كل عدد في data.json: عدد صفحاته = صفحات السينك (أو مغطاة بـ untimedPages)."""
    d = json.load(open(path, encoding='utf-8'))
    bad, miss = [], []
    for it in d.get('issues') or []:
        sid = it.get('sync')
        if not sid:
            continue          # العدد ده بيتقرأ نص/PDF مش سينك — صفحاته مش من السينك
        fp = os.path.join('sync', sid + '.json')
        if not os.path.exists(fp):
            miss.append(it.get('id'))
            continue
        try:
            s = json.load(open(fp, encoding='utf-8'))
        except Exception:
            miss.append(it.get('id'))
            continue
        have = set()
        for i, pg in enumerate(s.get('pages') or []):
            have.add(int(pg.get('n') or (i + 1)))
        declared = set(int(x) for x in (it.get('untimedPages') or []))
        n = it.get('pages') or 0
        gaps = [p for p in range(1, n + 1) if p not in have and p not in declared]
        if gaps:
            bad.append((it.get('id'), n, len(have), gaps[:5]))
    print('issues %d · sync pages mismatch %d · sync file missing %d'
          % (len(d.get('issues') or []), len(bad), len(miss)))
    for b in bad:
        print('  %-26s pages %-3s sync %-3s gaps %s' % b)
    if miss:
        print('  missing sync files: %s' % ', '.join(str(x) for x in miss[:20]))
    return 0 if not bad else 1


def main():
    if len(sys.argv) > 2 and sys.argv[1] == '--data':
        sys.exit(audit_data(sys.argv[2]))
    ap = argparse.ArgumentParser()
    ap.add_argument('html')
    ap.add_argument('--pdf')
    ap.add_argument('--audio')
    ap.add_argument('--sync')
    ap.add_argument('--pages', type=int, help='عدد صفحات العدد من data.json')
    ap.add_argument('--untimed', default='', help='صفحات معلنة كغير موقوتة، مثال "20,21"')
    ap.add_argument('--data', help='audit every issue in data.json against its sync file')
    ap.add_argument('--min', type=float, default=95.0)
    ap.add_argument('--images-required', action='store_true')
    ap.add_argument('--min-fill', type=float, default=60.0)
    ap.add_argument('--wm-min', type=int, default=600)
    ap.add_argument('--watermark', action='store_true',
                    help='require at least one image (the page watermark) on every page')
    a = ap.parse_args()

    problems, notes = [], []
    raw, text = html_text(a.html)

    n, m, pct, skipped = tashkeel(text)
    notes.append('tashkeel %d/%d words = %.1f%% (min %.0f%%) · %d مستثناة'
                 % (m, n, pct, a.min, skipped))
    if pct < a.min:
        problems.append('tashkeel %.1f%% < %.0f%%' % (pct, a.min))

    # masthead / footer / page numbers live in the page markup and the page script,
    # so look for their structural markers in the built HTML (the PDF text layer
    # splits Arabic clusters and is not a reliable place to look for words)
    file_text = open(a.html, encoding='utf-8').read()
    for label, pat in (('masthead', r'class="masthead"'),
                       ('footer', "class=\"foot\"|'foot'"),
                       ('page number', "صفحة")):
        if not re.search(pat, file_text):
            problems.append('template element missing: ' + label)

    urls = re.findall(r'https?://[^\s"<]+', file_text) + re.findall(r'href="([^"]+)"', file_text)
    bad_urls = [u for u in urls if HAR.search(u)]
    if bad_urls:
        problems.append('%d link(s) carry harakat — broken URLs' % len(bad_urls))

    if a.images_required:
        items = len(re.findall(r'data-kind="item"', raw))
        imgs = len(re.findall(r'<img ', raw))
        notes.append('images %d / items %d' % (imgs, items))
        if imgs < items:
            problems.append('only %d images for %d items' % (imgs, items))

    if a.pdf:
        fills, out = page_fills(a.pdf)
        if not fills:
            problems.append('layout-gate produced no page fills')
        thin = [(p, f) for p, f in fills[:-1] if f < a.min_fill]
        notes.append('page fill ' + ' '.join('%d:%d%%' % (p, f) for p, f in fills))
        for p, f in thin:
            problems.append('page %d only %d%% full' % (p, f))
        if 'FAIL' in out:
            for line in out.splitlines():
                if line.strip().startswith('- '):
                    problems.append('layout-gate: ' + line.strip()[2:])

    if a.watermark:
        # the watermark is CSS/vector art, so it is checked by rendering the page twice
        # (with and without the watermark layer) and diffing the central band
        wm_tool = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'wm-audit.py')
        r = subprocess.run(['python3', wm_tool, a.html], capture_output=True, text=True)
        out = (r.stdout or '') + (r.stderr or '')
        for line in out.strip().splitlines()[:2]:
            notes.append(line.strip())
        if r.returncode != 0:
            problems.append('watermark missing on at least one page (see delta above)')

    audio_dur = None
    if a.audio:
        sr, ch, br, audio_dur = audio_spec(a.audio)
        notes.append('audio %d Hz · %s · %d kbps · %.3f s'
                     % (sr, 'mono' if ch == 1 else '%dch' % ch, round(br / 1000), audio_dur))
        if sr != 24000 or ch != 1 or abs(br - 64000) > 8000:
            problems.append('audio spec off: %d Hz / %d ch / %d kbps' % (sr, ch, br))

    sync_pages = None
    if a.sync:
        s = json.load(open(a.sync, encoding='utf-8'))
        dur = float(s.get('duration') or 0)
        notes.append('sync %.2f s' % dur)
        if audio_dur and abs(dur - audio_dur) > 0.2:
            problems.append('sync %.2f s vs audio %.2f s (diff %.2f > 0.2)'
                            % (dur, audio_dur, abs(dur - audio_dur)))
        sync_pages = set()
        for i, pg in enumerate(s.get('pages') or []):
            try:
                sync_pages.add(int(pg.get('n') or (i + 1)))
            except Exception:
                sync_pages.add(i + 1)
        notes.append('sync pages %d' % len(sync_pages))

    if a.pages and sync_pages is not None:
        declared = set(int(x) for x in re.findall(r'\d+', a.untimed or ''))
        gaps = [p for p in range(1, a.pages + 1) if p not in sync_pages and p not in declared]
        notes.append('data.json pages %d · untimed %s' % (a.pages, sorted(declared) or '—'))
        if gaps:
            problems.append('pages %d but sync has %d page(s) — الصفحات دي مش في السينك ومش معلنة untimed: %s'
                            % (a.pages, len(sync_pages), gaps))

    for note in notes:
        print('  ' + note)
    if problems:
        print('PREFLIGHT: FAIL')
        for p in problems:
            print('  - ' + p)
        sys.exit(1)
    print('PREFLIGHT: PASS')


if __name__ == '__main__':
    main()
