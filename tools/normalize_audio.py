#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Normalise a narration mp3 to 24000 Hz mono 64 kbps, and print its spec line.

Every paper's audio must ship as 24 kHz mono 64 kbps. TTS output sometimes arrives
at 44.1 kHz; this re-encodes only when the file is off-spec, so an already-correct
file is left byte-identical. Run it at intake, BEFORE the sync is built, because a
re-encode can shift the duration by a few milliseconds.
"""
import json, os, shutil, subprocess, sys

SR, CH, BR = 24000, 1, '64k'


def probe(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0',
                          '-show_entries', 'stream=sample_rate,channels,bit_rate',
                          '-show_entries', 'format=duration',
                          '-of', 'json', path], capture_output=True, text=True).stdout
    d = json.loads(out)
    st = d['streams'][0]
    return {'sample_rate': int(st['sample_rate']), 'channels': int(st['channels']),
            'bit_rate': int(st.get('bit_rate') or 0), 'duration': float(d['format']['duration'])}


def spec_line(path):
    p = probe(path)
    ok = (p['sample_rate'] == SR and p['channels'] == CH
          and abs(p['bit_rate'] - 64000) <= 8000)
    return ('%s · %d Hz · %s · %d kbps · %.3f ث · %d بايت · %s'
            % (os.path.basename(path), p['sample_rate'], 'mono' if p['channels'] == 1 else '%dch' % p['channels'],
               round(p['bit_rate'] / 1000), p['duration'], os.path.getsize(path),
               'OK' if ok else 'OFF-SPEC')), ok


def main():
    src = os.environ.get('AUDIO_FILE') or (sys.argv[1] if len(sys.argv) > 1 else '')
    if not src or not os.path.exists(src):
        raise SystemExit('usage: AUDIO_FILE=<mp3> normalize_audio.py   (or pass the path)')
    p = probe(src)
    on_spec = (p['sample_rate'] == SR and p['channels'] == CH and abs(p['bit_rate'] - 64000) <= 8000)
    if on_spec:
        line, _ = spec_line(src)
        print(line)
        print('kept as-is')
        return
    tmp = src + '.norm.mp3'
    r = subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-vn',
                        '-ar', str(SR), '-ac', str(CH), '-b:a', BR, tmp],
                       capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(tmp):
        raise SystemExit('ffmpeg failed: ' + r.stderr[-400:])
    shutil.move(tmp, src)
    line, ok = spec_line(src)
    print(line)
    print('re-encoded from %d Hz to %d Hz' % (p['sample_rate'], SR))


if __name__ == '__main__':
    main()
