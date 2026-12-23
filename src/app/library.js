import { renderDrawer } from "./details.js";
import { renderHome } from "./home.js";
import { renderStatsPage } from "./stats.js";
import { $, ICON, confetti, esc, hueOf, imgUrl, initials, metaClass, ruleText, scoreCell, tagsHtml, toast, userClass } from "./ui.js";
import { HU, I18N, L, LOC, dateS, fmtH, fmtMin, genreName, nGames, nf, pctS } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";
import { changeMark, gameImage, gameName, hltbVal, isPlayed, mark, suspicious, touched, yearFor } from "../services/library.js";
import { cleanTitle, normalize } from "../services/matching.js";

export async function toggleMark(id, key) {
  const m = await changeMark(id, key);
  render(true);
  if (key === "later" && m.later) document.querySelectorAll(`[data-id="${CSS.escape(id)}"] .ib.heart`).forEach((b) => b.classList.add("pop"));
  if (key === "played" && m.played) {
    confetti();
    const g = S.games.find((x) => x.id === id);
    if (g) toast(L("mark.playedToast", gameName(g)), { kind: "ok" });
  }
}

function hltbTip(h) {
  return `HowLongToBeat · ${h.title}${h.year ? " (" + h.year + ")" : ""}\n${L("hltb.main")}: ${fmtH(h.main)} ${HU()}\n${L("hltb.extras")}: ${fmtH(h.plus)} ${HU()}\n${L("hltb.complete")}: ${fmtH(h.full)} ${HU()}`;
}
function hltbCell(g) {
  const h = S.hltb[g.id];
  if (!h) return S.running ? '<span class="muted">…</span>' : "";
  if (h.status === "error") return `<span class="muted" data-tip="${esc(L("hltb.error") + h.error + L("sync.retry"))}">${L("common.error")}</span>`;
  if (h.status !== "ok") return `<span class="muted" data-tip="${esc(L("hltb.noMatch"))}">—</span>`;
  if (h.main == null && h.plus == null && h.full == null) return `<span class="muted" data-tip="${esc("HowLongToBeat: " + h.title + L("hltb.noTimes"))}">?</span>`;
  return `<a class="hlt" href="https://howlongtobeat.com/game/${encodeURIComponent(h.id)}" target="_blank" rel="noopener" data-tip="${esc(hltbTip(h))}">
    <span><b>${fmtH(h.plus ?? h.main)}</b><i>${h.plus != null ? L("hltb.extrasShort") : L("hltb.mainShort")}</i></span>
    <span class="full"><b>${fmtH(h.full)}</b><i>${pctS(100)}</i></span></a>`;
}

function mineCell(g) {
  const last = g.lastPlayed ? dateS(g.lastPlayed) : "";
  const rating = mark(g).rating;
  const tip = [g.minutes ? L("playtime.xbox", fmtMin(g.minutes)) : L("playtime.unavailable"),
    g.progress != null ? L("playtime.progress", g.progress) : "", last ? L("playtime.lastPlayed", last) : "",
    rating ? L("playtime.rating", rating) : "",
    mark(g).played ? L("mark.played") : mark(g).unplayed ? L("mark.notPlayed")
      : touched(g) && !isPlayed(g) ? L("mark.ignored", ruleText()) : ""].filter(Boolean).join("\n");
  const sub = [g.progress != null ? pctS(g.progress) : "", last].filter(Boolean).join(" · ");
  const bar = g.progress != null ? `<div class="pbar"><i style="width:${Math.max(0, Math.min(100, g.progress))}%"></i></div>` : "";
  const star = rating ? `<span class="myr ${userClass(rating)}">★ ${rating}</span>` : "";
  if (g.minutes) return `<div class="mine" data-tip="${esc(tip)}"><b>${fmtMin(g.minutes)}</b><small>${esc(sub)}</small>${bar}${star}</div>`;
  if (last || g.progress != null || star) return `<div class="mine" data-tip="${esc(tip)}"><small>${esc(sub)}</small>${bar}${star}</div>`;
  if (mark(g).played) return `<span class="tag mk-played">✓ ${L("tag.played")}</span>`;
  return "";
}

const heartBtn = (g) => `<button class="ib heart${mark(g).later ? " on" : ""}" data-act="later" title="${esc(mark(g).later ? L("later.remove") : L("later.add"))}">${ICON.heart}</button>`;
const dotsBtn = () => `<button class="ib dots" data-act="menu" title="${esc(L("library.more"))}">${ICON.dots}</button>`;

