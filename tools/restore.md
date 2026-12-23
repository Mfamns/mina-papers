# استرجاع حالة «مينا الساعة» لو البيئة اتبنت من جديد

## آخر رقم اتغطى (عدّاد البنود)
1. هات data.json من الريبو:
   `curl -sS https://raw.githubusercontent.com/Mfamns/mina-papers/main/data.json -o data.json`
2. طلّع أعلى id من نوع hourly:
   `jq -r '[.issues[]|select(.id|startswith("hourly-"))|.id]|sort|last' data.json`
   (الصيغة `hourly-YYYY-MM-DD-HHMM`؛ الترتيب النصّي كافي لأن التاريخ بصيغة ISO.)
3. رقم آخر بند = الرقم المذكور في `title` بتاع الإدخال ده، آخر رقم في القوسين:
   `jq -r '.issues[]|select(.id=="hourly-YYYY-MM-DD-HHMM")|.title' data.json`
   مثال: «ملحق ٣ ص · ٦ بنود (٦٨٦–٦٩١)» → آخر رقم ٦٩١ → البند الجاي ٦٩٢.
   (الأرقام في العنوان عربية-هندية: ٠١٢٣٤٥٦٧٨٩ — حوّلها للأرقام اللاتينية قبل الجمع.)

## الملفات اللي لازم ترجعها من الريبو (tools/)
- `tools/USED_ARTICLES.txt` — كل أرقام المقالات اللي دخلت ملاحق (منع التكرار).
- `tools/PENDING.json` — بوستات مستنية لينك (٣ ساعات كحد أقصى).
- `tools/DROPPED.json` — كل بند اتشال وسببه.
- `tools/CANDIDATES.json` — بوستات اتشالت لأن مقالها أقدم من ٢٤ ساعة، مرشحة لعدد لاحق.
- `tools/NOTES.md` — الطريقة والقواعد المتغيّرة (اقرأ آخر قسم فيه قبل أي عدد).
- `tools/BASELINE_2026-12-21.json` — خط أساس أرقام المقالات.

نزّلها في `/downloads/build/` قبل أي بناء:
`for f in USED_ARTICLES.txt PENDING.json DROPPED.json CANDIDATES.json NOTES.md; do curl -sS "https://raw.githubusercontent.com/Mfamns/mina-papers/main/tools/$f" -o "/downloads/build/$f"; done`

## قواعد اللينكات (ثابتة من main، ٢٣ ديسمبر ٢٠٢٦)
- مقال عمره أقل من ~١٢ ساعة من وقت البوست → لينك المقال `https://www.egyin.com/article/<id>/`.
- أقدم من ١٢ ساعة → لينك البوست نفسه `https://www.facebook.com/photo/?fbid=<fbid>`.
- أقدم من ٢٤ ساعة → البند يتشال من العدد ويتسجل في CANDIDATES.json.
- ممنوع ربط بوست بمقال بعنوان مختلف ولو قريب (قرار main).
- مفيش بند من غير لينك. البوست من غير لينك بعد ٣ ساعات → يتشال ويسجل في DROPPED.json.

## البناء
- سكربتات البناء في `/downloads/build/` (build8.py, build8L.py, build8L2.py, build8L3.py=build8L2+منتصف الليل, build8L4.py=build8L+منتصف الليل, build8n.py).
- `cp posts_next.json posts8.json` قبل أي بناء، وبعدها:
  `COVER_DAY='<اليوم> <التاريخ>' python3 build8L2.py <رقم البداية> '<الساعة>' out.html`
  ثم chrome headless --no-pdf-header-footer --print-to-pdf، ثم `pdftoppm -png -r 100` + `tools read` للمراجعة البصرية + `/tmp/measure.py`.
- الرفع: `push.py <pdf-name> <local-path> '<entry-json>' <prev-id>` (بياخد توكين GitHub من الڤولت).
- بعد الرفع: اتأكد إن الحجم على الدومين = الحجم المحلي، وإن data.json فيه إدخالك وإدخال اللي قبله.
