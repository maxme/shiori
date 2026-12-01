import { useState } from 'preact/hooks';
import { useSync, login, register, logout, syncNow } from '../lib/sync';

/** Section « Compte et synchro » des réglages. Facultative : l'app marche sans compte. */
export function Account() {
  const sync = useSync();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const signup = mode === 'signup';
  const mismatch = signup && confirm !== password;

  const connect = async (e: Event) => {
    e.preventDefault();
    if (mismatch) { setError('Les deux mots de passe ne sont pas identiques.'); return; }
    setBusy(true); setError('');
    try {
      if (signup) await register(email, password);
      else await login(email, password);
      setPassword(''); setConfirm('');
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
            <button class="btn" onClick={() => void logout()}>Se déconnecter</button>
          </div>
          <p class="muted small">Tes textes importés, tes mots, ta progression et tes réglages sont liés à ton compte et synchronisés entre tes appareils. Se déconnecter les retire de cet appareil : ils restent dans ton compte.</p>
        </>
      ) : (
        <form onSubmit={connect}>
          <p class="muted small">
            {signup
              ? 'Crée un compte pour retrouver tes données sur plusieurs appareils. Le mot de passe fait au moins 8 caractères.'
              : 'Connecte-toi pour retrouver tes données sur plusieurs appareils. Sans compte, tout reste sur cet appareil.'}
          </p>
          <label class="field">
            <span>Email</span>
            <input type="email" autocomplete="email" required value={email}
              onInput={e => setEmail((e.target as HTMLInputElement).value)} />
          </label>
          <label class="field">
            <span>Mot de passe</span>
            <input type="password" autocomplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 8 : undefined} value={password}
              onInput={e => setPassword((e.target as HTMLInputElement).value)} />
          </label>
          {signup && (
            <label class="field">
              <span>Confirmer le mot de passe</span>
              <input type="password" autocomplete="new-password" required minLength={8} value={confirm}
                onInput={e => setConfirm((e.target as HTMLInputElement).value)} />
            </label>
          )}
          <div class="actions">
            <button class="btn primary" type="submit" disabled={busy || !email || !password || (signup && !confirm)}>
              {busy ? (signup ? 'Création…' : 'Connexion…') : (signup ? 'Créer mon compte' : 'Se connecter')}
            </button>
            <button class="btn" type="button" onClick={() => { setMode(signup ? 'login' : 'signup'); setError(''); }}>
              {signup ? 'J’ai déjà un compte' : 'Créer un compte'}
            </button>
          </div>
          {error && <p class="small">✗ {error}</p>}
        </form>
      )}
    </section>
  );
}
