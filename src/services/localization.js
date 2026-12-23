import { catalogBatch, fetchPlayed, tokensValid } from "../api/xbox.js";
import { I18N, L, LOC } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";

let localeRun = 0;

export function cancelLocalization() {
  localeRun++;
}

export async function localizeGames(refresh, onUpdate, onWarning) {
  const run = ++localeRun, lang = I18N.lang, locale = LOC();
  if (lang === "en") return;
  const pending = S.games.filter((g) => g.source === "xbox" && (refresh || !g.localized?.[lang]));
  if (!pending.length) return;
  const products = pending.filter((g) => g.productId);
  const history = pending.filter((g) => !g.productId && g.titleId);
  let changed = false, nextRender = 0;
  function remember(g, item) {
    const data = {};
    if (item?.name && item.name !== g.name) data.name = item.name;
    if (item?.img && item.img !== g.img) data.img = item.img;
    (g.localized ??= {})[lang] = data;
    changed = true;
  }
  async function fromCatalog() {
    for (let i = 0; i < products.length && run === localeRun; i += 20) {
      const batch = products.slice(i, i + 20);
      const entries = await catalogBatch(batch.map((g) => g.productId), locale);
      if (run !== localeRun) return;
      for (const g of batch) remember(g, entries.get(g.productId.toUpperCase()));
      if (i + 20 < products.length && Date.now() >= nextRender) {
        onUpdate(false);
        nextRender = Date.now() + 1000;
      }
    }
  }
  async function fromHistory() {
    if (!history.length) return;
    // Never open a sign-in tab just because the user switched languages.
    const { xbl } = await store.get(["xbl"]);
    if (run !== localeRun) return;
    if (!tokensValid(xbl) || xbl.xuid !== S.account?.xuid) {
      onWarning(L("sync.signInForTitles"));
      return;
    }
    const played = await fetchPlayed(xbl, locale);
    if (run !== localeRun) return;
    const byId = new Map(played.map((p) => [p.id, p]));
    for (const g of history) remember(g, byId.get(String(g.titleId)));
  }
  const results = await Promise.allSettled([fromHistory(), fromCatalog()]);
  if (run !== localeRun) return;
  if (changed) {
    onUpdate(true);
    store.set({ games: S.games });
  }
  if (results.some((r) => r.status === "rejected")) {
    onWarning(L("sync.localeFailed"), { kind: "err" });
  }
}
