#!/usr/bin/env python3
"""يبني ملف مزامنة لعدد من الـPDF + الصوت:
   - كلمات الصفحات من طبقة نص الـPDF نفسها (نفس ترتيب القراءة) → wmap بيطلع مطابق
   - توقيت كل كلمة موزّع على مدة الصوت بحسب عدد الحروف
   - بداية كل صفحة تتثبّت على أقرب سكتة في الصوت (silencedetect)
الاستخدام: python3 tools/mksync.py --id daily-2026-12-15 --pdf daily-2026-12-15.pdf \
             --audio daily-2026-12-15.mp3 --glyphs /tmp/g9.json [--title ...] [--section ...]
"""
import argparse, json, os, re, subprocess, sys, unicodedata

HAR = re.compile(r'[\u064B-\u0655\u0670\u06D6-\u06ED\u0610-\u061A\u0640]')
OK = re.compile(r'[0-9A-Za-z\u0621-\u06FF]')
AR = re.compile(r'[\u0621-\u06FF]')

def norm(s):
    s = unicodedata.normalize('NFKC', s)
    s = HAR.sub('', s)
    for a, b in (('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه'), ('ؤ', 'و'), ('ئ', 'ي'), ('ﻻ', 'لا')):
        s = s.replace(a, b)
    return s

def disp(s):
    s = unicodedata.normalize('NFKC', s)
    s = HAR.sub('', s).replace('\u0640', '')
    return s

def letters(s):
    return ''.join(c for c in norm(s) if OK.match(c))

def fixnum(w, rev=False):
    # الأرقام: بعض الـPDF بتخزّنها حرف حرف فبتيجي معكوسة بعد الترتيب من اليمين،
    # وبعضها بيطلّعها مقطع واحد بالترتيب المنطقي. نعكس بس اللي اتبنى من حروف
    # مفردة (rev=True) — العكس الأعمى كان بيقلب «١٣٥» لـ«٥٣١».
    if rev and re.fullmatch(r'[0-9\u0660-\u0669.,:/%٪\-]+', w) and len(w) > 1:
        return w[::-1]
    return w

def page_words(p, tol=8.0, gap_new=1.5):
    """كلمات الصفحة بترتيب القراءة — حدود الكلمات بالمسافة الهندسية بين الحروف"""
    seen, items = set(), []
    for it in p['items']:
        k = (round(it['x'], 1), round(it['y'], 1), it['s'])
        if k in seen: continue
        seen.add(k)
        if disp(it['s']).strip(): items.append(it)
    lines = []
    for it in sorted(items, key=lambda i: -i['y']):
        if lines and abs(lines[-1][0] - it['y']) < tol: lines[-1][1].append(it)
        else: lines.append([it['y'], [it]])
    out = []
    for y, its in lines:
        its = sorted(its, key=lambda i: i['x'], reverse=True)
        words, buf, onechar = [], '', True
        for i, it in enumerate(its):
            txt = disp(it['s'])
            # v456: بنعكس الحرف المفرد بس. بعض الـPDF بتطلّع من pdf.js مقاطع
            # متعددة الحروف بترتيب منطقي — عكسها بيقلب الكلمة كلها.
            seq = txt if (not AR.search(txt)) or len(txt) > 1 else txt[::-1]
            piece = ''.join(ch for ch in seq if not ch.isspace())
            if piece:
                buf += piece
                onechar = onechar and (len(piece) == 1)
            nxt = its[i + 1] if i + 1 < len(its) else None
            if nxt is not None:
                gap = it['x'] - (nxt['x'] + nxt['w'])
                if gap > gap_new and buf.strip():
                    words.append((buf.strip(), onechar)); buf = ''; onechar = True
        if buf.strip(): words.append((buf.strip(), onechar))
        words = [fixnum(w, r) for (w, r) in words if letters(w)]
        if words: out.append({'y': y, 'words': words, 'width': len(words)})
    return out

