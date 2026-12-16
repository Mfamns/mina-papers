#!/bin/bash
# usage: build5.sh <content-module.py> "<footer meta>"
# يبني full5.html ثم PDF نهائي f5.pdf (مع العلامة المائية والفوتر) ويطبع عدد الصفحات.
set -e
cd "$(dirname "$0")"
python3 build5.py "$1"
google-chrome --headless --no-sandbox --disable-gpu --no-pdf-header-footer \
  --print-to-pdf=m5.pdf "file://$(pwd)/full5.html" 2>/dev/null
N=$(pdfinfo m5.pdf | awk '/^Pages/{print $2}')
python3 stamp.py "$N" "$2"
qpdf m5.pdf --overlay overlay.pdf -- f5.pdf
python3 measure.py f5.pdf
echo "pages=$N"
