#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""publish-church.py <issue.json> <out.pdf> — بناء + تذييل + بوابة القالب. الرفع ممنوع لو البوابة فشلت."""
import json, subprocess, sys, os
J, OUT = sys.argv[1], sys.argv[2]
d = json.load(open(J, encoding='utf-8'))
raw = '/tmp/church-raw.pdf'
subprocess.run(['python3', '/downloads/make-church.py', J, raw], check=True)
subprocess.run(['python3', '/downloads/stamp-foot-church.py', raw, OUT, d['date_ar'], d['coptic']], check=True)
r = subprocess.run(['python3', '/downloads/templates/check-template.py', 'church', OUT])
print('GATE', 'PASS — القالب مطابق' if r.returncode == 0 else 'FAIL — الرفع موقوف')
sys.exit(r.returncode)
