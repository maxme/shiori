/**
 * Fusion des données synchronisées, élément par élément (un texte importé, un paragraphe validé, un réglage…).
 *
 * Chaque élément a sa propre date de modification. Une date sans élément signifie « supprimé ce jour-là ».
 * Un élément sans date vient d'une ancienne version de l'app : il est gardé tant que rien de daté ne le contredit.
 * Deux appareils qui changent des éléments différents gardent donc tous les deux leurs changements.
 */
export type ItemTimes = Record<string, number>;
/** v : valeur JSON brute, t : dernière modification de la clé, i : date de chaque élément */
export interface Entry { v: string; t: number; i?: ItemTimes }

export const ITEM_KEYS = ['settings', 'read', 'positions', 'quiz', 'validated', 'imported'] as const;
export type ItemKey = typeof ITEM_KEYS[number];
export const isItemKey = (k: string): k is ItemKey => (ITEM_KEYS as readonly string[]).includes(k);

type Items = Map<string, unknown>;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Découpe la valeur d'une clé en éléments. Une valeur mal formée donne une liste vide. */
export function toItems(key: ItemKey, value: unknown): Items {
  const items: Items = new Map();
  if (key === 'read') {
    if (Array.isArray(value)) for (const id of value) if (typeof id === 'string') items.set(id, true);
  } else if (key === 'imported') {
    if (Array.isArray(value)) for (const t of value) if (isObj(t) && typeof t.id === 'string') items.set(t.id, t);
  } else if (key === 'validated') {
    if (isObj(value)) for (const [id, ps] of Object.entries(value))
      if (Array.isArray(ps)) for (const p of ps) if (Number.isInteger(p)) items.set(`${id}/${p}`, true);
  } else if (isObj(value)) {
    for (const [k, v] of Object.entries(value)) items.set(k, v);
  }
  return items;
}

/** Inverse de toItems, dans un ordre fixe : deux appareils à jour ont exactement la même valeur */
export function fromItems(key: ItemKey, items: Items): unknown {
  const ids = [...items.keys()].sort();
  if (key === 'read') return ids;
  if (key === 'imported') {
    const at = (t: unknown) => (t as { importedAt?: number }).importedAt ?? 0;
    return ids.map(id => items.get(id)).sort((a, b) => at(a) - at(b));
  }
  if (key === 'validated') {
    const out: Record<string, number[]> = {};
    for (const id of ids) {
      const cut = id.lastIndexOf('/');
      (out[id.slice(0, cut)] ??= []).push(Number(id.slice(cut + 1)));
    }
    for (const ps of Object.values(out)) ps.sort((a, b) => a - b);
    return out;
  }
  return Object.fromEntries(ids.map(id => [id, items.get(id)]));
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const parse = (raw: string): unknown => { try { return JSON.parse(raw); } catch { return undefined; } };

/** Dates des éléments après une modification locale : seuls les éléments ajoutés, changés ou retirés sont datés */
export function stampItems(key: ItemKey, before: unknown, after: unknown, times: ItemTimes, now: number): ItemTimes {
  const a = toItems(key, before), b = toItems(key, after);
  const out = { ...times };
  for (const id of new Set([...a.keys(), ...b.keys()]))
    // toujours après la date connue, même si l'horloge d'un autre appareil avance
    if (a.has(id) !== b.has(id) || !same(a.get(id), b.get(id))) out[id] = Math.max(now, (times[id] ?? 0) + 1);
  return out;
}

/** Valeurs par défaut jamais choisies : elles ne doivent pas l'emporter sur un choix fait ailleurs */
function dropUntouchedDefaults(items: Items, times: ItemTimes, defaults: Record<string, unknown>) {
  for (const [id, v] of items) if (!times[id] && id in defaults && same(v, defaults[id])) items.delete(id);
}

export function mergeItems(key: ItemKey, local: Entry, remote: Entry, defaults: Record<string, unknown> = {}): Entry {
  const lv = toItems(key, parse(local.v)), rv = toItems(key, parse(remote.v));
  const li = local.i ?? {}, ri = remote.i ?? {};
  dropUntouchedDefaults(lv, li, defaults);
  dropUntouchedDefaults(rv, ri, defaults);

  const items: Items = new Map();
  const times: ItemTimes = {};
  for (const id of [...new Set([...lv.keys(), ...rv.keys(), ...Object.keys(li), ...Object.keys(ri)])].sort()) {
    const inL = lv.has(id), inR = rv.has(id);
    const tl = li[id] ?? (inL ? 1 : 0), tr = ri[id] ?? (inR ? 1 : 0);
    let useLocal: boolean;
    if (tl !== tr) useLocal = tl > tr;
    else if (inL !== inR) useLocal = inL; // même date : on garde l'élément plutôt que de le perdre
    else if (tl <= 1 && local.t !== remote.t) useLocal = local.t > remote.t;
    else useLocal = (JSON.stringify(lv.get(id)) ?? '') >= (JSON.stringify(rv.get(id)) ?? ''); // choix identique partout
    if (useLocal ? inL : inR) items.set(id, (useLocal ? lv : rv).get(id));
    const t = Math.max(li[id] ?? 0, ri[id] ?? 0);
    if (t) times[id] = t;
  }
  return { v: JSON.stringify(fromItems(key, items)), t: Math.max(local.t, remote.t), i: times };
}

/** Même contenu (valeur et dates d'éléments), quel que soit l'ordre des dates */
export function sameEntry(a: Entry | undefined, b: Entry | undefined): boolean {
  if (!a || !b) return a === b;
  const sorted = (i: ItemTimes = {}) => JSON.stringify(Object.entries(i).sort(([x], [y]) => (x < y ? -1 : 1)));
  return a.v === b.v && sorted(a.i) === sorted(b.i);
}
