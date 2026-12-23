#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Flag church-issue candidates whose story already ran in the last N published issues.

Usage:
  python3 church-dedupe.py <candidates.json> [--last 7]

candidates.json: {"items":[{"title","summary","source",...}]} or a bare list.
Prints, per candidate, the past issues it overlaps with and the shared terms,
plus a verdict: DUP (very likely the same story), CHECK (worth a look), NEW.
"""
import json, os, re, sys, urllib.request

BASE = '/workspace/papers-23'
REPO = 'https://raw.githubusercontent.com/Mfamns/mina-papers/main/'
HAR = re.compile('[\u064B-\u0652\u0670]')
STOP = set('''من في على إلى عن مع هذا هذه ذلك التي الذي التى كما بعد قبل بين خلال حول ضد عند لدى وقد كان كانت يكون تكون
هو هي هم أنا نحن كل بعض غير حيث إذا لكن أو ثم قد لقد ما لا لم لن إن أن و يا أي بها به له لها علي إليه فيها فيه منها منه
قال قالت أكد أكدت أوضح أوضحت شهد ترأس ترأسها استقبل استقبلت التقى التقت كرم كرمت افتتح افتتحت زار زارت نظم نظمت
الكنيسة القبطية الأرثوذكسية المصرية اليوم أمس غدا ديسمبر كانون بابا قداسة نيافة الأنبا القمص القس الشماس كنيسة دير
خبر خبرا تقرير تصريح بيان صفحة العدد مصادر المصدر رابط اليومية'''.split())


def norm(s):
    s = HAR.sub('', s or '')
    s = (s.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي')
          .replace('ة', 'ه').replace('ـ', ''))
    s = re.sub(r'[^\w\u0600-\u06FF ]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


# event vocabulary shared by many unrelated stories — never counts as "the same story"
GENERIC = set('''ترقيه القمصيه الدياكونيه القسيسيه الرهبنه يتراس تراس تراسها يشارك شارك شهد افتتح كرم زار نظم التقى استقبل
السبت الاحد الاثنين الثلاثاء الاربعاء الخميس الجمعه قداس عشيه تسبحه نهضه اجتماع مؤتمر احتفاليه احتفال ذبيحه
القديس القديسه الشهيد الشهيده كاتدرائيه مطرانيه ايبارشيه كنيسه دير راهب راهبات كاهن كهنه شماس شمامسه خادم خدام
بطريركيه البابا قداسه نيافه الانبا القمص القس الشماس اسقف مطران بابا وادي النطرون القاهره الاسكندريه مصر
صور بالفيديو بالفديو تقرير حوار لقاء تصريح بيان كلمه محاضره زياره اجتماعه
البابوي الرسولي المقر بدير بمدينه القديسين الثاني الاول للكنيسه بالكنيسه كنيسهه'''.split())


def terms(t):
    out = set()
    for w in norm(t).split():
        if len(w) >= 4 and w not in STOP:
            out.add(w)
    # digits as terms too (47 students etc.)
    for d in re.findall(r'\d+', norm(t)):
        if len(d) >= 2:
            out.add(d)
    return out


def issue_text(issue_id):
    """Text of a published church issue: its PDF if present, else its sync."""
    for name in (issue_id + '.pdf', 'sync/' + issue_id + '.json'):
        try:
            data = urllib.request.urlopen(REPO + name, timeout=20).read()
        except Exception:
            continue
        if name.endswith('.pdf'):
            try:
                import pymupdf
                d = pymupdf.open(stream=data, filetype='pdf')
                return ' '.join(p.get_text() for p in d)
            except Exception:
                continue
        else:
            try:
                s = json.loads(data.decode('utf-8'))
                return ' '.join(w['w'] for pg in s['pages'] for b in pg['blocks'] for w in b['words'])
            except Exception:
                continue
    return ''


def recent_issues(n):
    d = json.loads(urllib.request.urlopen('https://mfamns.github.io/mina-papers/data.json', timeout=20).read())
    ids = [i['id'] for i in d['issues'] if i.get('section') == 'church']
    return ids[:n]


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    last = 7
    for a in sys.argv[1:]:
        if a.startswith('--last'):
            last = int(sys.argv[sys.argv.index(a) + 1]) if len(sys.argv) > sys.argv.index(a) + 1 else 7
    cand_path = args[0] if args else None
    if not cand_path:
        print('usage: church-dedupe.py <candidates.json> [--last 7]')
        return
    cand = json.load(open(cand_path, encoding='utf-8'))
    items = cand['items'] if isinstance(cand, dict) else cand

    ids = recent_issues(last)
    print('مقارنة مع آخر %d عدد: %s' % (len(ids), ' · '.join(ids)))
    texts = {i: issue_text(i) for i in ids}
    past = {i: terms(t) for i, t in texts.items()}
    print('أعداد اتقرأت: %s' % ' · '.join('%s(%d كلمة)' % (i, len(t.split())) for i, t in texts.items()))
    print()

    for it in items:
        ctext = (it.get('title', '') + ' ' + it.get('summary', '') + ' ' + it.get('entity', ''))
        ct = terms(ctext)
        rows = []
        for i in ids:
            shared = ct & past[i]
            if not shared:
                continue
            # distinctive = shared terms that appear in at most 2 past issues
            dist = [s for s in shared if s not in GENERIC and sum(1 for j in ids if s in past[j]) <= 2]
            rows.append((len(dist), len(shared), i, sorted(dist)[:8]))
        rows.sort(reverse=True)
        best = rows[0] if rows else (0, 0, None, [])
        verdict = 'DUP' if best[0] >= 2 else ('CHECK' if best[0] == 1 else 'NEW')
        print('[%s] %s' % (verdict, it.get('title', '')[:80]))
        if best[2]:
            print('   أقرب عدد: %s — كلمات مشتركة مميزة: %s' % (best[2], '، '.join(best[3])))
        for r in rows[1:3]:
            print('   كمان: %s (%d مشتركة)' % (r[2], r[0]))
        print()


if __name__ == '__main__':
    main()
