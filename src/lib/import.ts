/**
 * Import de textes générés par un LLM : prompt, lecture de la réponse, validation,
 * demande de correction, stockage dans le navigateur.
 */
import promptTemplate from '../../docs/prompt-llm.md?raw';
import existingTemplate from '../../docs/prompt-llm-texte-existant.md?raw';
import { checkSourceShape, compileText, validateText, libraryEntry, ID_RE, type Report, type SourceText } from './compile';
import type { LibraryEntry, Text } from './types';
import { get, set, useStored } from './store';

// ===== Prompt =====
export interface PromptOptions { level: string; subject: string; length: string; words?: string; grammar?: string }
export const LENGTHS = ['court (environ 300 caractères japonais)', 'moyen (environ 600 caractères japonais)', 'long (environ 1200 caractères japonais)'];

/** Prompt à trous : chaque trou vide prend une valeur « au choix » */
export const buildPrompt = ({ level, subject, length, words = '', grammar = '' }: PromptOptions) => promptTemplate
  .replaceAll('{{NIVEAU}}', level)
  .replaceAll('{{SUJET}}', subject.trim() || 'au choix, un sujet de la vie quotidienne au Japon')
  .replaceAll('{{LONGUEUR}}', length)
  .replaceAll('{{MOTS}}', words.trim() || 'au choix')
  .replaceAll('{{GRAMMAIRE}}', grammar.trim() || 'au choix, selon le niveau');

export interface ExistingPromptOptions { level: string; text: string; words?: string; grammar?: string }

/** Prompt pour un texte japonais déjà écrit (collé par l'utilisateur) : le LLM le découpe et le balise, sans le réécrire */
const ILLUSTRATIONS_RULE = `## Illustrations (à conserver)

La source contient peut-être des images qui illustrent le texte. Si c'est le cas, garde-les :
- ne retiens que les images de l'article (pas les icônes, logos, publicités, boutons ni photos de profil) ;
- ajoute chaque image dans "images" du paragraphe ou du sous-paragraphe qu'elle accompagne (le plus proche, celui qui la précède ou la suit) ;
- "src" : l'URL absolue de l'image, en https, exactement telle qu'elle figure dans le HTML (attribut src ou data-src). Ne la modifie pas, ne la télécharge pas, n'en invente aucune. Si elle est relative ou en data: (image intégrée), omets cette image ;
- "alt" : courte description de l'image ;
- "fr" : courte légende en français ;
- si la page n'a aucune image d'article, n'ajoute aucun champ "images".

Ajoute aussi "source" au niveau racine si le HTML le permet (nom du site ou de l'article, et l'URL donnée par la balise canonical ou og:url).`;

/** Prompt pour un texte collé : le LLM le découpe et le balise, sans le réécrire */
export const buildPromptExisting = ({ level, text, words = '', grammar = '' }: ExistingPromptOptions) => existingTemplate
  .replaceAll('{{NIVEAU}}', level)
  .replaceAll('{{MOTS}}', words.trim() || 'au choix')
  .replaceAll('{{GRAMMAIRE}}', grammar.trim() || 'au choix, selon le niveau')
  .replaceAll('{{ILLUSTRATIONS}}', '')
  .replaceAll('{{SOURCE}}', () => text.trim()); // en dernier, et sans interprétation des « $ » du texte

/** Prompt pour du HTML copié d'une page : le LLM garde le texte et les illustrations, et retire le superflu */
export const buildPromptHtml = ({ level, html, words = '', grammar = '' }: Omit<ExistingPromptOptions, 'text'> & { html: string }) => existingTemplate
  .replaceAll('{{NIVEAU}}', level)
  .replaceAll('{{MOTS}}', words.trim() || 'au choix')
  .replaceAll('{{GRAMMAIRE}}', grammar.trim() || 'au choix, selon le niveau')
  .replaceAll('{{ILLUSTRATIONS}}', ILLUSTRATIONS_RULE)
  .replaceAll('{{SOURCE}}', () => `Le texte ci-dessous est du HTML copié depuis une page web. Extrais-en l'article : son texte japonais et ses illustrations. Retire tout le reste (le « fluff ») : menus, navigation, fil d'Ariane, publicités, pieds de page, liens « à lire aussi » ou « articles liés », boutons de partage, commentaires, cookies, scripts et styles, balises sans contenu. Si le HTML ne contient aucun texte japonais, réponds seulement par une phrase en français qui le dit, sans JSON.

${html.trim()}`);

/** Exemple de texte complet au format JSON, valide (sert d'aide à la rédaction, vérifié par l'app) */
export const EXAMPLE_TEXT = `{
  "id": "mon-premier-texte",
  "title": { "ja": "朝の散歩", "fr": "La promenade du matin" },
  "level": "N5",
  "description": "Une courte promenade dans un parc, le matin.",
  "vocab": {
    "sanpo": { "word": "散歩", "reading": "さんぽ", "fr": "promenade", "jlpt": "N5" }
  },
  "grammar": {
    "te-iru": {
      "pattern": "〜ている", "level": "N5",
      "fr": "Action en cours ou état qui dure : « est en train de » ou « est ».",
      "examples": [
        { "ja": "雨[あめ]が降[ふ]っています。", "fr": "Il pleut." },
        { "ja": "本[ほん]を読[よ]んでいます。", "fr": "Il lit un livre." }
      ]
    }
  },
  "sections": [
    {
      "heading": { "ja": "朝[あさ]", "fr": "Le matin" },
      "paragraphs": [
        { "ja": "朝[あさ]、公園[こうえん]で{散歩[さんぽ]#sanpo}をします。", "fr": "Le matin, je fais une promenade dans le parc." },
        { "ja": "木[き]の下[した]で犬[いぬ]が{歩[ある]いている@te-iru}。", "fr": "Sous un arbre, un chien marche." }
      ]
    }
  ],
  "questions": [
    {
      "q": "朝[あさ]、何[なに]をしますか。",
      "choices": [ "散歩[さんぽ]", "食事[しょくじ]", "勉強[べんきょう]" ],
      "answer": 0,
      "fr": "Que fait-on le matin ? La promenade : « 散歩をします »."
    },
    {
      "q": "木[き]の下[した]に何[なに]がいますか。",
      "choices": [ "猫[ねこ]", "犬[いぬ]", "鳥[とり]" ],
      "answer": 1,
      "fr": "Quel animal est sous l'arbre ? Un chien : « 犬が歩いている »."
    }
  ]
}
`;

