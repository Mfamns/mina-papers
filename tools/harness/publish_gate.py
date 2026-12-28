#!/usr/bin/env python3
"""بوابة النشر — fail-closed.

الاستخدام:
    python3 tools/harness/publish_gate.py <issue-id> [--json]
    python3 tools/harness/publish_gate.py --pdf X.pdf --audio Y.mp3 --sync Z.json
    python3 tools/harness/publish_gate.py --all [--json]

القواعد:
 1. الـPDF + الـmp3 + ملف المزامنة لازم يكونوا موجودين.
 2. مدة الصوت في المزامنة = مدة الـmp3 بفرق أقل من ثانية،
    وآخر توقيت في المزامنة ≥ المدة − ٢ ث.
 3. كل صفحة لازم يكون فيها كلمة واحدة موقّتة على الأقل.
 4. عدد الصور في الـPDF ما يقلش عن نص عدد الصفحات المحتوى (تقريب لعدد الأخبار).
 5. تقرير واضح بكل ناقص.

كود الخروج: 0 = عدّى، 1 = اترفض.
"""
import json, os, subprocess, sys, math

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def dur(path):
    try:
        return float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration',
                                     '-of','default=nw=1:nk=1', path],
                                    capture_output=True, text=True).stdout.strip())
    except Exception:
        return 0.0

def pages_of(pdf):
    try:
        out = subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout
        for line in out.split('\n'):
            if line.lower().startswith('pages:'):
                return int(line.split(':')[1].strip())
    except Exception:
        pass
    return 0

def images_of(pdf):
    try:
        out = subprocess.run(['pdfimages','-list', pdf], capture_output=True, text=True).stdout.split('\n')
    except Exception:
        return 0
    n = 0
    for line in out[2:]:
        f = line.split()
        if len(f) < 14:
            continue
        try:
            w, h = int(f[3]), int(f[4])
        except Exception:
            continue
        if w >= 200 and h >= 200:      # تجاهل الأيقونات والخطوط النقطية الصغيرة
            n += 1
    return n

# أقسام من غير صوت/مزامنة بطبيعتها (ملاحق مينا ساعة) — الـPDF بس هو المطلوب
PDF_ONLY_SECTIONS = {'hourly'}

# لما يبقى True، أي عدد من غير قياس تزامن يترفض (fail-closed).
# افتراضيًا False لحد ما كل البنّائين يبقوا بيشغلوا sync-probe.py، عشان مانوقفش نشر الأعداد.
STRICT_PROBE = os.environ.get('SYNC_PROBE_STRICT', '') in ('1', 'true', 'yes') or '--strict-probe' in sys.argv

def gate(pdf=None, audio=None, sync=None, label='', section=None):
    problems = []
    info = {'label': label, 'pdf': pdf, 'audio': audio, 'sync': sync, 'section': section}
    pdf_only = section in PDF_ONLY_SECTIONS
    if not pdf or not os.path.exists(pdf):
        problems.append('الـPDF مش موجود' + (': ' + str(pdf) if pdf else ''))
    if pdf_only:
        if not problems and pages_of(pdf) < 1:
            problems.append('الـPDF مش مقروء أو صفحاته صفر')
        return (len(problems) == 0), info, problems
    if not audio or not os.path.exists(audio):
        problems.append('الصوت (mp3) مش موجود' + (': ' + str(audio) if audio else ''))
    if not sync or not os.path.exists(sync):
        problems.append('ملف المزامنة مش موجود' + (': ' + str(sync) if sync else ''))
    if problems:
        return False, info, problems

    a_dur = dur(audio)
    try:
        s = json.load(open(sync, encoding='utf-8'))
    except Exception as e:
        return False, info, ['ملف المزامنة مش مقروء: %s' % e]

    pages = s.get('pages') or []
    ws = [w for p in pages for b in (p.get('blocks') or []) for w in (b.get('words') or [])]
    s_dur = s.get('duration')
    last_t1 = max([w.get('t1', 0) for w in ws], default=0)
    info.update({'audio_dur': round(a_dur, 2), 'sync_dur': s_dur, 'words': len(ws),
                 'sync_pages': len(pages), 'last_t1': round(last_t1, 2)})

    # ٢) مدة الصوت في المزامنة = مدة الملف
    if not s_dur:
        problems.append('المزامنة مفيهاش حقل duration')
    elif abs(float(s_dur) - a_dur) >= 1.0:
        problems.append('مدة المزامنة %.2f ث مقابل %.2f ث للصوت (فرق %.2f ث ≥ ١)' % (float(s_dur), a_dur, abs(float(s_dur) - a_dur)))
    # v458: تسامح ٠٫١ ث زيادة — صفحة أخيرة untimed بتقصّر آخر توقيت شوية،
    # ومش عايزين نرفض ملف صح عشان تقريب.
    if a_dur and last_t1 < a_dur - 2.0 - 0.1:
        problems.append('آخر توقيت في المزامنة %.2f ث أقل من مدة الصوت − ٢٫١ (%.2f)' % (last_t1, a_dur - 2.1))

    # ٣) كل صفحة ليها توقيت
    empty = []
    for i, p in enumerate(pages, 1):
        pw = [w for b in (p.get('blocks') or []) for w in (b.get('words') or []) if isinstance(w.get('t0'), (int, float))]
        if not pw:
            empty.append(i)
    declared = set(s.get('untimedPages') or [])
    undeclared = [x for x in empty if x not in declared]
    if empty:
        info['untimed_declared'] = sorted(x for x in empty if x in declared)
    if undeclared:
        problems.append('صفحات من غير أي توقيت (وغير معلنة في untimedPages): %s' % '، '.join(str(x) for x in undeclared))

    # ٤) الصور
    npages = pages_of(pdf)
    nimg = images_of(pdf)
    content_pages = max(1, npages - 1)          # الغلاف مش خبر
    need = math.ceil(content_pages / 2)
    info.update({'pdf_pages': npages, 'images': nimg, 'images_needed': need})
    if nimg == 0:
        problems.append('مفيش ولا صورة في الـPDF (%d صفحة)' % npages)
    elif nimg < need:
        problems.append('صور %d أقل من نص عدد الصفحات (%d مطلوب على الأقل من %d صفحة)' % (nimg, need, npages))

    # تنبيه مش رفض: عدد صفحات المزامنة ≠ عدد صفحات الـPDF
    if pages and npages and len(pages) != npages:
        info['note'] = 'صفحات المزامنة %d ≠ صفحات الـPDF %d' % (len(pages), npages)

    # ٦) قياس التزامن (sync probe): لازم دليل قياس حديث يقول إن الكلام المسموع
    #    في اللحظات المختلفة مطابق لتوقيتات المزامنة. الملف: sync/<id>.probe.json
    #    (بيتولد من tools/harness/sync-probe.py). من غير الدليل = مش متقاس.
    probe_path = os.path.join(ROOT, 'sync', (label or '') + '.probe.json')
    probe = None
    if label and os.path.exists(probe_path):
        try:
            probe = json.load(open(probe_path, encoding='utf-8'))
        except Exception:
            probe = None
    if probe is None:
        msg = 'المزامنة مش متقاسة بالسمع (مفيش %s.probe.json) — شغّل tools/harness/sync-probe.py' % (label or '<id>')
        info['probe'] = 'missing'
        if STRICT_PROBE:
            problems.append(msg)
        else:
            info.setdefault('warnings', []).append(msg)
    else:
        worst = probe.get('worst')
        info['probe'] = {'worst': worst, 'measured': probe.get('measured'), 'pass': probe.get('pass')}
        if probe.get('pass') is not True:
            problems.append('قياس التزامن راسب: أسوأ إزاحة %s ث على %s نقطة (الحد %s)' %
                            (worst, probe.get('measured'), probe.get('max')))
        elif worst is not None and float(worst) > 2.0:
            problems.append('قياس التزامن: أسوأ إزاحة %.2f ث أكبر من ٢ ث' % float(worst))

    return (len(problems) == 0), info, problems