function sortVal(g, key) {
  const m = S.mc[g.id] || {};
  switch (key) {
    case "name": return gameName(g);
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
export function filtersActive() {
  return !!$("q").value || ["device", "ownership", "genre"].some((id) => $(id).value) || ["minUser", "minHours", "maxHours"].some((id) => Number($(id).value))
    || ["min100", "hideNoScore", "gpOnly"].some((id) => $(id).checked);
}
export function filtered(view = S.view) {
  const q = normalize($("q").value);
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
    if (q && !normalize(g.name + " " + (m.title || "")).includes(q) && !Object.values(g.localized || {}).some((item) => normalize(item.name).includes(q))) return false;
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
  const arr = [...cnt.entries()].sort((a, b) => b[1] - a[1] || genreName(a[0]).localeCompare(genreName(b[0]), LOC()));
  const key = I18N.lang + "|" + arr.map((x) => x.join(":")).join(",");
  const sel = $("genre");
  sel.classList.toggle("hidden", !arr.length);
  if (key === genreKey) return;
  genreKey = key;
  const cur = sel.value || sel.dataset.want || "";
  sel.innerHTML = `<option value="">${L("filters.allGenres")}</option>` + arr.map(([n, c]) => `<option value="${esc(n)}">${esc(genreName(n))} (${c})</option>`).join("");
  if (cur && cnt.has(cur)) { sel.value = cur; delete sel.dataset.want; }
}

export function sorted(list) {
  const { key, dir } = S.sort;
  const sign = dir === "asc" ? 1 : -1;
  return list.slice().sort((a, b) => {
    const va = sortVal(a, key), vb = sortVal(b, key);
    if (va == null && vb == null) return gameName(a).localeCompare(gameName(b), LOC());
    if (va == null) return 1;     // empty values always last
    if (vb == null) return -1;
    if (key === "name") return sign * va.localeCompare(vb, LOC());
    if (va < vb) return -sign;
    if (va > vb) return sign;
    const ca = (S.mc[a.id] || {}).userCount || 0, cb = (S.mc[b.id] || {}).userCount || 0;
    return cb - ca;
  });
}

export function rowHtml(g) {
  const m = S.mc[g.id] || {};
  const ok = m.status === "ok";
  let sub = "";
  const sus = suspicious(g);
  if (ok && m.title && (sus || normalize(m.title) !== normalize(cleanTitle(g.name)))) {
    const weak = sus || (!m.manual && m.matchScore != null && m.matchScore < 0.75);
    const tip = sus ? L("match.warning", m.year) : "";
    sub = `<div class="gmeta"${tip ? ` data-tip="${esc(tip)}"` : ""}>${weak ? '<span class="warn">≈ </span>' : "→ "}Metacritic: ${esc(m.title)}${sus ? ` (${m.year})` : ""}${m.manual ? L("match.manual") : ""}</div>`;
  }
  const src = imgUrl(gameImage(g), 144);
  const img = src ? `<img class="cover" loading="lazy" src="${esc(src)}" alt="">` : `<div class="cover phc" style="--h:${hueOf(gameName(g))}">${esc(initials(gameName(g)))}</div>`;
  const cnt = ok && m.userCount ? `<span class="cnt${m.userCount < 100 ? " low" : ""}">${nf(m.userCount)}</span>` : "";
  const meta = ok && m.meta != null ? `<span class="score ${metaClass(m.meta)}">${m.meta}</span>` : ok ? '<span class="muted">—</span>' : "";
  const note = mark(g).note ? `<span class="tag note" data-tip="${esc(mark(g).note)}">✎ ${L("library.note")}</span>` : "";
  return `<tr data-id="${esc(g.id)}" class="openable" tabindex="-1">
    <td class="c-img">${img}</td>
    <td><div class="gname">${esc(gameName(g))}</div>${sub}<div class="gmeta">${tagsHtml(g)}${note}</div></td>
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
  const src = imgUrl(gameImage(g), 400);
  const cover = src ? `<img loading="lazy" src="${esc(src)}" alt="">` : `<div class="ph phc" style="--h:${hueOf(gameName(g))}">${esc(initials(gameName(g)))}</div>`;
  const meta = ok && m.meta != null ? `<span class="meta ${metaClass(m.meta)}" data-tip="${esc(L("score.critics"))}">${m.meta}</span>` : "";
  const hl = h && h.status === "ok" && (h.plus ?? h.main ?? h.full) != null
    ? `<span data-tip="${esc(hltbTip(h))}">${ICON.clock.replace("<svg", '<svg style="width:13px;height:13px;vertical-align:-2px"')} <b>${fmtH(h.plus ?? h.main)}</b> ${HU()} <span class="muted">· ${pctS(100)} ${fmtH(h.full)}</span></span>`
    : `<span class="muted">${h && h.status === "error" ? L("hltb.shortError") : ""}</span>`;
  const year = yearFor(g);
  const r = mark(g).rating;
  const mine = g.minutes ? `<span class="me">${L("library.played")} <b>${fmtMin(g.minutes)}</b></span>` : g.lastPlayed ? `<span>${L("library.lastPlayed")}: ${dateS(g.lastPlayed)}</span>` : "<span></span>";
  return `<article class="card openable" data-id="${esc(g.id)}" tabindex="-1">
    <div class="cv">${cover}${dotsBtn()}${heartBtn(g)}<div class="over">${scoreCell(g)}${meta}</div></div>
    <div class="cb">
      <h3 title="${esc(gameName(g))}">${esc(gameName(g))}</h3>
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
  $("stGamesSub").textContent = games.length ? L("overview.owned", owned, games.length - owned) : "";
  const tm = S.sync.totalMinutes || S.games.reduce((a, g) => a + (g.minutes || 0), 0);
  $("stPlay").textContent = tm ? fmtMin(tm) : "–";
  $("stPlaySub").textContent = tm ? L("overview.days", nf(tm / 60 / 24)) : L("overview.refresh");
  $("stPlayed").textContent = nf(nPlayed);
  const manualS = nManual ? L("overview.manual", nManual) : "";
  $("stPlayedSub").textContent = (S.settings.rule ? L("overview.rule", S.settings.minHours, S.settings.minPct) : L("overview.anyLaunch")) + manualS;
  $("stUnplayed").textContent = nf(nUnplayed);
  $("stUnplayedSub").textContent = L("overview.purchased", nUnOwned) + (nLight ? L("overview.brief", nLight) : "");
  $("stLater").textContent = nf(nLater);
  $("vAll").innerHTML = `${L("views.all")} <span class="n">${games.length}</span>`;
  $("vUnplayed").innerHTML = `${L("overview.unplayed")} <span class="n">${nUnplayed}</span>`;
  $("vLater").innerHTML = `${ICON.heart.replace("<svg", '<svg style="width:14px;height:14px"')} ${L("views.later")} <span class="n">${nLater}</span>`;
  $("vPlayed").innerHTML = `${L("overview.played")} <span class="n">${nPlayed}</span>`;
  document.querySelectorAll("#views button").forEach((b) => b.classList.toggle("active", b.dataset.view === S.view));
  document.querySelectorAll(".stat[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === S.view));
  return { nLater };
}

export function render(refreshHome = false) {
  const { nLater } = renderStats();
  renderGenres();
  $("btnResetFilters").classList.toggle("hidden", !filtersActive());
  // don't re-render the panel while the user is typing a note
  if (S.drawerId && !(document.activeElement && document.activeElement.id === "drNote")) renderDrawer();
  const statsMode = S.view === "stats";
  document.body.classList.toggle("stats-mode", statsMode);
  renderHome(refreshHome);
  $("statsView").classList.toggle("hidden", !statsMode);
  if (statsMode) {
    $("stats").textContent = "";
    renderStatsPage();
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
  if (!S.games.length) emptyMsg = L("library.empty");
  else if (S.view === "later" && !nLater) emptyMsg = L("later.empty");
  else if (!rows.length) emptyMsg = L("library.noMatches");
  $("empty").textContent = emptyMsg;
  $("empty").classList.toggle("hidden", !emptyMsg);
  if (!rows.length) { $("listView").classList.add("hidden"); $("gridView").classList.add("hidden"); }

  const scored = rows.filter((g) => (S.mc[g.id] || {}).status === "ok" && S.mc[g.id].user != null).length;
  const nh = rows.filter((g) => (S.hltb[g.id] || {}).status === "ok").length;
  const nfd = rows.filter((g) => (S.mc[g.id] || {}).status === "notfound").length;
  $("stats").textContent = S.games.length ? L("library.summary", nGames(rows.length), scored, nh, nfd ? L("library.unmatched", nfd) : "") : "";
}

export function setView(v) { S.view = v; store.set({ view: v }); render(); }

function resetFilters() {
  $("q").value = "";
  ["device", "ownership", "genre"].forEach((id) => { $(id).value = ""; });
  ["minUser", "minHours"].forEach((id) => { $(id).value = "0"; });
  $("maxHours").value = 0;
  ["min100", "hideNoScore", "gpOnly"].forEach((id) => { $(id).checked = false; });
  saveFilters(); render();
}

function saveFilters() {
  store.set({ filters: {
    device: $("device").value, ownership: $("ownership").value, genre: $("genre").value, min100: $("min100").checked, maxHours: $("maxHours").value, minHours: $("minHours").value, minUser: $("minUser").value,
    hideNoScore: $("hideNoScore").checked, hideApps: $("hideApps").checked, gpOnly: $("gpOnly").checked,
  } });
}

export function bindLibrary() {
  ["q", ...FILTER_IDS, "hideApps"].forEach((id) => {
    $(id).addEventListener("input", () => { render(); saveFilters(); });
  });
  $("btnResetFilters").onclick = resetFilters;
  document.querySelectorAll("#views button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  document.querySelectorAll(".stat[data-view]").forEach((b) => b.addEventListener("click", () => setView(S.view === b.dataset.view ? "all" : b.dataset.view)));
  document.querySelectorAll("#layout button").forEach((b) => b.addEventListener("click", () => { S.layout = b.dataset.layout; store.set({ layout: S.layout }); render(); }));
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
}

export function restoreFilters(d) {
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
}
