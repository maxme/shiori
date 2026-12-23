/// <reference path="../pb_data/types.d.ts" />
// Inscription fermée : seul l'administrateur crée des comptes. Les comptes existants ne changent pas.
// La collection users est commune à toutes les apps de ce PocketBase : la fermeture vaut pour toutes.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.createRule = null;
  return app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.createRule = "";
  return app.save(users);
});
