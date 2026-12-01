/// <reference path="../pb_data/types.d.ts" />
// Inscription ouverte dans l'app : n'importe qui peut créer un compte.
// Sans risque pour les données : shiori_sync ne donne accès qu'à sa propre ligne.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.createRule = "";
  return app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.createRule = null;
  return app.save(users);
});
