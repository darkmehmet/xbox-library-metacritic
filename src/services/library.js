import { yearOf } from "../api/metacritic.js";
import { I18N, L } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";
import { cleanTitle, normalize } from "./matching.js";

// Xbox IDs, English names and covers stay canonical for matching, merges and fallback.
export const gameName = (g) => g.localized?.[I18N.lang]?.name || g.name;
export const gameImage = (g) => g.localized?.[I18N.lang]?.img || g.img;

const DEV = { XboxSeries: "Series X|S", XboxOne: "One", PC: "PC", Win32: "PC", Xbox360: "360" };
export const deviceName = (code) => code === "Mobile" ? L("device.mobile") : DEV[code];

// ---- Owned games (Microsoft Store Collections + DisplayCatalog) ----
const EXTRA_RE = /\b(add-?on|upgrade|soundtrack|artbook|season pass|expansion pass|friend'?s pass|dlc|demo|beta|test server|trial|playtest)\b/i;
function isExtra(name) { return EXTRA_RE.test(String(name || "")); }

// Owned + played → one list (merged by titleId and cleaned title)
export function mergeLibrary(owned, played) {
  const games = [];
  const byTitle = new Map(), byName = new Map();
  const key = (n) => normalize(cleanTitle(n));
  for (const o of owned || []) {
    if (!o.name || isExtra(o.name)) continue;
    const nk = key(o.name);
    const existing = (o.titleId && byTitle.get(o.titleId)) || byName.get(nk);
    if (existing) { if (!existing.img && o.img) existing.img = o.img; continue; }
    const g = {
      id: o.titleId ? "t:" + o.titleId : "p:" + o.productId,
      name: o.name, titleId: o.titleId || null, productId: o.productId,
      type: "Game", devices: [], img: o.img || null, lastPlayed: null,
      gamePass: false, progress: null, owned: true, acquired: o.acquired || null, source: "xbox",
    };
    games.push(g);
    if (g.titleId) byTitle.set(g.titleId, g);
    byName.set(nk, g);
  }
  for (const p of played || []) {
    if (p.type && p.type !== "Game") continue;
    const tid = p.id && /^\d+$/.test(p.id) ? p.id : null;
    const g = (tid && byTitle.get(tid)) || byName.get(key(p.name));
    if (g) {
      g.devices = p.devices || g.devices;
      g.lastPlayed = p.lastPlayed || g.lastPlayed;
      g.progress = p.progress ?? g.progress;
      if (p.ach) g.ach = p.ach;
      g.gamePass = g.gamePass || p.gamePass;
      g.img = g.img || p.img;
      g.played = true;
      if (!g.titleId && tid) g.titleId = tid;
      continue;
    }
    if (isExtra(p.name)) continue;
    const ng = {
      id: tid ? "t:" + tid : "n:" + key(p.name),
      name: p.name, titleId: tid, type: "Game", devices: p.devices || [], img: p.img || null,
      lastPlayed: p.lastPlayed || null, gamePass: !!p.gamePass, progress: p.progress ?? null, ach: p.ach || null,
      owned: false, played: true, source: "xbox",
    };
    games.push(ng);
    if (tid) byTitle.set(tid, ng);
    byName.set(key(p.name), ng);
  }
  return games;
}

// Restore persisted data and migrate earlier score and sort formats.
export function loadLibrary(d) {
  S.marks = d.marks || {}; S.hidden = d.hidden || {}; S.view = d.view || "all"; S.layout = d.layout || "list";
  S.pickMood = d.pickMood || "any";
  S.pickScope = d.pickScope === "later" ? "later" : "all";
  S.settings = { ...S.settings, ...(d.settings || {}) };
  S.sync = d.sync || {};
  S.account = d.account || null;
  S.games = (d.games || []).filter((g) => !S.hidden[g.id]); S.mc = d.mc || {}; S.hltb = d.hltb || {}; S.overrides = d.overrides || {};
  if (d.sort) S.sort = d.sort;
  if (S.sort.key === "progress") S.sort.key = "mine";
  // clear half-finished "loading" states; older versions stored 0 for "no score"
  for (const [k, v] of Object.entries(S.mc)) {
    if (v && v.status === "loading") { delete S.mc[k]; continue; }
    if (v && v.status === "ok") {
      if (v.user === 0) v.user = null;
      if (v.meta === 0) v.meta = null;
      if (v.year && v.year > new Date().getFullYear()) v.year = yearOf(v.releaseDate);
    }
  }
}

export function addManualGames(text, append) {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, "").trim()).filter(Boolean);
  if (!lines.length) return null;
  const existing = append ? S.games : S.games.filter((g) => g.source === "xbox");
  const seen = new Set(existing.map((g) => normalize(g.name)));
  const added = [];
  for (const name of lines) {
    const k = normalize(name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    added.push({ id: "m:" + k, name, type: "Game", devices: [], img: null, lastPlayed: null, gamePass: false, progress: null, source: "manual" });
  }
  S.games = existing.concat(added);
  store.set({ games: S.games });
  return added.length;
}

