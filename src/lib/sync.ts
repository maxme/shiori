/**
 * Compte et synchro (PocketBase, auto-hébergé). Facultatif : sans compte, tout reste dans le navigateur.
 *
 * Modèle : une seule ligne par utilisateur dans la collection `shiori_sync`, dont le champ `data`
 * contient, pour chaque clé synchronisée, { v: valeur JSON brute, t: date de modification }.
 * Fusion : clé par clé, la version la plus récente gagne.
 */
import { useEffect, useState } from 'preact/hooks';
import { clearKey, getRaw, getTime, onLocalChange, setFromRemote } from './store';
import { mergeRemoteActivity } from './activity';

const BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PB_URL ?? '').replace(/\/$/, '');
const COLLECTION = 'shiori_sync';
const ACCOUNT_KEY = 'jpr:account';

/** Clés des données de l'utilisateur synchronisées (les autres restent locales, ex. token WaniKani) */
export const SYNC_KEYS = ['settings', 'read', 'positions', 'quiz', 'validated', 'imported', 'activity'] as const;

interface Session { token: string; id: string; email: string }
interface Entry { v: string; t: number }
type Remote = Record<string, Entry>;

export interface SyncState {
  configured: boolean;
  session: Session | null;
  status: 'idle' | 'syncing' | 'error';
  error: string;
  lastSync: number;
}

let state: SyncState = { configured: !!BASE, session: loadSession(), status: 'idle', error: '', lastSync: 0 };
const subs = new Set<() => void>();
function update(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  subs.forEach(fn => fn());
}

export function useSync(): SyncState {
  const [s, setS] = useState(state);
  useEffect(() => {
    const fn = () => setS(state);
    subs.add(fn);
    return () => { subs.delete(fn); };
  }, []);
  return s;
}

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    return raw ? JSON.parse(raw) as Session : null;
  } catch { return null; }
}
function saveSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(s));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch { /* stockage indisponible : la session ne survit pas au rechargement */ }
}

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function api<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  if (!BASE) throw new Error('Synchro non configurée');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.auth !== false && state.session) headers.Authorization = state.session.token;
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new HttpError(0, 'Serveur injoignable');
  }
  if (!res.ok) {
    // PocketBase renvoie un message lisible et, pour les formulaires, le détail par champ
    let msg = `Erreur ${res.status}`;
    try {
      const body = await res.json() as { message?: string; data?: Record<string, { message?: string }> };
      const fields = Object.values(body.data ?? {}).map(f => f.message).filter(Boolean);
      if (fields.length) msg = fields.join(' ');
      else if (body.message) msg = body.message;
    } catch { /* pas de JSON : on garde le message générique */ }
    throw new HttpError(res.status, msg);
  }
  return res.status === 204 ? (undefined as T) : res.json() as Promise<T>;
}

/** Connexion par email et mot de passe. Lance une synchro dès que c'est fait. */
export async function login(email: string, password: string): Promise<void> {
  if (!BASE) throw new Error('Synchro non configurée');
  try {
    const r = await api<{ token: string; record: { id: string; email: string } }>(
      '/api/collections/users/auth-with-password',
      { method: 'POST', body: { identity: email.trim(), password }, auth: false },
    );
    const session = { token: r.token, id: r.record.id, email: r.record.email };
    saveSession(session);
    update({ session, status: 'idle', error: '' });
  } catch (e) {
    const err = e as HttpError;
    throw new Error(err.status === 400 ? 'Email ou mot de passe incorrect.' : err.message);
  }
  await syncNow();
}

/** Création de compte par email et mot de passe (min. 8 caractères), puis connexion et synchro. */
export async function register(email: string, password: string): Promise<void> {
  if (!BASE) throw new Error('Synchro non configurée');
  try {
    await api('/api/collections/users/records', {
      method: 'POST',
      body: { email: email.trim(), password, passwordConfirm: password },
      auth: false,
    });
  } catch (e) {
    const err = e as HttpError;
    throw new Error(err.status === 400 ? `Impossible de créer le compte : ${err.message}` : err.message);
  }
  await login(email, password);
}

/**
 * Déconnexion. Les données sont d'abord envoyées au compte, puis effacées de l'appareil :
 * un autre compte ne doit jamais hériter des textes importés ou de la progression de celui-ci.
 * Si la synchro échoue, l'utilisateur doit confirmer (les données non envoyées seraient perdues).
 * Renvoie false si la déconnexion a été annulée.
 */
