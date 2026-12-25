# استرجاع مولّد «أخبار مينا اليومية»

المجلد `/workspace/econ` هو المكان الدائم. لو البيئة اتمسحت، الخطوات دي ترجّع كل حاجة.

## ١) الملفات اللي لازم تكون موجودة
```
econ/
  build/build.py        # HTML → PDF بـChrome headless
  build/tashkeel.py     # التشكيل (byt5 + مشكال)
  build/prep.py         # يشكّل ملف العدد كامل (يكمل لو اتقطع)
  build/n2w.py          # الأرقام بالكلام + الجر بعد حروف الجر
  build/make_script.py  # سكريبت النشرة (مقاطع مرقّمة)
  build/tk_script.py    # تشكيل السكريبت مقطع مقطع
  build/numbers_gate.py # بوابة الأرقام (JSON ↔ سكريبت)
  build/news.py         # جلب أخبار المصدرين
  ref/build-sync.py     # مولّد السينك (من الريبو)
  assets/logo.png       # لوجو الاقتصاد (المربع الأخضر)
  assets/logo-lockup.png
  issues/               # ملفات الأعداد (JSON)
  out/                  # المخرجات
```
اللوجو: من الريبو `https://mfamns.github.io/mina-papers/logo-economy.png` و`logo-economy-lockup.png`.
الأعداد المرجعية للشكل: `economy-2026-12-20.pdf` … `economy-2026-12-23.pdf` على نفس الموقع.

## ٢) الحزم
```
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install transformers mishkal num2words faster-whisper
```
الخطوط: `Noto Naskh Arabic` (Regular/Bold) — موجودة في الصورة، ولو مش موجودة نزّلها في `/usr/share/fonts`.

## ٣) تشغيل عدد جديد
```
python3 build/news.py 2026/12/24 2026/12/23       # يجيب المقالات في news/pool.json
# اكتب issues/2026-12-24.json بنفس شكل 2026-12-23.json
python3 build/prep.py issues/2026-12-24.json issues/2026-12-24-tk.json   # التشكيل
python3 build/build.py issues/2026-12-24-tk.json out/economy-2026-12-24  # الـPDF
python3 build/make_script.py issues/2026-12-24.json out/script-raw.txt
python3 build/tk_script.py out/script-raw.txt out/economy-2026-12-24-script.txt
python3 build/numbers_gate.py issues/2026-12-24.json out/economy-2026-12-24-script.txt
```

## ٤) قواعد التشكيل
- موديل `glonor/byt5-arabic-diacritization` على الجمل القصيرة (أقصى ١١٠ حرف)، والأرقام واللاتيني بتعدّي زي ما هي.
- الكلمة اللي مش متأكدين منها تفقد علاماتها بدل ما تاخد علامات مخمّنة.
- مفيش تشكيل على الأرقام والنسب واللاتيني.
- السقف المقبول ٠٫٤٦ على الحروف (بيوصل ٠٫٧–٠٫٨).

## ٥) قواعد السكريبت الصوتي
- كل رقم بالكلام؛ العشري بيبدأ بـ«صفر فاصلة …» لو الورق فيه ٠٫٦٦.
- الأعداد بعد «من/إلى/أول/خلال/حتى/بعد/قبل/نحو» بتتجر (ألفين، مئتين، ثلاثين).
- مفيش «===» ولا عناوين أقسام في السكريبت.

## ٦) السينك
`ref/build-sync.py --id economy-YYYY-MM-DD --audio … --script … --out sync/`
وبعده تدقيق التوقيتات على تفريغ آلي (faster-whisper) — التوقيتات اللي بتطلع من السكتات لوحدها بتزيغ ٥–٧ ثواني في النص الطويل.

## ٧) العلامة المائية — القاعدة (٢٥ ديسمبر ٢٠٢٦)

العلامة المائية في كل قوالبنا **vector/CSS** — قاعدة `.page::before` في الـHTML — مش صورة مدمجة في الـPDF. يعني:

- عدّ الصور في الـPDF (`pdfimages -list`) أو عدّ ملفات الـassets **مش فحص** — ورقة ممكن تكون عليها العلامة ومفيش صورة زيادة، والعكس.
- الفحص الصح: **ترندر كل صفحة مرتين**، مرة عادي ومرة والطبقة متقفلة، وتقيس الفرق في وسط الصفحة.

```
python3 tools/wm-audit.py <built>.html [--min-delta 3] [--dpi 60]
```

- الأداة بتستبدل قاعدة `.page::before` بـ`content:none` وبتقارن متوسط الرمادي في الشريط الأوسط (٢٢٪–٧٨٪ عرضًا، ٢٥٪–٧٨٪ طولًا) لكل صفحة.
- delta ≥ ٣ = الصفحة عليها علامة. delta ≈ ٠ = مفيش علامة.
- معايرة عندنا: صفحة عليها علامة ≈ ٧.٥–١٥.٧، وصفحة من غيرها ≈ ٠.٠.
- `preflight.py --watermark` بيشغّل نفس الفحص ويفشل (exit 1) لو أي صفحة تحت الحد — الشرط مستقل تمامًا عن عدّ الصور.
- لو الأداة طبعت `no .page::before rule found` يبقى القالب بيرسم العلامة بطريقة تانية: أوقف وشوف بعينك، متعدّش الشرط.

## ٨) الروابط لازم تفضل زي المصدر

التشكيل بيعدّي على أي عربي، بما فيه الروابط العربية الخام (`youm7.com/story/.../القانون-يُحدد-...`). أي حركة جوه لينك بتكسره. عشان كده كل بناء بينده `clean_urls()` بعد `fix_names()`، و`preflight.py` بيفشل لو لقى حركة جوه أي `http(s)://` أو `href`.
