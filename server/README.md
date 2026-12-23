# Serveur de synchro (PocketBase)

Shiori peut se connecter à un compte et synchroniser ses données (textes importés, progression,
paragraphes validés, réglages) entre appareils. L'app reste utilisable sans compte et hors ligne.

Un seul PocketBase, `https://pb.bia.is`, peut servir plusieurs apps : chaque app a ses propres collections
et règles d'accès. CORS est ouvert à toutes les origines (l'auth passe par `Authorization`, pas par un cookie).

Architecture :
- **Beelink** : binaire PocketBase (`/opt/pocketbase`), service systemd sur `127.0.0.1:8091`
  (le 8090 est déjà utilisé par un autre PocketBase).
- **Tunnel SSH inversé** (service utilisateur sur le Beelink, sans sudo) : `127.0.0.1:8091` du Beelink
  devient `127.0.0.1:33002` sur **lnd** (`ssh.bia.is`).
- **lnd** : nginx publie `https://pb.bia.is` (certificat Let's Encrypt) et ajoute le CORS.

Fichiers :
- `pb_migrations/` :
  - `1764600000_shiori_sync.js` : crée la collection `shiori_sync` (une ligne par utilisateur, règles d'accès).
  - `1764700000_open_signup.js` : ouvre l'inscription (`users` → création de compte publique).
  - `1766500000_close_signup.js` : la referme (seul l'administrateur crée des comptes).
  - `1766500100_daily_backup.js` : sauvegarde automatique chaque nuit.
- `shiori-pocketbase.service` : service systemd du PocketBase (Beelink, système).
- `shiori-pb-tunnel.service` : tunnel SSH vers lnd (Beelink, utilisateur).
- `nginx-pb.conf` : reverse proxy HTTPS + CORS (lnd).

Les commandes `sudo` sont à lancer à la main (le compte `maxime` du Beelink et `max` sur lnd demandent un mot de passe).

## 0. DNS

Chez le fournisseur de `bia.is`, ajoute un enregistrement **A** :
`pb.bia.is` → `51.77.156.183` (l'IP de lnd / bia.is).

## 1. PocketBase sur le Beelink

Déjà fait : binaire dans `/opt/pocketbase`, utilisateur système `pocketbase`. Ensuite :

Depuis ton Mac (dans le dépôt), copie les fichiers sur le Beelink :

```bash
scp server/pb_migrations/*.js server/shiori-pocketbase.service server/shiori-pb-tunnel.service beelink:/tmp/
```

Puis sur le Beelink :

```bash
sudo cp /tmp/17*.js /opt/pocketbase/pb_migrations/
sudo chown -R pocketbase:pocketbase /opt/pocketbase
sudo cp /tmp/shiori-pocketbase.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now shiori-pocketbase
sudo systemctl status shiori-pocketbase
curl -s http://127.0.0.1:8091/api/health      # doit répondre {"message":"API is healthy.",...}
```

Le premier démarrage applique la migration et crée la collection `shiori_sync`.
Logs : `journalctl -u shiori-pocketbase -n 50`.

## 2. Tunnel Beelink → lnd

```bash
mkdir -p ~/.config/systemd/user
mv /tmp/shiori-pb-tunnel.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now shiori-pb-tunnel
```

Vérification (depuis lnd, une fois le tunnel up) : `curl -s http://127.0.0.1:33002/api/health`.

## 3. Comptes

**Administrateur** (le mot de passe est choisi par toi, à faire sur le Beelink) :

```bash
sudo -u pocketbase /opt/pocketbase/pocketbase superuser upsert toi@example.com "un-mot-de-passe-solide"
```

**Utilisateurs** : l'inscription est fermée. Un nouveau compte se crée dans l'interface d'administration
(*Collections → users → New record*). Chaque utilisateur ne voit que sa propre ligne de synchro.
Pour gérer les comptes (créer, voir, supprimer, réinitialiser un mot de passe) : interface d'administration
via le tunnel SSH `ssh -L 8092:127.0.0.1:8091 beelink`, puis `http://127.0.0.1:8092/_/` (depuis ton Mac).

Pour rouvrir l'inscription : *Collections → users → API Rules → Create*, règle vide. Elle vaut pour toutes les apps
de ce PocketBase.

## 4. nginx et HTTPS (sur lnd)

```bash
sudo cp server/nginx-pb.conf /etc/nginx/sites-available/pb.bia.is
sudo ln -s /etc/nginx/sites-available/pb.bia.is /etc/nginx/sites-enabled/
sudo certbot --nginx -d pb.bia.is
sudo nginx -t && sudo systemctl reload nginx
```

Test : `curl -i https://pb.bia.is/api/health` doit répondre `200`.

## 5. Relier l'app

Dépôt GitHub → *Settings → Secrets and variables → Actions → Variables* : `PB_URL` = `https://pb.bia.is`
(déjà défini).
Relance le workflow *Déployer sur GitHub Pages* : le build reçoit `VITE_PB_URL` et la section
**Compte et synchro** des réglages devient active.

## Modèle de données et règles

- Collection `shiori_sync` : `user` (relation vers `users`, unique) et `data` (JSON).
- `data` contient, pour chaque clé synchronisée, `{ "v": "<valeur JSON>", "t": <date de modification>, "i": { "<élément>": <date> } }`.
- Fusion élément par élément (un texte, un paragraphe validé, un réglage…), voir `src/lib/merge.ts` : la modification
  la plus récente gagne. Une date dans `i` sans élément dans `v` est une suppression. Le token WaniKani reste dans
  le navigateur.
- Chaque utilisateur ne peut lire et écrire que sa propre ligne (`user = @request.auth.id`).
- CORS ouvert à toutes les origines (`*`) : l'auth passe par l'en-tête `Authorization`, pas par un cookie.
  D'autres apps peuvent donc utiliser le même serveur, chacune avec ses propres collections.

## Sauvegarde

PocketBase fait une sauvegarde chaque nuit à 3 h (UTC) dans `/opt/pocketbase/pb_data/backups/` et garde les
14 dernières (migration `1766500100_daily_backup.js`). Restauration : administration → *Settings → Backups*.

Ces fichiers sont sur le même disque que la base : ils protègent d'une erreur, pas d'une panne du Beelink.
Copie-les de temps en temps ailleurs, par exemple depuis ton Mac :
`ssh -t beelink 'sudo tar czf /tmp/pb-backups.tgz -C /opt/pocketbase/pb_data backups && sudo chown $USER /tmp/pb-backups.tgz' && scp beelink:/tmp/pb-backups.tgz .`

## Appliquer une nouvelle migration

Depuis ton Mac, dans le dépôt à jour :

```bash
scp server/pb_migrations/1766500*.js beelink:/tmp/
ssh -t beelink 'sudo cp /tmp/1766500*.js /opt/pocketbase/pb_migrations/ && sudo chown -R pocketbase:pocketbase /opt/pocketbase/pb_migrations && sudo systemctl restart shiori-pocketbase && systemctl status shiori-pocketbase --no-pager'
```

## Mot de passe oublié (email)

Le lien de réinitialisation part par email : PocketBase doit avoir un **SMTP** configuré.
Dans l'admin (`https://pb.bia.is/_/`) :
1. **Settings → Mail settings** : renseigne le serveur SMTP (hôte, port, identifiant, mot de passe, expéditeur).
   Sans SMTP, aucun email n'est envoyé.
2. **Settings → Mail templates → Reset password** : remplace le lien par défaut `{APP_URL}/_/#/auth/confirm-password-reset/{TOKEN}`
   par `https://maxme.github.io/shiori/?reset={TOKEN}`. L'app ouvre alors directement le formulaire de nouveau mot de passe.
3. Teste : dans l'app, *Compte → Mot de passe oublié ?*, puis vérifie la réception.
