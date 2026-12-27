# برومبتات فتشوا — قالب v9

كل حاجة هنا بالحرف زي ما اتشغّل عليها فيديو v9. متغيّرش صياغة البرومبتات: أي تغيير في الكلمات بيغيّر شكل الشخصية.

## ١. برومبت الصورة (توليد ستيل الشخصية)

أداة الصور: `image create` — مقاس 2K، نسبة 9:16.

```
3D CGI cartoon character, Pixar/DreamWorks style render: a friendly Egyptian young man, early 30s, short black hair, neat light stubble, warm brown eyes, big expressive cartoon eyes, cheerful confident smile, looking straight at camera. Wearing a simple modern cream shirt with a thin brown shoulder strap bag. Upper body and hands visible, one hand raised mid-gesture as if talking. Soft studio lighting, warm beige gradient background with subtle golden bokeh, vertical 9:16 with headroom for a title.
```

لو محتاج مطابقة أدق للشخصية المعتمدة: استخدم `image edit` على `akhwati-character.png` بدل التوليد من الصفر.

## ٢. برومبت الحركة (تحريك الستيل)

```
The 3D cartoon character stands facing the camera and talks with strong natural body acting: leans forward, gestures with both hands, turns torso side to side, tilts head, raises eyebrows, smiles. Fixed camera, no zoom. High-quality 3D cartoon animation, consistent character, vertical 9:16.
```

## ٣. وصفة فلو «تحريك الصورة» خطوة بخطوة

على حساب جوجل `mina.farag.amns@gmail.com`، عن طريق المتصفح السحابي (lease → `flow.google.com`):

1. افتح «تحريك الصورة».
2. «إضافة صورة»: اضغط الزرار الأول، وبعدين `upload-file` على ref الزرار (ارفع الستيل).
3. `Escape`.
4. `form-input` على خانة «يُرجى وصف الحركة» ببرومبت الحركة، وبعدين `Escape`.
5. «بدء الإنشاء».
6. استنى ~٣٠ ث، وبعدين «موافقة» لمقطع واحد.
7. استنى ~٧٥ ث لحد ما المقطع يخلص.
8. `click-at` على المصغّر.
9. `execute-js` تقرأ `video.currentSrc`.
10. نزّل المقطع بـ`curl` على الرابط الموقّع.

**الكريدت:** المقطع ٤ ث = ١٢ كريدت، والأربعة = ٤٨ من ٥٠. التجديد يوميًا ٨:٤١ م بتوقيت القاهرة. لو الرصيد أقل من ٣ كريدت، فلو مش هتولّد خالص — استنى التجديد ومتحاولش.

## ٤. تقسيم الأسطر

- الفيديو ٤ مقاطع × ٤ ث (حوالي ١٨٫٥ ث مع الصوت).
- كل مقطع بياخد **سطر واحد** على الكارت، والسطر بيتاخد من صفحات الكتاب نفسه (مش من v9) وبالتشكيل.
- مفيش سطر مصدر على الكارت، ولا رقم صفحة.
- مثال الأسطر الأربعة اللي اتشغّل عليها ٢٧ ديسمبر (من ص ١٧ و٢٠):
  1. «مَا هِيَ الفَائِدَةُ مِنْ صَوْمٍ بَدَنِيٍّ»
  2. «مَا لَمْ يَتَنَقَّى العَقْلُ؟»
  3. «إِنَّ الصَّوْمَ هُوَ أَسَاسُ الفَضِيلَةِ.»
  4. «لَا تُغْنِي المَعْوِزِينَ بِكَلَامِ الجَدَلِ، بَلْ أَعْطِ المُحْتَاجَ مِنْ وَفْرِكَ.»

المقاسات كلها في `v9-template.json`.
