/* global XL, chrome, I18N, L, LOC, pctS, HU, applyI18n */
"use strict";

// ---------- Storage (chrome.storage in the extension, localStorage on a plain page) ----------
const hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
const store = {
  async get(keys) {
    if (hasChrome) return chrome.storage.local.get(keys);
    const out = {};
    for (const k of keys) { const v = localStorage.getItem("xm_" + k); if (v != null) out[k] = JSON.parse(v); }
    return out;
  },
  async set(obj) {
    if (hasChrome) return chrome.storage.local.set(obj);
    for (const [k, v] of Object.entries(obj)) localStorage.setItem("xm_" + k, JSON.stringify(v));
  },
  async clear(keys) {
    if (hasChrome) return chrome.storage.local.remove(keys);
    for (const k of keys) localStorage.removeItem("xm_" + k);
  },
};

// ---------- State ----------
const S = {
  account: null,     // {xuid, gamertag}
  games: [],         // [{id,name,type,devices,img,lastPlayed,gamePass,progress,ach,minutes,owned,acquired,source}]
  mc: {},            // id → {status, slug, title, user, userCount, meta, metaCount, year, releaseDate, genres, ts, manual, matchScore, error}
  hltb: {},          // id → {status, id, title, year, main, plus, full, count, ts}
  overrides: {},     // id → Metacritic slug
  marks: {},         // id → {played, unplayed, later, rating (1–10), note}
  hidden: {},        // id → {name, ts}  (games the user removed; kept out of Xbox refreshes)
  view: "all",       // all | played | unplayed | later | stats
  layout: "list",    // list | grid
  settings: { rule: true, minHours: 2, minPct: 1 },
  sort: { key: "user", dir: "desc" },
  pickMood: "any",
  pickScope: "all",
  drawerId: null,
  running: false,
  pending: false,
  loading: new Set(),
  sync: {},
  stop: false,
};
const STALE_MS = 14 * 24 * 3600 * 1000;       // Metacritic scores refresh every 14 days
const HLTB_STALE_MS = 30 * 24 * 3600 * 1000;  // HowLongToBeat times every 30 days
const HLTB = "https://howlongtobeat.com/api/search/site";
const WORKERS = 5;
const MC = "https://backend.metacritic.com/composer/metacritic/pages/";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nf = (n, d = 0) => (n == null || !isFinite(n) ? "–" : Number(n).toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d }));
const dateS = (t, o = { day: "numeric", month: "short", year: "numeric" }) => new Date(t).toLocaleDateString(LOC(), o);

// ---------- Network ----------
async function getJson(url, opts = {}, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...opts, credentials: "omit", cache: "no-store" });
      if (res.status === 404) return null;
      if (res.status === 401 || res.status === 403) {
        const e = new Error("HTTP " + res.status); e.status = res.status; throw e;
      }
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error("HTTP " + res.status);
        await sleep(2000 * (i + 1) + Math.random() * 500);
        continue;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } catch (e) {
      if (e.status === 401 || e.status === 403) throw e;
      lastErr = e;
      await sleep(800 * (i + 1));
    }
  }
  throw lastErr || new Error(L("Bilinmeyen hata", "Unknown error"));
}

// ---------- Xbox (via the xbox.com session) ----------
const MARKET = (() => {
  const m = (navigator.language || "").match(/-([A-Za-z]{2})$/);
  return m ? m[1].toUpperCase() : "US";
})();

function tokensValid(t) {
  return t && t.xbl && t.xbl.token && Date.parse(t.expiration) > Date.now() + 60 * 1000;
}
const authHeader = (tk) => `XBL3.0 x=${tk.userHash};${tk.token}`;

// Opens play.xbox.com and waits until the content script has stored the session token
async function obtainTokens(timeoutMs = 4 * 60 * 1000) {
  const cur = (await store.get(["xbl"])).xbl;
  if (tokensValid(cur)) return cur;
  if (!hasChrome || !chrome.tabs) throw new Error(L("Bu özellik yalnızca eklenti içinde çalışır.", "This only works inside the extension."));
  const me = await chrome.tabs.getCurrent();
  // The app may be open in its own window; xbox.com opens in a normal Chrome window
  const xurl = "https://play.xbox.com/library";
  const normals = await chrome.windows.getAll({ windowTypes: ["normal"] });
  let tab;
  if (normals.length) {
    tab = await chrome.tabs.create({ windowId: normals[0].id, url: xurl, active: true });
    try { await chrome.windows.update(normals[0].id, { focused: true }); } catch (e) { /* ignore */ }
  } else {
    tab = (await chrome.windows.create({ url: xurl, type: "normal", focused: true })).tabs[0];
  }
  setMsg(L("Açılan Xbox sekmesinde Microsoft hesabınızla oturum açık olmalı. Bekleniyor…", "Sign in with your Microsoft account in the Xbox tab that just opened. Waiting…"));
  const tok = await new Promise((resolve, reject) => {
    const done = (fn, v) => { clearTimeout(timer); chrome.storage.onChanged.removeListener(on); chrome.tabs.onRemoved.removeListener(closed); fn(v); };
    const timer = setTimeout(() => done(reject, new Error(L("Xbox oturumu bulunamadı. play.xbox.com'da giriş yapıp tekrar deneyin.", "No Xbox session found. Sign in at play.xbox.com and try again."))), timeoutMs);
    function on(changes, area) {
      if (area !== "local" || !changes.xbl) return;
      if (tokensValid(changes.xbl.newValue)) done(resolve, changes.xbl.newValue);
    }
    // the user closed the Xbox tab: stop waiting right away
    function closed(id) {
      if (id === tab.id) done(reject, new Error(L("Xbox sekmesi kapatıldı. Bağlanmak için tekrar deneyin ve sekme açıkken giriş yapın.", "The Xbox tab was closed. Try again and sign in while the tab is open.")));
    }
    chrome.storage.onChanged.addListener(on);
    chrome.tabs.onRemoved.addListener(closed);
  });
  try { await chrome.tabs.remove(tab.id); } catch (e) { /* the user may have closed it */ }
  if (me) {
    try { await chrome.tabs.update(me.id, { active: true }); await chrome.windows.update(me.windowId, { focused: true }); } catch (e) { /* ignore */ }
  }
  return tok;
}

async function fetchPlayed(t) {
  const url = `https://titlehub.xboxlive.com/users/xuid(${t.xuid})/titles/titleHistory/decoration/achievement,image,gamepass?maxItems=10000`;
  const data = await getJson(url, {
    headers: { Authorization: authHeader(t.xbl), "x-xbl-contract-version": "2", "Accept-Language": "en-US", Accept: "application/json" },
  });
  return XL.parseTitles(data || {});
}