def paragraphs(lines):
    """يجمع السطور في فقرات: فراغ رأسي أكبر من المعتاد، أو سطر سابق قصير"""
    if not lines: return []
    gaps = [lines[i]['y'] - lines[i+1]['y'] for i in range(len(lines)-1)]
    med = sorted(gaps)[len(gaps)//2] if gaps else 14
    maxw = max(l['width'] for l in lines)
    paras, cur = [], [lines[0]]
    for i in range(1, len(lines)):
        gap = lines[i-1]['y'] - lines[i]['y']
        prev_short = lines[i-1]['width'] < 0.62 * maxw
        if gap > 1.55 * med or (prev_short and gap > 1.15 * med):
            paras.append(cur); cur = [lines[i]]
        else:
            cur.append(lines[i])
    paras.append(cur)
    return [[w for l in p for w in l['words']] for p in paras]

def silences(audio):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', audio, '-af',
                        'silencedetect=noise=-32dB:d=0.30', '-f', 'null', '-'],
                       capture_output=True, text=True)
    txt = r.stderr
    starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', txt)]
    ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', txt)]
    durs = [float(x) for x in re.findall(r'silence_duration: ([\d.]+)', txt)]
    pairs = list(zip([(s+e)/2 for s, e in zip(starts, ends)], durs))
    return pairs

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--id', required=True); ap.add_argument('--pdf', required=True)
    ap.add_argument('--audio', required=True); ap.add_argument('--glyphs', required=True)
    ap.add_argument('--title', default=''); ap.add_argument('--section', default='')
    ap.add_argument('--out', default='sync')
    a = ap.parse_args()
    dur = float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration',
                                '-of','default=nw=1:nk=1',a.audio],capture_output=True,text=True).stdout.strip())
    glyphs = json.load(open(a.glyphs, encoding='utf-8'))
    pages = []
    for p in glyphs:
        paras = paragraphs(page_words(p))
        pages.append({'n': p['n'], 'paras': paras})
    # أوزان الحروف
    total_letters = sum(len(letters(w)) for pg in pages for para in pg['paras'] for w in para)
    lead, tail = 1.0, 0.6
    span = max(1.0, dur - lead - tail)
    # توزيع الكلمات
    t = lead
    for pg in pages:
        for para in pg['paras']:
            for w in para:
                d = span * max(1, len(letters(w))) / max(1, total_letters)
                pg.setdefault('words', []).append({'w': w, 't0': round(t, 3), 't1': round(t + d, 3)})
                t += d
    # تثبيت بداية كل صفحة على أقرب سكتة
    pairs = silences(a.audio)
    mids = [m for m, d in pairs]
    longp = [m for m, d in pairs if d >= 0.8]
    starts = [pg['words'][0]['t0'] if pg.get('words') else 0.0 for pg in pages]
    snapped = [0.0]
    for i in range(1, len(starts)):
        est = starts[i]
        pool = [m for m in (longp or mids) if est - 45.0 <= m <= est + 45.0 and m > snapped[-1] + 5.0]
        snapped.append(min(pool, key=lambda m: abs(m - est)) if pool else est)
    # إعادة بناء التوقيت على أساس بدايات الصفحات المثبتة
    out_pages = []
    for i, pg in enumerate(pages):
        p0 = snapped[i]; p1 = snapped[i+1] if i + 1 < len(snapped) else dur - 0.2
        ws = pg.get('words', [])
        tot = sum(max(1, len(letters(w['w']))) for w in ws) or 1
        tt = p0
        blocks, cur, curlen = [], [], 0
        for para in pg['paras']:
            words = []
            for w in para:
                d = (p1 - p0) * max(1, len(letters(w))) / tot
                words.append({'w': w, 't0': round(tt, 3), 't1': round(min(tt + d, p1), 3)})
                tt += d
            if words: blocks.append({'type': 'p', 'words': words})
        out_pages.append({'n': pg['n'], 'blocks': blocks})
    sd = {'id': a.id, 'title': a.title, 'section': a.section, 'audio': a.audio,
          'duration': round(dur, 1), 'pages': out_pages,
          'syncStats': {'words': total_letters and sum(len(b['words']) for p in out_pages for b in p['blocks']),
                        'letters': total_letters, 'silences': len(mids), 'longPauses': len(longp), 'snapped': sum(1 for i in range(1,len(snapped)) if snapped[i] != starts[i])}}
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, a.id + '.json')
    json.dump(sd, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('wrote', path, '| pages', len(out_pages), '| words', sd['syncStats']['words'],
          '| dur', sd['duration'], '| silences', len(mids), '| snapped', sd['syncStats']['snapped'])
    print('page starts:', [round(s,1) for s in snapped])

if __name__ == '__main__':
    main()
