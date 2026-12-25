#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""الرندر الليلي: يعمل فيديو لكل أعداد يوم معيّن، يحدّث data.json، ويمسح فيديوهات أقدم من ٣ أيام.

    python3 tools/nightly-videos.py --date 2026-12-25 [--limit 3] [--dry]
"""
import argparse, datetime, json, os, subprocess, sys

RETENTION_DAYS = 3
SHORT_MIN = 10          # أقل من كده: 720p — أطول: 540p
SHORT = dict(fps='12', crf='30')
LONG = dict(fps='12', crf='30', scale='540:960')


def dur(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                       capture_output=True, text=True)
    try:
        return float((r.stdout or '0').strip())
    except Exception:
        return 0.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--date', default=datetime.date.today().isoformat())
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--dry', action='store_true')
    ap.add_argument('--intro', default='3', help='طول المقدمة الافتراضي بالثواني (قرار مينا: ٣). ممكن لكل عدد على حدة بحقل videoIntro في data.json')
    a = ap.parse_args()

    d = json.load(open('data.json', encoding='utf-8'))
    todo = []
    for it in d['issues']:
        if it.get('date') != a.date or not it.get('audio') or not it.get('pdf'):
            continue
        out = 'videos/%s.mp4' % it['id']
        if it.get('video') and os.path.exists(out):
            continue
        todo.append((dur(it['audio']), it, out))
    todo.sort(key=lambda x: x[0])          # الأقصر الأول
    if a.limit:
        todo = todo[:a.limit]
    print('أعداد محتاجة رندر: %d' % len(todo))
    os.makedirs('videos', exist_ok=True)
    made = []
    for secs, it, out in todo:
        opts = SHORT if secs <= SHORT_MIN * 60 else LONG
        intro = str(it.get('videoIntro', a.intro))
        cmd = [sys.executable, 'tools/render-video.py', '--issue', it['id'], '--out', out,
               '--fps', opts['fps'], '--crf', opts['crf'], '--intro', intro]
        if opts.get('scale'):
            cmd += ['--scale', opts['scale']]
        print('  رندر %-26s %.1f دقيقة · مقدمة %sث → %s' % (it['id'], secs / 60, intro, out))
        if a.dry:
            continue
        r = subprocess.run(cmd)
        if r.returncode != 0 or not os.path.exists(out):
            print('  فشل: ' + it['id'])
            continue
        mb = os.path.getsize(out) / 1048576
        it['video'] = out
        it['videoExpires'] = (datetime.date.today() + datetime.timedelta(days=RETENTION_DAYS)).isoformat()
        it['videoMB'] = round(mb, 1)
        made.append((it['id'], mb))
        json.dump(d, open('data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

    # مسح اللي فاتت مدته
    today = datetime.date.today().isoformat()
    removed = []
    for it in d['issues']:
        exp = it.get('videoExpires')
        if exp and exp < today and it.get('video'):
            p = it['video']
            if not a.dry and os.path.exists(p):
                os.remove(p)
            it.pop('video', None); it.pop('videoExpires', None); it.pop('videoMB', None)
            removed.append(p)
    if not a.dry and (made or removed):
        json.dump(d, open('data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print('اتعمل: %d · اتمسح: %d' % (len(made), len(removed)))
    for i, mb in made:
        print('  %-26s %.1f ميجا' % (i, mb))
    if removed:
        print('  اتمسح: ' + ', '.join(removed))


if __name__ == '__main__':
    main()
