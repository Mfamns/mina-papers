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


def bigrams(t):
    ws = [w for w in norm(t).split() if len(w) >= 4 and w not in STOP and w not in GENERIC]
    return set(zip(ws, ws[1:]))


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


DIOCESE_HINTS = ['أخبار متحقق', 'مذكورة في الخبر', 'آخر فحص', 'تغطية الإيبارشيات']


def strip_tables(t):
    """Drop the per-issue diocese coverage table (it repeats every diocese name)."""
    if not t:
        return t
    out = []
    for line in re.split(r'[\n\r]+', t):
        if any(h in line for h in DIOCESE_HINTS):
            continue
        out.append(line)
    txt = ' '.join(out)
    # the table also appears as one long run of diocese names separated by dashes
    txt = re.sub(r'(?:[\u0600-\u06FF\s]+—){6,}', ' ', txt)
    return txt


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
                return strip_tables(' '.join(p.get_text() for p in d))
            except Exception:
                continue
        else:
            try:
                s = json.loads(data.decode('utf-8'))
                return ' '.join(w['w'] for pg in s['pages'] for b in pg['blocks'] for w in b['words'])
            except Exception:
                continue
    return ''


def snippet(text, phrase, width=160):
    """Show where the matched phrase sits in the old issue, so a human can judge."""
    if not text or not phrase:
        return ''
    flat = re.sub(r'\s+', ' ', text)
    key = phrase.split()[0] if ' ' in phrase else phrase
    i = flat.find(key)
    if i < 0:
        return ''
    return flat[max(0, i - width):i + width]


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
    past_bi = {i: bigrams(t) for i, t in texts.items()}
    print('أعداد اتقرأت: %s' % ' · '.join('%s(%d كلمة)' % (i, len(t.split())) for i, t in texts.items()))
    print()

    for it in items:
        ctext = (it.get('title', '') + ' ' + it.get('summary', '') + ' ' + it.get('entity', ''))
        ct = terms(ctext)
        cbi = bigrams(ctext)
        rows = []
        for i in ids:
            shared = ct & past[i]
            if not shared:
                continue
            # distinctive = shared terms that appear in at most 2 past issues
            dist = [s for s in shared if s not in GENERIC and sum(1 for j in ids if s in past[j]) <= 2]
            rows.append((len(dist), len(shared), i, sorted(dist)[:8]))
        # strongest signal: a shared two-word phrase (name + place, name + event)
        def rare_tok(tok):
            return sum(1 for j in ids if tok in past[j]) <= 2
        phrase_hits = []
        for i in ids:
            common = set()
            for b in (cbi & past_bi[i]):
                if rare_tok(b[0]) and rare_tok(b[1]):
                    common.add(b)
            common = {b for b in common if snippet(texts[i], ' '.join(b)).strip()}
            if common:
                phrase_hits.append((len(common), i, [' '.join(b) for b in sorted(common)][:4]))
        phrase_hits.sort(reverse=True)
        rows.sort(reverse=True)
        best = rows[0] if rows else (0, 0, None, [])
        if phrase_hits:
            verdict = 'DUP?'
            print('[%s] %s' % (verdict, it.get('title', '')[:80]))
            print('   عبارة مشتركة مع %s: %s' % (phrase_hits[0][1], '، '.join(phrase_hits[0][2])))
            print('   من العدد القديم: …%s…' % snippet(texts[phrase_hits[0][1]], phrase_hits[0][2][0]))
            for ph in phrase_hits[1:3]:
                print('   كمان مع %s: %s' % (ph[1], '، '.join(ph[2])))
            print()
            continue
        verdict = 'CHECK' if best[0] >= 2 else 'NEW'
        print('[%s] %s' % (verdict, it.get('title', '')[:80]))
        if best[2]:
            print('   أقرب عدد: %s — كلمات مشتركة مميزة: %s' % (best[2], '، '.join(best[3])))
        for r in rows[1:3]:
            print('   كمان: %s (%d مشتركة)' % (r[2], r[0]))
        print()


if __name__ == '__main__':
    main()
