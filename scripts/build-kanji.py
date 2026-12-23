#!/usr/bin/env python3
"""
Génère la référence des kanji (hors ligne) : public/kanji/reference.json et public/kanji/strokes.json.

Couvre tous les jōyō et les kanji des textes intégrés : un nouveau texte, intégré ou importé, trouve
donc presque toutes ses fiches sans relancer ce script. `npm run validate`
signale un kanji de texte sans fiche ; dans ce cas seulement, relancer :
    python3 scripts/build-kanji.py
Les mots des textes liés à chaque kanji sont, eux, calculés à chaque build (scripts/build-texts.ts).

Sources (téléchargées une fois dans scripts/.cache/) :
- KANJIDIC (via https://github.com/davidluzgouveia/kanji-data) : lectures, JLPT, année scolaire, traits.
  CC BY-SA (EDRDG).
- KANJIDIC2 (via le paquet npm kanjidic2-json) : sens en français. CC BY-SA (EDRDG).
- KanjiVG (https://github.com/KanjiVG/kanjivg, via le paquet npm kanjivg-js) : ordre des traits et composants. CC BY-SA 3.0, Ulrich Apel.
- scripts/kanji-fr.tsv : traductions écrites à la main, prioritaires sur celles de KANJIDIC2.
"""
import io
import json
import os
import re
import sys
import tarfile
import urllib.request
import xml.etree.ElementTree as ET
from collections import OrderedDict

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
CACHE = os.path.join(ROOT, 'scripts', '.cache')
TEXTS = os.path.join(ROOT, 'public', 'texts')
OUT = os.path.join(ROOT, 'public', 'kanji')
KANJIDIC_URL = 'https://raw.githubusercontent.com/davidluzgouveia/kanji-data/master/kanji.json'
KANJIDIC2_URL = 'https://registry.npmjs.org/kanjidic2-json/-/kanjidic2-json-0.1.0.tgz'
KANJIVG_URL = 'https://registry.npmjs.org/kanjivg-js/-/kanjivg-js-1.1.5.tgz'  # une seule archive, pas 2000 requêtes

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


def load_kanjidic2():
    """Sens français de chaque kanji"""
    path = os.path.join(CACHE, 'kanjidic2.tgz')
    fetch(KANJIDIC2_URL, path)
    with tarfile.open(path) as tar:
        rows = json.load(io.TextIOWrapper(tar.extractfile('package/KANJIS.json'), encoding='utf8'))
    return {r['literal']: r for r in rows}


def load_kanjivg(chars):
    path = os.path.join(CACHE, 'kanjivg.tgz')
    fetch(KANJIVG_URL, path)
    wanted = {f'package/kanji/{ord(c):05x}.svg': c for c in chars}
    with tarfile.open(path) as tar:
        found = {wanted[m.name]: tar.extractfile(m).read() for m in tar if m.name in wanted}
    absent = [c for c in chars if c not in found]
    if absent:
        sys.exit(f'Absent de KanjiVG : {"".join(absent)}')
    return found


def components_and_strokes(svg):
    root = ET.fromstring(svg)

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
    kd2 = load_kanjidic2()
    french = load_french()

    in_texts = set(KANJI_RE.findall(json.dumps(load_texts(), ensure_ascii=False)))
    joyo = {c for c, e in kanjidic.items() if (e.get('grade') or 99) <= 8}
    chars = sorted(joyo | in_texts)

    def meaning(c):
        return french.get(c) or ', '.join((kd2.get(c, {}).get('meanings') or {}).get('fr', [])[:5])

    missing = [c for c in chars if c not in kanjidic]
    if missing:
        sys.exit(f'Absent de KANJIDIC : {"".join(missing)}')
    missing_fr = [c for c in chars if not meaning(c)]
    if missing_fr:
        sys.exit(f'Traduction française manquante (à ajouter dans kanji-fr.tsv) : {"".join(missing_fr)}')

    svgs = load_kanjivg(chars)

    os.makedirs(OUT, exist_ok=True)
    data = OrderedDict()
    strokes_out = OrderedDict()
    for c in chars:
        entry = kanjidic[c]
        strokes_out[c], comps = components_and_strokes(svgs[c])
        data[c] = OrderedDict([
            ('s', entry['strokes']),
            ('g', entry.get('grade')),             # année scolaire ; ≤ 8 = jōyō
            ('j', entry.get('jlpt_new')),          # 5 = N5 … 1 = N1
            ('on', entry.get('readings_on', [])),
            ('kun', [kana_reading(r) for r in entry.get('readings_kun', [])]),
            ('fr', meaning(c)),
            ('comp', comps),
        ])

    for name, content in (('reference.json', data), ('strokes.json', strokes_out)):
        with open(os.path.join(OUT, name), 'w', encoding='utf8') as f:
            json.dump(content, f, ensure_ascii=False, separators=(',', ':'))
            f.write('\n')
    print(f'✓ {len(chars)} kanji → public/kanji/reference.json, strokes.json')


if __name__ == '__main__':
    main()
