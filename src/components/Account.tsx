import { useState } from 'preact/hooks';
import { useSync, login, logout, syncNow } from '../lib/sync';

/** Section « Compte et synchro » des réglages. Facultative : l'app marche sans compte. */
export function Account() {
  const sync = useSync();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const connect = async (e: Event) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await login(email, password);
      setPassword('');
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  };

  const time = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <section class="panel">
      <h2>Compte et synchro <span class="muted small">(option)</span></h2>
      {!sync.configured ? (
        <p class="muted small">La synchro n'est pas configurée sur cette version de l'app.</p>
      ) : sync.session ? (
        <>
          <p class="small">Connecté comme <b>{sync.session.email}</b>.</p>
          <p class="muted small">
            {sync.status === 'syncing' ? 'Synchronisation…'
              : sync.status === 'error' ? `✗ ${sync.error}`
              : sync.lastSync ? `✓ Synchronisé à ${time(sync.lastSync)}`
              : 'Pas encore synchronisé.'}
          </p>
          <div class="actions">
            <button class="btn primary" disabled={sync.status === 'syncing'} onClick={() => void syncNow()}>Synchroniser maintenant</button>
            <button class="btn" onClick={logout}>Se déconnecter</button>
          </div>
          <p class="muted small">Tes textes importés, tes mots, ta progression et tes réglages sont synchronisés entre tes appareils. Se déconnecter laisse les données sur cet appareil.</p>
        </>
      ) : (
        <form onSubmit={connect}>
          <p class="muted small">Connecte-toi pour retrouver tes données sur plusieurs appareils. Sans compte, tout reste sur cet appareil.</p>
          <label class="field">
            <span>Email</span>
            <input type="email" autocomplete="email" required value={email}
              onInput={e => setEmail((e.target as HTMLInputElement).value)} />
          </label>
          <label class="field">
            <span>Mot de passe</span>
            <input type="password" autocomplete="current-password" required value={password}
              onInput={e => setPassword((e.target as HTMLInputElement).value)} />
          </label>
          <div class="actions">
            <button class="btn primary" type="submit" disabled={busy || !email || !password}>{busy ? 'Connexion…' : 'Se connecter'}</button>
          </div>
          {error && <p class="small">✗ {error}</p>}
        </form>
      )}
    </section>
  );
}
