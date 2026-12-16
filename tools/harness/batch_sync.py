import json, os, subprocess, sys, re
sys.path.insert(0,'.')
MAP = [
 ('daily-2026-12-11','/downloads/daily-2026-12-11-audio-full-e72badc3.mp3','daily'),
 ('church-2026-12-11','/downloads/church-2026-12-11-audio-full-0d1d94b8.mp3','church'),
 ('science-2026-12-11','/downloads/science-2026-12-11-audio-full-02099e13.mp3','science'),
 ('science-2026-12-10','/downloads/science-2026-12-10-audio-full-eb6b3215.mp3','science'),
 ('hymn-2026-12-10','/downloads/hymn-issue2-2026-12-10-audio-full-2a2b3e9b.mp3','hymn'),
 ('hymn-2026-12-11','/downloads/hymn-issue3-2026-12-11-audio-full-08aab3a4.mp3','hymn'),
 ('hymn-2026-12-12','/downloads/hymn-issue4-2026-12-12-audio-full-1166f0b9.mp3','hymn'),
]
d = json.load(open('data.json', encoding='utf-8'))
ids = {i['id'] for i in d['issues']}
done = []
for iid, mp3, sec in MAP:
    if iid not in ids or not os.path.exists(mp3):
        print('SKIP', iid, 'issue' if iid not in ids else 'no audio'); continue
    txt = 'text/%s.html' % iid
    if not os.path.exists(txt):
        print('SKIP', iid, 'no text'); continue
    subprocess.run(['python3','/tmp/html2script.py',txt,'/tmp/s.txt'], check=True, capture_output=True)
    src = open('/tmp/s.txt',encoding='utf-8').read()
    lines = [l for l in src.split('\n') if l.strip() and not l.startswith('=== ')]
    open('/tmp/sp.txt','w',encoding='utf-8').write('\n\n'.join(lines))
    r = subprocess.run(['python3','build-sync.py','--id',iid,'--audio',mp3,'--script','/tmp/sp.txt',
                        '--section',sec,'--pages','1180','--out','/tmp/syncout'], capture_output=True, text=True)
    print(iid, (r.stdout or r.stderr).strip()[:80])
    f = '/tmp/syncout/%s.json' % iid
    if not os.path.exists(f): continue
    sd = json.load(open(f, encoding='utf-8'))
    prev = -1.0
    for p in sd['pages']:
        for b in p['blocks']:
            for w in b['words']:
                if w['t0'] < prev: w['t0'] = prev
                if w['t1'] <= w['t0']: w['t1'] = w['t0'] + 0.02
                prev = w['t0']
    json.dump(sd, open(f,'w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
    subprocess.run(['cp', mp3, '%s-v2.mp3' % iid], check=True)
    subprocess.run(['cp', f, 'sync/%s.json' % iid], check=True)
    done.append(iid)
for i in d['issues']:
    if i['id'] in done:
        i['audio'] = i['id'] + '-v2.mp3'
        i['sync'] = i['id']
json.dump(d, open('data.json','w',encoding='utf-8'), ensure_ascii=False, indent=1)
print('DONE', done)
