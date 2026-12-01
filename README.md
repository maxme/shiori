# 読む — Lecteur japonais

Lecteur de textes japonais pensé pour le mobile : furigana réglables, mots de vocabulaire et
points de grammaire cliquables, traduction française par paragraphe, lecture audio,
export Anki et option WaniKani.

```bash
npm install
npm run dev        # compile les textes puis lance le serveur (http://localhost:5173)
npm run build      # textes → validation → TypeScript → dist/
```

## Fonctionnalités
- **Furigana** : tous · seulement le vocabulaire · kanji non appris (WaniKani) · aucun.
  Quand une lecture est masquée, toucher le kanji l'affiche.
- **Mots soulignés** (rouge) → fiche : lecture, sens, 🔊, « Ajouter à mes mots ».
- **Passages surlignés** (bleu) → point de grammaire avec explication et exemples.
- **Traduction** cachée par paragraphe (ou « Tout traduire »).
- **🔊 Audio** : synthèse vocale japonaise du navigateur, vitesse réglable.
- **Mes mots** → export `.txt` (tabulations) importable dans Anki, avec la phrase d'origine.
- **WaniKani (option)** : token API en lecture seule → masque les furigana des kanji que tu as
  passés en Guru (ou jusqu'à un niveau choisi). Le token reste dans le navigateur.
- **Thème** clair, sombre ou automatique (suit le système), bouton ☾ rapide dans la bibliothèque.
- Réglages et progression sauvegardés dans le navigateur (localStorage).

## Organisation
```
content/            textes sources, écrits avec le balisage ci-dessous
public/texts/       JSON finaux générés (lus par l'app) + index.json (bibliothèque)
schema/             schéma JSON du format final
scripts/            build-texts.ts (balisage → JSON), validate.ts, markup.ts
src/                l'app Preact (components/, lib/)
```

## Ajouter un texte
Crée `content/mon-texte.json` (copie `queens-domain-01.json`), puis `npm run texts && npm run validate`.

### Balisage des phrases japonaises
| Syntaxe | Effet |
|---|---|
| `漢字[よみ]` | furigana sur la suite de kanji juste avant `[` — `細[ほそ]い道[みち]` |
| `{…#id}` | groupe cliquable → fiche `vocab.id` — `{隊長[たいちょう]#taichou}` |
| `{…@id}` | groupe cliquable → point `grammar.id` — `{上[のぼ]ると@to-cond}` |
| `{…#vid@gid}` | les deux — `{広[ひろ]げたら#hirogeru@tara}` |

**Chaque kanji doit avoir sa lecture** : le validateur refuse un kanji sans furigana, un lien vers
une fiche inexistante ou une lecture qui n'est pas en kana, et signale les fiches inutilisées.

### Format final (public/texts/*.json)
Chaque paragraphe : `{ "ja": Segment[], "fr": "…" }` où un segment est
- une chaîne : `"がいます。"`
- un kanji + lecture : `{ "w": "道", "r": "みち" }`
- un groupe cliquable : `{ "v": "taichou", "g": "…", "parts": [ … ] }`

Voir `schema/text.schema.json` et `src/lib/types.ts`.

### Demander un nouveau texte à Claude
> Écris un texte niveau JLPT N4 sur <sujet> au format `content/*.json` du projet jp-reader :
> furigana `漢字[よみ]` sur tous les kanji, vocabulaire hors N5/N4 en `{…#id}` avec fiches
> (word, reading, fr), points de grammaire N4 en `{…@id}` avec explication et exemples,
> traduction française par paragraphe.

## Déploiement (GitHub Pages)
Pousse le projet dans un dépôt (ex. `jp-reader`), puis dans *Settings → Pages* choisis
**Source : GitHub Actions**. Le workflow `.github/workflows/deploy.yml` construit et publie
le site à chaque push sur `main` → `https://maxme.github.io/jp-reader/`.
