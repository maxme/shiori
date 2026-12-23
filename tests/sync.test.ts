import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { device, FakeServer } from './helpers';

const text = (id: string, importedAt: number) => ({ id, importedAt });
const ids = (l: { id: string }[]) => l.map(t => t.id).sort();
type T = { id: string }[];

let server: FakeServer;
beforeEach(() => {
  vi.stubEnv('VITE_PB_URL', 'https://pb.test');
  server = new FakeServer();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('deux appareils', () => {
  it('garde les textes importés de chacun, même avant la connexion', async () => {
    const a = await device(server), b = await device(server);
    a.set('imported', [text('un', 1)]);
    await a.login();
    b.set('imported', [text('deux', 2)]);
    await b.login();
    await a.sync();
    expect(ids(a.get<T>('imported', []))).toEqual(['deux', 'un']);
    expect(ids(b.get<T>('imported', []))).toEqual(['deux', 'un']);
  });

  it('garde les paragraphes validés hors ligne des deux côtés, dans un même texte', async () => {
    const a = await device(server), b = await device(server);
    await a.login(); await b.login();
    a.set('validated', { kyoto: [0], nara: [2] });
    b.set('validated', { kyoto: [1] });
    await a.sync(); await b.sync(); await a.sync();
    expect(a.get('validated', {})).toEqual({ kyoto: [0, 1], nara: [2] });
    expect(b.get('validated', {})).toEqual({ kyoto: [0, 1], nara: [2] });
  });

  it('propage une suppression sans la faire revenir', async () => {
    const a = await device(server), b = await device(server);
    a.set('imported', [text('un', 1), text('deux', 2)]);
    await a.login(); await b.login();
    b.set('imported', [text('deux', 2)]);
    await b.sync(); await a.sync(); await b.sync();
    expect(ids(a.get<T>('imported', []))).toEqual(['deux']);
    expect(ids(b.get<T>('imported', []))).toEqual(['deux']);
  });

  it("ne renvoie rien quand tout est à jour", async () => {
    const a = await device(server), b = await device(server);
    a.set('read', ['z', 'a']); a.run(m => m.recordChecks('z', [1, 0]));
    b.set('read', ['m']); b.run(m => m.recordChecks('a', [3]));
    await a.login(); await b.login(); await a.sync(); await b.sync(); await a.sync();
    const n = server.writes;
    await a.sync(); await b.sync(); await a.sync();
    expect(server.writes).toBe(n);
    expect(a.storage.getItem('jpr:activity')).toBe(b.storage.getItem('jpr:activity'));
  });

  it('un nouvel appareil réglé sur les valeurs par défaut ne change pas les réglages du compte', async () => {
    const a = await device(server), b = await device(server);
    const defaults = { furigana: 'all', translations: 'hidden', ttsRate: 0.85, fontSize: 1.35, theme: 'auto', palette: 'classic', jaFont: 'mincho' };
    a.set('settings', { ...defaults, fontSize: 1.8 });
    await a.login();
    b.set('settings', { ...defaults, theme: 'dark' });
    await b.login(); await a.sync();
    expect(a.get('settings', defaults)).toEqual({ ...defaults, fontSize: 1.8, theme: 'dark' });
    expect(b.get('settings', defaults)).toEqual({ ...defaults, fontSize: 1.8, theme: 'dark' });
  });

  it("fusionne les données écrites par l'ancienne version de l'app", async () => {
    server.row = {
      imported: { v: JSON.stringify([text('ancien', 1)]), t: 1000 },
      validated: { v: '{"ancien":[0]}', t: 1000 },
    };
    const a = await device(server);
    a.storage.setItem('jpr:imported', JSON.stringify([text('local', 2)]));
    a.storage.setItem('jpr:times', '{"imported":2000}');
    await a.login();
    expect(ids(a.get<T>('imported', []))).toEqual(['ancien', 'local']);
    expect(a.get('validated', {})).toEqual({ ancien: [0] });
  });
});

describe('session', () => {
  it("renouvelle le jeton une fois par jour", async () => {
    const a = await device(server);
    await a.login();
    const first = a.session().token;
    await a.sync();
    expect(a.session().token).toBe(first);
    a.ageSession();
    const again = await a.reload();
    await again.sync();
    expect(a.session().token).not.toBe(first);
    expect(a.session().expired).toBeUndefined();
  });

  it('jeton expiré : demande le mot de passe, garde les données, puis les envoie', async () => {
    const a = await device(server);
    await a.login();
    server.expireAll();
    a.ageSession();
    a.set('imported', [text('un', 1)]);
    const again = await a.reload();
    await again.sync();
    expect(a.session().expired).toBe(true);
    expect(ids(a.get<T>('imported', []))).toEqual(['un']);
    await expect(again.login('faux')).rejects.toThrow('incorrect');
    await again.login('secret');
    expect(a.session().expired).toBeUndefined();
    expect(JSON.parse(server.row!.imported.v)).toEqual([text('un', 1)]);
  });

  it("une coupure réseau n'est pas une session expirée", async () => {
    const a = await device(server);
    await a.login();
    a.ageSession();
    server.down = true;
    const again = await a.reload();
    await again.sync();
    expect(a.session().expired).toBeUndefined();
  });

  it("n'envoie pas les données de l'appareil à un autre compte", async () => {
    const a = await device(server);
    await a.login();
    await expect(a.login('autre@example.com')).rejects.toThrow("Déconnecte d'abord");
    expect(a.session().email).toBe('moi@example.com');
  });

  it("déconnexion : efface l'appareil après envoi, et demande confirmation si l'envoi échoue", async () => {
    const a = await device(server);
    await a.login();
    a.set('read', ['un']);
    server.down = true;
    a.confirm.mockReturnValueOnce(false);
    expect(await a.logout()).toBe(false);
    expect(a.get('read', [])).toEqual(['un']);
    server.down = false;
    expect(await a.logout()).toBe(true);
    expect(a.get('read', [])).toEqual([]);
    expect(JSON.parse(server.row!.read.v)).toEqual(['un']);
    // les dates locales sont effacées aussi : sinon la reconnexion prendrait l'absence pour une suppression
    await a.login();
    expect(a.get('read', [])).toEqual(['un']);
  });
});
