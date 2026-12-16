#!/usr/bin/env python3
"""يرجّع صوت/نص عدد مؤرشف من data/audio-archive.json (مفيش حذف: الملف في الريبو والاستثناء بس هو اللي بيتشال).
الاستخدام: python3 /downloads/restore-audio.py --list | --ids <id> [<id> ...]
"""
import json, sys, os
ROOT='/downloads/mina-papers'; os.chdir(ROOT)
def main():
    args=sys.argv[1:]
    reg=json.load(open('data/audio-archive.json',encoding='utf-8'))
    if not args or args[0]=='--list':
        for k,v in sorted(reg.items()): print(k, v); return
    ids=args[args.index('--ids')+1:] if '--ids' in args else []
    cfg=open('_config.yml',encoding='utf-8').read().rstrip('\n').split('\n')
    data=json.load(open('data.json',encoding='utf-8'))
    for iid in ids:
        if iid not in reg: print('غير مؤرشف:',iid); continue
        rec=reg.pop(iid)
        for it in data['issues']:
            if it['id']==iid:
                if rec.get('audio'): it['audio']=rec['audio']
                if rec.get('sync'): it['sync']=rec['sync']
                if rec.get('text'): it['text']=rec['text']
                break
        for f in rec.values():
            line='  - '+f
            while line in cfg: cfg.remove(line)
        print('اترجّع:',iid,rec)
    open('_config.yml','w',encoding='utf-8').write('\n'.join(cfg)+'\n')
    json.dump(reg,open('data/audio-archive.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
    json.dump(data,open('data.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
if __name__=='__main__': main()
