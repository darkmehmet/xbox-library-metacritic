import { closeDrawer, openDrawer } from "./details.js";
import { render, rowHtml, toggleMark } from "./library.js";
import { loadGameLocale, refreshOne } from "./sync.js";
import { $, ICON, closeMenus, esc, toast } from "./ui.js";
import { L } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";
import { gameName, isPlayed, mark, setMark } from "../services/library.js";
import { slugFromInput } from "../services/matching.js";

// ---- row menu (⋯) ----
let menuScrollY = null;

function openRowMenu(id, anchor) {
  const g = S.games.find((x) => x.id === id);
  if (!g) return;
  const m = S.mc[id] || {}, h = S.hltb[id] || {};
  const mk = mark(g);
  const playItem = mk.played ? `<button data-act="played" class="on">${ICON.check}${L("app.removePlayedMark")}</button>`
    : mk.unplayed ? `<button data-act="unplayed" class="on">${ICON.check}${L("app.removeNotPlayedMark")}</button>`
      : isPlayed(g) ? `<button data-act="unplayed">${ICON.check}${L("app.countNotPlayed")}</button>`
        : `<button data-act="played">${ICON.check}${L("app.markPlayed")}</button>`;
  const items = [
    `<button data-act="detail">${ICON.info}${L("app.detailsMyRatingNote")}</button>`,
    playItem,
    `<button data-act="later">${ICON.heart}${mk.later ? L("app.removePlayLater") : L("app.addPlayLater")}</button>`,
    "<hr>",
    m.status === "ok" && m.slug ? `<a href="https://www.metacritic.com/game/${esc(m.slug)}/user-reviews/" target="_blank" rel="noopener">${ICON.ext}${L("app.openMetacritic")}</a>` : "",
    h.status === "ok" ? `<a href="https://howlongtobeat.com/game/${encodeURIComponent(h.id)}" target="_blank" rel="noopener">${ICON.ext}${L("app.openHowlongtobeat")}</a>` : "",
    `<button data-act="fix">${ICON.edit}${L("app.fixMetacriticMatch")}</button>`,
    `<button data-act="refresh">${ICON.refresh}${L("app.reFetchScoreLength")}</button>`,
    "<hr>",
    `<button data-act="remove" class="danger">${ICON.hide}${L("app.hideList")}</button>`,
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
  toast(L("library.hiddenToast", gameName(g)), {
    undo: async () => {
      delete S.hidden[id];
      S.games.splice(Math.min(idx, S.games.length), 0, g);
      await store.set({ games: S.games, hidden: S.hidden });
      render();
      loadGameLocale();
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
  $("fixName").textContent = gameName(g) + (m.title ? L("match.current", m.title) : "");
  $("fixInput").value = S.overrides[id] || m.slug || "";
  dlg.dataset.id = id;
  dlg.returnValue = "";
  dlg.showModal();
  $("fixInput").select();
}
async function onFixClose() {
  const dlg = $("fixDlg"), id = dlg.dataset.id;
  if (dlg.returnValue === "save") {
    const slug = slugFromInput($("fixInput").value);
    if (!slug) return toast(L("match.invalidUrl"), { kind: "err" });
    S.overrides[id] = slug;
  } else if (dlg.returnValue === "auto") {
    delete S.overrides[id];
  } else return;
  await store.set({ overrides: S.overrides });
  refreshOne(id);
}

export function bindActions() {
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
  window.addEventListener("resize", closeMenus);
  // close the row menu when the page really scrolls (small layout shifts shouldn't close it)
  document.addEventListener("scroll", () => { if (Math.abs(scrollY - (menuScrollY ?? scrollY)) > 40) $("rowMenu").classList.add("hidden"); }, true);
  $("fixDlg").addEventListener("close", onFixClose);
  $("fixInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("fixDlg").close("save"); } });
}
