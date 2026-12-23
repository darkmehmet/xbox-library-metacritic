import { S } from "../core/state.js";
import { hasChrome, store } from "../core/storage.js";
import { cancelLocalization } from "./localization.js";

// ---- backup / restore (the Xbox session token is never included) ----
const BACKUP_KEYS = ["account", "games", "mc", "hltb", "overrides", "marks", "hidden", "settings", "sort", "filters", "view", "layout", "sync", "statsPrefs", "lang", "pickMood", "pickScope"];

export async function createBackup() {
  const data = await store.get(BACKUP_KEYS);
  return { app: "xbox-metacritic", format: 1, version: hasChrome ? chrome.runtime.getManifest().version : "dev", exportedAt: new Date().toISOString(), data };
}

export function parseBackup(text) {
  const backup = JSON.parse(text);
  if (backup?.app !== "xbox-metacritic" || !Array.isArray(backup.data?.games)) return null;
  const data = {};
  for (const key of BACKUP_KEYS) {
    if (Object.hasOwn(backup.data, key)) data[key] = backup.data[key];
  }
  return { exportedAt: backup.exportedAt, data };
}

export async function restoreBackup(data) {
  S.stop = true;
  cancelLocalization();
  await store.clear(BACKUP_KEYS);
  await store.set(data);
}