export const mark = (g) => S.marks[g.id] || {};
// launched on Xbox at least once (any trace)
export const touched = (g) => !!(g.lastPlayed || g.played || g.minutes || g.progress);
// played according to the rule (manual marks always win)
function autoPlayed(g) {
  const R = S.settings;
  if (!R.rule) return touched(g);
  const h = Number(R.minHours) || 0, p = Number(R.minPct) || 0;
  const byTime = h > 0 ? (g.minutes || 0) >= h * 60 : (g.minutes || 0) > 0;
  const byAch = p > 0 ? (g.progress || 0) >= p : (g.progress || 0) > 0;
  return byTime || byAch;
}
export function isPlayed(g) {
  const mk = mark(g);
  if (mk.played) return true;
  if (mk.unplayed) return false;
  return autoPlayed(g);
}
export async function setMark(id, patch) {
  const m = { ...(S.marks[id] || {}), ...patch };
  for (const k of Object.keys(m)) if (m[k] == null || m[k] === "" || m[k] === false) delete m[k];
  if (Object.keys(m).length) S.marks[id] = m; else delete S.marks[id];
  await store.set({ marks: S.marks });
}

export async function changeMark(id, key) {
  const m = { ...(S.marks[id] || {}) };
  if (key === "played") {
    if (m.played) delete m.played;
    else { m.played = Date.now(); delete m.unplayed; delete m.later; } // played → leaves the play-later list
  } else if (key === "unplayed") {
    if (m.unplayed) delete m.unplayed;
    else { m.unplayed = Date.now(); delete m.played; }
  } else {
    if (m.later) delete m.later; else m.later = Date.now();
  }
  if (Object.keys(m).length) S.marks[id] = m; else delete S.marks[id];
  await store.set({ marks: S.marks });
  return m;
}

export function yearFor(g) {
  const m = S.mc[g.id], h = S.hltb[g.id];
  return (m && m.status === "ok" && m.year) || (h && h.status === "ok" && h.year) || null;
}

// the main HLTB value shown in the table: main + extras (else main story)
export function hltbVal(g) {
  const h = S.hltb[g.id];
  return h && h.status === "ok" ? h.plus ?? h.main ?? h.full ?? null : null;
}

// A match is suspicious when Metacritic's page is much older than anything the Xbox store sells for
// current consoles/PC (e.g. "Call of Duty®" matching the 2003 original). Shown as a hint, never changed.
export function suspicious(g) {
  const m = S.mc[g.id];
  if (!m || m.status !== "ok" || m.manual || !m.year) return false;
  const ds = g.devices || [];
  const legacy = ds.includes("Xbox360") || ds.includes("Xbox");
  return m.year < 2005 && !legacy && g.owned !== false;
}

export function similarGames(g) {
  const m = S.mc[g.id];
  if (!m || m.status !== "ok" || !Array.isArray(m.genres) || !m.genres.length) return [];
  const gs = new Set(m.genres);
  return S.games.filter((x) => x.id !== g.id && (!x.type || x.type === "Game")).map((x) => {
    const mx = S.mc[x.id];
    if (!mx || mx.status !== "ok" || !Array.isArray(mx.genres) || mx.user == null) return null;
    const ov = mx.genres.filter((y) => gs.has(y)).length;
    return ov ? { x, ov, u: mx.user, played: isPlayed(x) } : null;
  }).filter(Boolean).sort((a, b) => (a.played - b.played) || b.ov - a.ov || b.u - a.u).slice(0, 5);
}
