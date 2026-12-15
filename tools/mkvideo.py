#!/usr/bin/env python3
# يبني فريمات فيديو العدد: صفحة PDF + هيدر + شريط تقدم، ويطلع ملف concat لـffmpeg
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

W, H = 720, 1280
BG1, BG2 = (42, 7, 17), (27, 4, 11)
GOLD = (230, 197, 126)
CREAM = (251, 241, 223)
MUTED = (217, 190, 159)
FONT_B = "/usr/share/fonts/truetype/noto/NotoNaskhArabic-Bold.ttf"
FONT_R = "/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf"
if not os.path.exists(FONT_R):
    FONT_R = "/usr/share/fonts/truetype/noto/NotoSansArabic-CondensedSemiBold.ttf"

def ar(n):
    # أرقام غربية: الأرقام العربية الهندية تُقرأ خطأ (٥ كأنها ٠)
    return str(n)

def tstr(s):
    s = max(0, int(s))
    return "%d:%02d" % (s // 60, s % 60)

import arabic_reshaper

def rtl_fix(t):
    # PIL/libraqm يتولى ترتيب bidi، فالمطلوب فقط وصل الحروف
    try:
        return arabic_reshaper.reshape(t)
    except Exception:
        return t

def main():
    sync_path, pdf_path, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    title = sys.argv[4] if len(sys.argv) > 4 else ''
    section = sys.argv[5] if len(sys.argv) > 5 else ''
    d = json.load(open(sync_path))
    pages = d.get('pages') or []
    total = float(d.get('duration') or 0)
    starts = []
    for p in pages:
        t = None
        for b in p.get('blocks', []):
            for w in b.get('words', []):
                if w.get('t0') is not None:
                    t = w['t0'] if t is None else min(t, w['t0'])
        starts.append(t)
    # أي صفحة من غير توقيت: توزيع متساوي
    for i in range(len(starts)):
        if starts[i] is None:
            starts[i] = (total / max(1, len(starts))) * i
    starts[0] = 0.0
    for i in range(1, len(starts)):
        if starts[i] <= starts[i - 1]:
            starts[i] = starts[i - 1] + 1.0
    os.makedirs(out_dir, exist_ok=True)
    subprocess.run(['pdftoppm', '-r', '110', '-png', pdf_path, os.path.join(out_dir, 'raw')], check=True)
    raws = sorted([f for f in os.listdir(out_dir) if f.startswith('raw-') and f.endswith('.png')])
    fb = ImageFont.truetype(FONT_B, 34)
    fs = ImageFont.truetype(FONT_R, 24)
    ff = ImageFont.truetype(FONT_R, 26)
    concat = []
    n = len(starts)
    for i, t0 in enumerate(starts):
        t1 = starts[i + 1] if i + 1 < n else max(total, t0 + 2)
        dur = max(0.6, t1 - t0)
        img = Image.new('RGB', (W, H), BG1)
        dr = ImageDraw.Draw(img)
        for y in range(H):
            k = y / H
            dr.line([(0, y), (W, y)], fill=(
                int(BG1[0] * (1 - k) + BG2[0] * k),
                int(BG1[1] * (1 - k) + BG2[1] * k),
                int(BG1[2] * (1 - k) + BG2[2] * k)))
        # صليب
        dr.rectangle([W // 2 - 8, 30, W // 2 + 8, 78], fill=GOLD)
        dr.rectangle([W // 2 - 26, 48, W // 2 + 26, 60], fill=GOLD)
        dr.text((W / 2, 118), rtl_fix(title), font=fb, fill=CREAM, anchor='mm')
        dr.text((W / 2, 160), rtl_fix(section), font=fs, fill=MUTED, anchor='mm')
        # الصفحة
        top, bottom = 200, H - 120
        pg = Image.open(os.path.join(out_dir, raws[i] if i < len(raws) else raws[-1])).convert('RGB')
        maxw, maxh = W - 48, bottom - top
        k = min(maxw / pg.width, maxh / pg.height)
        pw, ph = int(pg.width * k), int(pg.height * k)
        pg = pg.resize((pw, ph), Image.LANCZOS)
        x, y = (W - pw) // 2, top + (maxh - ph) // 2
        dr.rectangle([x + 6, y + 6, x + pw + 6, y + ph + 6], fill=(18, 3, 8))
        img.paste(pg, (x, y))
        # فوتر
        prog = (i + 1) / n
        dr.rectangle([48, H - 92, W - 48, H - 84], fill=(60, 22, 36))
        dr.rectangle([48, H - 92, 48 + int((W - 96) * prog), H - 84], fill=GOLD)
        dr.text((W / 2, H - 46), rtl_fix('صفحة %s من %s' % (ar(i + 1), ar(n))),
                font=ff, fill=CREAM, anchor='mm')
        fp = os.path.join(out_dir, 'f%03d.png' % (i + 1))
        img.save(fp, optimize=True)
        concat.append((fp, dur))
        print('page %d: %.1fs -> %.1fs' % (i + 1, t0, t1))
    with open(os.path.join(out_dir, 'list.txt'), 'w') as f:
        for fp, dur in concat:
            f.write("file '%s'\nduration %.3f\n" % (fp, dur))
        f.write("file '%s'\n" % concat[-1][0])
    print('frames:', len(concat), 'total:', total)
    if len(sys.argv) > 6 and sys.argv[6] == 'encode':
        kf = []
        acc = 0.0
        for _, dd in concat:
            kf.append('%.3f' % acc); acc += dd
        audio = sys.argv[7] if len(sys.argv) > 7 else pdf_path[:-4] + '.mp3'
        out = sys.argv[8] if len(sys.argv) > 8 else os.path.join(
            os.path.dirname(os.path.abspath(pdf_path)), 'videos',
            os.path.basename(pdf_path)[:-4] + '.mp4')
        os.makedirs(os.path.dirname(out), exist_ok=True)
        cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0',
               '-i', os.path.join(out_dir, 'list.txt'), '-i', audio, '-t', '%.3f' % total,
               '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage',
               '-crf', '30', '-r', '3', '-pix_fmt', 'yuv420p',
               '-force_key_frames', ','.join(kf),
               '-c:a', 'aac', '-ac', '1', '-b:a', '48k', '-ar', '44100',
               '-movflags', '+faststart', out]
        print('encoding:', out)
        subprocess.run(cmd, check=True)
        print('size: %.1f MB' % (os.path.getsize(out) / 1048576.0))

if __name__ == '__main__':
    main()
