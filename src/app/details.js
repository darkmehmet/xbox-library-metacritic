import { $, ICON, esc, hueOf, imgUrl, initials, metaClass, scoreCell, tagsHtml, userClass } from "./ui.js";
import { HU, L, dateS, fmtH, fmtMin, genreName, nf, pctS } from "../core/i18n.js";
import { S } from "../core/state.js";
import { gameImage, gameName, isPlayed, mark, similarGames, suspicious, yearFor } from "../services/library.js";
import { cleanTitle, normalize } from "../services/matching.js";

// ---------- Game detail panel ----------
let drawerOpener;

export function openDrawer(id) {
  if (!S.games.find((g) => g.id === id)) return;
  const drawer = $("drawer");
  if (!S.drawerId) drawerOpener = document.activeElement;
  S.drawerId = id;
  renderDrawer();
  drawer.classList.remove("hidden"); $("drawerBg").classList.remove("hidden");
  drawer.inert = false;
  drawer.scrollTop = 0;
  drawer.querySelector('[data-dr="close"]').focus({ preventScroll: true });
  requestAnimationFrame(() => {
    if (drawer.inert) return;
    drawer.classList.add("open"); $("drawerBg").classList.add("open");
  });
}
export function closeDrawer() {
  if (!S.drawerId) return;
  S.drawerId = null;
  const drawer = $("drawer");
  drawerOpener?.focus({ preventScroll: true });
  drawerOpener = null;
  // A library refresh may have replaced the opener while the drawer was open.
  if (drawer.contains(document.activeElement) || document.activeElement === document.body) {
    document.querySelector("#views .active").focus({ preventScroll: true });
  }
  drawer.inert = true;
  drawer.classList.remove("open"); $("drawerBg").classList.remove("open");
  setTimeout(() => { if (!S.drawerId) { drawer.classList.add("hidden"); $("drawerBg").classList.add("hidden"); } }, 220);
}

