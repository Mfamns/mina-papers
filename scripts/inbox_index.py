#!/usr/bin/env python3
"""يكتب docs/feed/inbox/index.json — فهرس دفعات الأخبار اللي التطبيق بيقراها مباشرة.

الفهرس فيه أسماء ملفات الدفعات في inbox + اللي اتنقلت لـ_processed، عشان
التطبيق يضمّها فوق feed.json من غير ما يستنى الـworkflow.
"""
import datetime
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INBOX = os.path.join(ROOT, 'docs', 'feed', 'inbox')
DONE = os.path.join(INBOX, '_processed')
OUT = os.path.join(INBOX, 'index.json')


def names(folder):
    if not os.path.isdir(folder):
        return []
    return sorted(f for f in os.listdir(folder) if f.endswith('.json') and f != 'index.json')


def main():
    # v452: مفيش processed في الفهرس — التطبيق مش بيقدر يجيب _processed
    # (جيت هاب بيدجس مش بينشر مسارات بتبدأ بـ_) وكان بياخد 404 على كل ملف.
    ix = {
        'generatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
        'files': names(INBOX),
    }
    with open(OUT, 'w', encoding='utf-8') as fh:
        json.dump(ix, fh, ensure_ascii=False, indent=1)
    print('index: %d ملف جاري' % len(ix['files']))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
