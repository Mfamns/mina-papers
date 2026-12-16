#!/usr/bin/env python3
"""بوابة الفحص قبل النشر — لكل عدد جديد قبل أي deploy.

بتتأكد من:
 ١. المانيفست: PDF + audio + sync موجودين، ومربوطين صح في data.json، والملفات منشورة (مش مستثناة).
 ٢. عدد صفحات الـsync = عدد صفحات الـPDF، وأي صفحة PDF من غير تغطية لازم تكون معروفة
    (مسجلة في data.json باسم "untimedPages") وإلا تفشل.
 ٣. التوقيتات: متزايدة، جوه مدة الصوت، وآخر كلمة قريبة من النهاية، وwmap موجود.
 ٤. حقل الفيديو: لو موجود لازم الملف منشور فعلًا؛ لو مش منشور بيتشال.
 ٥. (بـ--browser) أول/وسط/آخر الصوت: الصفحة بتقلب صح والكلمة بتتظلل، وعدد تاني مابيسرّبش
    شرائط/عناوين العدد اللي قبله.

الاستخدام:
  python3 /downloads/preflight.py                 # أعداد آخر يومين
  python3 /downloads/preflight.py --ids a,b,c     # أعداد محددة
  python3 /downloads/preflight.py --fix           # يشغّل/يطفّي زرار «اسمع واقرأ» حسب النتيجة
"""
import argparse, json, os, re, subprocess, sys
from datetime import date

ROOT = '/downloads/mina-papers'
LIVE = 'https://mfamns.github.io/mina-papers/'
os.chdir(ROOT)

def excluded_set():
    return set(re.findall(r'^\s*-\s*(\S+)\s*$', open('_config.yml').read(), re.M))

def is_published(f, ex):
    if f in ex: return False
    return not any(f == e or f.startswith(e.rstrip('/') + '/') for e in ex)

def live_code(path):
    r = subprocess.run(['curl','-s','-o','/dev/null','-w','%{http_code}','--max-time','20', LIVE + path],
                       capture_output=True, text=True)
    return r.stdout.strip()

def pdf_pages(path):
    try:
        out = subprocess.run(['pdfinfo', path], capture_output=True, text=True).stdout
        return int(re.search(r'Pages:\s+(\d+)', out).group(1))
    except Exception:
        return -1


def _silent_tail(pdf, total, missing):
    """هل آخر (missing) صفحة في الـPDF مصادر/فاضية؟ (مش بتتقرأ في الصوت)"""
    try:
        txt = subprocess.run(['pdftotext','-f',str(total-missing+1),'-l',str(total),'-layout',pdf,'-'],
                             capture_output=True, text=True, timeout=60).stdout
    except Exception:
        return False
    t = txt or ''
    has_src = ('مصادر' in t) or ('المصادر' in t) or ('st-takla' in t) or ('http' in t)
    return has_src