// Minutes played per title (userstats MinutesPlayed), in batches of 100
async function fetchPlaytime(t, titleIds) {
  const out = new Map();
  const ids = [...new Set(titleIds.filter((x) => /^\d+$/.test(String(x))).map(String))];
  for (let i = 0; i < ids.length; i += 100) {
    const j = await getJson("https://userstats.xboxlive.com/batch", {
      method: "POST",
      headers: { Authorization: authHeader(t.xbl), "x-xbl-contract-version": "2", "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ arrangebyfield: "xuid", xuids: [String(t.xuid)], stats: ids.slice(i, i + 100).map((id) => ({ name: "MinutesPlayed", titleid: id })) }),
    });
    for (const col of (j && j.statlistscollection) || []) {
      for (const st of col.stats || []) {
        const v = Number(st.value);
        if (st.titleid && isFinite(v) && v > 0) out.set(String(st.titleid), v);
      }
    }
    setMsg(L(`Oynama süreleri alınıyor… (${Math.min(i + 100, ids.length)} / ${ids.length})`, `Loading playtime… (${Math.min(i + 100, ids.length)} / ${ids.length})`));
  }
  return out;
}

async function fetchOwned(t) {
  if (!t.mp) return null;
  const body = {
    maxPageSize: 1000, excludeDuplicates: true, market: MARKET, validityType: "All",
    beneficiaries: [{ identityType: "xuid", identityValue: String(t.xuid), localTicketReference: "xbox-metacritic" }],
  };
  const items = [];
  for (let page = 0; page < 30; page++) {
    const j = await getJson("https://collections.mp.microsoft.com/v7.0/collections/query", {
      method: "POST",
      headers: { Authorization: authHeader(t.mp), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    const got = (j && j.items) || [];
    items.push(...got);
    setMsg(L(`Sahip olunan oyunlar alınıyor… (${items.length} kayıt)`, `Loading owned games… (${items.length} items)`));
    if (!j || !j.continuationToken || !got.length) break;
    body.continuationToken = j.continuationToken;
  }
  const owned = XL.parseCollection(items);
  const ids = owned.map((o) => o.productId);
  const cat = new Map();
  for (let i = 0; i < ids.length; i += 20) {
    const url = `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${ids.slice(i, i + 20).join(",")}&market=${MARKET}&languages=en-us,neutral`;
    const j = await getJson(url, { headers: { Accept: "application/json" } });
    for (const [k, v] of XL.parseCatalog((j && j.Products) || [])) cat.set(k, v);
    setMsg(L(`Oyun adları alınıyor… (${Math.min(i + 20, ids.length)} / ${ids.length})`, `Loading game titles… (${Math.min(i + 20, ids.length)} / ${ids.length})`));
  }
  return owned.map((o) => {
    const c = cat.get(o.productId) || {};
    return { ...o, name: c.name, titleId: c.titleId || o.titleId, img: c.img };
  }).filter((o) => o.name);
}

async function connectXbox() {
  $("btnConnect").disabled = true; $("btnXbox").disabled = true; $("btnFetch").disabled = true;
  try {
    let t = await obtainTokens();
    let played, owned;
    try {
      setMsg(L("Oynadığınız oyunlar alınıyor…", "Loading the games you've played…"));
      played = await fetchPlayed(t);
    } catch (e) {
      if (e.status === 401 || e.status === 403) {
        await store.clear(["xbl"]);
        t = await obtainTokens();
        played = await fetchPlayed(t);
      } else throw e;
    }
    let ownedErr = null;
    try { owned = await fetchOwned(t); } catch (e) { ownedErr = e; owned = null; }
    let minutes = null;
    try { minutes = await fetchPlaytime(t, played.filter((p) => !p.type || p.type === "Game").map((p) => p.id)); } catch (e) { minutes = null; }

    // If the purchase list couldn't be loaded this time, keep the previous one
    const ownedList = owned || S.games.filter((g) => g.source === "xbox" && g.owned)
      .map((g) => ({ productId: g.productId, name: g.name, titleId: g.titleId, img: g.img, acquired: g.acquired }));
    let merged = XL.mergeLibrary(ownedList, played);
    if (minutes) {
      for (const g of merged) { const v = g.titleId && minutes.get(String(g.titleId)); if (v) g.minutes = v; }
      S.sync.totalMinutes = [...minutes.values()].reduce((a, b) => a + b, 0);
      S.sync.playAt = Date.now();
    }
    if (!merged.length) throw new Error(L("Hesapta oyun bulunamadı.", "No games found on this account."));
    const before = new Set(S.games.map((g) => g.id));
    if (!minutes) { const old = new Map(S.games.map((g) => [g.id, g.minutes])); for (const g of merged) if (old.get(g.id)) g.minutes = old.get(g.id); }
    const nHidden = merged.filter((g) => S.hidden[g.id]).length;
    merged = merged.filter((g) => !S.hidden[g.id]);
    const manual = S.games.filter((g) => g.source === "manual");
    S.games = merged.concat(manual);
    S.account = { xuid: t.xuid, gamertag: t.gamertag };
    S.sync.libAt = Date.now();
    await store.set({ account: S.account, games: S.games, sync: S.sync });
    const nOwned = merged.filter((g) => g.owned).length;
    const added = before.size ? merged.filter((g) => !before.has(g.id)).length : 0;
    const nPlayedOnly = merged.filter((g) => !g.owned).length;
    const parts = [
      owned ? L(`Kütüphane yenilendi: ${nOwned} sahip olunan oyun`, `Library refreshed: ${nOwned} owned games`)
        : L(`Satın alınanlar listesi bu sefer alınamadı${ownedErr ? ` (${ownedErr.message})` : ""}, önceki liste korundu: ${nOwned} sahip olunan oyun`,
          `The purchase list couldn't be loaded this time${ownedErr ? ` (${ownedErr.message})` : ""}, so the previous one was kept: ${nOwned} owned games`),
      L(` + ${nPlayedOnly} yalnızca oynanmış oyun (Game Pass, ücretsiz vb.).`, ` + ${nPlayedOnly} played-only games (Game Pass, free-to-play…).`),
      added ? L(` ${added} yeni oyun eklendi.`, ` ${added} new games added.`) : L(" Yeni oyun yok.", " No new games."),
      nHidden ? L(` ${nHidden} gizlenmiş oyun gösterilmedi.`, ` ${nHidden} hidden games were left out.`) : "",
      minutes ? L(` Toplam oynama süren: ${fmtMin(S.sync.totalMinutes)}.`, ` Your total playtime: ${fmtMin(S.sync.totalMinutes)}.`) : "",
    ];
    setMsg(parts.join(""), owned ? "ok" : "err");
    renderAccount();
    render();
    runFetch(false);
  } catch (e) {
    setMsg(e.message || String(e), "err");
  } finally {
    $("btnConnect").disabled = false; $("btnXbox").disabled = false; if (!S.running) $("btnFetch").disabled = false;
  }
}

function loadManual() {
  const lines = $("manualList").value.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, "").trim()).filter(Boolean);
  if (!lines.length) return setMsg(L("Liste boş.", "The list is empty."), "err");
  const append = $("manualAppend").checked;
  const existing = append ? S.games : S.games.filter((g) => g.source === "xbox");
  const seen = new Set(existing.map((g) => XL.normalize(g.name)));
  const added = [];
  for (const name of lines) {
    const k = XL.normalize(name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    added.push({ id: "m:" + k, name, type: "Game", devices: [], img: null, lastPlayed: null, gamePass: false, progress: null, source: "manual" });
  }
  S.games = existing.concat(added);
  store.set({ games: S.games });
  setMsg(L(`${added.length} oyun eklendi. Puanlar getiriliyor…`, `${nGames(added.length)} added. Fetching scores…`), "ok");
  $("setup").classList.add("hidden");
  render();
  runFetch(false);
}

// ---------- Metacritic ----------
async function mcSearch(q) {
  const url = MC + "search/" + encodeURIComponent(q) + "/web?mcoTypeId=13&offset=0&limit=20";
  return XL.parseSearch(await getJson(url, { headers: { Accept: "application/json" } }));
}
async function mcDetail(slug) {
  const data = await getJson(MC + "games/" + encodeURIComponent(slug) + "/web", { headers: { Accept: "application/json" } });
  return data ? XL.parseDetail(data) : null;
}

async function lookup(game) {
  const ov = S.overrides[game.id];
  let best = null, slug = ov;
  if (!slug) {
    const q = XL.cleanTitle(game.name);
    let results = await mcSearch(q);
    best = XL.pickBest(q, game.name, results);
    if (!best && q !== game.name) {
      results = await mcSearch(game.name);
      best = XL.pickBest(q, game.name, results);
    }
    if (!best) return { status: "notfound", ts: Date.now() };
    slug = best.slug;
  }
  const d = await mcDetail(slug);
  if (!d) return { status: "notfound", ts: Date.now(), manual: !!ov, slug };
  return {
    status: "ok",
    slug: d.slug || slug,
    title: d.title || (best && best.title) || slug,
    user: d.user,
    userCount: d.userCount,
    meta: d.meta ?? (best ? best.metascore : null),
    metaCount: d.metaCount || 0,
    year: d.year ?? (best ? best.year : null) ?? null,
    releaseDate: d.releaseDate || null,
    genres: d.genres || [],
    matchScore: best ? best.score : 1,
    manual: !!ov,
    ts: Date.now(),
  };
}

// ---------- HowLongToBeat ----------
// HLTB answers "429 Too Many Requests" after ~60 searches a minute, so every HLTB request
// goes through one spaced-out queue; on a 429 all of them pause and the same request is retried.
const HLTB_GAP_MS = 1300;
const HLTB_PAUSE_MS = 30 * 1000;
let hltbToken = null, hltbTokenAt = 0, hltbTokenP = null;
let hltbNext = 0, hltbPauseUntil = 0;

async function hltbSlot() {
  for (;;) {
    if (S.stop) throw new Error(L("Durduruldu", "Stopped"));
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
      lastErr = new Error(L("HowLongToBeat çok fazla istek dedi (429), bekleniyor", "HowLongToBeat said too many requests (429), waiting"));
      continue;
    }
    if (res.status >= 500) { lastErr = new Error("HTTP " + res.status); await sleep(3000 * (i + 1)); continue; }
    if (res.status === 401 || res.status === 403) { const e = new Error("HTTP " + res.status); e.status = res.status; throw e; }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }
  throw lastErr || new Error(L("HowLongToBeat yanıt vermedi", "HowLongToBeat didn't respond"));
}

async function hltbAuth(force) {
  if (!force && hltbToken && Date.now() - hltbTokenAt < 15 * 60 * 1000) return hltbToken;
  if (!hltbTokenP) {
    hltbTokenP = (async () => {
      const j = await hltbFetch(HLTB + "/init?t=" + Date.now(), { headers: { Accept: "application/json" } });
      if (!j || !j.token) throw new Error(L("HowLongToBeat bağlantı anahtarı alınamadı", "Couldn't get a HowLongToBeat session token"));
      hltbToken = j.token; hltbTokenAt = Date.now();
      return hltbToken;
    })().finally(() => { hltbTokenP = null; });
  }
  return hltbTokenP;
}

async function hltbSearch(q) {
  for (let i = 0; i < 3; i++) {
    const tok = await hltbAuth(i > 0);
    try {
      const j = await hltbFetch(HLTB, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "x-auth-token": tok },
        body: JSON.stringify(XL.hltbBody(q)),
      });
      return XL.parseHltb(j || {});
    } catch (e) {
      if ((e.status === 401 || e.status === 403) && i < 2) continue; // token expired → renew
      throw e;
    }
  }
  return [];
}

