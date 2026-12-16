# -*- coding: utf-8 -*-
"""overlay.pdf: watermark + footer (logo + RTL text drawn with PIL/raqm). usage: stamp.py <pages> "<meta>" """
import sys, os
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
KU = '/usr/share/fonts/truetype/noto/NotoKufiArabic-Bold.ttf'

def footer_image(text, px=72):
    f = ImageFont.truetype(KU, px)
    tmp = Image.new('RGBA', (10, 10)); d = ImageDraw.Draw(tmp)
    box = d.textbbox((0, 0), text, font=f, direction='rtl', language='ar')
    w, h = box[2] - box[0], box[3] - box[1]
    img = Image.new('RGBA', (w + 12, h + 12), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.text((6 - box[0], 6 - box[1]), text, font=f, fill=(74, 66, 58, 255),
           direction='rtl', language='ar')
    path = os.path.join(HERE, 'footer_txt.png'); img.save(path)
    return path, img.size

pages = int(sys.argv[1]); meta = sys.argv[2]
text = 'نشرة أخبار العلوم والتكنولوجيا اليومية ، مينا ، ' + meta
fpath, (fw, fh) = footer_image(text)
W, H = A4
MM = 2.8346
ML, MR = 11 * MM, 11 * MM
c = canvas.Canvas(os.path.join(HERE, 'overlay.pdf'), pagesize=A4)
wm = ImageReader(os.path.join(HERE, 'img/wm.png'))
logo = ImageReader(os.path.join(HERE, 'img/logo.png'))
for _ in range(pages):
    iw, ih = wm.getSize(); ww = W - ML - MR; wh = ww * ih / iw
    c.saveState(); c.setFillAlpha(0.055)
    c.drawImage(wm, ML, (H - wh) / 2.0 - 6, width=ww, height=wh, mask='auto')
    c.restoreState()
    fy = 9 * MM
    c.setStrokeColorRGB(0.07, 0.07, 0.07); c.setLineWidth(0.9)
    c.line(ML, fy + 7.4 * MM, W - MR, fy + 7.4 * MM)
    lw = 13 * MM; liw, lih = logo.getSize()
    c.drawImage(logo, ML, fy - 1.0 * MM, width=lw, height=lw * lih / liw, mask='auto')
    th = 9.4                      # target text height in points
    tw = fw * th / fh
    c.drawImage(ImageReader(fpath), (W - tw) / 2.0 + lw / 2.0, fy + 1.7 * MM,
                width=tw, height=th, mask='auto')
    c.showPage()
c.save()
print('overlay ok', pages, 'pages')
