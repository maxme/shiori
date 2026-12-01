/// <reference path="../pb_data/types.d.ts" />
// Collection de synchro de Shiori : une ligne par utilisateur, champ `data` (JSON).
// Chaque utilisateur ne voit et ne modifie que sa propre ligne (règles ci-dessous).
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");

  const collection = new Collection({
    type: "base",
    name: "shiori_sync",
    listRule: "user = @request.auth.id",
    viewRule: "user = @request.auth.id",
    createRule: "@request.auth.id != '' && user = @request.auth.id",
    updateRule: "user = @request.auth.id",
    deleteRule: "user = @request.auth.id",
    fields: [
      {
        type: "relation",
        name: "user",
        required: true,
        collectionId: users.id,
        cascadeDelete: true,
        maxSelect: 1,
        minSelect: 0,
      },
      {
        type: "json",
        name: "data",
        maxSize: 20000000,
      },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_shiori_sync_user ON shiori_sync (user)",
    ],
  });

  return app.save(collection);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("shiori_sync"));
});
