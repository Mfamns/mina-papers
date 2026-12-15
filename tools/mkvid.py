#!/usr/bin/env python3
# يبني فيديو عدد (أو أكتر) من data.json: صفحات PDF + الصوت + الترميز + تحديث data.json
import json, os, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def dur_of(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                        '-of', 'default=nw=1:nk=1', path], capture_output=True, text=True)
    return float(r.stdout.strip())

def main():
    ids = sys.argv[1:]
    dpath = os.path.join(ROOT, 'data.json')
    d = json.load(open(dpath))
    secname = {s['id']: s.get('name', '') for s in d['sections']}
    for iid in ids:
        it = next((i for i in d['issues'] if i['id'] == iid), None)
        if not it:
            print('skip (not found):', iid); continue
        pdf = os.path.join(ROOT, it['pdf']); audio = os.path.join(ROOT, it['audio'])
        if not (os.path.exists(pdf) and os.path.exists(audio)):
            print('skip (missing files):', iid); continue
        tmpd = tempfile.mkdtemp(prefix='mkvid-')
        sp = os.path.join(ROOT, 'sync', (it.get('sync') or iid) + '.json')
        if not os.path.exists(sp):
            dur = dur_of(audio); n = int(it.get('pages') or 1)
            sp = os.path.join(tmpd, 'sync.json')
            json.dump({'pages': [{'page': i + 1, 't': dur * i / n} for i in range(n)],
                       'duration': dur}, open(sp, 'w'))
            print('no sync — توقيت متساوي:', iid, n, 'صفحة', round(dur, 1), 'ث')
        out = os.path.join(ROOT, 'videos', iid + '.mp4')
        os.makedirs(os.path.dirname(out), exist_ok=True)
        subprocess.run(['python3', os.path.join(ROOT, 'tools', 'mkvideo.py'), sp, pdf, tmpd,
                        it.get('title', ''), secname.get(it.get('section'), ''), 'encode',
                        audio, out], check=True)
        it['video'] = 'videos/' + iid + '.mp4'
        json.dump(d, open(dpath, 'w'), ensure_ascii=False, indent=1)
        print('ok', iid, '%.1f MB' % (os.path.getsize(out) / 1048576.0))

if __name__ == '__main__':
    main()
