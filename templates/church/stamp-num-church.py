#!/usr/bin/env python3
import sys, pymupdf
AR=str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')
d=pymupdf.open(sys.argv[1])
for i,page in enumerate(d):
    page.insert_htmlbox(pymupdf.Rect(30,746,60,766),
      '<div style="font-family:\'Noto Naskh Arabic\';font-size:10.5pt;color:#f0ddb4;text-align:left">%s</div>'%str(i+1).translate(AR))
d.save(sys.argv[2],garbage=3,deflate=True)
print('saved',sys.argv[2],d.page_count)
