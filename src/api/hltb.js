import { sleep } from "../core/http.js";
import { L } from "../core/i18n.js";
import { S } from "../core/state.js";

const HLTB = "https://howlongtobeat.com/api/search/site";

// ---------- HowLongToBeat ----------
// HLTB answers "429 Too Many Requests" after ~60 searches a minute, so every HLTB request
// goes through one spaced-out queue; on a 429 all of them pause and the same request is retried.
const HLTB_GAP_MS = 1300;
const HLTB_PAUSE_MS = 30 * 1000;
let hltbToken = null, hltbTokenAt = 0, hltbTokenP = null;
let hltbNext = 0;
export let hltbPauseUntil = 0;

async function hltbSlot() {
  for (;;) {
    if (S.stop) throw new Error(L("sync.stopped"));
    const now = Date.now(), at = Math.max(hltbNext, hltbPauseUntil);
    if (now >= at) { hltbNext = now + HLTB_GAP_MS; return; }
    await sleep(Math.min(at - now, 1000));
  }
}

async function hltbFetch(url, opts) {
  let lastErr = null;
  for (let i = 0; i < 8; i++) {
    await hltbSlot();
    let res;
    try { res = await fetch(url, { ...opts, credentials: "omit", cache: "no-store" }); }
    catch (e) { lastErr = e; await sleep(2000); continue; }
    if (res.status === 429) {
      hltbPauseUntil = Math.max(hltbPauseUntil, Date.now() + HLTB_PAUSE_MS);
      lastErr = new Error(L("hltb.tooManyRequests"));
      continue;
    }
    if (res.status >= 500) { lastErr = new Error("HTTP " + res.status); await sleep(3000 * (i + 1)); continue; }
    if (res.status === 401 || res.status === 403) { const e = new Error("HTTP " + res.status); e.status = res.status; throw e; }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }
  throw lastErr || new Error(L("hltb.unavailable"));
}

async function hltbAuth(force) {
  if (!force && hltbToken && Date.now() - hltbTokenAt < 15 * 60 * 1000) return hltbToken;
  if (!hltbTokenP) {
    hltbTokenP = (async () => {
      const j = await hltbFetch(HLTB + "/init?t=" + Date.now(), { headers: { Accept: "application/json" } });
      if (!j || !j.token) throw new Error(L("hltb.sessionError"));
      hltbToken = j.token; hltbTokenAt = Date.now();
      return hltbToken;
    })().finally(() => { hltbTokenP = null; });
  }
  return hltbTokenP;
}

export async function hltbSearch(q) {
  for (let i = 0; i < 3; i++) {
    const tok = await hltbAuth(i > 0);
    try {
      const j = await hltbFetch(HLTB, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "x-auth-token": tok },
        body: JSON.stringify(hltbBody(q)),
      });
      return parseHltb(j || {});
    } catch (e) {
      if ((e.status === 401 || e.status === 403) && i < 2) continue; // token expired → renew
      throw e;
    }
  }
  return [];
}

// ---- HowLongToBeat ----
function hltbBody(query) {
  return {
    searchType: "games",
    searchTerms: String(query || "").replace(/[™®©:|–—]/g, " ").replace(/\s-\s/g, " ").split(/\s+/).filter(Boolean),
    searchPage: 1,
    size: 20,
    searchOptions: {
      games: { userId: 0, platform: "", sortCategory: "popular", rangeCategory: "main", rangeTime: { min: null, max: null },
        gameplay: { perspective: "", flow: "", genre: "", difficulty: "" }, rangeYear: { min: "", max: "" }, modifier: "" },
      users: { sortCategory: "postcount" }, lists: { sortCategory: "follows" }, filter: "", sort: 0, randomizer: 0,
    },
    useCache: true,
  };
}

// seconds → hours (null when 0)
const hours = (sec) => { const n = Number(sec); return n > 0 ? Math.round(n / 360) / 10 : null; };

export function parseHltb(resp) {
  const data = resp && Array.isArray(resp.data) ? resp.data : [];
  return data.filter((d) => d && d.game_id).map((d) => ({
    id: d.game_id,
    title: d.game_name,
    type: d.game_type || null,
    year: Number(d.release_world) || null,
    main: hours(d.comp_main),
    plus: hours(d.comp_plus),
    full: hours(d.comp_100),
    count: (Number(d.comp_main_count) || 0) + (Number(d.comp_plus_count) || 0) + (Number(d.comp_100_count) || 0),
  }));
}
