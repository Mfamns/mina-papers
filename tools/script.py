#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build the narration script + page map for the daily paper."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocal, nums

BASE = '/workspace/papers-23'
DATE = os.environ.get('DAILY_DATE', '2026-12-23')
ISSUE = os.path.join(BASE, f'daily-issue-{DATE}.json')
PM = os.environ.get('DAILY_PAGEMAP', os.path.join(BASE, 'pagemap.json'))


def main():
    d = json.load(open(ISSUE, encoding='utf-8'))
    pm = json.load(open(PM, encoding='utf-8'))
    byid = {i['id']: i for i in d['items']}
    page_of = pm['items']
    order = [i for s in d['sections'] for i in s['items']]
    sec_of = {}
    for s in d['sections']:
        for i in s['items']:
            sec_of[i] = s['name']

    # group items by page in reading order
    pages = {}
    for iid in order:
        pages.setdefault(page_of.get(iid, 1), []).append(iid)

    lines, pagemap = [], []
    for pno in sorted(pages):
        first_words = None
        for iid in pages[pno]:
            it = byid[iid]
            sec = sec_of[iid]
            title = nums.to_words_text(vocal.vocalise(it['title']))
            body = nums.to_words_text(vocal.vocalise(it['body']))
            if first_words is None:
                first_words = title.split(' ')[:8]
            lines.append(title)
            lines.append(body)
        pagemap.append({'page': pno, 'first_words': ' '.join(first_words or []),
                        'items': pages[pno]})

    script = '\n\n'.join(lines) + '\n'
    open(os.path.join(BASE, f'daily-{DATE}-script.txt'), 'w', encoding='utf-8').write(script)
    json.dump(pagemap, open(os.path.join(BASE, f'daily-{DATE}-pages.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    cov, tot = vocal.coverage(script)
    print('script words', len(script.split()), 'chars', len(script))
    print('vocalisation letters %.1f%% (%d letters)' % (cov * 100, tot))
    print('pages', len(pagemap))
    for p in pagemap:
        print(' p%d: %s ...' % (p['page'], p['first_words'][:60]))


if __name__ == '__main__':
    main()
