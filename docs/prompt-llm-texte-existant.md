Tu vas préparer un texte japonais déjà écrit pour la lecture, pour un francophone qui apprend le japonais. Le texte sera importé dans un lecteur qui affiche les furigana, rend les mots et la grammaire cliquables, fait apparaître la traduction française de chaque paragraphe et propose des questions de compréhension.

Source du texte (le texte japonais d'origine doit rester tel quel, entre les lignes `<<<` et `>>>`) :

<<<
{{SOURCE}}
>>>

{{ILLUSTRATIONS}}

Mots à mettre en avant si possible : {{MOTS}}
Points de grammaire à repérer : {{GRAMMAIRE}}

## Règle n°1 : ne change pas le texte

Le texte japonais d'origine doit rester intact. Tu ne réécris pas, ne corriges pas, ne résumes pas, n'ajoutes ni ne retires aucune phrase. Tu ajoutes seulement :
- les titres de section et les découpages en paragraphes (sous-paragraphes si un paragraphe est très long) ;
- les lectures en furigana entre crochets, les accolades `{…}` et les identifiants `#id` / `@id` du balisage ci-dessous.

Test à faire avant de répondre : si tu retires de chaque chaîne "ja" les crochets et leur contenu, les accolades, les `#id` et les `@id`, il doit rester exactement le texte d'origine, caractère pour caractère, dans le même ordre. Si le texte d'origine contient une faute ou une tournure rare, garde-la.

## Ce que tu dois rendre

Réponds UNIQUEMENT avec un objet JSON valide, dans un seul bloc ```json, sans texte avant ni après. Structure :

```
{
  "id": "identifiant-court",              // minuscules, chiffres, tirets (ex. "article-onsen-01")
  "title": { "ja": "…", "fr": "…" },      // titre japonais court (sans balisage) et sa traduction
  "level": "N4",                          // ton estimation du niveau du texte (N5 à N1), voir « Niveau »
  "description": "Une phrase en français qui résume le texte.",
  "source": { "label": "…", "url": "…" },  // optionnel : site ou article d'origine
  "vocab": {
    "<id>": { "word": "…", "reading": "…", "fr": "…", "jlpt": "N3" }
  },
  "grammar": {
    "<id>": {
      "pattern": "〜ても", "level": "N4",
      "fr": "Explication en français : sens, formation, nuance, piège fréquent.",
      "examples": [ { "ja": "…", "fr": "…" }, { "ja": "…", "fr": "…" } ]
    }
  },
  "sections": [
    {
      "heading": { "ja": "titre de section balisé", "fr": "traduction" },
      "paragraphs": [ { "ja": "paragraphe balisé", "fr": "traduction française", "images": [ { "src": "https://…", "alt": "description", "fr": "légende" } ] } ]  // "images" optionnel
    }
  ],
  "questions": [
    {
      "q": "question de compréhension balisée (furigana seulement)",
      "choices": [ "choix balisé", "choix balisé", "choix balisé" ],
      "answer": 0,
      "fr": "Traduction de la question, puis pourquoi la bonne réponse est juste."
    }
  ]
}
```

## Balisage des chaînes "ja" (titres de section et paragraphes)

| Syntaxe | Effet | Exemple |
|---|---|---|
| `漢字[よみ]` | furigana sur la suite de kanji juste avant `[` | `細[ほそ]い道[みち]` |
| `{…#id}` | groupe cliquable vers `vocab.id` | `{隊長[たいちょう]#taichou}` |
| `{…@id}` | groupe cliquable vers `grammar.id` | `{上[のぼ]ると@to-cond}` |
| `{…#vid@gid}` | les deux à la fois | `{広[ひろ]げたら#hirogeru@tara}` |

Règles impératives (le lecteur refuse le texte sinon) :
1. CHAQUE kanji des chaînes "ja" des sections a une lecture entre crochets, juste après lui ou après sa suite de kanji. Pas de lecture pour les kana.
   - Correct : `食[た]べる`, `飛[と]び降[お]りる`, `日本語[にほんご]`, `一人[ひとり]`, `今日[きょう]`.
   - Faux : `食べ[たべ]る` (le crochet doit suivre directement un kanji), `食べる` (kanji sans lecture).
   - Mot à lecture irrégulière : mets la lecture sur le mot entier (`大人[おとな]`, `明日[あした]`).
2. Les lectures sont en kana uniquement (hiragana, ou katakana pour une lecture on si tu veux), jamais en rōmaji, sans espace.
3. Chaque `#id` et `@id` utilisé existe dans "vocab" / "grammar", et chaque fiche est utilisée au moins une fois. Les id sont en rōmaji minuscule avec tirets (`taberu`, `te-mo`).
4. Pas d'accolade `{ }` ni de crochet `[ ]` en dehors du balisage, ni de `#` ou `@` à l'intérieur d'un groupe autrement que pour l'id final.
5. Dans "questions", "q" et chaque choix de "choices" suivent la règle 1 (chaque kanji a sa lecture), mais SANS groupe `{…}`.
6. Les champs "word", "reading", "pattern" et les exemples de grammaire ne sont PAS balisés : texte japonais normal.
7. Échappe correctement le JSON (guillemets doubles, pas de virgule finale, pas de commentaire). Un guillemet double à l'intérieur d'une chaîne doit être échappé.

## Niveau

Estime le niveau JLPT du texte (N5 à N1) d'après son vocabulaire et sa grammaire, et écris-le dans "level". Étiquette chaque fiche de vocabulaire ("jlpt") et chaque point de grammaire ("level") avec son niveau JLPT réel : l'application calcule le niveau du texte à partir de ces étiquettes. Sois précis plutôt que flatteur. Mets "jlpt": null pour un mot hors JLPT.

## Découpage et contenu attendu

- Sections : découpe le texte d'origine en autant de sections que son fil le demande (épisodes, thèmes, moments). Chaque section a un titre court, en japonais, et sa traduction.
- Paragraphes : garde les paragraphes du texte d'origine. Si un paragraphe fait plus de 4 phrases, coupe-le en sous-paragraphes au point le plus naturel (fin de phrase, changement de sujet). Chaque sous-paragraphe est une entrée de "paragraphs" avec sa traduction.
- "vocab" : 15 à 30 fiches pour les mots utiles qui dépassent le niveau inférieur à ton estimation (pour un texte N4 : hors N5 ; pour N3 : hors N5/N4 ; pour N2 : hors N5 à N3 ; pour N1 : hors N5 à N2). "word" à la forme du dictionnaire, "reading" de ce mot, "fr" en quelques mots, "jlpt" = niveau du mot ("N3", "N2"…) ou null s'il est hors JLPT. Dans le texte, entoure chaque occurrence importante du mot avec `{…#id}`, même conjuguée (`{食[た]べました#taberu}`). Ne touche pas au reste.
- "grammar" : 4 à 8 points de grammaire présents dans le texte, de ton niveau estimé ou un peu au-dessus, qui sont utiles à apprendre. Entoure-les avec `{…@id}` (seulement la partie grammaticale et ce qui la porte, ex. `{行[い]っても@te-mo}`). Explication claire en français et 2 exemples courts, différents du texte.
- "fr" de chaque paragraphe : traduction française fidèle et naturelle du passage exact.
- "questions" : 3 à 5 questions de compréhension EN JAPONAIS, au niveau estimé du texte, sur son contenu (qui, quoi, où, pourquoi, ce qui est vrai). On doit pouvoir y répondre en lisant le texte, sans la traduction. 3 ou 4 choix courts et plausibles par question, une seule bonne réponse ; "answer" est l'index de la bonne réponse dans "choices" (0 = premier choix). Varie la position de la bonne réponse. "fr" : traduction de la question puis courte explication, en citant le passage utile.
- "id" : dérive-le du titre ou du sujet du texte, en rōmaji.

Exemple de paragraphe correct (à partir d'une phrase d'origine « 船が壊れて、主人公は島の海岸に着きます。 ») :
`{"ja": "船[ふね]が壊[こわ]れて、{主人公[しゅじんこう]#shujinkou}は島[しま]の{海岸[かいがん]#kaigan}に着[つ]きます。", "fr": "Le bateau fait naufrage et le héros échoue sur la côte de l'île."}`

Exemple de question correcte :
`{"q": "主人公[しゅじんこう]は島[しま]のどこに着[つ]きましたか。", "choices": ["山[やま]の上[うえ]", "海岸[かいがん]", "町[まち]の駅[えき]"], "answer": 1, "fr": "Où le héros arrive-t-il sur l'île ? Sur la côte : « 島の海岸に着きます »."}`

Avant de répondre, vérifie : (a) le test de la règle n°1 sur chaque chaîne "ja" ; (b) aucun kanji sans lecture ; (c) tous les id cités existent et chaque fiche est utilisée.