export function renderDrawer() {
  const g = S.games.find((x) => x.id === S.drawerId);
  if (!g) return closeDrawer();
  const m = S.mc[g.id] || {}, ok = m.status === "ok";
  const h = S.hltb[g.id] || {}, hok = h.status === "ok";
  const mk = mark(g);
  const src = imgUrl(gameImage(g), 480);
  const cover = src ? `<img src="${esc(src)}" alt="">` : `<div class="ph phc" style="--h:${hueOf(gameName(g))}">${esc(initials(gameName(g)))}</div>`;
  const yourH = g.minutes ? g.minutes / 60 : null;

  // HLTB scale with your playtime marked
  let hl = `<p class="muted">${hok ? L("details.noTimes") : h.status === "notfound" ? L("details.noMatch") : L("details.noLength")}</p>`;
  if (hok && (h.main || h.plus || h.full)) {
    const max = Math.max(h.full || 0, h.plus || 0, h.main || 0, yourH || 0) * 1.08;
    const rowB = (lbl, v, cls) => v ? `<div class="hlr"><span>${lbl}</span><div class="hltrack"><i class="${cls}" style="width:${(v / max) * 100}%"></i></div><b>${fmtH(v)} ${HU()}</b></div>` : "";
    let verdict = "";
    if (yourH && h.main) {
      const r = yourH / h.main;
      verdict = r < 0.25 ? L("details.justStarted", Math.round(r * 100))
        : r < 0.9 ? L("details.storyProgress", Math.round(r * 100))
          : r < 1 ? L("details.almostDone")
          : h.full && yourH > h.full ? L("details.beyondCompletion", nf(yourH / h.full, 1))
            : L("details.likelyDone");
    }
    hl = `<div class="hlbox">${rowB(L("hltb.main"), h.main, "a")}${rowB(L("hltb.extras"), h.plus, "b")}${rowB(L("app.completionist"), h.full, "c")}${yourH ? rowB(L("details.you"), yourH, "you") : ""}</div>${verdict ? `<p class="dv-note">${verdict}</p>` : ""}`;
  }
  const ach = g.ach && g.ach.total ? L("details.achievementStats", g.ach.cur, g.ach.total, nf(g.ach.gs), nf(g.ach.gsTotal)) : "";
  const facts = [
    [L("app.released"), m.releaseDate ? dateS(m.releaseDate) : yearFor(g) || "–"],
    g.acquired ? [L("app.purchased"), dateS(g.acquired)] : null,
    g.lastPlayed ? [L("app.lastPlayed"), dateS(g.lastPlayed)] : null,
    [L("app.playtime"), g.minutes ? fmtMin(g.minutes) : "–"],
    g.progress != null ? [L("app.achievements"), `<span class="pbar wide"><i style="width:${Math.min(100, g.progress)}%"></i></span> ${pctS(g.progress)}${ach ? `<small>${ach}</small>` : ""}`] : null,
    ok && m.metaCount ? [L("app.criticReviews"), nf(m.metaCount)] : null,
  ].filter(Boolean);
  const rating = mk.rating || 0;
  const stars = Array.from({ length: 10 }, (_, i) => `<button type="button" data-rate="${i + 1}" class="${i < rating ? "on " + userClass(rating) : ""}">${i + 1}</button>`).join("");
  const sim = similarGames(g);
  const links = [
    ok && m.slug ? `<a class="btn ghost sm" href="https://www.metacritic.com/game/${esc(m.slug)}/" target="_blank" rel="noopener">${ICON.ext}Metacritic</a>` : "",
    hok ? `<a class="btn ghost sm" href="https://howlongtobeat.com/game/${encodeURIComponent(h.id)}" target="_blank" rel="noopener">${ICON.ext}HowLongToBeat</a>` : "",
    g.productId ? `<a class="btn ghost sm" href="https://www.xbox.com/games/store/x/${esc(g.productId)}" target="_blank" rel="noopener">${ICON.ext}${L("app.xboxStore")}</a>` : "",
  ].join("");
  const played = isPlayed(g);
  $("drawer").innerHTML = `<div class="dr" data-id="${esc(g.id)}">
    <button class="ib dr-x" data-dr="close" title="${esc(L("app.closeEsc"))}">${ICON.close}</button>
    <div class="dr-top">
      <div class="dr-cv">${cover}</div>
      <div class="dr-h">
        <h2>${esc(gameName(g))}</h2>
        ${ok && m.title && normalize(m.title) !== normalize(cleanTitle(g.name)) ? `<div class="muted sm">Metacritic: ${esc(m.title)}</div>` : ""}
        ${suspicious(g) ? `<div class="warnbox">≈ ${L("details.matchWarning", m.year)} <a class="gl" data-dr="fix">${L("details.fix")}</a></div>` : ""}
        <div class="gmeta">${tagsHtml(g)}</div>
        ${ok && m.genres && m.genres.length ? `<div class="dr-genres">${m.genres.map((x) => `<span>${esc(genreName(x))}</span>`).join("")}</div>` : ""}
      </div>
    </div>
    <div class="dr-scores">
      <div><span class="k">${L("details.users")}</span>${scoreCell(g)}<small>${ok && m.userCount ? L("details.ratings", nf(m.userCount)) : ""}</small></div>
      <div><span class="k">${L("sort.meta")}</span>${ok && m.meta != null ? `<span class="score ${metaClass(m.meta)}">${m.meta}</span>` : '<span class="muted">—</span>'}<small>${ok && m.meta != null && m.user != null ? (m.user * 10 - m.meta >= 8 ? L("app.playersLikedMore") : m.meta - m.user * 10 >= 8 ? L("app.criticsLikedMore") : L("app.bothAgree")) : ""}</small></div>
      <div class="dr-my"><span class="k">${L("app.rating")}</span><div class="rate">${stars}</div><small>${rating ? L("app.pressSameNumberAgainClear") : L("app.howWouldRate")}</small></div>
    </div>
    <div class="dr-acts">
      <button class="btn sm${played ? " on" : ""}" data-dr="${mk.played ? "played" : mk.unplayed ? "unplayed" : played ? "unplayed" : "played"}" title="${esc(played ? L("app.clickCountNotPlayed") : L("app.clickMarkPlayed"))}">${played ? `${ICON.check}${L("app.played")}${mk.played ? L("match.manual") : ""}` : `${mk.unplayed ? "✕ " + L("app.notPlayedManual") : `${ICON.check}${L("app.markPlayed")}`}`}</button>
      <button class="btn sm heartb${mk.later ? " on" : ""}" data-dr="later">${ICON.heart}${mk.later ? L("app.playLater") : L("views.later")}</button>
      <span class="spacer"></span>
      <button class="ib" data-dr="fix" title="${esc(L("app.fixMetacriticMatch"))}">${ICON.edit}</button>
      <button class="ib" data-dr="refresh" title="${esc(L("app.reFetchScoreLength"))}">${ICON.refresh}</button>
      <button class="ib" data-dr="hide" title="${esc(L("app.hideList"))}">${ICON.hide}</button>
    </div>
    <h3>${L("app.howLong")}</h3>
    ${hl}
    <h3>${L("app.details")}</h3>
    <dl class="dr-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
    <h3>${L("app.myNote")}</h3>
    <textarea id="drNote" rows="3" placeholder="${esc(L("app.noteAboutGameStaysDevice"))}">${esc(mk.note || "")}</textarea>
    ${sim.length ? `<h3>${L("app.similarLibrary")}</h3><ul class="dr-sim">${sim.map((s) => `<li data-open="${esc(s.x.id)}">${imgUrl(gameImage(s.x), 80) ? `<img src="${esc(imgUrl(gameImage(s.x), 80))}" alt="">` : `<span class="ph phc" style="--h:${hueOf(gameName(s.x))}">${esc(initials(gameName(s.x)))}</span>`}<span class="nm">${esc(gameName(s.x))}<small>${s.played ? L("details.played") : L("app.notPlayed")}</small></span><span class="pill ${userClass(s.u)}">${nf(s.u, 1)}</span></li>`).join("")}</ul>` : ""}
    <div class="dr-links">${links}</div>
  </div>`;
}
