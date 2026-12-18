#!/usr/bin/env python3
import sys, pymupdf
AR=str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')
mm=72/25.4
d=pymupdf.open(sys.argv[1])
for i,page in enumerate(d):
    W,H=page.rect.width,page.rect.height
    page.insert_htmlbox(pymupdf.Rect(W-26*mm,H-9*mm,W-12*mm,H-3*mm),
      '<div style="font-family:\'Noto Naskh Arabic\';font-size:10.5pt;color:#14314F;text-align:right">%s</div>'%str(i+1).translate(AR))
d.save(sys.argv[2],garbage=3,deflate=True)
print('saved',sys.argv[2],d.page_count)
