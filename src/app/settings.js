import { filtered, render, sorted } from "./library.js";
import { loadGameLocale } from "./sync.js";
import { $, ask, closeMenus, download, renderAccount, renderSync, setMsg, toast } from "./ui.js";
import { I18N, L, LOC, applyI18n, nGames } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";
import { createBackup, parseBackup, restoreBackup } from "../services/backup.js";
import { buildCsv } from "../services/export.js";
import { gameName } from "../services/library.js";
import { cancelLocalization } from "../services/localization.js";

// ---- settings ----
function renderHiddenRow() {
  const n = Object.keys(S.hidden).length;
  $("hiddenRow").classList.toggle("hidden", !n);
  $("hiddenText").textContent = L("settings.hiddenCount", n);
  $("hiddenText").title = Object.values(S.hidden).map((x) => x.game ? gameName(x.game) : x.name).join("\n");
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
async function setLang(lang) {
  if (!await applyI18n(lang)) return;
  store.set({ lang: I18N.lang });
  setMsg("");
  if (!S.running) $("progressWrap").classList.add("hidden");
  renderAccount(); renderSync(); render(true);
  loadGameLocale();
}

// ---- reset everything ----
async function resetAll() {
  closeMenus();
  const ok = await ask(L("reset.confirm"),
    L("reset.warning"),
    L("reset.accept"), true);
  if (!ok) return;
  S.stop = true;
  cancelLocalization();
  await store.clearAll();
  location.reload();
}

function exportCsv() {
  const csv = buildCsv(sorted(filtered()));
  download(new Blob([csv], { type: "text/csv;charset=utf-8" }), `xbox-metacritic-${new Date().toISOString().slice(0, 10)}.csv`);
}

async function backup() {
  closeMenus();
  const out = await createBackup();
  download(new Blob([JSON.stringify(out)], { type: "application/json" }), `xbox-metacritic-backup-${new Date().toISOString().slice(0, 10)}.json`);
  toast(L("backup.saved"), { kind: "ok" });
}
async function restore(file) {
  let j;
  try { j = parseBackup(await file.text()); } catch (e) { return toast(L("backup.readError"), { kind: "err" }); }
  if (!j) return toast(L("backup.invalid"), { kind: "err" });
  const d = j.data;
  const when = j.exportedAt ? new Date(j.exportedAt).toLocaleString(LOC()) : "?";
  if (!await ask(L("backup.confirmRestore"),
    L("backup.restoreWarning", when, nGames(d.games.length), Object.keys(d.marks || {}).length),
    L("backup.restore"), true)) return;
  await restoreBackup(d);
  location.reload();
}

export function bindSettings() {
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    document.querySelectorAll(".tabpane").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== t.dataset.tab));
    setMsg("");
  }));
  $("btnMore").onclick = (e) => { e.stopPropagation(); $("rowMenu").classList.add("hidden"); $("moreMenu").classList.toggle("hidden"); };
  $("btnSettings").onclick = () => { closeMenus(); $("setup").classList.toggle("hidden"); };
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
    loadGameLocale();
    const rest = n - back.length;
    toast(rest
      ? L("settings.unhidePartial", back.length, L(back.length === 1 ? "count.gameIs" : "count.gamesAre"), rest)
      : L("settings.unhideAll", n, L(n === 1 ? "count.gameIs" : "count.gamesAre")), { kind: "ok" });
  };
  $("btnReset").onclick = resetAll;
  $("btnClear").onclick = async () => {
    closeMenus();
    if (!await ask(L("clear.confirm"),
      L("clear.warning"),
      L("clear.accept"), true)) return;
    cancelLocalization();
    S.games = []; S.mc = {}; S.hltb = {}; S.overrides = {}; S.account = null;
    S.sync = {};
    await store.clear(["games", "mc", "hltb", "overrides", "account", "sync"]);
    renderAccount(); render(); renderSync(); $("setup").classList.remove("hidden");
  };
  document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));
}
