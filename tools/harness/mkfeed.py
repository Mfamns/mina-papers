import json
posts=[
 {"page":"EGYIN","hashtag":"#EGYIN","ts":"2026-12-11T21:00:00+02:00","image":"docs/feed/img/1146508191341444.jpg","text":"نص الصورة التجريبي للاختبار — سطر أول\nوسطر تاني","caption":"كابشن تجريبي طويل شوية للاختبار عشان نشوف الشكل","link":"https://www.facebook.com/EGYIN"},
 {"page":"الكنيسة القبطية بالبحر الأحمر","hashtag":"#البحر_الأحمر","ts":"2026-12-11T18:00:00+02:00","image":"","text":"بوست تاني من غير صورة","caption":"","link":"https://www.facebook.com/CopticRedSea"}
]
json.dump(posts,open('/tmp/pgtest/data/pages-feed.json','w',encoding='utf-8'),ensure_ascii=False,indent=2)
