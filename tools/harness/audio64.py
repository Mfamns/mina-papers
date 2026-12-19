#!/usr/bin/env python3
"""تجهيز صوت النشر: ٦٤ كيلوبت/ث مونو ٢٤ كيلوهرتز.

الاستخدام:
    python3 tools/harness/audio64.py <in.mp3> [<out.mp3>]

- لو الملف أصلًا ٦٤k أو أقل: مفيش إعادة ترميز (مفيش خسارة جيل)، بيرجع نفس المسار.
- لو أعلى: بيحوّل ويطبع المسار الجديد.
- بيتأكد إن المدة بالثانية زي الأصل، وإلا بيرجع الأصل.
"""
import subprocess, sys, os, json

TARGET = 64000

def probe(p, field):
    return subprocess.run(['ffprobe','-v','error','-show_entries','format='+field,
                           '-of','default=nw=1:nk=1', p], capture_output=True, text=True).stdout.strip()

def main():
    if len(sys.argv) < 2:
        print(__doc__); return 2
    src = sys.argv[1]
    if not os.path.exists(src):
        print('مش موجود: '+src); return 2
    try:
        br = int(probe(src,'bit_rate') or 0)
    except ValueError:
        br = 0
    if 0 < br <= TARGET + 2000:
        print(src); return 0
    dst = sys.argv[2] if len(sys.argv) > 2 else src
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',src,
                    '-ac','1','-ar','24000','-b:a','64k',dst], check=True)
    d1, d2 = float(probe(src,'duration')), float(probe(dst,'duration'))
    if abs(d1-d2) > 0.05 or os.path.getsize(dst) >= os.path.getsize(src):
        if dst != src:
            os.remove(dst)
        print(src); return 0
    print(dst); return 0

if __name__ == '__main__':
    sys.exit(main())
