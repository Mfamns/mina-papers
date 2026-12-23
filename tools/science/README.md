# أدوات عدد العلوم والتكنولوجيا

حزمة كاملة تبني العدد من ملف محتوى واحد لحد PDF نهائي + سكريبت صوت.

## الملفات
- `build5.py` — يبني `full5.html` (العدد + جدول المصادر في نفس الملف) و`news5.html` و`sources5.html` و`/downloads/tech-out.html`. فيه التشكيل (mishkal)، أرقام عربية-هندية، التاريخ القبطي، تلوين الحركات، وعزل الكلمات اللاتينية في `.lat` عشان ما تتقطعش.
- `build5.sh` — الخط كامل: build5.py → chrome headless print → stamp.py (علامة مائية + فوتر) → qpdf overlay → f5.pdf.
- `stamp.py` — overlay.pdf: العلامة المائية + الفوتر (لوجو + نص عربي بالـPIL/raqm).
- `script_from_content.py` — سكريبت الصوت من نفس ملف المحتوى: أرقام بالكلام، لاتيني متهجّى، صيغة كاملة للعدد.
- `split6.py` — تقسيم السكريبت لأجزاء ≤ ١٤٠٠ حرف عند حدود الجمل.
- `measure.py` — فحص: أصغر حجم نص فعلي + سطور تبدأ/تنتهي بشرطة.
- `img/wm.png`, `img/logo.png` — العلامة واللوجو.

## الاستخدام
```bash
# content5.py فيه C = {issue, iso, date_full, standfirst, top3[...], sections[...], audio?}
python3 build5.py content5.py
google-chrome --headless --no-sandbox --disable-gpu --no-pdf-header-footer \
  --print-to-pdf=m5.pdf file:///abs/path/full5.html
N=$(pdfinfo m5.pdf | awk '/^Pages/{print $2}')
python3 stamp.py "$N" "العدد ٩ ، الأربعاء ١٦ ديسمبر ٢٠٢٦"
qpdf m5.pdf --overlay overlay.pdf -- f5.pdf
python3 measure.py f5.pdf

python3 script_from_content.py content5.py /downloads/tts-issueN
python3 split6.py /downloads/tts-issueN/script.txt /downloads/tts-issueN 1400
```

## قواعد لازم تفضل متطبقة
- المتن ٢٠ نقطة عريض، ممنوع أي نص تحت ١٤ (أرضية ١٣). لو ضاق المكان زوّد صفحة بدل ما تصغّر.
- العناوين بلون كحلي `#1F3864`، الحركات `#9C3B4A` والحروف `#111111`.
- الأرقام عربية-هندية في كل حاجة إلا جوه اللينكات والمعرّفات (CVE مثلاً).
- ممنوع سطر يبدأ أو ينتهي بشرطة. الكلمات اللاتينية في `<span class="lat">` عشان ما تتقطعش.
- خط Noto Kufi مفيهوش أي ترقيم لاتيني: في سياق الكوفي استخدم «،» أو كلام عربي.
- مفيش محتوى إسلامي في العدد خالص (الجمهور قبطي أرثوذكسي).
- أخبار بس: مفيش كلام عن الطريقة أو مواقع محجوبة أو «محتاج تحقق».
- كل رقم وادعاء علمي لازم يكون موجود في المصدر المكتوب جنبه.

## النسخة المعتمدة من الأدوات

`science-tools.tar.gz` في المجلد ده — **المعتمد md5 `6002a974c86003cc1c06e607a49c45ba`** (١٢٬٠٨٤ بايت، من وكيل العلوم ٢٣ ديسمبر ٢٠٢٦).