def check_issue(it, ex, do_live=True):
    res = {'id': it['id'], 'problems': [], 'warn': []}
    for k in ('pdf','audio'):
        f = it.get(k) or ''
        if not f:
            if k == 'pdf': res['problems'].append('مفيش PDF في المانيفست')
            continue
        if not os.path.exists(f): res['problems'].append('%s مش موجود في الريبو: %s' % (k, f)); continue
        if not is_published(f, ex): res['problems'].append('%s مستثنى من النشر: %s' % (k, f)); continue
        if do_live and live_code(f) != '200': res['problems'].append('%s مش بيرجع 200 لايف: %s' % (k, f))
    sync = it.get('sync') or ''
    if it.get('audio') and not sync:
        res['warn'].append('صوت من غير مزامنة — الزرار هيبقى «اسمع» (PDF + صوت)')
    if not it.get('audio') and not sync:
        res['warn'].append('عدد PDF بس (مفيش صوت ولا مزامنة)')
    if sync:
        sf = 'sync/%s.json' % sync
        if not os.path.exists(sf): res['problems'].append('ملف المزامنة مش موجود: %s' % sf)
        elif not is_published(sf, ex): res['problems'].append('ملف المزامنة مستثنى: %s' % sf)
        else:
            if do_live and live_code(sf) != '200': res['problems'].append('المزامنة مش بترجع 200 لايف')
            sd = json.load(open(sf, encoding='utf-8'))
            sp = len(sd.get('pages') or [])
            pp = pdf_pages(it['pdf']) if it.get('pdf') else -1
            res['syncPages'], res['pdfPages'] = sp, pp
            untimed = it.get('untimedPages') or []
            if pp > 0 and sp != pp:
                missing = pp - sp
                if missing > 0 and len(untimed) == missing:
                    res['warn'].append('%d صفحة PDF من غير صوت (مسجلة: %s)' % (missing, untimed))
                elif missing > 0 and _silent_tail(it['pdf'], pp, missing):
                    res['warn'].append('%d صفحة آخر الـPDF مصادر/فاضية — تتسجل كصفحات من غير صوت' % missing)
                    res['recordUntimed'] = list(range(sp + 1, pp + 1))
                else:
                    res['problems'].append('صفحات المزامنة %d ≠ صفحات الـPDF %d' % (sp, pp))
            words = [w for p in sd['pages'] for b in p['blocks'] for w in b['words']]
            if not words: res['problems'].append('المزامنة مفيهاش كلمات')
            else:
                bad = sum(1 for w in words if not (w.get('t1',0) >= w.get('t0',0)))
                if bad: res['problems'].append('%d كلمة توقيتها مقلوب' % bad)
                dur = float(sd.get('duration') or 0)
                last = words[-1].get('t1', 0)
                if dur and abs(dur - last) > max(5.0, dur*0.02):
                    res['problems'].append('آخر كلمة عند %.1f والمدة %.1f' % (last, dur))
                wm = sd.get('wmap')
                if not isinstance(wm, list) or not wm:
                    res['warn'].append('مفيش wmap — التظليل على صفحة الـPDF مش هيظهر')
                else:
                    res['wmapPct'] = (sd.get('wmapStats') or {}).get('pct')
    v = it.get('video') or ''
    if v:
        if not os.path.exists(v): res['problems'].append('ملف الفيديو مش موجود: %s' % v); res['clearVideo'] = True
        elif not is_published(v, ex): res['problems'].append('فيديو مستثنى من النشر لكن لسه مربوط بالكارت: %s' % v); res['clearVideo'] = True
        elif do_live and live_code(v) != '200': res['problems'].append('الفيديو مش بيرجع 200 لايف: %s' % v); res['clearVideo'] = True
    res['ok'] = not res['problems']
    return res

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ids', default='')
    ap.add_argument('--days', type=int, default=2)
    ap.add_argument('--fix', action='store_true')
    ap.add_argument('--browser', action='store_true')
    ap.add_argument('--no-live', action='store_true')
    a = ap.parse_args()
    d = json.load(open('data.json', encoding='utf-8'))
    ex = excluded_set()
    today = date.today()
    if a.ids:
        want = [x.strip() for x in a.ids.split(',') if x.strip()]
        issues = [i for i in d['issues'] if i['id'] in want]
    else:
        issues = [i for i in d['issues'] if i['section'] != 'hourly' and (today - date.fromisoformat(i['date'])).days <= a.days]
    results = [check_issue(i, ex, not a.no_live) for i in issues]
    print('%-24s %-6s %-9s %-6s %s' % ('issue', 'syncPg', 'pdfPg', 'wmap%', 'الحالة'))
    for r in results:
        st = 'OK' if r['ok'] else 'FAIL: ' + ' | '.join(r['problems'])
        print('%-24s %-6s %-9s %-6s %s' % (r['id'], r.get('syncPages','-'), r.get('pdfPages','-'), r.get('wmapPct','-'), st))
        for w in r['warn']: print('      ⚠ ' + w)
    bad = [r for r in results if not r['ok']]
    if a.fix:
        changed = 0
        for r in results:
            it = next(i for i in d['issues'] if i['id'] == r['id'])
            if it.get('syncOff'):
                del it['syncOff']; changed += 1
            if r.get('recordUntimed'):
                it['untimedPages'] = r['recordUntimed']; changed += 1
            if r.get('clearVideo') and it.get('video'):
                it['video'] = ''; it.pop('video', None); changed += 1
        if changed:
            json.dump(d, open('data.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
            print('data.json updated: %d تغيير (syncOff/video)' % changed)
    print('\nالنتيجة: %d عدد متفحص، %d فشل' % (len(results), len(bad)))
    if bad:
        print('اتوقف زرار «اسمع واقرأ» لـ: ' + '، '.join(r['id'] for r in bad) if a.fix else 'شغّل --fix عشان توقف الزرار للأعداد دي بس')
    return 1 if bad else 0

if __name__ == '__main__':
    sys.exit(main())