export async function logout(): Promise<boolean> {
  if (state.session) {
    await syncNow();
    if (state.status === 'error' && !window.confirm(
      "Les données n'ont pas pu être envoyées à ton compte. Les déconnecter maintenant les effacera de cet appareil. Continuer ?",
    )) return false;
    for (const key of SYNC_KEYS) clearKey(key);
  }
  saveSession(null);
  update({ session: null, status: 'idle', error: '', lastSync: 0 });
  return true;
}

/** Jeton de réinitialisation reçu par email (lien ?reset=…). Lu une fois au chargement, puis retiré de l'adresse. */
export const resetToken: string | null = (() => {
  try {
    const t = new URLSearchParams(location.search).get('reset');
    if (t) history.replaceState(null, '', location.pathname + location.hash);
    return t;
  } catch { return null; }
})();

/** Demande un email de réinitialisation. Le serveur répond pareil que l'email existe ou non. */
export async function requestPasswordReset(email: string): Promise<void> {
  if (!BASE) throw new Error('Synchro non configurée');
  await api('/api/collections/users/request-password-reset', { method: 'POST', body: { email: email.trim() }, auth: false });
}

/** Définit le nouveau mot de passe avec le jeton reçu par email. */
export async function confirmPasswordReset(token: string, password: string): Promise<void> {
  if (!BASE) throw new Error('Synchro non configurée');
  try {
    await api('/api/collections/users/confirm-password-reset', {
      method: 'POST', body: { token, password, passwordConfirm: password }, auth: false,
    });
  } catch (e) {
    const err = e as HttpError;
    throw new Error(err.status === 400 ? 'Lien expiré ou invalide : demande un nouveau lien.' : err.message);
  }
}

// ===== Synchro =====

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;

/** Synchronise maintenant (lit le serveur, fusionne, renvoie ce qui a changé). */
export function syncNow(): Promise<void> {
  if (!state.session) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    do { again = false; await runOnce(); } while (again);
  })().finally(() => { running = null; });
  return running;
}

async function runOnce(): Promise<void> {
  const session = state.session;
  if (!session) return;
  update({ status: 'syncing', error: '' });
  try {
    const list = await api<{ items: { id: string; data: Remote }[] }>(
      `/api/collections/${COLLECTION}/records?perPage=1`,
    );
    const rec = list.items[0];
    const remote: Remote = rec?.data ?? {};

    // 1. Les valeurs distantes plus récentes remplacent les locales
    for (const key of SYNC_KEYS) {
      const r = remote[key];
      if (!r) continue;
      // Journal d'activité : fusionné (les deux appareils gardent leurs données), jamais écrasé
      if (key === 'activity' && getRaw(key) !== null) { mergeRemoteActivity(r.v); continue; }
      if (r.t > getTime(key)) setFromRemote(key, r.v, r.t);
    }

    // 2. Le résultat (local après fusion) est renvoyé s'il diffère du serveur
    const merged: Remote = { ...remote };
    let changed = !rec;
    for (const key of SYNC_KEYS) {
      const raw = getRaw(key);
      if (raw === null) continue;
      const entry = { v: raw, t: getTime(key) };
      merged[key] = entry;
      const r = remote[key];
      if (!r || r.v !== entry.v || r.t !== entry.t) changed = true;
    }
    if (changed) {
      if (rec) await api(`/api/collections/${COLLECTION}/records/${rec.id}`, { method: 'PATCH', body: { data: merged } });
      else await api(`/api/collections/${COLLECTION}/records`, { method: 'POST', body: { user: session.id, data: merged } });
    }
    update({ status: 'idle', lastSync: Date.now() });
  } catch (e) {
    const err = e as HttpError;
    if (err.status === 401 || err.status === 403) {
      saveSession(null);
      update({ session: null, status: 'error', error: 'Session expirée : reconnecte-toi.' });
    } else {
      update({ status: 'error', error: err.message || 'Échec de la synchro' });
    }
  }
}

/** À appeler une fois au démarrage : synchro à l'ouverture, au retour en ligne, et après chaque modification */
export function initSync(): void {
  if (!BASE) return;
  onLocalChange(key => {
    if (!state.session || !(SYNC_KEYS as readonly string[]).includes(key)) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void syncNow(); }, 1500);
  });
  window.addEventListener('online', () => { void syncNow(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  void syncNow();
}
