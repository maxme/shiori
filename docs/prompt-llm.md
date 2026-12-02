Tu vas écrire un texte de lecture en japonais pour un francophone qui apprend le japonais (niveau visé : JLPT {{NIVEAU}}). Le texte sera importé dans un lecteur qui affiche les furigana, rend les mots et la grammaire cliquables et cache la traduction française de chaque paragraphe.

Sujet : {{SUJET}}
Longueur : {{LONGUEUR}}
Mots à inclure si possible : {{MOTS}}
Points de grammaire à utiliser : {{GRAMMAIRE}}

## Ce que tu dois rendre

Réponds UNIQUEMENT avec un objet JSON valide, dans un seul bloc ```json, sans texte avant ni après. Structure :

```
{
  "id": "identifiant-court",              // minuscules, chiffres, tirets (ex. "visite-kyoto-01")
  "title": { "ja": "…", "fr": "…" },      // titre japonais (sans balisage) et sa traduction
  "level": "{{NIVEAU}}",
  "description": "Une phrase en français qui résume le texte.",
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
      "paragraphs": [ { "ja": "paragraphe balisé", "fr": "traduction française" } ]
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
7. Échappe correctement le JSON (guillemets doubles, pas de virgule finale, pas de commentaire).

## Contenu attendu

- Japonais naturel, au niveau {{NIVEAU}} : grammaire du niveau et des niveaux inférieurs, phrases de longueur raisonnable, style poli (です・ます) sauf si le sujet demande autre chose.
- Le nombre de sections est libre : découpe comme le fil du texte le demande. Chaque section a un titre court et 1 à 4 paragraphes de 1 à 4 phrases.
- "vocab" : 15 à 30 fiches pour les mots utiles qui dépassent le niveau inférieur (pour N4 : hors N5 ; pour N3 : hors N5/N4 ; pour N2 : hors N5 à N3 ; pour N1 : hors N5 à N2). "word" à la forme du dictionnaire, "reading" de ce mot, "fr" en quelques mots, "jlpt" = niveau du mot ("N3", "N2"…) ou null s'il est hors JLPT. Dans le texte, entoure chaque occurrence importante du mot avec `{…#id}`, même conjuguée (`{食[た]べました#taberu}`).
- "grammar" : 4 à 8 points du niveau {{NIVEAU}} réellement présents dans le texte, entourés avec `{…@id}` (seulement la partie grammaticale et ce qui la porte, ex. `{行[い]っても@te-mo}`). Explication claire en français et 2 exemples courts différents du texte.
- "fr" de chaque paragraphe : traduction française fidèle et naturelle.
- "questions" : 3 à 5 questions de compréhension EN JAPONAIS, au niveau {{NIVEAU}}, sur le contenu du texte (qui, quoi, où, pourquoi, ce qui est vrai). On doit pouvoir y répondre en lisant le texte, sans la traduction. 3 ou 4 choix courts et plausibles par question, une seule bonne réponse ; "answer" est l'index de la bonne réponse dans "choices" (0 = premier choix). Varie la position de la bonne réponse. "fr" : traduction de la question puis courte explication, en citant le passage utile.

Exemple de paragraphe correct :
`{"ja": "船[ふね]が壊[こわ]れて、{主人公[しゅじんこう]#shujinkou}は島[しま]の{海岸[かいがん]#kaigan}に着[つ]きます。細[ほそ]い道[みち]を{上[のぼ]ると@to-cond}、{隊長[たいちょう]#taichou}がいます。", "fr": "Le bateau fait naufrage et le héros échoue sur la côte de l'île. Quand on monte le petit chemin, on trouve le commandant."}`

Exemple de question correcte :
`{"q": "主人公[しゅじんこう]は島[しま]のどこに着[つ]きましたか。", "choices": ["山[やま]の上[うえ]", "海岸[かいがん]", "町[まち]の駅[えき]"], "answer": 1, "fr": "Où le héros arrive-t-il sur l'île ? Sur la côte : « 島の海岸に着きます »."}`

Avant de répondre, relis chaque chaîne "ja" (et chaque question et choix) et vérifie qu'aucun kanji n'est sans lecture et que tous les id existent.
