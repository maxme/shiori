import { vi } from 'vitest';
import type { Entry } from '../src/lib/merge';

/** localStorage en mémoire */
export class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, String(v)); }
  removeItem(k: string) { this.data.delete(k); }
}

/** Imite PocketBase : une ligne par utilisateur, et une liste vide (pas une erreur) si le jeton a expiré */
export class FakeServer {
  row: Record<string, Entry> | null = null;
  tokens = new Set<string>();
  writes = 0;
  down = false;
  private n = 0;
  newToken() { const t = `jeton-${++this.n}`; this.tokens.add(t); return t; }
  expireAll() { this.tokens.clear(); }

  fetch = async (url: string, init: { method?: string; body?: string; headers: Record<string, string> }): Promise<Response> => {
    if (this.down) throw new TypeError('réseau coupé');
    const body = init.body ? JSON.parse(init.body) : {};
    const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });
    const auth = this.tokens.has(init.headers.Authorization);
    if (url.endsWith('/auth-with-password'))
      return body.password === 'secret' ? json(200, { token: this.newToken(), record: { id: body.identity, email: body.identity } }) : json(400, {});
    if (url.endsWith('/auth-refresh')) return auth ? json(200, { token: this.newToken() }) : json(401, {});
    if (init.method === 'POST' || init.method === 'PATCH') {
      if (!auth) return json(400, { message: 'Failed to create record.' });
      this.row = structuredClone(body.data);
      this.writes++;
      return json(200, {});
    }
    return json(200, { items: auth && this.row ? [{ id: 'ligne', data: structuredClone(this.row) }] : [] });
  };
}

/** Un appareil : son stockage et ses propres modules (store, sync…) */
export async function device(server: FakeServer) {
  const storage = new MemoryStorage();
  const confirm = vi.fn(() => true);
  const use = () => {
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('fetch', server.fetch);
    vi.stubGlobal('window', { confirm, addEventListener() {} });
  };
  use();
  vi.resetModules();
  const store = await import('../src/lib/store');
  const sync = await import('../src/lib/sync');
  const activity = await import('../src/lib/activity');
  const session = () => JSON.parse(storage.getItem('jpr:account') ?? 'null');
  return {
    storage, confirm, session,
    set: (k: string, v: unknown) => { use(); return store.set(k, v); },
    get: <T,>(k: string, fallback: T) => { use(); return store.get(k, fallback); },
    login: (email = 'moi@example.com', pw = 'secret') => { use(); return sync.login(email, pw); },
    logout: () => { use(); return sync.logout(); },
    sync: () => { use(); return sync.syncNow(); },
    run: <T,>(fn: (a: typeof activity) => T) => { use(); return fn(activity); },
    /** Fait croire que le jeton date d'il y a deux jours */
    ageSession: () => storage.setItem('jpr:account', JSON.stringify({ ...session(), renewedAt: Date.now() - 2 * 86_400_000 })),
    reload: async () => {
      use(); vi.resetModules();
      const s = await import('../src/lib/sync');
      return { sync: () => { use(); return s.syncNow(); }, login: (pw: string) => { use(); return s.login('moi@example.com', pw); } };
    },
  };
}