async function hltbLookup(game) {
  const m = S.mc[game.id];
  const mcTitle = m && m.status === "ok" && m.title ? m.title : null;
  const year = (m && m.year) || null;
  const clean = XL.cleanTitle(game.name);
  const q = mcTitle || clean;
  let best = XL.pickHltb(q, clean, await hltbSearch(q), year);
  if (!best && clean !== q) best = XL.pickHltb(clean, q, await hltbSearch(clean), year);
  if (!best) return { status: "notfound", ts: Date.now() };
  return {
    status: "ok", id: best.id, title: best.title, year: best.year,
    main: best.main, plus: best.plus, full: best.full, count: best.count,
    matchScore: best.score, ts: Date.now(),
  };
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
async function fetchGame(g, n) {
  if (n.mc) await fetchMc(g);
  if (n.hl) await fetchHl(g);
}

// Metacritic (fast, 5 in parallel) and HowLongToBeat (spaced queue) run as two separate lines.
// A game moves to the HLTB queue after its Metacritic lookup (the Metacritic title and year help matching).
async function runFetch(all) {
  if (S.running) { if (!all) S.pending = true; return; }
  const list = S.games
    .filter((g) => !$("hideApps").checked || !g.type || g.type === "Game")
    .map((g) => ({ g, n: needs(g, all) }))
    .filter((x) => x.n.mc || x.n.hl);
  if (!list.length) {
    setProgress(1, 1, L("Tüm puanlar ve süreler güncel (kayıttan yüklendi).", "All scores and lengths are up to date (loaded from cache)."));
    setTimeout(() => $("progressWrap").classList.add("hidden"), 2500); renderSync(); return;
  }
  S.running = true; S.stop = false;
  $("btnFetch").disabled = true; $("btnStop").classList.remove("hidden");

  const mcQ = list.filter((x) => x.n.mc);
  const hlQ = list.filter((x) => !x.n.mc && x.n.hl);
  const nMc = mcQ.length, nHl = list.filter((x) => x.n.hl).length;
  let mcDone = 0, hlDone = 0, mcActive = 0, sinceSave = 0, lastRender = 0;
  const total = nMc + nHl;
  const progress = () => {
    const parts = [];
    if (nMc) parts.push(`Metacritic ${mcDone}/${nMc}`);
    if (nHl) parts.push(`HowLongToBeat ${hlDone}/${nHl}` + (Date.now() < hltbPauseUntil ? L(" (sınır: kısa bekleme)", " (rate limit: short pause)") : ""));
    setProgress(mcDone + hlDone, total, parts.join(" · "));
    if (++sinceSave >= 15) { sinceSave = 0; store.set({ mc: S.mc, hltb: S.hltb }); }
    if (Date.now() - lastRender > 800) { lastRender = Date.now(); render(); }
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
  S.running = false;
  $("btnFetch").disabled = false; $("btnStop").classList.add("hidden");
  const errs = list.filter(({ g }) => (S.mc[g.id] || {}).status === "error" || (S.hltb[g.id] || {}).status === "error").length;
  setProgress(mcDone + hlDone, total, S.stop ? L("Durduruldu — kalanlar uygulama açılınca kendiliğinden tamamlanır.", "Stopped — the rest will be completed next time the app opens.")
    : errs ? L(`Bitti — ${errs} oyunda bağlantı hatası; uygulama bir sonraki açılışta yalnız onları yeniden dener.`, `Done — connection errors for ${nGames(errs)}; the app retries only those next time it opens.`)
      : L("Bitti. Sonuçlar kaydedildi.", "Done. Results saved."));
  render(); renderSync();
  const again = S.pending && !S.stop;
  S.pending = false;
  S.stop = false;
  if (again) runFetch(false);
}

async function refreshOne(id) {
  const g = S.games.find((x) => x.id === id);
  if (!g) return;
  S.loading.add(id);
  render();
  await fetchGame(g, { mc: true, hl: true });
  S.loading.delete(id);
  await store.set({ mc: S.mc, hltb: S.hltb });
  render();
}

// ---------- UI helpers ----------
function setMsg(text, kind) {
  const el = $("setupMsg");
  el.textContent = text || "";
  el.className = "msg" + (kind ? " " + kind : "");
  setCtrlMsg(text, kind);
}
function setCtrlMsg(text, kind) {
  const el = $("ctrlMsg");
  el.textContent = text || "";
  el.className = "msg" + (kind ? " " + kind : "");
}
function renderSync() {
  const f = (t) => new Date(t).toLocaleString(LOC(), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const parts = [];
  if (S.sync.libAt) parts.push(L(`Xbox kütüphanesi yenilendi: ${f(S.sync.libAt)}`, `Xbox library refreshed: ${f(S.sync.libAt)}`));
  if (S.sync.fetchAt) parts.push(L(`tüm puanlar elle yenilendi: ${f(S.sync.fetchAt)}`, `all scores refreshed manually: ${f(S.sync.fetchAt)}`));
  parts.push(L("Puanlar 14, süreler 30 günde bir, uygulama açılınca kendiliğinden yenilenir.", "Scores refresh every 14 days and lengths every 30 days, automatically when the app opens."));
  $("syncInfo").textContent = S.games.length ? parts.join(" · ") : "";
}
function setProgress(done, total, text) {
  $("progressWrap").classList.remove("hidden");
  $("progressBar").style.width = (total ? (100 * done) / total : 100) + "%";
  $("progressText").textContent = text || `${done} / ${total}`;
}
function renderAccount() {
  const a = S.account;
  $("account").textContent = a && a.gamertag ? a.gamertag : a ? L("Xbox hesabı bağlı", "Xbox account connected") : L("Bağlı hesap yok", "No account connected");
}

// small notifications, optionally with an "Undo" button
function toast(text, opts = {}) {
  const el = document.createElement("div");
  el.className = "toast" + (opts.kind ? " " + opts.kind : "");
  el.innerHTML = `<span>${esc(text)}</span>${opts.undo ? `<button class="btn ghost sm">${L("Geri al", "Undo")}</button>` : ""}`;
  const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 250); };
  if (opts.undo) el.querySelector("button").onclick = () => { opts.undo(); close(); };
  $("toasts").appendChild(el);
  setTimeout(close, opts.ms || (opts.undo ? 7000 : 3500));
}

// a short burst of confetti (skipped when the user prefers reduced motion)
function confetti() {
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = document.createElement("canvas");
  cv.className = "confetti";
  cv.width = innerWidth; cv.height = innerHeight;
  document.body.appendChild(cv);
  const ctx = cv.getContext("2d");
  const colors = ["#2fd16b", "#ffc21f", "#6cb6ff", "#ff6b8b", "#ffffff", "#b388ff"];
  const P = Array.from({ length: 150 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.35, y: innerHeight * 0.32,
    vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 15 - 4, s: 5 + Math.random() * 6,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35, c: colors[(Math.random() * colors.length) | 0],
  }));
  const t0 = performance.now();
  (function frame(t) {
    const k = (t - t0) / 1800;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of P) {
      p.vy += 0.45; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k * k); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
    }
    if (k < 1) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

// ---- icons ----
const ICON = {
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-7.5-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.9c0 6-7.5 10.6-7.5 10.6z"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/></svg>',
  hide: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.3-2.3 3.5M6.1 6.6C4.3 7.9 3 9.8 2.5 12c1 2.5 4.5 7 9.5 7 1.7 0 3.2-.5 4.5-1.2"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

function userClass(v) { return v == null ? "s-none" : v >= 7.5 ? "s-green" : v >= 5 ? "s-yellow" : "s-red"; }
function metaClass(v) { return v == null ? "s-none" : v >= 75 ? "s-green" : v >= 50 ? "s-yellow" : "s-red"; }
const DEV = { XboxSeries: "Series X|S", XboxOne: "One", PC: "PC", Win32: "PC", Xbox360: "360", Mobile: "Mobile" };

const mark = (g) => S.marks[g.id] || {};
// launched on Xbox at least once (any trace)
const touched = (g) => !!(g.lastPlayed || g.played || g.minutes || g.progress);
// played according to the rule (manual marks always win)
function autoPlayed(g) {
  const R = S.settings;
  if (!R.rule) return touched(g);
  const h = Number(R.minHours) || 0, p = Number(R.minPct) || 0;
  const byTime = h > 0 ? (g.minutes || 0) >= h * 60 : (g.minutes || 0) > 0;
  const byAch = p > 0 ? (g.progress || 0) >= p : (g.progress || 0) > 0;
  return byTime || byAch;
}
function isPlayed(g) {
  const mk = mark(g);
  if (mk.played) return true;
  if (mk.unplayed) return false;
  return autoPlayed(g);
}
async function setMark(id, patch) {
  const m = { ...(S.marks[id] || {}), ...patch };
  for (const k of Object.keys(m)) if (m[k] == null || m[k] === "" || m[k] === false) delete m[k];
  if (Object.keys(m).length) S.marks[id] = m; else delete S.marks[id];
  await store.set({ marks: S.marks });
}
async function toggleMark(id, key) {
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
  render();
  if (window.Home) window.Home.render(true);
  if (key === "later" && m.later) document.querySelectorAll(`[data-id="${CSS.escape(id)}"] .ib.heart`).forEach((b) => b.classList.add("pop"));
  if (key === "played" && m.played) {
    confetti();
    const g = S.games.find((x) => x.id === id);
    if (g) toast(L(`“${g.name}” oynadıklarına eklendi. Tebrikler! 🎉`, `“${g.name}” added to your played games. Nice! 🎉`), { kind: "ok" });
  }
}

function yearFor(g) {
  const m = S.mc[g.id], h = S.hltb[g.id];
  return (m && m.status === "ok" && m.year) || (h && h.status === "ok" && h.year) || null;
}
const fmtH = (v) => (v == null ? "–" : v >= 10 ? String(Math.round(v)) : (Math.round(v * 2) / 2).toLocaleString(LOC()));
function fmtMin(min) {
  if (!min) return "";
  if (min < 60) return `${min} ${L("dk", "min")}`;
  const h = min / 60;
  return (h < 10 ? (Math.round(h * 10) / 10).toLocaleString(LOC()) : Math.round(h).toLocaleString(LOC())) + " " + HU();
}
// the main HLTB value shown in the table: main + extras (else main story)
function hltbVal(g) {
  const h = S.hltb[g.id];
  return h && h.status === "ok" ? h.plus ?? h.main ?? h.full ?? null : null;
}
// Xbox covers are large; ask for a size that fits the screen
function imgUrl(u, px) {
  if (!u) return null;
  u = u.replace(/^http:/, "https:");
  if (/store-images\.s-microsoft\.com/.test(u) && !/[?&]w=/.test(u)) u += (u.includes("?") ? "&" : "?") + `w=${px}&h=${px}`;
  return u;
}
// a stable hue per title, for coloured placeholders when a game has no cover
const hueOf = (s) => { let h = 7; for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
const initials = (n) => String(n || "?").replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

function hltbTip(h) {
  return `HowLongToBeat · ${h.title}${h.year ? " (" + h.year + ")" : ""}\n${L("Ana hikâye", "Main story")}: ${fmtH(h.main)} ${HU()}\n${L("Ana + ekstra", "Main + extras")}: ${fmtH(h.plus)} ${HU()}\n${L("%100 (tamamlayıcı)", "Completionist")}: ${fmtH(h.full)} ${HU()}`;
}
function hltbCell(g) {
  const h = S.hltb[g.id];
  if (!h) return S.running ? '<span class="muted">…</span>' : "";
  if (h.status === "error") return `<span class="muted" data-tip="${esc(L("HowLongToBeat hatası: ", "HowLongToBeat error: ") + h.error + L("\nUygulama bir sonraki açılışta yeniden dener.", "\nThe app will retry next time it opens."))}">${L("hata", "error")}</span>`;
  if (h.status !== "ok") return `<span class="muted" data-tip="${esc(L("HowLongToBeat'te eşleşme bulunamadı", "No match on HowLongToBeat"))}">—</span>`;
  if (h.main == null && h.plus == null && h.full == null) return `<span class="muted" data-tip="${esc("HowLongToBeat: " + h.title + L("\nHenüz süre girilmemiş", "\nNo times submitted yet"))}">?</span>`;
  return `<a class="hlt" href="https://howlongtobeat.com/game/${encodeURIComponent(h.id)}" target="_blank" rel="noopener" data-tip="${esc(hltbTip(h))}">
    <span><b>${fmtH(h.plus ?? h.main)}</b><i>${h.plus != null ? L("ana+ekstra", "main+extras") : L("ana hikâye", "main story")}</i></span>
    <span class="full"><b>${fmtH(h.full)}</b><i>${pctS(100)}</i></span></a>`;
}
function ruleText() {
  return L(`ayar: ${S.settings.minHours} sa ya da %${S.settings.minPct} başarım`, `setting: ${S.settings.minHours} h or ${S.settings.minPct}% achievements`);
}
function mineCell(g) {
  const last = g.lastPlayed ? dateS(g.lastPlayed) : "";
  const rating = mark(g).rating;
  const tip = [g.minutes ? L(`Xbox'ta oynama süren: ${fmtMin(g.minutes)}`, `Your playtime on Xbox: ${fmtMin(g.minutes)}`) : L("Xbox bu oyun için oynama süresi vermedi", "Xbox didn't report playtime for this game"),
    g.progress != null ? L(`Başarım: %${g.progress}`, `Achievements: ${g.progress}%`) : "", last ? L(`Son oynama: ${last}`, `Last played: ${last}`) : "",
    rating ? L(`Senin puanın: ${rating}/10`, `Your rating: ${rating}/10`) : "",
    mark(g).played ? L("Elle “oynadım” işaretli", "Manually marked as played") : mark(g).unplayed ? L("Elle “oynamadım” işaretli", "Manually marked as not played")
      : touched(g) && !isPlayed(g) ? L(`Az oynandığı için oynanmış sayılmıyor (${ruleText()})`, `Not counted as played because it was barely played (${ruleText()})`) : ""].filter(Boolean).join("\n");
  const sub = [g.progress != null ? pctS(g.progress) : "", last].filter(Boolean).join(" · ");
  const bar = g.progress != null ? `<div class="pbar"><i style="width:${Math.max(0, Math.min(100, g.progress))}%"></i></div>` : "";
  const star = rating ? `<span class="myr ${userClass(rating)}">★ ${rating}</span>` : "";
  if (g.minutes) return `<div class="mine" data-tip="${esc(tip)}"><b>${fmtMin(g.minutes)}</b><small>${esc(sub)}</small>${bar}${star}</div>`;
  if (last || g.progress != null || star) return `<div class="mine" data-tip="${esc(tip)}"><small>${esc(sub)}</small>${bar}${star}</div>`;
  if (mark(g).played) return `<span class="tag mk-played">✓ ${L("oynadım", "played")}</span>`;
  return "";
}
function playTag(g) {
  const mk = mark(g);
  if (mk.played) return `<span class="tag mk-played">✓ ${L("oynadım", "played")}</span>`;
  if (mk.unplayed) return `<span class="tag mk-unplayed">${L("oynamadım", "not played")}</span>`;
  if (touched(g) && !isPlayed(g)) return `<span class="tag light" data-tip="${esc(L("Xbox'ta açılmış ama az oynanmış; Ayarlar'daki kurala göre oynanmamış sayılıyor", "Launched on Xbox but barely played; it doesn't count as played under the rule in Settings"))}">${L("az oynandı", "barely played")}</span>`;
  return "";
}
function scoreCell(g) {
  const m = S.mc[g.id];
  if (S.loading.has(g.id) || (m && m.status === "loading")) return `<span class="score u s-wait">⟳</span>`;
  if (!m) return `<span class="score u s-wait">…</span>`;
  if (m.status === "error") return `<span class="score u s-err" data-tip="${esc(m.error)}">${L("hata", "error")}</span>`;
  if (m.status === "notfound") return `<span class="score u s-none" data-tip="${esc(L("Metacritic'te eşleşme bulunamadı. ⋯ menüsünden düzeltebilirsiniz.", "No match on Metacritic. You can fix it from the ⋯ menu."))}">${L("yok", "n/a")}</span>`;
  if (m.user == null) return `<span class="score u s-none" data-tip="${esc(L("Henüz yeterli kullanıcı oyu yok", "Not enough user ratings yet"))}">tbd</span>`;
  return `<span class="score u ${userClass(m.user)}" data-tip="${esc(L(`Metacritic kullanıcı puanı\n${nf(m.userCount || 0)} oy`, `Metacritic user score\n${nf(m.userCount || 0)} ratings`))}">${nf(m.user, 1)}</span>`;
}
function tagsHtml(g) {
  const devs = [...new Set((g.devices || []).map((d) => DEV[d]).filter(Boolean))];
  return devs.map((d) => `<span class="tag">${esc(d)}</span>`).join("") +
    (g.gamePass && g.owned !== false ? `<span class="tag gp">Game Pass</span>` : "") +
    (g.owned === false ? `<span class="tag np">${L("Game Pass / ücretsiz", "Game Pass / free")}</span>` : "") + playTag(g);
}
const heartBtn = (g) => `<button class="ib heart${mark(g).later ? " on" : ""}" data-act="later" title="${esc(mark(g).later ? L("Sonra oynama listesinden çıkar", "Remove from play later") : L("Sonra oynama listesine ekle", "Add to play later"))}">${ICON.heart}</button>`;
const dotsBtn = () => `<button class="ib dots" data-act="menu" title="${esc(L("Diğer işlemler", "More actions"))}">${ICON.dots}</button>`;

function sortVal(g, key) {
  const m = S.mc[g.id] || {};
  switch (key) {
    case "name": return g.name.toLowerCase();
    case "user": return m.status === "ok" ? m.user : null;
    case "userCount": return m.status === "ok" && m.userCount ? m.userCount : null;
    case "meta": return m.status === "ok" ? m.meta : null;
    case "year": return yearFor(g);
    case "hltb": return hltbVal(g);
    case "mine": return g.minutes || null;
    case "mine_rating": return mark(g).rating || null;
    case "lastPlayed": return g.lastPlayed ? Date.parse(g.lastPlayed) : mark(g).played || null;
    case "acquired": return g.acquired ? Date.parse(g.acquired) : null;
    case "progress": return g.progress;
    default: return null;
  }
}

const FILTER_IDS = ["device", "ownership", "genre", "minUser", "min100", "hideNoScore", "gpOnly", "minHours", "maxHours"];
function filtersActive() {
  return !!$("q").value || ["device", "ownership", "genre"].some((id) => $(id).value) || ["minUser", "minHours", "maxHours"].some((id) => Number($(id).value))
    || ["min100", "hideNoScore", "gpOnly"].some((id) => $(id).checked);
}
function filtered(view = S.view) {
  const q = XL.normalize($("q").value);
  const dev = $("device").value;
  const genre = $("genre").value;
  const min100 = $("min100").checked;
  const hideNo = $("hideNoScore").checked;
  const hideApps = $("hideApps").checked;
  const gpOnly = $("gpOnly").checked;
  const own = $("ownership").value;
  const maxH = Number($("maxHours").value) || 0;
  const minH = Number($("minHours").value) || 0;
  const minU = Number($("minUser").value) || 0;
  ["minHours", "minUser", "genre", "device", "ownership"].forEach((id) => $(id).classList.toggle("on", !!$(id).value && $(id).value !== "0"));
  return S.games.filter((g) => {
    if (view === "later" && !mark(g).later) return false;
    if (view === "played" && !isPlayed(g)) return false;
    if (view === "unplayed" && isPlayed(g)) return false;
    if (own === "owned" && g.owned === false) return false;
    if (own === "notowned" && g.owned !== false) return false;
    const m = S.mc[g.id] || {};
    if (hideApps && g.type && g.type !== "Game") return false;
    if (q && !XL.normalize(g.name + " " + (m.title || "")).includes(q)) return false;
    if (dev) {
      const ds = g.devices || [];
      if (dev === "PC" ? !(ds.includes("PC") || ds.includes("Win32")) : !ds.includes(dev)) return false;
    }
    if (genre && !(Array.isArray(m.genres) && m.genres.includes(genre))) return false;
    if (gpOnly && !g.gamePass) return false;
    if (hideNo && !(m.status === "ok" && m.user != null)) return false;
    if (minU && !(m.status === "ok" && m.user != null && m.user >= minU)) return false;
    if (min100 && !(m.status === "ok" && (m.userCount || 0) >= 100)) return false;
    if (maxH) { const v = hltbVal(g); if (v == null || v > maxH) return false; }
    if (minH) { const v = hltbVal(g); if (v == null || v < minH) return false; }
    return true;
  });
}

// genre list for the filter (rebuilt only when it changes)
let genreKey = "";
function renderGenres() {
  const cnt = new Map();
  for (const g of S.games) {
    const m = S.mc[g.id];
    if (m && m.status === "ok" && Array.isArray(m.genres)) for (const x of m.genres) cnt.set(x, (cnt.get(x) || 0) + 1);
  }
  const arr = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const key = I18N.lang + "|" + arr.map((x) => x.join(":")).join(",");
  const sel = $("genre");
  sel.classList.toggle("hidden", !arr.length);
  if (key === genreKey) return;
  genreKey = key;
  const cur = sel.value || sel.dataset.want || "";
  sel.innerHTML = `<option value="">${L("Tüm türler", "All genres")}</option>` + arr.map(([n, c]) => `<option value="${esc(n)}">${esc(n)} (${c})</option>`).join("");
  if (cur && cnt.has(cur)) { sel.value = cur; delete sel.dataset.want; }
}

function sorted(list) {
  const { key, dir } = S.sort;
  const sign = dir === "asc" ? 1 : -1;
  return list.slice().sort((a, b) => {
    const va = sortVal(a, key), vb = sortVal(b, key);
    if (va == null && vb == null) return a.name.localeCompare(b.name, LOC());
    if (va == null) return 1;     // empty values always last
    if (vb == null) return -1;
    if (va < vb) return -sign;
    if (va > vb) return sign;
    const ca = (S.mc[a.id] || {}).userCount || 0, cb = (S.mc[b.id] || {}).userCount || 0;
    return cb - ca;
  });
}

// A match is suspicious when Metacritic's page is much older than anything the Xbox store sells for
// current consoles/PC (e.g. "Call of Duty®" matching the 2003 original). Shown as a hint, never changed.
function suspicious(g) {
  const m = S.mc[g.id];
  if (!m || m.status !== "ok" || m.manual || !m.year) return false;
  const ds = g.devices || [];
  const legacy = ds.includes("Xbox360") || ds.includes("Xbox");
  return m.year < 2005 && !legacy && g.owned !== false;
}
function rowHtml(g) {
  const m = S.mc[g.id] || {};
  const ok = m.status === "ok";
  let sub = "";
  const sus = suspicious(g);
  if (ok && m.title && (sus || XL.normalize(m.title) !== XL.normalize(XL.cleanTitle(g.name)))) {
    const weak = sus || (!m.manual && m.matchScore != null && m.matchScore < 0.75);
    const tip = sus ? L(`Bu Metacritic sayfası ${m.year} yılına ait; yanlış oyunla eşleşmiş olabilir. ⋯ → Metacritic eşleşmesini düzelt.`, `This Metacritic page is from ${m.year}; it may be the wrong game. ⋯ → Fix the Metacritic match.`) : "";
    sub = `<div class="gmeta"${tip ? ` data-tip="${esc(tip)}"` : ""}>${weak ? '<span class="warn">≈ </span>' : "→ "}Metacritic: ${esc(m.title)}${sus ? ` (${m.year})` : ""}${m.manual ? L(" (elle)", " (manual)") : ""}</div>`;
  }
  const src = imgUrl(g.img, 144);
  const img = src ? `<img class="cover" loading="lazy" src="${esc(src)}" alt="">` : `<div class="cover phc" style="--h:${hueOf(g.name)}">${esc(initials(g.name))}</div>`;
  const cnt = ok && m.userCount ? `<span class="cnt${m.userCount < 100 ? " low" : ""}">${nf(m.userCount)}</span>` : "";
  const meta = ok && m.meta != null ? `<span class="score ${metaClass(m.meta)}">${m.meta}</span>` : ok ? '<span class="muted">—</span>' : "";
  const note = mark(g).note ? `<span class="tag note" data-tip="${esc(mark(g).note)}">✎ ${L("not", "note")}</span>` : "";
  return `<tr data-id="${esc(g.id)}" class="openable">
    <td class="c-img">${img}</td>
    <td><div class="gname">${esc(g.name)}</div>${sub}<div class="gmeta">${tagsHtml(g)}${note}</div></td>
    <td class="num">${scoreCell(g)}</td>
    <td class="num">${cnt}</td>
    <td class="num">${meta}</td>
    <td class="num muted">${yearFor(g) || ""}</td>
    <td class="num">${hltbCell(g)}</td>
    <td class="num">${mineCell(g)}</td>
    <td class="acts">${heartBtn(g)}${dotsBtn()}</td>
  </tr>`;
}

function cardHtml(g) {
  const m = S.mc[g.id] || {};
  const ok = m.status === "ok";
  const h = S.hltb[g.id];
  const src = imgUrl(g.img, 400);
  const cover = src ? `<img loading="lazy" src="${esc(src)}" alt="">` : `<div class="ph phc" style="--h:${hueOf(g.name)}">${esc(initials(g.name))}</div>`;
  const meta = ok && m.meta != null ? `<span class="meta ${metaClass(m.meta)}" data-tip="${esc(L("Metascore (eleştirmen)", "Metascore (critics)"))}">${m.meta}</span>` : "";
  const hl = h && h.status === "ok" && (h.plus ?? h.main ?? h.full) != null
    ? `<span data-tip="${esc(hltbTip(h))}">${ICON.clock.replace("<svg", '<svg style="width:13px;height:13px;vertical-align:-2px"')} <b>${fmtH(h.plus ?? h.main)}</b> ${HU()} <span class="muted">· ${pctS(100)} ${fmtH(h.full)}</span></span>`
    : `<span class="muted">${h && h.status === "error" ? L("HLTB hatası", "HLTB error") : ""}</span>`;
  const year = yearFor(g);
  const r = mark(g).rating;
  const mine = g.minutes ? `<span class="me">${L("Oynadın", "Played")} <b>${fmtMin(g.minutes)}</b></span>` : g.lastPlayed ? `<span>${L("Son", "Last")}: ${dateS(g.lastPlayed)}</span>` : "<span></span>";
  return `<article class="card openable" data-id="${esc(g.id)}">
    <div class="cv">${cover}${dotsBtn()}${heartBtn(g)}<div class="over">${scoreCell(g)}${meta}</div></div>
    <div class="cb">
      <h3 title="${esc(g.name)}">${esc(g.name)}</h3>
      <div class="line">${hl}<span>${year || ""}</span></div>
      <div class="line">${mine}${r ? `<span class="myr ${userClass(r)}">★ ${r}</span>` : g.progress != null ? `<span>${pctS(g.progress)}</span>` : ""}</div>
      <div class="tags">${tagsHtml(g)}</div>
    </div>
  </article>`;
}

function renderStats() {
  const games = S.games.filter((g) => !g.type || g.type === "Game");
  const owned = games.filter((g) => g.owned !== false).length;
  const nLater = S.games.filter((g) => mark(g).later).length;
  const nPlayed = games.filter(isPlayed).length;
  const nUnplayed = games.length - nPlayed;
  const nManual = games.filter((g) => mark(g).played || mark(g).unplayed).length;
  const nLight = games.filter((g) => touched(g) && !isPlayed(g) && !mark(g).unplayed).length;
  const nUnOwned = games.filter((g) => !isPlayed(g) && g.owned !== false).length;
  $("stGames").textContent = games.length ? nf(games.length) : "–";
  $("stGamesSub").textContent = games.length ? L(`${owned} sahip olunan · ${games.length - owned} Game Pass / ücretsiz`, `${owned} owned · ${games.length - owned} Game Pass / free`) : "";
  const tm = S.sync.totalMinutes || S.games.reduce((a, g) => a + (g.minutes || 0), 0);
  $("stPlay").textContent = tm ? fmtMin(tm) : "–";
  $("stPlaySub").textContent = tm ? L(`≈ ${nf(tm / 60 / 24)} gün · Xbox verisi`, `≈ ${nf(tm / 60 / 24)} days · from Xbox`) : L("Görmek için “Xbox'tan yenile”ye basın", "Press “Refresh from Xbox” to see it");
  $("stPlayed").textContent = nf(nPlayed);
  const manualS = nManual ? L(` · ${nManual} elle`, ` · ${nManual} manual`) : "";
  $("stPlayedSub").textContent = (S.settings.rule ? L(`en az ${S.settings.minHours} sa ya da %${S.settings.minPct} başarım`, `at least ${S.settings.minHours} h or ${S.settings.minPct}% achievements`) : L("Xbox'ta açılan her oyun", "every game launched on Xbox")) + manualS;
  $("stUnplayed").textContent = nf(nUnplayed);
  $("stUnplayedSub").textContent = L(`${nUnOwned} satın alınmış`, `${nUnOwned} purchased`) + (nLight ? L(` · ${nLight} az oynanmış`, ` · ${nLight} barely played`) : "");
  $("stLater").textContent = nf(nLater);
  $("vAll").innerHTML = `${L("Tüm oyunlar", "All games")} <span class="n">${games.length}</span>`;
  $("vUnplayed").innerHTML = `${L("Oynamadıklarım", "Not played")} <span class="n">${nUnplayed}</span>`;
  $("vLater").innerHTML = `${ICON.heart.replace("<svg", '<svg style="width:14px;height:14px"')} ${L("Sonra oyna", "Play later")} <span class="n">${nLater}</span>`;
  $("vPlayed").innerHTML = `${L("Oynadıklarım", "Played")} <span class="n">${nPlayed}</span>`;
  document.querySelectorAll("#views button").forEach((b) => b.classList.toggle("active", b.dataset.view === S.view));
  document.querySelectorAll(".stat[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === S.view));
  return { nLater };
}

function render() {
  const { nLater } = renderStats();
  renderGenres();
  $("btnResetFilters").classList.toggle("hidden", !filtersActive());
  // don't re-render the panel while the user is typing a note
  if (S.drawerId && !(document.activeElement && document.activeElement.id === "drNote")) renderDrawer();
  const statsMode = S.view === "stats";
  document.body.classList.toggle("stats-mode", statsMode);
  if (window.Home) window.Home.render();
  $("statsView").classList.toggle("hidden", !statsMode);
  if (statsMode) {
    $("stats").textContent = "";
    if (window.StatsPage) window.StatsPage.render();
    return;
  }
  const rows = sorted(filtered());
  const grid = S.layout === "grid";
  $("listView").classList.toggle("hidden", grid);
  $("gridView").classList.toggle("hidden", !grid);
  document.querySelectorAll("#layout button").forEach((b) => b.classList.toggle("active", b.dataset.layout === S.layout));
  $("sortSel").value = S.sort.key;
  $("sortDir").classList.toggle("asc", S.sort.dir === "asc");
  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.classList.toggle("sorted", th.dataset.sort === S.sort.key);
    th.classList.toggle("asc", th.dataset.sort === S.sort.key && S.sort.dir === "asc");
  });
  if (grid) $("gridView").innerHTML = rows.map(cardHtml).join("");
  else $("tbody").innerHTML = rows.map(rowHtml).join("");

  let emptyMsg = "";
  if (!S.games.length) emptyMsg = L("Henüz oyun yok. Sağ üstteki ⋯ menüsünden “Xbox bağlantısı”nı açıp hesabınızı bağlayın ya da bir liste yapıştırın.", "No games yet. Open “Xbox connection” from the ⋯ menu at the top right to connect your account, or paste a list.");
  else if (S.view === "later" && !nLater) emptyMsg = L("Sonra oynama listeniz boş. Bir oyunu eklemek için yanındaki ♡ düğmesine basın.", "Your play-later list is empty. Press ♡ next to a game to add it.");
  else if (!rows.length) emptyMsg = L("Seçili sekme ve filtrelere uyan oyun yok.", "No games match the selected tab and filters.");
  $("empty").textContent = emptyMsg;
  $("empty").classList.toggle("hidden", !emptyMsg);
  if (!rows.length) { $("listView").classList.add("hidden"); $("gridView").classList.add("hidden"); }

  const scored = rows.filter((g) => (S.mc[g.id] || {}).status === "ok" && S.mc[g.id].user != null).length;
  const nh = rows.filter((g) => (S.hltb[g.id] || {}).status === "ok").length;
  const nfd = rows.filter((g) => (S.mc[g.id] || {}).status === "notfound").length;
  $("stats").textContent = S.games.length ? L(`${rows.length} oyun · ${scored} puanlı · ${nh} süreli${nfd ? ` · ${nfd} eşleşmedi` : ""}`, `${nGames(rows.length)} · ${scored} scored · ${nh} with length${nfd ? ` · ${nfd} unmatched` : ""}`) : "";
}

// ---------- Game detail panel ----------
function openDrawer(id) {
  if (!S.games.find((g) => g.id === id)) return;
  S.drawerId = id;
  renderDrawer();
  $("drawer").classList.remove("hidden"); $("drawerBg").classList.remove("hidden");
  $("drawer").setAttribute("aria-hidden", "false");
  requestAnimationFrame(() => { $("drawer").classList.add("open"); $("drawerBg").classList.add("open"); });
  $("drawer").scrollTop = 0;
}
function closeDrawer() {
  if (!S.drawerId) return;
  S.drawerId = null;
  $("drawer").classList.remove("open"); $("drawerBg").classList.remove("open");
  $("drawer").setAttribute("aria-hidden", "true");
  setTimeout(() => { if (!S.drawerId) { $("drawer").classList.add("hidden"); $("drawerBg").classList.add("hidden"); } }, 220);
}
function similarGames(g) {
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
function renderDrawer() {
  const g = S.games.find((x) => x.id === S.drawerId);
  if (!g) return closeDrawer();
  const m = S.mc[g.id] || {}, ok = m.status === "ok";
  const h = S.hltb[g.id] || {}, hok = h.status === "ok";
  const mk = mark(g);
  const src = imgUrl(g.img, 480);
  const cover = src ? `<img src="${esc(src)}" alt="">` : `<div class="ph phc" style="--h:${hueOf(g.name)}">${esc(initials(g.name))}</div>`;
  const yourH = g.minutes ? g.minutes / 60 : null;

  // HLTB scale with your playtime marked
  let hl = `<p class="muted">${hok ? L("HowLongToBeat'te bu oyun için süre yok.", "No times on HowLongToBeat for this game.") : h.status === "notfound" ? L("HowLongToBeat'te eşleşme bulunamadı.", "No match on HowLongToBeat.") : L("Süre henüz yüklenmedi.", "Length not loaded yet.")}</p>`;
  if (hok && (h.main || h.plus || h.full)) {
    const max = Math.max(h.full || 0, h.plus || 0, h.main || 0, yourH || 0) * 1.08;
    const rowB = (lbl, v, cls) => v ? `<div class="hlr"><span>${lbl}</span><div class="hltrack"><i class="${cls}" style="width:${(v / max) * 100}%"></i></div><b>${fmtH(v)} ${HU()}</b></div>` : "";
    let verdict = "";
    if (yourH && h.main) {
      const r = yourH / h.main;
      verdict = r < 0.25 ? L(`Ana hikâyenin yalnızca %${Math.round(r * 100)} kadarı kadar oynadın. Daha yolun başındasın.`, `You've played only ${Math.round(r * 100)}% of the main story's length. Just getting started.`)
        : r < 0.9 ? L(`Ana hikâye süresinin %${Math.round(r * 100)} kadarını oynadın.`, `You've played ${Math.round(r * 100)}% of the main story's length.`)
          : r < 1 ? L("Ana hikâye süresine çok yaklaştın; sonu görünüyor.", "You're very close to the main story's length; the end is in sight.")
          : h.full && yourH > h.full ? L(`%100 süresini bile ${nf(yourH / h.full, 1)} kat aştın. Bu bir aşk hikâyesi.`, `You've gone ${nf(yourH / h.full, 1)}× past even the completionist time. That's love.`)
            : L("Ana hikâye süresini geçtin; büyük ihtimalle bitirdin.", "You're past the main story's length, so you've likely finished it.");
    }
    hl = `<div class="hlbox">${rowB(L("Ana hikâye", "Main story"), h.main, "a")}${rowB(L("Ana + ekstra", "Main + extras"), h.plus, "b")}${rowB(L("%100", "Completionist"), h.full, "c")}${yourH ? rowB(L("Sen", "You"), yourH, "you") : ""}</div>${verdict ? `<p class="dv-note">${verdict}</p>` : ""}`;
  }
  const ach = g.ach && g.ach.total ? L(`${g.ach.cur} / ${g.ach.total} başarım · ${nf(g.ach.gs)} / ${nf(g.ach.gsTotal)} G`, `${g.ach.cur} / ${g.ach.total} achievements · ${nf(g.ach.gs)} / ${nf(g.ach.gsTotal)} G`) : "";
  const facts = [
    [L("Çıkış", "Released"), m.releaseDate ? dateS(m.releaseDate) : yearFor(g) || "–"],
    g.acquired ? [L("Satın alındı", "Purchased"), dateS(g.acquired)] : null,
    g.lastPlayed ? [L("Son oynama", "Last played"), dateS(g.lastPlayed)] : null,
    [L("Oynama süren", "Your playtime"), g.minutes ? fmtMin(g.minutes) : "–"],
    g.progress != null ? [L("Başarımlar", "Achievements"), `<span class="pbar wide"><i style="width:${Math.min(100, g.progress)}%"></i></span> ${pctS(g.progress)}${ach ? `<small>${ach}</small>` : ""}`] : null,
    ok && m.metaCount ? [L("Eleştirmen", "Critic reviews"), nf(m.metaCount)] : null,
  ].filter(Boolean);
  const rating = mk.rating || 0;
  const stars = Array.from({ length: 10 }, (_, i) => `<button type="button" data-rate="${i + 1}" class="${i < rating ? "on " + userClass(rating) : ""}">${i + 1}</button>`).join("");
  const sim = similarGames(g);
  const links = [
    ok && m.slug ? `<a class="btn ghost sm" href="https://www.metacritic.com/game/${esc(m.slug)}/" target="_blank" rel="noopener">${ICON.ext}Metacritic</a>` : "",
    hok ? `<a class="btn ghost sm" href="https://howlongtobeat.com/game/${encodeURIComponent(h.id)}" target="_blank" rel="noopener">${ICON.ext}HowLongToBeat</a>` : "",
    g.productId ? `<a class="btn ghost sm" href="https://www.xbox.com/games/store/x/${esc(g.productId)}" target="_blank" rel="noopener">${ICON.ext}Xbox Store</a>` : "",
  ].join("");
  const played = isPlayed(g);
  $("drawer").innerHTML = `<div class="dr" data-id="${esc(g.id)}">
    <button class="ib dr-x" data-dr="close" title="${esc(L("Kapat (Esc)", "Close (Esc)"))}">${ICON.close}</button>
    <div class="dr-top">
      <div class="dr-cv">${cover}</div>
      <div class="dr-h">
        <h2>${esc(g.name)}</h2>
        ${ok && m.title && XL.normalize(m.title) !== XL.normalize(XL.cleanTitle(g.name)) ? `<div class="muted sm">Metacritic: ${esc(m.title)}</div>` : ""}
        ${suspicious(g) ? `<div class="warnbox">≈ ${L(`Metacritic sayfası ${m.year} yılına ait; yanlış oyunla eşleşmiş olabilir.`, `The Metacritic page is from ${m.year}; it may be the wrong game.`)} <a class="gl" data-dr="fix">${L("Düzelt", "Fix it")}</a></div>` : ""}
        <div class="gmeta">${tagsHtml(g)}</div>
        ${ok && m.genres && m.genres.length ? `<div class="dr-genres">${m.genres.map((x) => `<span>${esc(x)}</span>`).join("")}</div>` : ""}
      </div>
    </div>
    <div class="dr-scores">
      <div><span class="k">${L("Kullanıcı", "Users")}</span>${scoreCell(g)}<small>${ok && m.userCount ? L(`${nf(m.userCount)} oy`, `${nf(m.userCount)} ratings`) : ""}</small></div>
      <div><span class="k">Metascore</span>${ok && m.meta != null ? `<span class="score ${metaClass(m.meta)}">${m.meta}</span>` : '<span class="muted">—</span>'}<small>${ok && m.meta != null && m.user != null ? (m.user * 10 - m.meta >= 8 ? L("oyuncular daha çok sevmiş", "players liked it more") : m.meta - m.user * 10 >= 8 ? L("eleştirmenler daha çok sevmiş", "critics liked it more") : L("iki taraf hemfikir", "both agree")) : ""}</small></div>
      <div class="dr-my"><span class="k">${L("Senin puanın", "Your rating")}</span><div class="rate">${stars}</div><small>${rating ? L("aynı sayıya tekrar basınca silinir", "press the same number again to clear") : L("bu oyuna sen kaç verirsin?", "how would you rate it?")}</small></div>
    </div>
    <div class="dr-acts">
      <button class="btn sm${played ? " on" : ""}" data-dr="${mk.played ? "played" : mk.unplayed ? "unplayed" : played ? "unplayed" : "played"}" title="${esc(played ? L("Tıklayınca oynamadım sayılır", "Click to count it as not played") : L("Tıklayınca oynadım olarak işaretlenir", "Click to mark it as played"))}">${played ? `${ICON.check}${L("Oynadım", "Played")}${mk.played ? L(" (elle)", " (manual)") : ""}` : `${mk.unplayed ? "✕ " + L("Oynamadım (elle)", "Not played (manual)") : `${ICON.check}${L("Oynadım olarak işaretle", "Mark as played")}`}`}</button>
      <button class="btn sm heartb${mk.later ? " on" : ""}" data-dr="later">${ICON.heart}${mk.later ? L("Listede", "In play later") : L("Sonra oyna", "Play later")}</button>
      <span class="spacer"></span>
      <button class="ib" data-dr="fix" title="${esc(L("Metacritic eşleşmesini düzelt", "Fix the Metacritic match"))}">${ICON.edit}</button>
      <button class="ib" data-dr="refresh" title="${esc(L("Puanı ve süreyi yeniden çek", "Re-fetch score and length"))}">${ICON.refresh}</button>
      <button class="ib" data-dr="hide" title="${esc(L("Listeden gizle", "Hide from the list"))}">${ICON.hide}</button>
    </div>
    <h3>${L("Ne kadar sürer?", "How long is it?")}</h3>
    ${hl}
    <h3>${L("Bilgiler", "Details")}</h3>
    <dl class="dr-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
    <h3>${L("Notum", "My note")}</h3>
    <textarea id="drNote" rows="3" placeholder="${esc(L("Bu oyunla ilgili notun (yalnızca sende kalır)…", "Your note about this game (stays on your device)…"))}">${esc(mk.note || "")}</textarea>
    ${sim.length ? `<h3>${L("Kütüphanende benzerleri", "Similar in your library")}</h3><ul class="dr-sim">${sim.map((s) => `<li data-open="${esc(s.x.id)}">${imgUrl(s.x.img, 80) ? `<img src="${esc(imgUrl(s.x.img, 80))}" alt="">` : `<span class="ph phc" style="--h:${hueOf(s.x.name)}">${esc(initials(s.x.name))}</span>`}<span class="nm">${esc(s.x.name)}<small>${s.played ? L("oynadın", "played") : L("oynamadın", "not played")}</small></span><span class="pill ${userClass(s.u)}">${nf(s.u, 1)}</span></li>`).join("")}</ul>` : ""}
    <div class="dr-links">${links}</div>
  </div>`;
}

// ---- row menu (⋯) ----
let menuScrollY = null;
function closeMenus() {
  $("rowMenu").classList.add("hidden");
  $("moreMenu").classList.add("hidden");
}
function openRowMenu(id, anchor) {
  const g = S.games.find((x) => x.id === id);
  if (!g) return;
  const m = S.mc[id] || {}, h = S.hltb[id] || {};
  const mk = mark(g);
  const playItem = mk.played ? `<button data-act="played" class="on">${ICON.check}${L("“Oynadım” işaretini kaldır", "Remove “played” mark")}</button>`
    : mk.unplayed ? `<button data-act="unplayed" class="on">${ICON.check}${L("“Oynamadım” işaretini kaldır", "Remove “not played” mark")}</button>`
      : isPlayed(g) ? `<button data-act="unplayed">${ICON.check}${L("Oynamadım say", "Count as not played")}</button>`
        : `<button data-act="played">${ICON.check}${L("Oynadım olarak işaretle", "Mark as played")}</button>`;
  const items = [
    `<button data-act="detail">${ICON.info}${L("Ayrıntılar, puanım ve notum", "Details, my rating and note")}</button>`,
    playItem,
    `<button data-act="later">${ICON.heart}${mk.later ? L("Sonra oyna listesinden çıkar", "Remove from play later") : L("Sonra oyna listesine ekle", "Add to play later")}</button>`,
    "<hr>",
    m.status === "ok" && m.slug ? `<a href="https://www.metacritic.com/game/${esc(m.slug)}/user-reviews/" target="_blank" rel="noopener">${ICON.ext}${L("Metacritic'te aç", "Open on Metacritic")}</a>` : "",
    h.status === "ok" ? `<a href="https://howlongtobeat.com/game/${encodeURIComponent(h.id)}" target="_blank" rel="noopener">${ICON.ext}${L("HowLongToBeat'te aç", "Open on HowLongToBeat")}</a>` : "",
    `<button data-act="fix">${ICON.edit}${L("Metacritic eşleşmesini düzelt", "Fix the Metacritic match")}</button>`,
    `<button data-act="refresh">${ICON.refresh}${L("Puanı ve süreyi yeniden çek", "Re-fetch score and length")}</button>`,
    "<hr>",
    `<button data-act="remove" class="danger">${ICON.hide}${L("Listeden gizle", "Hide from the list")}</button>`,
  ];
  const menu = $("rowMenu");
  menuScrollY = scrollY;
  menu.innerHTML = items.join("");
  menu.dataset.id = id;
  menu.classList.remove("hidden");
  const r = anchor.getBoundingClientRect(), w = menu.offsetWidth, hgt = menu.offsetHeight;
  let left = Math.min(r.right - w, innerWidth - w - 8);
  if (S.layout === "grid") left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
  let top = r.bottom + 6;
  if (top + hgt > innerHeight - 8) top = Math.max(8, r.top - hgt - 6);
  menu.style.left = Math.max(8, left) + "px";
  menu.style.top = top + "px";
}

// Hide a game: it disappears now and stays out of future Xbox refreshes (undo available)
async function hideGame(id) {
  const idx = S.games.findIndex((g) => g.id === id);
  if (idx < 0) return;
  const g = S.games[idx];
  S.games.splice(idx, 1);
  S.hidden[id] = { name: g.name, ts: Date.now(), game: g }; // keep the game so "unhide" can bring it back at once
  if (S.drawerId === id) closeDrawer();
  await store.set({ games: S.games, hidden: S.hidden });
  render();
  toast(L(`“${g.name}” gizlendi.`, `“${g.name}” hidden.`), {
    undo: async () => {
      delete S.hidden[id];
      S.games.splice(Math.min(idx, S.games.length), 0, g);
      await store.set({ games: S.games, hidden: S.hidden });
      render();
    },
  });
}

async function doAct(act, id, el) {
  if (act === "menu") return openRowMenu(id, el);
  closeMenus();
  if (act === "later" || act === "played" || act === "unplayed") return toggleMark(id, act);
  if (act === "detail") return openDrawer(id);
  if (act === "fix") return openFix(id);
  if (act === "refresh") return refreshOne(id);
  if (act === "remove") return hideGame(id);
}

function openFix(id) {
  const g = S.games.find((x) => x.id === id);
  if (!g) return;
  const m = S.mc[id] || {};
  const dlg = $("fixDlg");
  $("fixName").textContent = g.name + (m.title ? L(` — şu an: ${m.title}`, ` — currently: ${m.title}`) : "");
  $("fixInput").value = S.overrides[id] || m.slug || "";
  dlg.dataset.id = id;
  dlg.returnValue = "";
  dlg.showModal();
  $("fixInput").select();
}
async function onFixClose() {
  const dlg = $("fixDlg"), id = dlg.dataset.id;
  if (dlg.returnValue === "save") {
    const slug = XL.slugFromInput($("fixInput").value);
    if (!slug) return toast(L("Geçerli bir Metacritic adresi ya da slug girin.", "Enter a valid Metacritic URL or slug."), { kind: "err" });
    S.overrides[id] = slug;
  } else if (dlg.returnValue === "auto") {
    delete S.overrides[id];
  } else return;
  await store.set({ overrides: S.overrides });
  refreshOne(id);
}

// ---- tooltip ----
function bindTips() {
  const tip = $("tip");
  let cur = null;
  const place = (e) => {
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 16;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > innerHeight - 8) y = e.clientY - h - 12;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  };
  document.addEventListener("mouseover", (e) => {
    const t = e.target.closest("[data-tip]");
    if (t === cur) return;
    cur = t;
    if (!t) { tip.classList.add("hidden"); return; }
    tip.textContent = t.dataset.tip;
    tip.classList.remove("hidden");
    place(e);
  });
  document.addEventListener("mousemove", (e) => { if (cur) place(e); });
  document.addEventListener("scroll", () => { tip.classList.add("hidden"); cur = null; }, true);
}

// ---- CSV export (Turkish: ";" and decimal comma for Excel; English: "," and decimal point) ----
function exportCsv() {
  const rows = sorted(filtered());
  const tr = I18N.lang === "tr";
  const sep = tr ? ";" : ",";
  const num = (v, d = 1) => (v == null ? "" : tr ? Number(v).toFixed(d).replace(".", ",") : Number(v).toFixed(d));
  const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const yes = L("Evet", "Yes"), no = L("Hayır", "No");
  const head = tr
    ? ["Oyun", "Metacritic adı", "Kullanıcı puanı", "Kullanıcı oyu", "Metascore", "Çıkış yılı", "Türler", "HLTB ana hikâye (sa)", "HLTB ana+ekstra (sa)", "HLTB %100 (sa)", "Oynama sürem (sa)", "Benim puanım", "Notum", "Cihazlar", "Game Pass", "Sahip", "Satın alma", "Son oynama", "Oynadım", "Sonra oyna", "Başarım %", "Metacritic"]
    : ["Game", "Metacritic title", "User score", "User ratings", "Metascore", "Release year", "Genres", "HLTB main (h)", "HLTB main+extras (h)", "HLTB completionist (h)", "My playtime (h)", "My rating", "My note", "Devices", "Game Pass", "Owned", "Purchased", "Last played", "Played", "Play later", "Achievements %", "Metacritic"];
  const lines = [head.map(q).join(sep)];
  const d = (t) => (t ? new Date(t).toLocaleDateString(LOC()) : "");
  for (const g of rows) {
    const m = S.mc[g.id] || {};
    const ok = m.status === "ok";
    const h = S.hltb[g.id] || {}, hok = h.status === "ok";
    const mk = mark(g);
    lines.push([
      g.name, ok ? m.title : "", ok ? num(m.user) : "", ok ? m.userCount || "" : "", ok && m.meta != null ? m.meta : "",
      yearFor(g) || "", ok && m.genres ? m.genres.join(", ") : "", hok ? num(h.main) : "", hok ? num(h.plus) : "", hok ? num(h.full) : "", g.minutes ? num(g.minutes / 60) : "",
      mk.rating || "", mk.note || "",
      [...new Set((g.devices || []).map((x) => DEV[x]).filter(Boolean))].join(", "), g.gamePass ? yes : "", g.owned === false ? no : yes,
      d(g.acquired), d(g.lastPlayed), isPlayed(g) ? yes : "", mk.later ? yes : "", g.progress ?? "",
      ok && m.slug ? `https://www.metacritic.com/game/${m.slug}/` : "",
    ].map(q).join(sep));
  }
  download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `xbox-metacritic-${new Date().toISOString().slice(0, 10)}.csv`);
}
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---- backup / restore (the Xbox session token is never included) ----
const BACKUP_KEYS = ["account", "games", "mc", "hltb", "overrides", "marks", "hidden", "settings", "sort", "filters", "view", "layout", "sync", "statsPrefs", "lang", "pickMood", "pickScope"];
async function backup() {
  closeMenus();
  const data = await store.get(BACKUP_KEYS);
  const out = { app: "xbox-metacritic", format: 1, version: hasChrome ? chrome.runtime.getManifest().version : "dev", exportedAt: new Date().toISOString(), data };
  download(new Blob([JSON.stringify(out)], { type: "application/json" }), `xbox-metacritic-backup-${new Date().toISOString().slice(0, 10)}.json`);
  toast(L("Yedek indirildi. Xbox oturum anahtarı yedeğe dahil edilmez.", "Backup downloaded. Your Xbox session token is never included."), { kind: "ok" });
}
async function restore(file) {
  let j;
  try { j = JSON.parse(await file.text()); } catch (e) { return toast(L("Dosya okunamadı.", "Couldn't read the file."), { kind: "err" }); }
  if (!j || j.app !== "xbox-metacritic" || !j.data || !Array.isArray(j.data.games)) return toast(L("Bu bir Xbox Kütüphanem yedeği değil.", "This isn't an Xbox Library backup."), { kind: "err" });
  const d = j.data;
  const when = j.exportedAt ? new Date(j.exportedAt).toLocaleString(LOC()) : "?";
  if (!await ask(L("Yedek geri yüklensin mi?", "Restore this backup?"),
    L(`${when} tarihli yedek: ${d.games.length} oyun, ${Object.keys(d.marks || {}).length} işaretli oyun.\nŞu anki liste, puanlar, işaretler ve ayarlar bu yedekle değiştirilir. Xbox bağlantınız korunur.`,
      `Backup from ${when}: ${nGames(d.games.length)}, ${Object.keys(d.marks || {}).length} with marks.\nYour current list, scores, marks and settings will be replaced. Your Xbox connection is kept.`),
    L("Geri yükle", "Restore"), true)) return;
  const clean = {};
  for (const k of BACKUP_KEYS) if (d[k] !== undefined) clean[k] = d[k];
  S.stop = true;
  await store.clear(BACKUP_KEYS);
  await store.set(clean);
  location.reload();
}

// ---- confirmation dialog ----
function ask(title, text, okLabel, danger) {
  const dlg = $("askDlg");
  $("askTitle").textContent = title;
  $("askText").textContent = text;
  $("askOk").textContent = okLabel;
  $("askOk").className = "btn " + (danger ? "danger fill" : "primary");
  dlg.returnValue = "";
  dlg.showModal();
  return new Promise((res) => dlg.addEventListener("close", () => res(dlg.returnValue === "ok"), { once: true }));
}

// ---- settings ----
function renderHiddenRow() {
  const n = Object.keys(S.hidden).length;
  $("hiddenRow").classList.toggle("hidden", !n);
  $("hiddenText").textContent = L(`${n} oyun gizli (Xbox yenilemesinde de dışarıda tutulur).`, `${n} hidden games (also kept out of Xbox refreshes).`);
  $("hiddenText").title = Object.values(S.hidden).map((x) => x.name).join("\n");
}
function openPrefs() {
  closeMenus();
  const R = S.settings;
  $("setRule").checked = !!R.rule; $("setHours").value = R.minHours; $("setPct").value = R.minPct;
  $("setLang").value = I18N.lang;
  $("ruleBox").classList.toggle("off", !R.rule);
  renderHiddenRow();
  $("prefsDlg").returnValue = "";
  $("prefsDlg").showModal();
}
async function onPrefsClose() {
  if ($("prefsDlg").returnValue !== "save") return;
  const h = Math.max(0, Number($("setHours").value) || 0), p = Math.min(100, Math.max(0, Number($("setPct").value) || 0));
  S.settings = { ...S.settings, rule: $("setRule").checked, minHours: h, minPct: p };
  await store.set({ settings: S.settings });
  if ($("setLang").value !== I18N.lang) setLang($("setLang").value);
  else render();
}

// ---- language ----
function setLang(lang) {
  I18N.lang = lang === "tr" ? "tr" : "en";
  store.set({ lang: I18N.lang });
  applyI18n();
  renderAccount(); renderSync(); render();
}

// ---- reset everything ----
async function resetAll() {
  closeMenus();
  const ok = await ask(L("Tüm veriler sıfırlansın mı?", "Reset all data?"),
    L("Oyun listesi, Metacritic puanları, HowLongToBeat süreleri, oynama süreleri, “oynadım / oynamadım” işaretleri, puanların ve notların, sonra oyna listesi, elle düzeltmeler, ayarlar ve kayıtlı Xbox oturum anahtarı bu tarayıcıdan silinir.\n\nBu işlem geri alınamaz. İsterseniz önce ⋯ menüsünden yedek indirin.",
      "Your game list, Metacritic scores, HowLongToBeat times, playtime, played / not played marks, your ratings and notes, the play-later list, manual fixes, settings and the saved Xbox session token will be deleted from this browser.\n\nThis can't be undone. You may want to download a backup from the ⋯ menu first."),
    L("Evet, hepsini sil", "Yes, delete everything"), true);
  if (!ok) return;
  S.stop = true;
  if (hasChrome) await chrome.storage.local.clear(); else Object.keys(localStorage).filter((k) => k.startsWith("xm_")).forEach((k) => localStorage.removeItem(k));
  location.reload();
}

// ---- "What should I play?" ----
// A random pick from your unplayed games (or only the play-later list), whatever tab is open.
// The filters still apply; better-rated games and play-later games come up more often.
let pickId = null, pickSeen = [];
const MOODS = {
  any: () => true,
  short: (g) => { const v = hltbVal(g); return v != null && v <= 10; },
  long: (g) => { const v = hltbVal(g); return v != null && v >= 40; },
  gem: (g) => { const m = S.mc[g.id]; return m.userCount < 300 && m.user >= 7.5; },
  classic: (g) => { const y = yearFor(g); return y && y <= 2012; },
};
function pickCandidates() {
  let list = filtered(null).filter((g) => !g.type || g.type === "Game");
  list = S.pickScope === "later" ? list.filter((g) => mark(g).later) : list.filter((g) => !isPlayed(g));
  list = list.filter((g) => { const m = S.mc[g.id]; return m && m.status === "ok" && m.user != null; });
  return list.filter(MOODS[S.pickMood] || MOODS.any);
}
function pickOne() {
  let list = pickCandidates();
  if (!list.length) return null;
  const fresh = list.filter((g) => !pickSeen.includes(g.id));
  if (fresh.length) list = fresh; else pickSeen = [];
  const w = list.map((g) => Math.pow(Math.max(0.5, S.mc[g.id].user - 4), 3) * (S.mc[g.id].userCount >= 100 ? 1 : 0.4) * (mark(g).later ? 1.5 : 1) * (suspicious(g) ? 0.3 : 1)); // a possibly wrong match comes up less
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}
let pickSpin = 0;
async function showPick(spin = true) {
  closeMenus();
  document.querySelectorAll("#moods button").forEach((b) => b.classList.toggle("active", b.dataset.mood === S.pickMood));
  const nLater = S.games.filter((g) => mark(g).later).length;
  document.querySelectorAll("#pickScope button").forEach((b) => {
    b.classList.toggle("active", b.dataset.scope === S.pickScope);
    const n = b.querySelector(".n"); if (n && b.dataset.scope === "later") n.textContent = nf(nLater);
  });
  const g = pickOne();
  const dlg = $("pickDlg");
  dlg.returnValue = "";
  if (!g) {
    pickId = null;
    const why = S.pickScope === "later" && !nLater
      ? L("Sonra oyna listen boş. Üstten “Oynamadığım tüm oyunlar”ı seç ya da bir oyunun yanındaki ♡ ile listeye ekle.", "Your play-later list is empty. Choose “All unplayed games” above, or press ♡ next to a game to add it.")
      : S.pickMood === "any"
      ? L("Bu seçime uyan, kullanıcı puanı olan bir oyun yok. Filtreleri gevşetmeyi dene.", "No game with a user score fits this choice. Try loosening the filters.")
      : L("Bu ruh hâline uyan oyun yok. Başka bir seçenek deneyin ya da filtreleri gevşetin.", "No game fits this mood. Try another one or loosen the filters.");
    $("pickBody").innerHTML = `<p class="pick-empty">${why}</p>`;
    $("pickLater").classList.add("hidden");
    if (!dlg.open) dlg.showModal();
    return;
  }
  $("pickLater").classList.remove("hidden");
  pickId = g.id; pickSeen.push(g.id);
  $("pickLater").textContent = mark(g).later ? L("♥ Listede", "♥ In list") : L("♡ Sonra oyna", "♡ Play later");
  const token = ++pickSpin;
  const pool = pickCandidates();
  if (spin && pool.length >= 3 && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
    if (!dlg.open) dlg.showModal();
    dlg.classList.add("spinning");
    for (let i = 0; i < 14; i++) {
      if (token !== pickSpin) return;
      const x = pool[(Math.random() * pool.length) | 0];
      const s = imgUrl(x.img, 340);
      $("pickBody").innerHTML = `<div class="pk slot">${s ? `<img src="${esc(s)}" alt="">` : `<div class="ph phc" style="--h:${hueOf(x.name)}">${esc(initials(x.name))}</div>`}<div><div class="lbl">🎰 ${L("Çark dönüyor…", "Spinning…")}</div><h3>${esc(x.name)}</h3></div></div>`;
      await sleep(35 + i * i * 1.6);
    }
    if (token !== pickSpin) return;
    dlg.classList.remove("spinning");
  }
  const m = S.mc[g.id] || {}, h = S.hltb[g.id] || {};
  const src = imgUrl(g.img, 340);
  const cover = src ? `<img src="${esc(src)}" alt="">` : `<div class="ph phc" style="--h:${hueOf(g.name)}">${esc(initials(g.name))}</div>`;
  const hl = h.status === "ok" ? L(`${fmtH(h.main)} sa ana hikâye · ${fmtH(h.plus)} sa ana+ekstra · ${fmtH(h.full)} sa %100`, `${fmtH(h.main)} h main · ${fmtH(h.plus)} h main+extras · ${fmtH(h.full)} h completionist`) : L("bilinmiyor", "unknown");
  const nPool = pickCandidates().length, filt = filtersActive();
  const whyTxt = S.pickScope === "later"
    ? L(`Sonra oyna listendeki ${nf(nPool)} oyundan seçildi${filt ? " (filtreler uygulandı)" : ""}; puanı yüksek olanlar daha sık çıkar.`,
      `Picked from ${nGames(nPool, nf(nPool))} on your play-later list${filt ? " (filters applied)" : ""}; better-rated games come up more often.`)
    : L(`Oynamadığın ${nf(nPool)} oyundan seçildi${filt ? " (filtreler uygulandı)" : ""}; puanı yüksek olanlar ve sonra oyna listendekiler daha sık çıkar.`,
      `Picked from ${nf(nPool)} unplayed ${nPool === 1 ? "game" : "games"}${filt ? " (filters applied)" : ""}; better-rated games and ones on your play-later list come up more often.`);
  $("pickBody").innerHTML = `<div class="pk">${cover}<div>
    <div class="lbl">${L("Bugün bunu oyna", "Play this today")}</div>
    <h3>${esc(g.name)}</h3>
    <div class="facts">
      <span>${L("Kullanıcı puanı", "User score")}</span><b>${m.user != null ? nf(m.user, 1) : "–"} <span class="muted">(${L(`${nf(m.userCount || 0)} oy`, `${nf(m.userCount || 0)} ratings`)})</span></b>
      <span>Metascore</span><b>${m.meta ?? "–"}</b>
      <span>${L("Süre", "Length")}</span><b>${hl}</b>
      <span>${L("Çıkış yılı", "Released")}</span><b>${yearFor(g) || "–"}</b>
      ${m.genres && m.genres.length ? `<span>${L("Tür", "Genre")}</span><b>${esc(m.genres.slice(0, 3).join(", "))}</b>` : ""}
      ${g.minutes ? `<span>${L("Oynadığın", "You played")}</span><b>${fmtMin(g.minutes)}</b>` : ""}
    </div>
    ${suspicious(g) ? `<div class="why"><span class="warn">≈</span> ${L(`Metacritic eşleşmesi (${m.year}) yanlış olabilir; puanı kontrol etmek için Ayrıntılar'a bak.`, `The Metacritic match (${m.year}) may be wrong; check Details before trusting the score.`)}</div>` : ""}
    <div class="why">${whyTxt}${mark(g).later && S.pickScope !== "later" ? ` <span class="pk-later">♥ ${L("Sonra oyna listende", "On your play-later list")}</span>` : ""}</div>
  </div></div>`;
  $("pickLater").textContent = mark(g).later ? L("♥ Listede", "♥ In list") : L("♡ Sonra oyna", "♡ Play later");
  if (!dlg.open) dlg.showModal();
}
async function onPickClose() {
  pickSpin++; // closing the dialog stops a running spin
  $("pickDlg").classList.remove("spinning");
  const v = $("pickDlg").returnValue, id = pickId;
  if (v === "again") return showPick();
  if (!id) return;
  if (v === "later") {
    if (!mark({ id }).later) await toggleMark(id, "later");
    $("pickLater").textContent = L("♥ Listede", "♥ In list");
    $("pickDlg").returnValue = "";
    $("pickDlg").showModal();
    return;
  }
  if (v === "detail") openDrawer(id);
}

// ---------- Events ----------
function setView(v) { S.view = v; store.set({ view: v }); render(); }

function resetFilters() {
  $("q").value = "";
  ["device", "ownership", "genre"].forEach((id) => { $(id).value = ""; });
  ["minUser", "minHours"].forEach((id) => { $(id).value = "0"; });
  $("maxHours").value = 0;
  ["min100", "hideNoScore", "gpOnly"].forEach((id) => { $(id).checked = false; });
  saveFilters(); render();
}

function bind() {
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    document.querySelectorAll(".tabpane").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== t.dataset.tab));
    setMsg("");
  }));
  $("btnMore").onclick = (e) => { e.stopPropagation(); $("rowMenu").classList.add("hidden"); $("moreMenu").classList.toggle("hidden"); };
  $("btnSettings").onclick = () => { closeMenus(); $("setup").classList.toggle("hidden"); };
  $("btnConnect").onclick = connectXbox;
  $("btnManual").onclick = loadManual;
  $("btnFetch").onclick = () => runFetch(true);
  $("btnXbox").onclick = () => {
    const hasXbox = S.account || S.games.some((g) => g.source === "xbox");
    if (!hasXbox) { $("setup").classList.remove("hidden"); return setMsg(L("Önce Xbox hesabınızı bağlayın.", "Connect your Xbox account first."), "err"); }
    connectXbox();
  };
  $("btnStop").onclick = () => { S.stop = true; };
  $("btnCsv").onclick = () => { closeMenus(); exportCsv(); };
  $("btnBackup").onclick = backup;
  $("btnRestore").onclick = () => { closeMenus(); $("restoreFile").value = ""; $("restoreFile").click(); };
  $("restoreFile").addEventListener("change", () => { const f = $("restoreFile").files[0]; if (f) restore(f); });
  $("btnPrefs").onclick = openPrefs;
  $("prefsDlg").addEventListener("close", onPrefsClose);
  $("setRule").addEventListener("change", () => $("ruleBox").classList.toggle("off", !$("setRule").checked));
  $("btnUnhide").onclick = async () => {
    const n = Object.keys(S.hidden).length;
    const have = new Set(S.games.map((g) => g.id));
    const back = Object.values(S.hidden).map((x) => x.game).filter((g) => g && g.id && !have.has(g.id));
    S.hidden = {};
    S.games.push(...back);
    await store.set({ hidden: S.hidden, games: S.games });
    renderHiddenRow();
    render();
    const rest = n - back.length;
    toast(rest
      ? L(`${back.length} oyun geri geldi; kalan ${rest} oyun bir sonraki “Xbox'tan yenile”de gelecek.`, `${back.length} ${back.length === 1 ? "game is" : "games are"} back; the other ${rest} will return on the next “Refresh from Xbox”.`)
      : L(`${n} oyun geri geldi.`, n === 1 ? "1 game is back." : `${n} games are back.`), { kind: "ok" });
  };
  $("btnReset").onclick = resetAll;
  $("btnPick").onclick = showPick;
  $("pickDlg").addEventListener("close", onPickClose);
  $("moods").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mood]");
    if (!b) return;
    S.pickMood = b.dataset.mood; store.set({ pickMood: S.pickMood }); pickSeen = [];
    showPick();
  });
  $("pickScope").addEventListener("click", (e) => {
    const b = e.target.closest("[data-scope]");
    if (!b || b.dataset.scope === S.pickScope) return;
    S.pickScope = b.dataset.scope; store.set({ pickScope: S.pickScope }); pickSeen = [];
    showPick();
  });
  $("btnClear").onclick = async () => {
    closeMenus();
    if (!await ask(L("Oyun listesi temizlensin mi?", "Clear the game list?"),
      L("Oyun listesi, puanlar, süreler ve elle düzeltmeler silinir.\nXbox oturumu, işaretler, puanların ve notların, sonra oyna listesi ve ayarlar korunur; Xbox'tan yenileyince liste geri gelir.",
        "The game list, scores, lengths and manual fixes will be deleted.\nYour Xbox session, marks, ratings and notes, the play-later list and settings are kept; refresh from Xbox to get the list back."),
      L("Temizle", "Clear"), true)) return;
    S.games = []; S.mc = {}; S.hltb = {}; S.overrides = {}; S.account = null;
    S.sync = {};
    await store.clear(["games", "mc", "hltb", "overrides", "account", "sync"]);
    renderAccount(); render(); renderSync(); $("setup").classList.remove("hidden");
  };
  ["q", ...FILTER_IDS, "hideApps"].forEach((id) => {
    $(id).addEventListener("input", () => { render(); saveFilters(); });
  });
  $("btnResetFilters").onclick = resetFilters;
  document.querySelectorAll("#views button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  document.querySelectorAll(".stat[data-view]").forEach((b) => b.addEventListener("click", () => setView(S.view === b.dataset.view ? "all" : b.dataset.view)));
  document.querySelectorAll("#layout button").forEach((b) => b.addEventListener("click", () => { S.layout = b.dataset.layout; store.set({ layout: S.layout }); render(); }));
  document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));
  $("sortSel").addEventListener("change", () => {
    const k = $("sortSel").value;
    S.sort = { key: k, dir: k === "name" ? "asc" : "desc" };
    store.set({ sort: S.sort }); render();
  });
  $("sortDir").onclick = (e) => { e.preventDefault(); S.sort.dir = S.sort.dir === "asc" ? "desc" : "asc"; store.set({ sort: S.sort }); render(); };
  document.querySelectorAll("th[data-sort]").forEach((th) => th.addEventListener("click", () => {
    const k = th.dataset.sort;
    if (S.sort.key === k) S.sort.dir = S.sort.dir === "asc" ? "desc" : "asc";
    else S.sort = { key: k, dir: k === "name" ? "asc" : "desc" };
    store.set({ sort: S.sort });
    render();
  }));
  // row/card buttons, menu items, opening the detail panel
  document.addEventListener("click", (e) => {
    const inMenu = e.target.closest("#rowMenu");
    const btn = e.target.closest("[data-act]");
    if (inMenu) {
      if (btn) { e.preventDefault(); doAct(btn.dataset.act, $("rowMenu").dataset.id, btn); }
      else if (e.target.closest("a")) closeMenus();
      return;
    }
    if (btn && btn.closest("[data-id]") && !btn.closest("dialog")) {
      e.preventDefault(); e.stopPropagation();
      const id = btn.closest("[data-id]").dataset.id;
      if (btn.dataset.act === "menu" && !$("rowMenu").classList.contains("hidden") && $("rowMenu").dataset.id === id) return closeMenus();
      doAct(btn.dataset.act, id, btn);
      return;
    }
    if (!e.target.closest(".more")) closeMenus();
    const row = e.target.closest(".openable");
    if (row && !e.target.closest("a, button, input, select, textarea")) openDrawer(row.dataset.id);
  });
  // detail panel
  $("drawerBg").addEventListener("click", closeDrawer);
  $("drawer").addEventListener("click", async (e) => {
    const id = S.drawerId;
    const b = e.target.closest("[data-dr]");
    const rate = e.target.closest("[data-rate]");
    const open = e.target.closest("[data-open]");
    if (open) return openDrawer(open.dataset.open);
    if (rate) {
      const v = Number(rate.dataset.rate);
      await setMark(id, { rating: mark({ id }).rating === v ? null : v });
      return render();
    }
    if (!b) return;
    const a = b.dataset.dr;
    if (a === "close") return closeDrawer();
    if (a === "played" || a === "unplayed" || a === "later") return toggleMark(id, a);
    if (a === "fix") return openFix(id);
    if (a === "refresh") return refreshOne(id);
    if (a === "hide") return hideGame(id);
  });
  let noteT = null;
  $("drawer").addEventListener("input", (e) => {
    if (e.target.id !== "drNote") return;
    const id = S.drawerId, v = e.target.value.slice(0, 2000);
    clearTimeout(noteT);
    noteT = setTimeout(async () => {
      await setMark(id, { note: v.trim() ? v : null });
      if (S.view !== "stats") { const row = document.querySelector(`#tbody [data-id="${CSS.escape(id)}"]`); if (row) row.outerHTML = rowHtml(S.games.find((g) => g.id === id)); }
    }, 500);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeMenus(); if (S.drawerId && !document.querySelector("dialog[open]")) closeDrawer(); }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    // "/" jumps to search
    if (e.key === "/" && !typing && !document.querySelector("dialog[open]") && S.view !== "stats") { e.preventDefault(); $("q").focus(); }
    // R: what should I play? · S: toggle the stats page
    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector("dialog[open]") && !S.drawerId) {
      if (e.key === "r" || e.key === "R") { e.preventDefault(); showPick(); }
      if (e.key === "s" || e.key === "S") { e.preventDefault(); setView(S.view === "stats" ? "all" : "stats"); }
    }
  });
  window.addEventListener("resize", closeMenus);
  // close the row menu when the page really scrolls (small layout shifts shouldn't close it)
  document.addEventListener("scroll", () => { if (Math.abs(scrollY - (menuScrollY ?? scrollY)) > 40) $("rowMenu").classList.add("hidden"); }, true);
  $("fixDlg").addEventListener("close", onFixClose);
  $("fixInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("fixDlg").close("save"); } });
  bindTips();
}

