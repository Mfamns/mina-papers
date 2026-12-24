#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Narration script for a church issue: vocalised text, numbers in words, no links."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocal, nums

BASE = '/workspace/papers-23'
DATE = os.environ.get('CHURCH_DATE','2026-12-23')
ISSUE = os.path.join(BASE, f'church-issue-{DATE}.json')
OUT = os.path.join(BASE, f'church-{DATE}-script.txt')
HAR = '\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0670'


# proper nouns keep their letters and lose the vocaliser's guesses
NAMES = ['فيلوباتير كريستيان كولدج', 'الأنبا إسحق', 'الأنبا بضابا', 'الأنبا مقار', 'الأنبا إشعياء',
         'الأنبا صليب', 'الأنبا أرساني', 'الأنبا كيرلس', 'البابا تواضروس الثاني', 'تواضروس',
         'سمير عمر', 'ميسيساجا', 'خلقيدونية', 'مارجرجس', 'باجوس', 'سلامون', 'طهطا', 'جهينة',
         'ميت غمر', 'دقادوس', 'بطمس', 'السادات', 'العاشر من رمضان', 'القاهرة الإخبارية',
         'صدى البلد', 'الأقباط اليوم', 'الأقباط متحدون', 'الوفد', 'الأجبية']

# frequent words the vocaliser gets wrong (meaning-changing)
FIX = {
 'قُدَّاسَة': 'قَدَاسَة', 'قُدَّاسَتُه': 'قَدَاسَتُه', 'مُصِر': 'مِصْر', 'أَسَقَف': 'أُسْقُف',
 'الطُّلاَّب': 'الطُّلَّاب', 'الْفَعَّالِيَّات': 'الْفَعَالِيَّات', 'الإعْلاَمِي': 'الإِعْلَامِيّ',
 'مُحَاوِر': 'مَحَاوِر', 'يَعْرُض': 'يُعْرَض', 'قَنَاةٌ': 'قَنَاة', 'بطريرك': 'بَطْرِيَرْك', 'الْحَديث': 'الْحَدِيث',
 'الأجْبِيَّة': 'الأَجْبِيَّة', 'اِسْتَقْبَل': 'اسْتَقْبَل', 'الاِجْتِمَاع': 'الاِجْتِمَاع',
}


def clean(t):
    t = t.replace('—', '،').replace('–', '،').replace('«', ' «').replace('»', '» ')
    t = nums.to_words_text(t)
    held = {}
    for k, nm in enumerate(NAMES):
        if nm in t:
            ph = chr(0xE000 + k)
            held[ph] = nm
            t = t.replace(nm, ph)
    t = vocal.vocalise(t)
    for ph, nm in held.items():
        t = t.replace(ph, nm)
    # skeleton-based fix: any vocalised variant of a known word becomes the right form
    fixsk = {re.sub('[' + HAR + ']', '', k): v for k, v in FIX.items()}
    out = []
    for w in t.split(' '):
        sk = re.sub('[' + HAR + ']', '', w).strip('،.:«»\u060C')
        out.append(fixsk.get(sk, w))
    t = ' '.join(out)
    t = re.sub('[' + HAR + '](?=[\u060C.,!?;:\-\)»]|$)', '', t)
    H = '[\u064B-\u0652\u0670]*'
    for word, rep in (('قراءة', 'قِرَاءَة'), ('ونعيش', 'وَنَعِيش'), ('سيكون', 'سَيَكُون'),
                      ('وفقا', 'وِفْقًا'), ('طوال', 'طُوَال'), ('الانجيل', 'الْإِنْجِيل'),
                      ('منطقة', 'مَنْطِقَة'), ('تحدث', 'تَحَدَّثَ'), ('وفيها', 'وَفِيهَا'),
                      ('وعودا', 'وَعُودًا'), ('تنقية', 'تَنْقِيَة'), ('احاد', 'آحَاد'),
                      ('كما', 'كَمَا'), ('أفكارا', 'أَفْكَارًا'), ('افكارا', 'أَفْكَارًا'),
                      ('الاهتمام', 'الِاهْتِمَام'), ('جديدا', 'جَدِيدًا'), ('صَالُونٌ', 'صَالُون'),
                      ('نجع حمادي', 'نَجْع حَمَّادِي'), ('خادمات', 'خَادِمَات'), ('طقوس', 'طُقُوس'),
                      ('تخللته', 'تَخَلَّلَتْه'), ('اقامة', 'إِقَامَة'), ('لقطاعي', 'لِقِطَاعَي'),
                      ('الأم سارة', 'الْأُمّ سَارَّة'), ('الأقباط الأرثوذكس', 'الْأَقْبَاط الْأُرْثُوذُكْس'),
                      ('لقاء', 'لِقَاءً') if False else ('لايوجد', 'لايوجد')):
        t = re.sub(''.join(re.escape(c) + H for c in word), rep, t)
    # no haraka on the last letter of a word
    def _strip_final(w):
        i = len(w) - 1
        j = i
        while j >= 0 and w[j] in HAR:
            j -= 1
        if j < 0:
            return w
        k = j + 1
        while k < len(w) and w[k] in HAR:
            k += 1
        return w[:j + 1] + w[k:]
    t = ' '.join(_strip_final(w) for w in t.split(' '))
    t = re.sub(r'(\S)«', r'\1 «', t)
    t = re.sub(r'«\s+', '«', t)
    t = re.sub(r'\s+»', '»', t)
    return re.sub(r'\s+', ' ', t).strip()


def main():
    d = json.load(open(ISSUE, encoding='utf-8'))
    out = []
    cur = None
    for it in d['items']:
        if it['section'] != cur:
            cur = it['section']
            out.append(clean(cur))
        out.append(clean(it['title']))
        if it.get('note'):
            out.append(clean(it['note']))
        for p in it['body']:
            out.append(clean(p))
        out.append(clean('المصدر: %s، %s' % (it['source'], it['src_date'])))
    text = '\n\n'.join(out) + '\n'
    open(OUT, 'w', encoding='utf-8').write(text)
    cov, tot = vocal.coverage(text)
    print('written', OUT, os.path.getsize(OUT), 'bytes')
    print('words', len(text.split()), '| vocalisation %.1f%% (%d/%d letters)' % (cov * 100, round(cov * tot), tot))
    for i, blk in enumerate(out, 1):
        print('%2d %s' % (i, blk[:70]))


if __name__ == '__main__':
    main()
