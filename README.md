# 栞 — Lecteur japonais

Lecteur de textes japonais pensé pour le mobile : furigana réglables, mots de vocabulaire et
points de grammaire cliquables, traduction française par paragraphe, lecture audio
et option WaniKani.

```bash
npm install
npm run dev        # compile les textes puis lance le serveur (http://localhost:5173)
npm test           # tests (synchro, fusion, import, statistiques), lancés aussi avant chaque publication
npm run build      # textes → validation → TypeScript → dist/
```

## Fonctionnalités
- **Furigana** : tous · seulement le vocabulaire · kanji non appris (WaniKani) · aucun.
  Quand une lecture est masquée, toucher le kanji l'affiche (dans la fiche pour un mot ou un passage de grammaire).
- **Mots soulignés** (rouge) → fiche : lecture, sens, 🔊.
- **Passages surlignés** (bleu) → point de grammaire avec explication et exemples.
- **Traduction** cachée par paragraphe (ou « Tout traduire »).
- **🔊 Audio** : synthèse vocale japonaise du navigateur, vitesse réglable. Le bouton ▶ de la barre lit la suite
  du texte en continu, en défilant.
- **À relire** : 5 paragraphes déjà lus, choisis pour leurs mots et leur grammaire peu vus. Un paragraphe revient
  après 2, 7, 21 puis 60 jours (`src/lib/review.ts`).
- **Filtre par niveau** dans la bibliothèque et, avec WaniKani, part des kanji connus de chaque texte.
- **Fiches kanji** (page Statistiques) : lectures, sens, tracé et mots des textes, pour tous les jōyō.
- **Questions de compréhension** en fin de texte (QCM en japonais avec furigana), corrigées tout de suite
  avec une explication ; le dernier score s'affiche dans la bibliothèque.
- **Reprise de lecture** : l'app revient au paragraphe où tu t'étais arrêté, et la bibliothèque montre
  la progression des textes en cours.
- **Hors ligne** : installable sur l'écran d'accueil (PWA). L'app et les textes intégrés sont gardés
  sur l'appareil par un service worker (`pwa/sw.js`), mis à jour à chaque déploiement.
- **WaniKani (option)** : token API en lecture seule → masque les furigana des kanji que tu as
  passés en Guru (ou jusqu'à un niveau choisi). Le token reste dans le navigateur.
- **Importer un texte d'un LLM** (bouton « ＋ Importer » de la bibliothèque) : copie un prompt prêt à
  l'emploi (niveau, sujet, longueur), colle la réponse de n'importe quel LLM, l'app la vérifie et
  l'ajoute à la bibliothèque. En cas d'erreur, « Copier une demande de correction » à renvoyer au LLM.
  Les textes importés restent dans le navigateur. La sauvegarde .json contient les textes, la progression et les réglages.
- **Thème** clair, sombre ou automatique (suit le système), bouton ☾ rapide dans la bibliothèque.
- Réglages et progression sauvegardés dans le navigateur (localStorage).
- **Compte et synchro** (facultatif) : bouton « Se connecter » dans la barre du haut. Connexion par email et mot de passe. Textes importés, progression, paragraphes validés et réglages sont
  liés au compte et synchronisés entre appareils (fusion élément par élément : deux appareils
  qui changent des choses différentes gardent tout). La session se renouvelle seule ; si elle expire, l'app redemande
  le mot de passe sans toucher aux données.
  À la déconnexion, ces données sont envoyées au compte puis retirées de l'appareil. Sans compte, rien ne
  quitte l'appareil.
  Le serveur est un PocketBase auto-hébergé sur `https://pb.bia.is` (voir [`server/README.md`](server/README.md)).

## Organisation
```
content/            textes sources, écrits avec le balisage ci-dessous
public/kanji/       fiches kanji : reference.json et strokes.json (scripts/build-kanji.py), words.json (à chaque build)
public/texts/       JSON finaux générés (lus par l'app) + index.json (bibliothèque)
schema/             schéma JSON du format final
docs/prompt-llm.md  prompt universel pour générer un texte avec n'importe quel LLM
docs/pocketbase-api.md  guide du PocketBase partagé (comptes, API, règles) pour un LLM ou un autre projet
scripts/            build-texts.ts (balisage → JSON), validate.ts
tests/              tests Vitest
src/                l'app Preact (components/, lib/ : markup.ts, compile.ts, import.ts…)
```

## Ajouter un texte
Crée `content/mon-texte.json` (copie `kyoto-weekend-01.json`), puis `npm run texts && npm run validate`.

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

Optionnel : `"questions": [{ "q": "…", "choices": ["…", "…", "…"], "answer": 1, "fr": "…" }]` — dans les
sources, `q` et les choix sont balisés avec furigana (sans groupe `{…}`), `answer` est l'index de la bonne
réponse et `fr` la traduction + explication.

Voir `schema/text.schema.json` et `src/lib/types.ts`.

### Demander un nouveau texte à un LLM
Dans l'app, « ＋ Importer » propose un **prompt à trous** (niveau, sujet, longueur, mots et points de grammaire
à inclure) à copier dans n'importe quel LLM, et une **aide au format JSON** avec un exemple valide à copier.
Le prompt complet est dans [`docs/prompt-llm.md`](docs/prompt-llm.md) (le même que celui copié par l'app ;
remplace `{{NIVEAU}}`, `{{SUJET}}`, `{{LONGUEUR}}`, `{{MOTS}}` et `{{GRAMMAIRE}}`). La réponse s'importe dans l'app, ou s'enregistre
dans `content/` pour l'intégrer au site. Les mêmes règles de validation (`src/lib/compile.ts`) servent
au build et à l'import.

## Déploiement (GitHub Pages)
Pousse le projet dans un dépôt (ex. `shiori`), puis dans *Settings → Pages* choisis
**Source : GitHub Actions**. Le workflow `.github/workflows/deploy.yml` construit et publie
le site à chaque push sur `main` → `https://maxme.github.io/shiori/`.

Pour la synchro, définis la variable de dépôt **`PB_URL`** (*Settings → Secrets and variables → Actions → Variables*)
avec `https://pb.bia.is`. Le build la reçoit en `VITE_PB_URL` ; sans elle, la section « Compte et synchro » est désactivée.