function saveFilters() {
  store.set({ filters: {
    device: $("device").value, ownership: $("ownership").value, genre: $("genre").value, min100: $("min100").checked, maxHours: $("maxHours").value, minHours: $("minHours").value, minUser: $("minUser").value,
    hideNoScore: $("hideNoScore").checked, hideApps: $("hideApps").checked, gpOnly: $("gpOnly").checked,
  } });
}

async function init() {
  const d = await store.get(["account", "games", "mc", "hltb", "overrides", "sort", "filters", "sync", "marks", "hidden", "view", "layout", "settings", "lang", "pickMood", "pickScope"]);
  I18N.lang = d.lang === "tr" ? "tr" : "en"; // English unless the user picked Turkish
  applyI18n();
  bind();
  S.marks = d.marks || {}; S.hidden = d.hidden || {}; S.view = d.view || "all"; S.layout = d.layout || "list";
  S.pickMood = d.pickMood || "any";
  S.pickScope = d.pickScope === "later" ? "later" : "all";
  S.settings = { ...S.settings, ...(d.settings || {}) };
  S.sync = d.sync || {};
  S.account = d.account || null;
  S.games = (d.games || []).filter((g) => !S.hidden[g.id]); S.mc = d.mc || {}; S.hltb = d.hltb || {}; S.overrides = d.overrides || {};
  if (d.sort) S.sort = d.sort;
  if (S.sort.key === "progress") S.sort.key = "mine";
  if (d.filters) {
    const f = d.filters;
    // migrate old filter names
    let own = f.ownership || "";
    if (own === "unplayed") { own = "owned"; if (!d.view || d.view === "all") S.view = "unplayed"; }
    if (own === "playedOnly") own = "notowned";
    $("device").value = f.device || ""; $("ownership").value = own; $("maxHours").value = f.maxHours || 0;
    $("minHours").value = ["10", "20", "40", "60", "100"].includes(String(f.minHours)) ? String(f.minHours) : "0";
    $("minUser").value = ["6", "7", "8", "9"].includes(String(f.minUser)) ? String(f.minUser) : "0";
    if (f.genre) $("genre").dataset.want = f.genre;
    $("min100").checked = f.min100 != null ? !!f.min100 : Number(f.minCount) >= 100;
    $("hideNoScore").checked = !!f.hideNoScore; $("hideApps").checked = f.hideApps !== false; $("gpOnly").checked = !!f.gpOnly;
  }
  // clear half-finished "loading" states; older versions stored 0 for "no score"
  for (const [k, v] of Object.entries(S.mc)) {
    if (v && v.status === "loading") { delete S.mc[k]; continue; }
    if (v && v.status === "ok") {
      if (v.user === 0) v.user = null;
      if (v.meta === 0) v.meta = null;
      if (v.year && v.year > new Date().getFullYear()) v.year = XL.yearOf(v.releaseDate);
    }
  }
  if (S.games.length) $("setup").classList.add("hidden");
  renderAccount();
  render();
  renderSync();
  // Auto refresh: missing, failed or expired entries (scores 14 days, lengths 30 days) are fetched in the background
  if (S.games.length) runFetch(false);
}
init();

// When opened in its own window (toolbar icon or desktop shortcut) remember the window size and position
(function rememberWindow() {
  if (!hasChrome || !chrome.windows) return;
  let last = "";
  const save = async () => {
    try {
      const w = await chrome.windows.getCurrent();
      if (!w || w.type === "normal" || w.state !== "normal") return;
      const b = { left: w.left, top: w.top, width: w.width, height: w.height };
      const k = JSON.stringify(b);
      if (k !== last) { last = k; store.set({ winBounds: b }); }
    } catch (e) { /* ignore */ }
  };
  setInterval(save, 3000);
  window.addEventListener("resize", () => { clearTimeout(rememberWindow.t); rememberWindow.t = setTimeout(save, 500); });
})();

// Hide cover images that fail to load (the CSP doesn't allow inline onerror)
document.addEventListener("error", (e) => {
  const t = e.target;
  if (t && t.tagName === "IMG") t.style.visibility = "hidden";
}, true);
