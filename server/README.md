# Serveur de synchro (PocketBase)

Shiori peut se connecter à un compte et synchroniser ses données (textes importés, mots, progression,
paragraphes validés, réglages) entre appareils. L'app reste utilisable sans compte et hors ligne.
Le serveur est un seul binaire [PocketBase](https://pocketbase.io) sur le Beelink, derrière nginx sur `lnd`.

Fichiers :
- `pb_migrations/` : crée la collection `shiori_sync` (une ligne par utilisateur, règles d'accès).
- `shiori-pocketbase.service` : service systemd.
- `nginx-pb.conf` : reverse proxy HTTPS + CORS pour `https://maxme.github.io`.

Les commandes `sudo` sont à lancer à la main. Adapte `pb.menhiru.com` si le sous-domaine est différent.

## 1. Installer PocketBase (sur le Beelink, ou la machine qui héberge les autres services)

```bash
sudo useradd --system --home /opt/pocketbase --shell /usr/sbin/nologin pocketbase
sudo mkdir -p /opt/pocketbase/pb_migrations
# Télécharge la dernière version linux_amd64 (ou arm64 selon la machine) sur https://github.com/pocketbase/pocketbase/releases
sudo unzip pocketbase_*_linux_amd64.zip -d /opt/pocketbase
sudo cp server/pb_migrations/*.js /opt/pocketbase/pb_migrations/
sudo chown -R pocketbase:pocketbase /opt/pocketbase
sudo chmod +x /opt/pocketbase/pocketbase
```

## 2. Lancer le service

```bash
sudo cp server/shiori-pocketbase.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now shiori-pocketbase
sudo systemctl status shiori-pocketbase
```

Au premier démarrage, PocketBase applique la migration et crée la collection `shiori_sync`.
Vérifie les logs : `journalctl -u shiori-pocketbase -n 50`.

## 3. Créer ton compte administrateur et ton compte Shiori

```bash
sudo -u pocketbase /opt/pocketbase/pocketbase superuser upsert toi@example.com "un-mot-de-passe-solide"
```

Ouvre `http://127.0.0.1:8090/_/` (depuis le serveur, ou via le tunnel SSH `ssh -L 8090:127.0.0.1:8090 …`),
puis dans **Collections → users → New record** crée ton compte (email + mot de passe).
C'est ce compte que tu utiliseras dans l'app. Pour éviter les inscriptions ouvertes, vérifie dans
*Collections → users → API Rules → Create* que la règle n'est pas publique (seul l'administrateur crée les comptes).

## 4. nginx et HTTPS

```bash
sudo cp server/nginx-pb.conf /etc/nginx/sites-available/pb.menhiru.com
sudo ln -s /etc/nginx/sites-available/pb.menhiru.com /etc/nginx/sites-enabled/
sudo certbot --nginx -d pb.menhiru.com    # si le certificat n'existe pas encore
sudo nginx -t && sudo systemctl reload nginx
```

Test : `curl -i https://pb.menhiru.com/api/health` doit répondre `200`.

## 5. Relier l'app

Dans le dépôt GitHub : *Settings → Secrets and variables → Actions → Variables → New repository variable*
- nom : `PB_URL`
- valeur : `https://pb.menhiru.com`

Puis relance le workflow *Déployer sur GitHub Pages* (ou pousse un commit). Le build reçoit
`VITE_PB_URL` et la section **Compte et synchro** des réglages devient active.

## Modèle de données et règles

- Collection `shiori_sync` : `user` (relation vers `users`, unique) et `data` (JSON).
- `data` contient, pour chaque clé synchronisée, `{ "v": "<valeur JSON>", "t": <date de modification> }`.
- Fusion : clé par clé, la version la plus récente gagne. Les réglages et le token WaniKani ne partent pas
  dans ce modèle (le token WaniKani reste dans le navigateur).
- Chaque utilisateur ne peut lire et écrire que sa propre ligne (`user = @request.auth.id`).

## Sauvegarde

Les données sont dans `/opt/pocketbase/pb_data/data.db`. Par exemple, une copie quotidienne :
`sudo sqlite3 /opt/pocketbase/pb_data/data.db ".backup /var/backups/shiori-pb.db"` (ou arrête le service
puis copie le dossier `pb_data`).
