/**
 * Import de textes générés par un LLM : prompt, lecture de la réponse, validation,
 * demande de correction, stockage dans le navigateur.
 */
import promptTemplate from '../../docs/prompt-llm.md?raw';
import existingTemplate from '../../docs/prompt-llm-texte-existant.md?raw';
import { checkSourceShape, compileText, validateText, estimateLevel, libraryEntry, ID_RE, type Report, type SourceText } from './compile';
import type { LibraryEntry, Text } from './types';
import { DEFAULT_SETTINGS, get, getEntry, set, setEntry, useStored } from './store';
import { mergeActivityRaw } from './activity';
import { isItemKey, mergeItems, type Entry } from './merge';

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

/** Pas de niveau ici : pour un texte existant, le LLM estime lui-même le niveau (le niveau est calculé à l'import) */
export interface ExistingPromptOptions { text: string; words?: string; grammar?: string }

/** Prompt pour un texte japonais déjà écrit (collé par l'utilisateur) : le LLM le découpe et le balise, sans le réécrire */
const ILLUSTRATIONS_RULE = `## Illustrations (à conserver)

La source contient peut-être des images qui illustrent le texte. Si c'est le cas, garde-les :
- ne retiens que les images de l'article (pas les icônes, logos, publicités, boutons ni photos de profil) ;
- ajoute chaque image dans "images" du paragraphe ou du sous-paragraphe qu'elle accompagne (le plus proche, celui qui la précède ou la suit) ;
- "src" : l'adresse https de l'image, exactement telle qu'elle figure dans le texte fourni (dans ![…](adresse)). Ne la modifie pas, ne la télécharge pas, n'en invente aucune ;
- "alt" : courte description de l'image ;
- "fr" : courte légende en français ;
- si la page n'a aucune image d'article, n'ajoute aucun champ "images".

Ajoute aussi "source" au niveau racine si le HTML le permet (nom du site ou de l'article, et l'URL donnée par la balise canonical ou og:url).`;

/** Prompt pour un texte collé : le LLM le découpe et le balise, sans le réécrire */
export const buildPromptExisting = ({ text, words = '', grammar = '' }: ExistingPromptOptions) => existingTemplate
  .replaceAll('{{MOTS}}', words.trim() || 'au choix')
  .replaceAll('{{GRAMMAIRE}}', grammar.trim() || 'au choix, selon le niveau')
  .replaceAll('{{ILLUSTRATIONS}}', '')
  .replaceAll('{{SOURCE}}', () => text.trim()); // en dernier, et sans interprétation des « $ » du texte

/** Prompt pour une page web copiée : `content` est déjà nettoyé (cleanHtml) : texte, titres « ## » et images « ![alt](url) » */
export const buildPromptHtml = ({ content, words = '', grammar = '' }: Omit<ExistingPromptOptions, 'text'> & { content: string }) => existingTemplate
  .replaceAll('{{MOTS}}', words.trim() || 'au choix')
  .replaceAll('{{GRAMMAIRE}}', grammar.trim() || 'au choix, selon le niveau')
  .replaceAll('{{ILLUSTRATIONS}}', ILLUSTRATIONS_RULE)
  .replaceAll('{{SOURCE}}', () => `Le texte ci-dessous est l'article d'une page web, déjà nettoyé : les titres commencent par « ## », les images sont écrites ![description](adresse). Garde le texte japonais et les images (adresse telle quelle). S'il reste un morceau de menu, de publicité ou de lien hors article, retire-le.

${content.trim()}`);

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
        { "ja": "雨が降っています。", "fr": "Il pleut." },
        { "ja": "本を読んでいます。", "fr": "Il lit un livre." }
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
export interface Analysis { text?: Text; report: Report; levelNote?: string }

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
export function analyze(raw: string, builtinIds: string[] = [], { autoLevel = false }: { autoLevel?: boolean } = {}): Analysis {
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
  if (!autoLevel) return { text, report };
  // Niveau calculé à partir des étiquettes JLPT, s'il y en a assez ; sinon celui proposé par le LLM
  const est = estimateLevel(text);
  if (!est) return { text, report, levelNote: `Niveau proposé par le LLM : ${text.level} (trop peu d'étiquettes JLPT pour le calculer).` };
  const proposed = text.level;
  text.level = est.level;
  return {
    text, report,
    levelNote: `Niveau calculé à partir de ${est.tags} étiquettes JLPT (vocabulaire et grammaire)${proposed !== est.level ? ` ; le LLM proposait ${proposed}` : ''}.`,
  };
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
/** Textes importés, plus la progression (validations, positions, quiz, statistiques) et les réglages */
const PROGRESS_KEYS = ['settings', 'read', 'positions', 'quiz', 'validated', 'activity'];

export const backupJson = () => JSON.stringify({
  shiori: 2,
  texts: getImported(),
  progress: Object.fromEntries(PROGRESS_KEYS.flatMap(k => { const e = getEntry(k); return e ? [[k, e]] : []; })),
}, null, 1);

const isEntry = (e: unknown): e is Entry => {
  const o = e as Entry | null;
  if (typeof o?.v !== 'string' || typeof o.t !== 'number') return false;
  try { return JSON.parse(o.v) !== null; } catch { return false; }
};

/**
 * Restaure une sauvegarde : ajoute ou remplace chaque texte, et fusionne la progression avec celle de l'appareil
 * (la plus récente gagne). Renvoie ce qui a été restauré.
 */
export function restoreBackup(raw: string, builtinIds: string[] = []): { texts: number; progress: boolean } {
  const data = JSON.parse(raw);
  const texts: Text[] = Array.isArray(data?.texts) ? data.texts : [];
  let n = 0;
  for (const t of texts) {
    if (!t?.id || builtinIds.includes(t.id) || validateText(t).errors.length) continue;
    if (saveImported(t)) n++;
  }
  let progress = false;
  for (const key of PROGRESS_KEYS) {
    const saved = data?.progress?.[key];
    if (!isEntry(saved)) continue;
    const local = getEntry(key);
    setEntry(key, isItemKey(key)
      ? mergeItems(key, local ?? { v: 'null', t: 0 }, saved, key === 'settings' ? { ...DEFAULT_SETTINGS } : {})
      : { v: mergeActivityRaw(local?.v ?? 'null', saved.v), t: Date.now() });
    progress = true;
  }
  return { texts: n, progress };
}
