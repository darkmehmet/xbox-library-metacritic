import { bindActions } from "./actions.js";
import { closeDrawer } from "./details.js";
import { bindHome } from "./home.js";
import { bindLibrary, render, restoreFilters, setView } from "./library.js";
import { bindPicker, showPick } from "./picker.js";
import { bindSettings } from "./settings.js";
import { bindStats } from "./stats.js";
import { bindSync, loadGameLocale, runFetch } from "./sync.js";
import { $, bindTips, closeMenus, renderAccount, renderSync } from "./ui.js";
import { applyI18n } from "../core/i18n.js";
import { S } from "../core/state.js";
import { hasChrome, store } from "../core/storage.js";
import { loadLibrary } from "../services/library.js";

function bind() {
  bindHome();
  bindStats();
  bindSettings();
  bindSync();
  bindPicker();
  bindLibrary();
  bindActions();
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
  bindTips();
}

async function init() {
  const d = await store.get(["account", "games", "mc", "hltb", "overrides", "sort", "filters", "sync", "marks", "hidden", "view", "layout", "settings", "lang", "pickMood", "pickScope"]);
  await applyI18n(d.lang);
  bind();
  loadLibrary(d);
  restoreFilters(d);
  if (S.games.length) $("setup").classList.add("hidden");
  renderAccount();
  render();
  renderSync();
  loadGameLocale();
  // Auto refresh: missing, failed or expired entries (scores 14 days, lengths 30 days) are fetched in the background
  if (S.games.length) runFetch(false);
}

// When opened in its own window (toolbar icon or desktop shortcut) remember the window size and position
function rememberWindow() {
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
}

// Hide cover images that fail to load (the CSP doesn't allow inline onerror)
document.addEventListener("error", (e) => {
  const t = e.target;
  if (t && t.tagName === "IMG") t.style.visibility = "hidden";
}, true);

rememberWindow();
init();
