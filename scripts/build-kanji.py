#!/usr/bin/env python3
"""
Génère les fiches kanji hors ligne : public/kanji/data.json et public/kanji/strokes.json.

Sources (à télécharger une fois dans scripts/.cache/, voir fetch() ci-dessous) :
- KANJIDIC (via https://github.com/davidluzgouveia/kanji-data, kanji.json) : lectures on/kun,
  niveau JLPT, année scolaire (grade), nombre de traits. CC BY-SA (EDRDG).
- KanjiVG (https://github.com/KanjiVG/kanjivg, kanji/<codepoint>.svg) : ordre des traits et
  composants (éléments de premier niveau). CC BY-SA 3.0, Ulrich Apel.
- Traductions françaises : scripts/kanji-fr.tsv (écrites à la main).

Seuls les kanji présents dans public/texts/*.json reçoivent une fiche.
Lancer depuis la racine du dépôt : python3 scripts/build-kanji.py
"""
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from collections import OrderedDict

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
CACHE = os.path.join(ROOT, 'scripts', '.cache')
TEXTS = os.path.join(ROOT, 'public', 'texts')
OUT = os.path.join(ROOT, 'public', 'kanji')
KANJIDIC_URL = 'https://raw.githubusercontent.com/davidluzgouveia/kanji-data/master/kanji.json'
KANJIVG_URL = 'https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/{cp}.svg'

KANJI_RE = re.compile(r'[一-鿿㐀-䶿]')


def fetch(url, dest):
    if os.path.exists(dest):
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with urllib.request.urlopen(url, timeout=60) as r, open(dest, 'wb') as f:
        f.write(r.read())


def is_kanji(c):
    return bool(KANJI_RE.fullmatch(c))


def kana_reading(r):
    """KANJIDIC : « ひと.つ » = ひと + okurigana つ → « ひと(つ) »"""
    return re.sub(r'\.([^.]+)', r'(\1)', r)


def load_french():
    fr = {}
    with open(os.path.join(ROOT, 'scripts', 'kanji-fr.tsv'), encoding='utf8') as f:
        for line in f:
            line = line.rstrip('\n')
            if not line or '\t' not in line:
                continue
            c, meaning = line.split('\t', 1)
            fr[c] = meaning
    return fr


def load_texts():
    texts = []
    for name in sorted(os.listdir(TEXTS)):
        if not name.endswith('.json') or name == 'index.json':
            continue
        with open(os.path.join(TEXTS, name), encoding='utf8') as f:
            texts.append(json.load(f))
    return texts


def count_occurrences(text):
    """Kanji présents dans les paragraphes et questions (pas dans le lexique ni les titres)."""
    body = {k: v for k, v in text.items() if k not in ('vocab', 'grammar', 'title', 'description', 'source')}
    return KANJI_RE.findall(json.dumps(body, ensure_ascii=False))


def components_and_strokes(svg_path):
    tree = ET.parse(svg_path)
    root = tree.getroot()

    def attr(el, name):
        for k, v in el.attrib.items():
            if k == name or k.endswith('}' + name):
                return v
        return None

    strokes = []
    components = []
    for g in root.iter():
        if not g.tag.endswith('}g') and g.tag != 'g':
            continue
        gid = g.attrib.get('id', '')
        if gid.startswith('kvg:StrokePaths_'):
            strokes = [p.attrib['d'] for p in g.iter() if p.tag.endswith('path') and 'd' in p.attrib]
        elif re.fullmatch(r'kvg:[0-9a-f]{5}', gid):
            # Groupe racine du caractère : ses enfants directs sont les composants
            for child in g:
                el = attr(child, 'element')
                if el:
                    components.append(el)
    return strokes, components


def main():
    kd_path = os.path.join(CACHE, 'kanji.json')
    fetch(KANJIDIC_URL, kd_path)
    with open(kd_path, encoding='utf8') as f:
        kanjidic = json.load(f)

    french = load_french()
    texts = load_texts()

    # Caractères utilisés dans les textes, dans l'ordre d'apparition
    seen = OrderedDict()
    for t in texts:  # tous les kanji du texte, lexique compris
        for c in KANJI_RE.findall(json.dumps(t, ensure_ascii=False)):
            seen.setdefault(c, 0)
    chars = list(seen)
    for t in texts:
        for c in count_occurrences(t):
            seen[c] += 1

    missing_fr = [c for c in chars if c not in french]
    if missing_fr:
        sys.exit(f'Traduction française manquante : {"".join(missing_fr)}')

    words = {c: [] for c in chars}
    for t in texts:
        for v in t.get('vocab', {}).values():
            for c in set(KANJI_RE.findall(v['word'])):
                if c in words and not any(w['w'] == v['word'] and w['t'] == t['id'] for w in words[c]):
                    words[c].append({'w': v['word'], 'r': v['reading'], 'fr': v['fr'], 't': t['id']})

    os.makedirs(OUT, exist_ok=True)
    data = OrderedDict()
    strokes_out = OrderedDict()
    for c in chars:
        entry = kanjidic.get(c)
        if entry is None:
            sys.exit(f'Absent de KANJIDIC : {c}')
        svg = os.path.join(CACHE, 'kanjivg', f'{ord(c):05x}.svg')
        fetch(KANJIVG_URL.format(cp=f'{ord(c):05x}'), svg)
        paths, comps = components_and_strokes(svg)
        strokes_out[c] = paths
        data[c] = OrderedDict([
            ('s', entry['strokes']),
            ('g', entry.get('grade')),             # année scolaire ; ≤ 8 = jōyō
            ('j', entry.get('jlpt_new')),          # ancien système N1-N4 (nouveau = 5 niveaux)
            ('on', entry.get('readings_on', [])),
            ('kun', [kana_reading(r) for r in entry.get('readings_kun', [])]),
            ('fr', french[c]),
            ('comp', comps),
            ('n', seen[c]),
            ('w', words[c]),
        ])

    meta_texts = {t['id']: {'ja': t['title']['ja'], 'fr': t['title']['fr'], 'level': t.get('level')} for t in texts}
    with open(os.path.join(OUT, 'data.json'), 'w', encoding='utf8') as f:
        json.dump({'texts': meta_texts, 'kanji': data}, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    with open(os.path.join(OUT, 'strokes.json'), 'w', encoding='utf8') as f:
        json.dump(strokes_out, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    print(f'✓ {len(chars)} kanji → public/kanji/data.json, strokes.json')


if __name__ == '__main__':
    main()
