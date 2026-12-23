import { hltbPauseUntil } from "../api/hltb.js";
import { fetchOwned, fetchPlayed, fetchPlaytime, obtainTokens } from "../api/xbox.js";
import { sleep } from "../core/http.js";
import { L, fmtMin, nGames } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";
import { mergeLibrary } from "./library.js";
import { cancelLocalization } from "./localization.js";
import { hltbLookup, lookup } from "./matching.js";

const STALE_MS = 14 * 24 * 3600 * 1000;       // Metacritic scores refresh every 14 days
const HLTB_STALE_MS = 30 * 24 * 3600 * 1000;  // HowLongToBeat times every 30 days
const WORKERS = 5;

export async function syncXbox(report) {
  let t = await obtainTokens(report);
  let played, owned;
  try {
    report(L("sync.played"));
    played = await fetchPlayed(t);
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      await store.clear(["xbl"]);
      t = await obtainTokens(report);
      played = await fetchPlayed(t);
    } else throw e;
  }
  let ownedErr = null;
  try { owned = await fetchOwned(t, report); } catch (e) { ownedErr = e; owned = null; }
  let minutes = null;
  try { minutes = await fetchPlaytime(t, played.filter((p) => !p.type || p.type === "Game").map((p) => p.id), report); } catch (e) { minutes = null; }

  // If the purchase list couldn't be loaded this time, keep the previous one
  const ownedList = owned || S.games.filter((g) => g.source === "xbox" && g.owned)
    .map((g) => ({ productId: g.productId, name: g.name, titleId: g.titleId, img: g.img, acquired: g.acquired }));
  let merged = mergeLibrary(ownedList, played);
  if (minutes) {
    for (const g of merged) { const v = g.titleId && minutes.get(String(g.titleId)); if (v) g.minutes = v; }
    S.sync.totalMinutes = [...minutes.values()].reduce((a, b) => a + b, 0);
    S.sync.playAt = Date.now();
  }
  if (!merged.length) throw new Error(L("sync.empty"));
  const previous = new Map(S.games.map((g) => [g.id, g]));
  for (const g of merged) {
    const old = previous.get(g.id);
    if (old?.localized && old.productId === g.productId) g.localized = old.localized;
    if (!minutes && old?.minutes) g.minutes = old.minutes;
  }
  const nHidden = merged.filter((g) => S.hidden[g.id]).length;
  merged = merged.filter((g) => !S.hidden[g.id]);
  const manual = S.games.filter((g) => g.source === "manual");
  S.games = merged.concat(manual);
  cancelLocalization();
  S.account = { xuid: t.xuid, gamertag: t.gamertag };
  S.sync.libAt = Date.now();
  await store.set({ account: S.account, games: S.games, sync: S.sync });
  const nOwned = merged.filter((g) => g.owned).length;
  const added = previous.size ? merged.filter((g) => !previous.has(g.id)).length : 0;
  const nPlayedOnly = merged.filter((g) => !g.owned).length;
  const parts = [
    owned ? L("sync.refreshed", nOwned)
      : L("sync.purchasesUnavailable", ownedErr ? L("library.purchaseError", ownedErr.message) : "", nOwned),
    L("sync.playedOnly", nPlayedOnly),
    added ? L("sync.newGames", added) : L("sync.noNewGames"),
    nHidden ? L("sync.hidden", nHidden) : "",
    minutes ? L("sync.totalTime", fmtMin(S.sync.totalMinutes)) : "",
  ];
  report(parts.join(""), owned ? "ok" : "err");
}

// What needs fetching for a game (fresh cached entries are skipped).
// Entries saved before genres were stored get a one-time Metacritic-only refresh.
function needs(g, all) {
  const m = S.mc[g.id], h = S.hltb[g.id];
  const stale = all || !m || m.status === "error" || Date.now() - (m.ts || 0) > STALE_MS;
  const migrate = !stale && m.status === "ok" && !Array.isArray(m.genres);
  const hl = all || stale || !h || h.status === "error" || Date.now() - (h.ts || 0) > HLTB_STALE_MS;
  return { mc: stale || migrate, hl };
}

// On error a previous good entry is kept (its timestamp stays, so it's retried later)
async function fetchMc(g) {
  const prev = S.mc[g.id];
  try { S.mc[g.id] = await lookup(g); }
  catch (e) { if (!prev || prev.status !== "ok") S.mc[g.id] = { status: "error", error: e.message || String(e), ts: Date.now() }; }
}
async function fetchHl(g) {
  const prev = S.hltb[g.id];
  try { S.hltb[g.id] = await hltbLookup(g); }
  catch (e) {
    if (S.stop) return;
    if (!prev || prev.status !== "ok") S.hltb[g.id] = { status: "error", error: e.message || String(e), ts: Date.now() };
  }
}

export async function refreshScores(g) {
  await fetchMc(g);
  await fetchHl(g);
  await store.set({ mc: S.mc, hltb: S.hltb });
}

export function pendingScores(all, hideApps) {
  return S.games
    .filter((g) => !hideApps || !g.type || g.type === "Game")
    .map((g) => ({ g, n: needs(g, all) }))
    .filter((x) => x.n.mc || x.n.hl);
}

// Metacritic (fast, 5 in parallel) and HowLongToBeat (spaced queue) run as two separate lines.
// A game moves to the HLTB queue after its Metacritic lookup (the Metacritic title and year help matching).
export async function syncScores(list, all, onProgress) {
  const mcQ = list.filter((x) => x.n.mc);
  const hlQ = list.filter((x) => !x.n.mc && x.n.hl);
  const nMc = mcQ.length, nHl = list.filter((x) => x.n.hl).length;
  let mcDone = 0, hlDone = 0, mcActive = 0, sinceSave = 0;
  const total = nMc + nHl;
  const progress = () => {
    const parts = [];
    if (nMc) parts.push(`Metacritic ${mcDone}/${nMc}`);
    if (nHl) parts.push(`HowLongToBeat ${hlDone}/${nHl}` + (Date.now() < hltbPauseUntil ? L("sync.rateLimit") : ""));
    onProgress(mcDone + hlDone, total, parts.join(" · "));
    if (++sinceSave >= 15) { sinceSave = 0; store.set({ mc: S.mc, hltb: S.hltb }); }
  };
  progress();

  const mcWorker = async () => {
    while (mcQ.length && !S.stop) {
      const x = mcQ.shift(); mcActive++;
      await fetchMc(x.g);
      mcActive--; mcDone++;
      if (x.n.hl) hlQ.push(x);
      progress();
      await sleep(100 + Math.random() * 150);
    }
  };
  const hlWorker = async () => {
    while (!S.stop && (hlQ.length || mcQ.length || mcActive)) {
      if (!hlQ.length) { await sleep(250); continue; }
      const x = hlQ.shift();
      await fetchHl(x.g);
      hlDone++;
      progress();
    }
  };
  await Promise.all([...Array.from({ length: WORKERS }, mcWorker), hlWorker(), hlWorker()]);

  if (!S.stop && all) S.sync.fetchAt = Date.now();
  await store.set({ mc: S.mc, hltb: S.hltb, sync: S.sync });
  const errs = list.filter(({ g }) => (S.mc[g.id] || {}).status === "error" || (S.hltb[g.id] || {}).status === "error").length;
  onProgress(mcDone + hlDone, total, S.stop ? L("sync.paused")
    : errs ? L("sync.errors", nGames(errs))
      : L("sync.saved"));
}