// ===== Lecture de la réponse =====
export interface Analysis { text?: Text; report: Report }

/** Extrait l'objet JSON d'une réponse de LLM (bloc ```json, texte autour, virgules finales…) */
export function extractJson(raw: string): { value?: unknown; error?: string } {
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*\n([\s\S]*?)\n?```/);
  if (fence) s = fence[1];
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return { error: 'aucun objet JSON { … } trouvé dans la réponse' };
  s = s.slice(a, b + 1);
  try { return { value: JSON.parse(s) }; }
  catch (e) {
    // Réparation prudente : virgules finales
    const fixed = s.replace(/,\s*([}\]])/g, '$1');
    try { return { value: JSON.parse(fixed) }; }
    catch { return { error: `JSON invalide : ${(e as Error).message}` }; }
  }
}

/** Petites corrections sans ambiguïté, signalées en avertissement */
function normalize(src: SourceText, warn: (m: string) => void) {
  const fixReading = (r: string) => r.replace(/[\s　・]/g, '');
  for (const [id, v] of Object.entries(src.vocab)) {
    const r = fixReading(v.reading);
    if (r !== v.reading) { warn(`#${id} : espaces retirés de la lecture`); v.reading = r; }
    if (v.jlpt === undefined) v.jlpt = null;
  }
  const fixMarkup = (s: string) => s.replace(/\[([^\]]*)\]/g, (m, r: string) => {
    const f = fixReading(r);
    return f === r ? m : `[${f}]`;
  });
  for (const sec of src.sections) {
    sec.heading.ja = fixMarkup(sec.heading.ja);
    for (const p of sec.paragraphs) p.ja = fixMarkup(p.ja);
  }
  for (const q of src.questions ?? []) {
    q.q = fixMarkup(q.q);
    q.choices = q.choices.map(fixMarkup);
  }
  const lower = src.id.toLowerCase().replace(/[\s_]+/g, '-');
  if (lower !== src.id && ID_RE.test(lower)) { warn(`id « ${src.id} » renommé en « ${lower} »`); src.id = lower; }
}

/** Analyse complète d'une réponse collée. `builtinIds` : ids des textes intégrés. */
export function analyze(raw: string, builtinIds: string[] = []): Analysis {
  const report: Report = { errors: [], warnings: [] };
  const { value, error } = extractJson(raw);
  if (error) { report.errors.push(error); return { report }; }
  const shape = checkSourceShape(value);
  if (shape.length) { report.errors.push(...shape); return { report }; }
  const src = structuredClone(value) as SourceText;
  normalize(src, m => report.warnings.push(m));
  if (builtinIds.includes(src.id)) {
    let n = 2;
    while (builtinIds.includes(`${src.id}-${n}`)) n++;
    report.warnings.push(`id « ${src.id} » déjà pris par un texte intégré : renommé en « ${src.id}-${n} »`);
    src.id = `${src.id}-${n}`;
  }
  const text = compileText(src, report);
  validateText(text, report);
  return { text, report };
}

/** Message à recoller au LLM pour qu'il corrige sa réponse */
export const correctionPrompt = (r: Report) =>
`Ta réponse ne peut pas être importée dans le lecteur. Voici les erreurs détectées :

${r.errors.map(e => `- ${e}`).join('\n')}

Rappels : chaque kanji des chaînes "ja" des sections doit être suivi de sa lecture en kana entre crochets (ex. 食[た]べる, 日本語[にほんご]) ; chaque #id et @id utilisé doit exister dans "vocab" / "grammar" ; les lectures sont en kana sans espace ; le JSON doit être valide.

Corrige ces points et renvoie le JSON COMPLET corrigé, dans un seul bloc \`\`\`json, sans autre texte.`;

// ===== Stockage (navigateur) =====
const KEY = 'imported';
export const getImported = () => get<Text[]>(KEY, []);
export const useImported = () => useStored<Text[]>(KEY, []);

/** Ajoute ou remplace (même id) un texte importé. Renvoie false si le stockage est plein. */
export function saveImported(text: Text): boolean {
  const list = getImported().filter(t => t.id !== text.id);
  list.push({ ...text, importedAt: Date.now() });
  return set(KEY, list);
}
export const removeImported = (id: string) => set(KEY, getImported().filter(t => t.id !== id));

export const importedEntries = (): LibraryEntry[] =>
  getImported().map(t => ({ ...libraryEntry(t), imported: true })).reverse();

// ===== Sauvegarde =====
export const backupJson = () => JSON.stringify({ shiori: 1, texts: getImported() }, null, 1);

/** Restaure une sauvegarde : ajoute ou remplace chaque texte. Renvoie le nombre de textes restaurés. */
export function restoreBackup(raw: string, builtinIds: string[] = []): number {
  const data = JSON.parse(raw);
  const texts: Text[] = Array.isArray(data?.texts) ? data.texts : [];
  let n = 0;
  for (const t of texts) {
    if (!t?.id || builtinIds.includes(t.id) || validateText(t).errors.length) continue;
    if (saveImported(t)) n++;
  }
  return n;
}
