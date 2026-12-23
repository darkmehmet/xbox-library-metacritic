import { openDrawer } from "./details.js";
import { filtered, filtersActive, toggleMark } from "./library.js";
import { $, closeMenus, esc, hueOf, imgUrl, initials } from "./ui.js";
import { sleep } from "../core/http.js";
import { L, fmtH, fmtMin, genreName, nGames, nf } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";
import { gameImage, gameName, hltbVal, isPlayed, mark, suspicious, yearFor } from "../services/library.js";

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
export async function showPick(spin = true) {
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
      ? L("pick.emptyLater")
      : S.pickMood === "any"
      ? L("pick.noCandidates")
      : L("pick.noMood");
    $("pickBody").innerHTML = `<p class="pick-empty">${why}</p>`;
    $("pickLater").classList.add("hidden");
    if (!dlg.open) dlg.showModal();
    return;
  }
  $("pickLater").classList.remove("hidden");
  pickId = g.id; pickSeen.push(g.id);
  $("pickLater").textContent = mark(g).later ? L("pick.inList") : L("pick.addLater");
  const token = ++pickSpin;
  const pool = pickCandidates();
  if (spin && pool.length >= 3 && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
    if (!dlg.open) dlg.showModal();
    dlg.classList.add("spinning");
    for (let i = 0; i < 14; i++) {
      if (token !== pickSpin) return;
      const x = pool[(Math.random() * pool.length) | 0];
      const s = imgUrl(gameImage(x), 340);
      $("pickBody").innerHTML = `<div class="pk slot">${s ? `<img src="${esc(s)}" alt="">` : `<div class="ph phc" style="--h:${hueOf(gameName(x))}">${esc(initials(gameName(x)))}</div>`}<div><div class="lbl">🎰 ${L("pick.spinning")}</div><h3>${esc(gameName(x))}</h3></div></div>`;
      await sleep(35 + i * i * 1.6);
    }
    if (token !== pickSpin) return;
    dlg.classList.remove("spinning");
  }
  renderPick(g);
  if (!dlg.open) dlg.showModal();
}
function renderPick(g) {
  const m = S.mc[g.id] || {}, h = S.hltb[g.id] || {};
  const src = imgUrl(gameImage(g), 340);
  const cover = src ? `<img src="${esc(src)}" alt="">` : `<div class="ph phc" style="--h:${hueOf(gameName(g))}">${esc(initials(gameName(g)))}</div>`;
  const hl = h.status === "ok" ? L("pick.times", fmtH(h.main), fmtH(h.plus), fmtH(h.full)) : L("pick.unknown");
  const nPool = pickCandidates().length, filt = filtersActive();
  const whyTxt = S.pickScope === "later"
    ? L("pick.fromLater", nGames(nPool, nf(nPool)), filt ? L("pick.filtered") : "")
    : L("pick.fromUnplayed", nf(nPool), L(nPool === 1 ? "unit.game" : "unit.games"), filt ? L("pick.filtered") : "");
  $("pickBody").innerHTML = `<div class="pk">${cover}<div>
    <div class="lbl">${L("pick.today")}</div>
    <h3>${esc(gameName(g))}</h3>
    <div class="facts">
      <span>${L("sort.user")}</span><b>${m.user != null ? nf(m.user, 1) : "–"} <span class="muted">(${L("details.ratings", nf(m.userCount || 0))})</span></b>
      <span>${L("sort.meta")}</span><b>${m.meta ?? "–"}</b>
      <span>${L("app.length")}</span><b>${hl}</b>
      <span>${L("pick.released")}</span><b>${yearFor(g) || "–"}</b>
      ${m.genres && m.genres.length ? `<span>${L("app.genre")}</span><b>${esc(m.genres.slice(0, 3).map(genreName).join(L("common.listSeparator")))}</b>` : ""}
      ${g.minutes ? `<span>${L("pick.playtime")}</span><b>${fmtMin(g.minutes)}</b>` : ""}
    </div>
    ${suspicious(g) ? `<div class="why"><span class="warn">≈</span> ${L("pick.warning", m.year)}</div>` : ""}
    <div class="why">${whyTxt}${mark(g).later && S.pickScope !== "later" ? ` <span class="pk-later">♥ ${L("pick.onList")}</span>` : ""}</div>
  </div></div>`;
  $("pickLater").textContent = mark(g).later ? L("pick.inList") : L("pick.addLater");
}
async function onPickClose() {
  pickSpin++; // closing the dialog stops a running spin
  $("pickDlg").classList.remove("spinning");
  const v = $("pickDlg").returnValue, id = pickId;
  if (v === "again") return showPick();
  if (!id) return;
  if (v === "later") {
    if (!mark({ id }).later) await toggleMark(id, "later");
    $("pickLater").textContent = L("pick.inList");
    $("pickDlg").returnValue = "";
    $("pickDlg").showModal();
    return;
  }
  if (v === "detail") openDrawer(id);
}

export function refreshPick() {
  const picker = $("pickDlg");
  if (picker.open && pickId && !picker.classList.contains("spinning")) {
    const picked = S.games.find((g) => g.id === pickId);
    if (picked) renderPick(picked);
  }
}

export function bindPicker() {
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
}
