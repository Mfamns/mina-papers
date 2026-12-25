#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Vocalise Arabic text with mishkal + house cleanup rules, and measure letter coverage."""
import re

HARAKAT = '\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0653\u0654\u0655\u0670'
HAR_RE = re.compile('[' + HARAKAT + ']')
AR_LETTER_RE = re.compile('[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]')

from mishkal.tashkeel import TashkeelClass
_t = TashkeelClass()


def strip_harakat(s):
    return HAR_RE.sub('', s)


def clean_vocalised(s):
    """House rules after mishkal."""
    # collapse duplicated harakat runs, keeping one of each kind in order
    def fix_run(m):
        seen, out = set(), []
        for ch in m.group(0):
            if ch in seen:
                continue
            seen.add(ch)
            out.append(ch)
        return ''.join(out)
    s = re.sub('[' + HARAKAT + ']{2,}', fix_run, s)
    # no harakat on the last letter of a word (unless the word is a single letter)
    def strip_final(w):
        core = HAR_RE.sub('', w)
        if len(AR_LETTER_RE.findall(core)) <= 1:
            return w
        # drop trailing harakat that sit after the last letter
        m = re.match(r'^(.*[\u0621-\u063A\u0641-\u064A])[' + HARAKAT + r']+$', w, re.S)
        if m:
            return m.group(1)
        # harakat inside last letter cluster e.g. letter+shadda+suffix
        m = re.match(r'^(.*[\u0621-\u063A\u0641-\u064A][' + HARAKAT + r']{2,})$', w, re.S)
        if m:
            body = m.group(1)
            letters = list(AR_LETTER_RE.finditer(body))
            last = letters[-1]
            tail = body[last.end():]
            tail = ''.join(c for c in tail if c not in HARAKAT)
            return body[:last.end()] + tail
        return w
    s = ' '.join(strip_final(w) for w in s.split(' '))
    # «الْ» before a shadda'd letter: drop the sukun (الطَّيَرَان not الْطَّيَرَان)
    s = re.sub('ل\u0652(?=[\u0621-\u063A\u0641-\u064A]\u0651)', 'ل', s)
    # «لا» must stay bare (harakat on it break the layout)
    s = re.sub('ل[' + HARAKAT + ']+ا', 'لا', s)
    s = re.sub('\u064B(?=\\s*لا)', '', s)
    return s


SPLIT_RE = re.compile(r'([:.،؛؟!«»"\-\(\)\[\]/\n]+)')


def _tashkeel_chunk(ch):
    core = strip_harakat(ch)
    if not AR_LETTER_RE.search(core):
        return ch
    return _t.tashkeel(core)


def vocalise(text):
    if not text or not AR_LETTER_RE.search(text):
        return text
    parts = SPLIT_RE.split(text)
    out = []
    for part in parts:
        if not part:
            continue
        if SPLIT_RE.fullmatch(part):
            out.append(part)
        else:
            out.append(_tashkeel_chunk(part))
    res = clean_vocalised(''.join(out))
    # a space the vocaliser inserts after ':' splits a time into two number runs,
    # which bidi then prints reversed (11:27 -> 27:11); glue the digits back
    res = re.sub(r'([\u0660-\u0669]):\s+([\u0660-\u0669])', r'\1:\2', res)
    return res


def coverage(text):
    """fraction of Arabic letters carrying at least one haraka"""
    total = marked = 0
    for m in AR_LETTER_RE.finditer(text):
        total += 1
        nxt = text[m.end():m.end() + 1]
        if nxt and nxt in HARAKAT:
            marked += 1
    return (marked / total) if total else 0.0, total


def bad_patterns(text):
    problems = []
    if re.search('[' + HARAKAT + ']{3,}', text):
        problems.append('harakat run >=3')
    if re.search('ل[' + HARAKAT + ']+ا', text):
        problems.append('haraka on لا')
    if re.search('\u064B\\s*ا', text):
        problems.append('fathatan before alef')
    if re.search('[\u0621-\u064A][' + HARAKAT + ']{2,}\\s', text):
        pass
    return problems
