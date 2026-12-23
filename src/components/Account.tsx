import { useState } from 'preact/hooks';
import { useSync, login, register, logout, syncNow, requestPasswordReset, confirmPasswordReset, resetToken } from '../lib/sync';

type Mode = 'login' | 'signup' | 'forgot';

/** Section « Compte et synchro ». Facultative : l'app marche sans compte. */
export function Account() {
  const sync = useSync();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [mode, setMode] = useState<Mode>('login');
  const [token, setToken] = useState<string | null>(resetToken); // lien de réinitialisation reçu par email
  const [newPassword, setNewPassword] = useState('');
  const [newConfirm, setNewConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const signup = mode === 'signup';
  const forgot = mode === 'forgot';
  const mismatch = signup && confirm !== password;

  const switchMode = (m: Mode) => { setMode(m); setError(''); setNotice(''); };

  const connect = async (e: Event) => {
    e.preventDefault();
    if (mismatch) { setError('Les deux mots de passe ne sont pas identiques.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      if (signup) await register(email, password);
      else await login(email, password);
      setPassword(''); setConfirm('');
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  };

  const reconnect = async (e: Event) => {
    e.preventDefault();
    if (!sync.session) return;
    setBusy(true); setError('');
    try {
      await login(sync.session.email, password);
      setPassword('');
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  };

  const sendReset = async (e: Event) => {
    e.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      await requestPasswordReset(email);
      setNotice('Si un compte existe pour cet email, un lien de réinitialisation vient d’être envoyé. Pense à vérifier les spams.');
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  };

  const setNewPasswordFromLink = async (e: Event) => {
    e.preventDefault();
    if (!token) return;
    if (newPassword !== newConfirm) { setError('Les deux mots de passe ne sont pas identiques.'); return; }
    setBusy(true); setError('');
    try {
      await confirmPasswordReset(token, newPassword);
      setToken(null); setNewPassword(''); setNewConfirm('');
      setNotice('Mot de passe modifié. Tu peux maintenant te connecter.');
      setMode('login');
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
      ) : token ? (
        <form onSubmit={setNewPasswordFromLink}>
          <p class="muted small">Choisis un nouveau mot de passe (au moins 8 caractères).</p>
          <label class="field">
            <span>Nouveau mot de passe</span>
            <input type="password" autocomplete="new-password" required minLength={8} value={newPassword}
              onInput={e => setNewPassword((e.target as HTMLInputElement).value)} />
          </label>
          <label class="field">
            <span>Confirmer le mot de passe</span>
            <input type="password" autocomplete="new-password" required minLength={8} value={newConfirm}
              onInput={e => setNewConfirm((e.target as HTMLInputElement).value)} />
          </label>
          <div class="actions">
            <button class="btn primary" type="submit" disabled={busy || !newPassword || !newConfirm}>
              {busy ? 'Enregistrement…' : 'Enregistrer le mot de passe'}
            </button>
            <button class="btn" type="button" onClick={() => { setToken(null); setError(''); }}>Annuler</button>
          </div>
          {error && <p class="small">✗ {error}</p>}
        </form>
      ) : sync.session?.expired ? (
        <form onSubmit={reconnect}>
          <p class="small"><b>Ta session a expiré.</b> Tes données sont toujours sur cet appareil. Redonne ton mot de passe pour reprendre la synchro.</p>
          <label class="field">
            <span>Email</span>
            <input type="email" autocomplete="username" readOnly value={sync.session.email} />
          </label>
          <label class="field">
            <span>Mot de passe</span>
            <input type="password" autocomplete="current-password" required value={password}
              onInput={e => setPassword((e.target as HTMLInputElement).value)} />
          </label>
          <div class="actions">
            <button class="btn primary" type="submit" disabled={busy || !password}>{busy ? 'Connexion…' : 'Se reconnecter'}</button>
            <button class="btn" type="button" onClick={() => void logout()}>Se déconnecter</button>
          </div>
          {error && <p class="small">✗ {error}</p>}
        </form>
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
          <p class="muted small">Tes textes importés, ta progression et tes réglages sont liés à ton compte et synchronisés entre tes appareils. Se déconnecter les retire de cet appareil : ils restent dans ton compte.</p>
        </>
      ) : forgot ? (
        <form onSubmit={sendReset}>
          <p class="muted small">Indique l'email de ton compte : on t'envoie un lien pour choisir un nouveau mot de passe.</p>
          <label class="field">
            <span>Email</span>
            <input type="email" autocomplete="email" required value={email}
              onInput={e => setEmail((e.target as HTMLInputElement).value)} />
          </label>
          <div class="actions">
            <button class="btn primary" type="submit" disabled={busy || !email}>{busy ? 'Envoi…' : 'Envoyer le lien'}</button>
            <button class="btn" type="button" onClick={() => switchMode('login')}>Retour à la connexion</button>
          </div>
          {notice && <p class="small">✓ {notice}</p>}
          {error && <p class="small">✗ {error}</p>}
        </form>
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
            <button class="btn" type="button" onClick={() => switchMode(signup ? 'login' : 'signup')}>
              {signup ? 'J’ai déjà un compte' : 'Créer un compte'}
            </button>
          </div>
          {!signup && <p class="small"><button class="link-btn" type="button" onClick={() => switchMode('forgot')}>Mot de passe oublié ?</button></p>}
          {notice && <p class="small">✓ {notice}</p>}
          {error && <p class="small">✗ {error}</p>}
        </form>
      )}
    </section>
  );
}
