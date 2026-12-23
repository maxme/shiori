# PocketBase partagé : guide pour un LLM ou un nouveau projet

Ce document décrit l'instance PocketBase auto-hébergée qui sert Shiori et qui peut servir d'autres
applications web. Lis-le en entier avant de créer une collection, un compte ou un appel API.

## 1. Vue d'ensemble

- **URL publique** : `https://pb.bia.is` (HTTPS, Let's Encrypt).
- **Version** : PocketBase récent (les migrations sont en JavaScript, syntaxe `migrate(...)` et
  `app.save(...)`, donc v0.23 ou plus). Vérifie la version réelle avec `GET /api/health` si besoin.
- **Une seule instance, plusieurs apps.** Les comptes (`users`) sont communs à toutes les apps.
  Chaque app ajoute ses propres collections, avec ses propres règles d'accès.
- **Clients** : appels HTTP directs (`fetch`), sans SDK. Shiori n'utilise pas le SDK JavaScript.
- **Hébergement** : le binaire tourne sur une machine personnelle (service systemd sur le port local
  8091), exposé via un tunnel SSH vers un serveur nginx qui gère HTTPS et CORS. Tu n'as pas accès à la
  machine : tu ne peux que parler à l'API publique et proposer des fichiers de migration.

Ce qui n'est **pas** dans ce document, volontairement : mots de passe administrateur, jetons, clés SSH,
chemins précis de la machine. Ne les écris jamais dans un dépôt, une page ou une réponse.

## 2. Authentification

### Comptes (collection `users`)

Ce sont les comptes PocketBase standard, identifiés par email et mot de passe.

| Action | Requête |
|---|---|
| Créer un compte | `POST /api/collections/users/records` avec `{"email", "password", "passwordConfirm"}` (mot de passe 8 caractères minimum). Pas de jeton requis. |
| Se connecter | `POST /api/collections/users/auth-with-password` avec `{"identity": "<email>", "password": "…"}`. Réponse : `{"token", "record": {"id", "email", …}}`. |
| Rafraîchir le jeton | `POST /api/collections/users/auth-refresh` avec l'en-tête `Authorization`. |
| Mot de passe oublié | `POST /api/collections/users/request-password-reset` avec `{"email"}`. Répond pareil que l'email existe ou non. |
| Nouveau mot de passe | `POST /api/collections/users/confirm-password-reset` avec `{"token", "password", "passwordConfirm"}`. |

L'envoi d'emails (réinitialisation) demande un SMTP configuré dans l'administration. S'il ne l'est pas,
ces emails ne partent pas.

### Utiliser le jeton

Envoie le jeton **brut** dans l'en-tête `Authorization`, sans préfixe `Bearer` :

```
Authorization: <token>
```

Le jeton n'est pas un cookie. Il est donc stocké par l'app (par exemple `localStorage`), et le CORS
ouvert (`*`) reste sûr : l'accès ne vient que de cet en-tête. Si l'API répond `401` ou `403`, le jeton
a expiré : l'app doit demander une nouvelle connexion.

**Piège** : avec un jeton expiré, une lecture de liste ne répond pas `401`. PocketBase traite la requête comme celle
d'un visiteur et renvoie une liste vide (`200`). Le jeton dure 7 jours par défaut : appelle `auth-refresh`
régulièrement (Shiori le fait une fois par jour, avant de lire), et c'est lui qui répond `401` si le jeton a expiré.

### Inscription fermée

La migration `1766500000_close_signup.js` ferme l'inscription : seul l'administrateur crée des comptes, et
`POST /api/collections/users/records` répond `403`. Elle n'a d'effet qu'une fois appliquée sur le serveur : vérifie
avant de compter dessus. Dans tous les cas, les règles de chaque collection doivent limiter chaque utilisateur à
ses propres données.

## 3. Modèle de données et règles

Les collections sont décrites côté serveur, pas côté client. Une collection a des **règles** par action :
`listRule`, `viewRule`, `createRule`, `updateRule`, `deleteRule`. Une règle vide `""` signifie « tout le
monde », `null` signifie « personne » (sauf administrateur), une expression est évaluée sur la requête.

Le motif utilisé par Shiori, à réutiliser pour un enregistrement par utilisateur :

```js
// Champ `user` : relation vers users, obligatoire, unique par utilisateur
listRule:   "user = @request.auth.id",
viewRule:   "user = @request.auth.id",
createRule: "@request.auth.id != '' && user = @request.auth.id",
updateRule: "user = @request.auth.id",
deleteRule: "user = @request.auth.id",
```

Pour plusieurs lignes par utilisateur (par exemple une liste de tâches), garde le même motif et retire
l'index unique. Pour une donnée publique en lecture, mets `listRule` et `viewRule` à `""`, et garde
`createRule` et `updateRule` restreints.

Règles à respecter :

- **Toujours** une règle qui limite les lignes à `@request.auth.id`. Une collection sans règle bien posée
  expose les données de tous les utilisateurs.
- Le champ `user` est une relation vers `users`, `cascadeDelete: true` : supprimer le compte supprime
  ses lignes.
- Les collections **d'une autre app** ne doivent pas être modifiées. Ne touche pas aux collections
  `shiori_sync` ni à `users` depuis un autre projet.

### Exemple de migration (nouvelle collection)

Un fichier JavaScript dans `pb_migrations/`, nommé `<timestamp-unique>_<nom>.js`. Le timestamp doit être
plus grand que celui de la dernière migration. Préfixe le nom de la collection avec le nom de l'app pour
éviter les collisions (ex. `monapp_notes`).

```js
/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const collection = new Collection({
    type: "base",
    name: "monapp_notes",
    listRule: "user = @request.auth.id",
    viewRule: "user = @request.auth.id",
    createRule: "@request.auth.id != '' && user = @request.auth.id",
    updateRule: "user = @request.auth.id",
    deleteRule: "user = @request.auth.id",
    fields: [
      { type: "relation", name: "user", required: true, collectionId: users.id,
        cascadeDelete: true, maxSelect: 1, minSelect: 0 },
      { type: "json", name: "data", maxSize: 20000000 },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_monapp_notes_user ON monapp_notes (user)"],
  });
  return app.save(collection);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("monapp_notes"));
});
```

Les migrations ne s'appliquent pas toutes seules à l'API : elles doivent être copiées sur la machine et le
service redémarré. Un LLM qui n'a pas accès à la machine écrit le fichier et demande à la personne de le
déployer. Ne tente pas de le déployer depuis l'API.

## 4. Référence API (les appels utiles)

Base : `https://pb.bia.is`. Toutes les réponses sont en JSON.

### Santé

```
GET /api/health
→ {"message": "API is healthy.", …}
```

### Lister les enregistrements

```
GET /api/collections/<collection>/records?page=1&perPage=50&sort=-updated&filter=<expression>
Authorization: <token>
→ {"page", "perPage", "totalItems", "totalPages", "items": [ … ]}
```

Les règles de la collection filtrent déjà les résultats : l'app ne voit que ses lignes.

Filtres : `filter=user = "<id>"`, `filter=created >= "2026-01-01 00:00:00"`, opérateurs
`=  !=  >  >=  <  <=  ~ (contient)  !~`, combinables avec `&&` et `||`. Encode l'URL.

### Lire un enregistrement

```
GET /api/collections/<collection>/records/<id>
```

### Créer

```
POST /api/collections/<collection>/records
Authorization: <token>
Content-Type: application/json
{"user": "<id de l'utilisateur>", "data": {…}}
```

Renvoie `200` avec l'enregistrement créé.

### Modifier

```
PATCH /api/collections/<collection>/records/<id>
Authorization: <token>
{"data": {…}}
```

Seuls les champs envoyés changent.

### Supprimer

```
DELETE /api/collections/<collection>/records/<id>
Authorization: <token>
```

Renvoie `204` sans contenu.

### Erreurs

Une erreur renvoie `{"status", "message", "data": {"champ": {"message": "…"}}}`. Le champ `data` détaille
les erreurs par champ. `400` : requête invalide ou identifiants faux. `401` / `403` : jeton absent, expiré
ou règle refusée. `404` : collection ou enregistrement introuvable.

## 5. Exemple client (JavaScript, sans SDK)

Repris du client de Shiori (`src/lib/sync.ts`) :

```js
const BASE = "https://pb.bia.is";
let token = localStorage.getItem("monapp:token");

async function api(path, { method = "GET", body, auth = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth && token) headers.Authorization = token;
  const res = await fetch(BASE + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(new Error(err.message || `Erreur ${res.status}`), { status: res.status });
  }
  return res.status === 204 ? undefined : res.json();
}

export async function login(email, password) {
  const r = await api("/api/collections/users/auth-with-password",
    { method: "POST", body: { identity: email, password }, auth: false });
  token = r.token;
  localStorage.setItem("monapp:token", token);
  return r.record;
}

export async function listNotes() {
  return (await api("/api/collections/monapp_notes/records?perPage=100")).items;
}
```

Le modèle de synchro de Shiori stocke, dans une seule ligne par utilisateur, un objet `data` dont chaque clé
vaut `{ "v": "<valeur JSON brute>", "t": <date en ms>, "i": { "<élément>": <date en ms> } }`. La fusion se fait
élément par élément (`src/lib/merge.ts`). Ne garde pas seulement une date par clé : deux appareils qui ajoutent chacun
un élément s'écraseraient.

## 6. Limites et précautions

- Taille maximale d'une requête : 25 Mo (nginx). Taille maximale d'un champ JSON : 20 Mo.
- CORS : `Access-Control-Allow-Origin: *`, méthodes `GET, POST, PATCH, DELETE`, en-têtes
  `Authorization, Content-Type`. Pas de cookie, donc pas de problème d'identifiants.
- Données : une base SQLite unique, sauvegardée chaque nuit sur le même disque (voir la section sauvegarde du
  `server/README.md` du dépôt Shiori).
- Un enregistrement ne doit pas contenir de secret partagé. Les données de chaque utilisateur sont lisibles
  par cet utilisateur uniquement, mais l'administrateur les voit.
- Ne mets pas de clé d'API tierce (WaniKani, etc.) dans une collection : Shiori garde le token WaniKani
  uniquement dans le navigateur.
- Les jetons sont dans `localStorage` : ne les envoie jamais à un domaine autre que `pb.bia.is`.

## 7. Démarrer un nouveau projet : liste de contrôle

1. Choisir un **préfixe** court pour l'app (ex. `monapp`). Toutes ses collections commencent par ce préfixe.
2. Décider du modèle : une ligne par utilisateur (comme `shiori_sync`) ou plusieurs lignes par utilisateur.
3. Écrire la migration (section 3), avec les règles `@request.auth.id`. La relation `user` est obligatoire.
4. Demander à la personne de la déployer sur la machine (copie dans `pb_migrations/`, puis redémarrage du
   service). Vérifier ensuite avec `GET /api/health`.
5. Côté app : `BASE` = `https://pb.bia.is`, connexion via `users`, appels avec
   `Authorization: <token>`, gestion du `401`/`403` (retour à la connexion).
6. Tester avec un compte de test, et vérifier qu'un second compte ne voit **pas** les lignes du premier
   (`GET .../records` ne doit renvoyer que les siennes).

## 8. Ce qui est déjà en place

- Collection `shiori_sync` : une ligne par utilisateur, champ `data` (JSON). Clés synchronisées :
  `settings`, `read`, `positions`, `quiz`, `validated`, `imported`, `activity`.
- Collection `users` : inscription fermée (migration à appliquer, voir section 2), réinitialisation par email (SMTP à configurer dans l'admin).
- Une autre app peut utiliser les mêmes comptes : une même personne a un seul compte pour toutes les apps.
