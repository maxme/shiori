/// <reference path="../pb_data/types.d.ts" />
// Sauvegarde intégrée de PocketBase : chaque nuit à 3 h (UTC), les 14 dernières sont gardées dans pb_data/backups.
migrate((app) => {
  const settings = app.settings();
  settings.backups.cron = "0 3 * * *";
  settings.backups.cronMaxKeep = 14;
  return app.save(settings);
}, (app) => {
  const settings = app.settings();
  settings.backups.cron = "";
  return app.save(settings);
});
