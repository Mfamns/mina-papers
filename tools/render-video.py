#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يرندر فيديو عدد من الموقع (PDF + MP3 + sync) بنفس شكل التطبيق.

    python3 tools/render-video.py --issue spiritual-2026-12-26 [--from 0] [--to 300] [--out out.mp4]

مش محتاج أي مفتاح: بيحمّل الملفات من الموقع العام.
"""
import argparse, json, os, re, subprocess, sys, tempfile, urllib.request
from PIL import Image, ImageDraw, ImageFont

BASE = 'https://mfamns.github.io/mina-papers/'
W, H = 720, 1280
INTRO = 7.0          # مقدمة اللوجو المتحرك — الأصل كامل
TAIL = 4.0           # ثواني زيادة بعد نهاية الصوت: آخر صفحة معروضة وسكوت
FPS = 15


def get(url, path):
    req = urllib.request.Request(url, headers={'User-Agent': 'mina-render'})
    with urllib.request.urlopen(req, timeout=120) as r, open(path, 'wb') as f:
        f.write(r.read())
    return path


def grad():
    im = Image.new('RGB', (W, H)); d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=(int(0x2A + (0x1B - 0x2A) * t), int(0x07 + (0x04 - 0x07) * t), int(0x11 + (0x0B - 0x11) * t)))
    return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--issue', required=True)
    ap.add_argument('--from', dest='t0', type=float, default=0.0)
    ap.add_argument('--to', dest='t1', type=float, default=0.0)
    ap.add_argument('--out', default='')
    ap.add_argument('--fps', type=int, default=FPS)
    ap.add_argument('--crf', default='26')
    ap.add_argument('--abr', default='64k')
    ap.add_argument('--intro', type=float, default=7.0, help='طول المقدمة بالثواني (0 = بدون مقدمة)')
    ap.add_argument('--scale', default='')   # مثال 540:960 — بيصغّر الفريم النهائي بس
    ap.add_argument('--sync', default='', help='اسم ملف التزامن بدل اللي في data.json')
    ap.add_argument('--tail', type=float, default=TAIL, help='ثواني زيادة بعد نهاية الصوت (آخر صفحة)')
    a = ap.parse_args()
    tmp = tempfile.mkdtemp()
    data = json.loads(urllib.request.urlopen(BASE + 'data.json', timeout=60).read().decode('utf-8'))
    it = next((x for x in data['issues'] if x['id'] == a.issue), None)
    if not it:
        sys.exit('issue not found: ' + a.issue)
    pdf = get(BASE + it['pdf'], os.path.join(tmp, 'i.pdf'))
    mp3 = get(BASE + it['audio'], os.path.join(tmp, 'a.mp3'))
    art = get(BASE + 'cube-splash.mp4', os.path.join(tmp, 'art.mp4'))
    # توقيت قلبة كل صفحة من ملف التزامن — نفس اللي التطبيق بيعمله (مش تقسيم متساوي)
    page_starts = None
    if a.sync:
        it['sync'] = a.sync

    untimed = []

    def starts_from_sync(sy):
        """بداية كل صفحة من ملف الالتزامن — الصفحات اللي مفيهاش كلمات بتاخد بدايتها من آخر كلمة في اللي قبلها"""
        pgs = sy.get('pages', [])
        st = []
        for i, pg in enumerate(pgs):
            ts = [w['t0'] for b in pg.get('blocks', []) for w in b.get('words', [])]
            if ts:
                st.append(min(ts))
            else:
                untimed.append(i)
                if i == 0:
                    st.append(0.0)
                else:
                    ends = [w['t1'] for b in pgs[i-1].get('blocks', []) for w in b.get('words', []) if 't1' in w]
                    st.append(max(ends) if ends else (st[-1] if st else 0.0))
        return st

    if it.get('sync'):
        sy = None
        try:
            sy = json.loads(urllib.request.urlopen(BASE + 'sync/' + it['sync'] + '.json', timeout=60).read().decode('utf-8'))
        except Exception:
            try:   # لو الملف لسه مش مرفوع، نقراه من الريبو المحلي
                sy = json.load(open('sync/%s.json' % it['sync'], encoding='utf-8'))
            except Exception:
                sy = None
        if sy:
            page_starts = starts_from_sync(sy)

    subprocess.run(['pdftoppm', '-r', '110', '-png', pdf, os.path.join(tmp, 'pg')], check=True)
    pages = sorted(p for p in os.listdir(tmp) if p.startswith('pg-') and p.endswith('.png'))
    page_imgs = [Image.open(os.path.join(tmp, p)).convert('RGB') for p in pages]

    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', art, '-vf', 'fps=8,scale=240:240', os.path.join(tmp, 'art_%03d.png')], check=True)
    artf = sorted(f for f in os.listdir(tmp) if f.startswith('art_') and f.endswith('.png'))
    logo = [Image.open(os.path.join(tmp, f)).convert('RGB').resize((104, 104)) for f in artf]

    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp3],
                               capture_output=True, text=True).stdout.strip() or 0)
    t0 = max(0.0, a.t0); t1 = a.t1 if a.t1 and a.t1 > t0 else dur
    t1 = min(t1, dur) if dur else t1
    fb = lambda s: ImageFont.truetype('fonts/NotoSansArabic-Bold.ttf', s)
    fr = lambda s: ImageFont.truetype('fonts/NotoSansArabic-Regular.ttf', s)
    def art_frame(t):
        """نفس لوب المقدمة بالظبط: ٨ فريم/ثانية على الأصل الكامل (٧ ثواني)"""
        if not logo:
            return None
        return logo[int(max(0.0, t) * 8) % len(logo)]

    def ar(d, xy, t, f, c):
        d.text(xy, t, font=f, fill=c, anchor='mm', direction='rtl', language='ar')

    AR_DIG = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')

    def adig(s):
        return s.translate(AR_DIG)

    def rich(d, xy, text, f, c, gap=14):
        """نص فيه فاصل · أو — : الفاصل بيتـرسم بشكل حقيقي (الخط العربي مفيهوش الرمز)"""
        cx, cy = xy
        text = adig(text)
        toks = re.split(r'\s*([·—])\s*', text)
        if len(toks) == 1:
            ar(d, (cx, cy), text, f, c)
            return
        widths = []
        for t in toks:
            if t == '·':
                widths.append(5)
            elif t == '—':
                widths.append(26)
            else:
                widths.append(f.getlength(t, direction='rtl', language='ar'))
        total = sum(widths) + gap * (len(toks) - 1)
        x = cx + total / 2.0
        for t, w in zip(toks, widths):
            if t == '·':
                mx = x - w / 2.0
                d.ellipse([mx - 3, cy - 3, mx + 3, cy + 3], fill=c)
            elif t == '—':
                mx = x - w / 2.0
                d.rectangle([mx - w / 2, cy - 2, mx + w / 2, cy + 2], fill=c)
            else:
                d.text((x, cy), t, font=f, fill=c, anchor='rm', direction='rtl', language='ar')
            x -= w + gap

    _sec = next((x for x in data.get('sections', []) if x.get('id') == it.get('section')), {})
    secname = _sec.get('videoName') or _sec.get('name', '')
    secfull = _sec.get('name', '')

    bg = grad()
    n_intro = int(max(0.0, a.intro) * a.fps)
    n_body = int((t1 - t0) * a.fps)
    # الذيل: ٢ ثانية لكل صفحة من غير كلام (بحد أدنى ٤) — بتتقسم عليهم بالتساوي
    tail_sec = max(float(a.tail or 0), 2.0 * len(untimed)) if untimed else float(a.tail or 0)
    if untimed:
        slot = tail_sec / len(untimed)
        for k, idx in enumerate(untimed):
            if page_starts and idx < len(page_starts):
                page_starts[idx] = t1 + k * slot
        print('  ذيل %.1f ث موزّع على %d صفحة غير متوقتة' % (tail_sec, len(untimed)), file=sys.stderr)
    n_tail = int(max(0.0, tail_sec) * a.fps)
    total_pages = len(page_imgs)
    if page_starts:
        if len(page_starts) < total_pages:
            print('  تنبيه: الـsync فيه %d صفحة والـPDF %d — كمّلت من الآخر' % (len(page_starts), total_pages), file=sys.stderr)
            while len(page_starts) < total_pages:
                page_starts.append(page_starts[-1])
        elif len(page_starts) > total_pages:
            print('  تنبيه: الـsync فيه %d صفحة والـPDF %d — قصيت الزيادة' % (len(page_starts), total_pages), file=sys.stderr)
            page_starts = page_starts[:total_pages]
    else:
        print('  تنبيه: مفيش sync — تقسيم متساوي', file=sys.stderr)
        page_starts = [t0 + (i / float(max(1, total_pages))) * (t1 - t0) for i in range(total_pages)]
    if n_intro == 0:
        logo_cycle = logo
    os.makedirs(os.path.join(tmp, 'fr'), exist_ok=True)
    for i in range(n_intro + n_body + n_tail):
        if i < n_intro:
            im = Image.new('RGB', (W, H), (0x14, 0x03, 0x09))
            src = art_frame(i / float(a.fps))
            k = min((W - 60) / src.width, (H - 260) / src.height)
            c = src.resize((int(src.width * k), int(src.height * k)))
            im.paste(c, ((W - c.width) // 2, (H - c.height) // 2 - 40))
            d = ImageDraw.Draw(im)
            ar(d, (W // 2, H - 150), 'جرايد مينا', fb(46), (0xE6, 0xC5, 0x7E))
            ar(d, (W // 2, H - 104), secname, fr(26), (0xD9, 0xBE, 0x9F))
        else:
            j = i - n_intro
            im = bg.copy(); d = ImageDraw.Draw(im)
            d.rectangle([W // 2 - 8, 34, W // 2 + 8, 80], fill=(0xE6, 0xC5, 0x7E))
            d.rectangle([W // 2 - 26, 52, W // 2 + 26, 64], fill=(0xE6, 0xC5, 0x7E))
            rich(d, (W // 2, 132), it.get('title') or '', fb(34), (0xFB, 0xF1, 0xDF))
            ar(d, (W // 2, 170), secfull, fr(24), (0xD9, 0xBE, 0x9F))
            in_tail = j >= n_body
            ct = (t1 + (j - n_body) / float(a.fps)) if in_tail else (t0 + j / float(a.fps))
            pi = 0
            for _k, _st in enumerate(page_starts):
                if ct >= _st:
                    pi = _k
            pi = min(total_pages - 1, pi)
            p = page_imgs[pi]
            top, bottom = 200, H - 130
            k = min((W - 48) / p.width, (bottom - top) / p.height)
            pw, ph = int(p.width * k), int(p.height * k)
            px = (W - pw) // 2
            ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
            ImageDraw.Draw(ov).rectangle([px + 6, top + 6, px + pw + 6, top + ph + 6], fill=(0, 0, 0, 64))
            im = Image.alpha_composite(im.convert('RGBA'), ov).convert('RGB')
            d = ImageDraw.Draw(im)
            im.paste(p.resize((pw, ph), Image.LANCZOS), (px, top))
            prog = 1.0 if in_tail else j / max(1, n_body)
            d.rectangle([48, H - 96, W - 48, H - 88], fill=(0x3a, 0x1a, 0x24))
            d.rectangle([48, H - 96, 48 + int((W - 96) * prog), H - 88], fill=(0xE6, 0xC5, 0x7E))
            _ct = ct
            mm = int(_ct) // 60; ss = int(_ct) % 60
            rich(d, (W // 2, H - 44), 'صفحة %d من %d   ·   %d:%02d' % (pi + 1, total_pages, mm, ss), fr(24), (0xF3, 0xE6, 0xD0))
            lg = art_frame(j / float(a.fps))
            if lg is not None:
                mask = Image.new('L', (104, 104), 0)
                ImageDraw.Draw(mask).rounded_rectangle([0, 0, 103, 103], radius=20, fill=255)
                im.paste(lg, (W - 126, 18), mask)
                d.rounded_rectangle([W - 126, 18, W - 22, 122], radius=20, outline=(0xE6, 0xC5, 0x7E), width=3)
        im.save(os.path.join(tmp, 'fr', 'f%05d.jpg' % i), quality=88)

    out = a.out or ('video-%s-%d-%d.mp4' % (a.issue, int(t0), int(t1)))
    cmd = ['ffmpeg', '-y', '-v', 'error',
           '-framerate', str(a.fps), '-i', os.path.join(tmp, 'fr', 'f%05d.jpg'),
           '-ss', str(t0), '-t', str(t1 - t0), '-i', mp3]
    # الصوت يتأخر بمقدار المقدمة: الكلام يبدأ عند اللحظة اللي الصفحة الأولى بتظهر فيها
    af = []
    if a.intro > 0:
        af.append('adelay=%d:all=1' % int(round(a.intro * 1000)))
    if a.tail and a.tail > 0:
        af.append('apad=pad_dur=%.2f' % tail_sec)
    if af:
        cmd += ['-af', ','.join(af)]
    if a.scale:
        cmd += ['-vf', 'scale=' + a.scale]
    cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', a.crf, '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', a.abr, '-shortest', '-movflags', '+faststart', out]
    subprocess.run(cmd, check=True)
    print('OK', out, os.path.getsize(out), 'bytes')


if __name__ == '__main__':
    main()