def by_id(iid, data):
    it = next((i for i in data['issues'] if i['id'] == iid), None)
    if not it:
        return None
    base = ROOT
    p = lambda x: os.path.join(base, x) if x else None
    sync = p('sync/%s.json' % it['sync']) if it.get('sync') else None
    return gate(p(it.get('pdf')), p(it.get('audio')), sync, label=iid, section=it.get('section'))

def main():
    args = sys.argv[1:]
    as_json = '--json' in args
    args = [a for a in args if a != '--json']
    data = json.load(open(os.path.join(ROOT, 'data.json'), encoding='utf-8'))

    if '--all' in args:
        rows, fails = [], []
        for it in data['issues']:
            r = by_id(it['id'], data)
            if not r:
                continue
            ok, info, probs = r
            rows.append((it['id'], ok, probs, info))
            if not ok:
                fails.append((it['id'], probs))
        if as_json:
            print(json.dumps({'total': len(rows), 'failed': [{'id': f, 'problems': p} for f, p in fails]},
                             ensure_ascii=False, indent=1))
        else:
            print('الفحص على %d عدد | راسب %d | ناجح %d' % (len(rows), len(fails), len(rows) - len(fails)))
            for iid, probs in fails:
                print('  ✗ %s' % iid)
                for p in probs:
                    print('      - %s' % p)
        return 1 if fails else 0

    if '--pdf' in args:
        g = lambda k: args[args.index(k) + 1] if k in args else None
        ok, info, probs = gate(g('--pdf'), g('--audio'), g('--sync'), label=g('--pdf') or '')
    else:
        if not args:
            print(__doc__)
            return 2
        r = by_id(args[0], data)
        if not r:
            print('مفيش عدد بالمعرّف %s في data.json' % args[0])
            return 2
        ok, info, probs = r

    if as_json:
        print(json.dumps({'ok': ok, 'info': info, 'problems': probs}, ensure_ascii=False, indent=1))
    else:
        print(('عدّى ✓ ' if ok else 'مرفوض ✗ ') + str(info.get('label') or ''))
        print('  PDF %s صفحة | صور %d | صوت %.2f ث | مزامنة %.2f ث | %d كلمة | آخر توقيت %.2f' % (
            info.get('pdf_pages', 0), info.get('images', 0), info.get('audio_dur', 0),
            float(info.get('sync_dur') or 0), info.get('words', 0), info.get('last_t1', 0)))
        if info.get('note'):
            print('  ملاحظة: %s' % info['note'])
        for w in (info.get('warnings') or []):
            print('  تحذير: %s' % w)
        if isinstance(info.get('probe'), dict):
            print('  قياس التزامن: أسوأ إزاحة %s ث على %s نقطة (%s)' % (
                info['probe'].get('worst'), info['probe'].get('measured'),
                'ناجح' if info['probe'].get('pass') else 'راسب'))
        for p in probs:
            print('  - %s' % p)
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())
