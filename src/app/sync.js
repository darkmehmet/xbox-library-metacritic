import { render } from "./library.js";
import { refreshPick } from "./picker.js";
import { $, renderAccount, renderSync, setMsg, setProgress, toast } from "./ui.js";
import { L, nGames } from "../core/i18n.js";
import { S } from "../core/state.js";
import { addManualGames } from "../services/library.js";
import { localizeGames } from "../services/localization.js";
import { pendingScores, refreshScores, syncScores, syncXbox } from "../services/sync.js";

export function loadGameLocale(refresh = false) {
  return localizeGames(refresh, (done) => {
    render(done);
    if (done) refreshPick();
  }, toast);
}

async function connectXbox() {
  $("btnConnect").disabled = true; $("btnXbox").disabled = true; $("btnFetch").disabled = true;
  try {
    await syncXbox(setMsg);
    renderAccount();
    render();
    loadGameLocale(true);
    runFetch(false);
  } catch (e) {
    setMsg(e.message || String(e), "err");
  } finally {
    $("btnConnect").disabled = false; $("btnXbox").disabled = false; if (!S.running) $("btnFetch").disabled = false;
  }
}

function loadManual() {
  const added = addManualGames($("manualList").value, $("manualAppend").checked);
  if (added == null) return setMsg(L("setup.empty"), "err");
  setMsg(L("setup.added", nGames(added)), "ok");
  $("setup").classList.add("hidden");
  render();
  runFetch(false);
}

export async function runFetch(all) {
  if (S.running) { if (!all) S.pending = true; return; }
  const list = pendingScores(all, $("hideApps").checked);
  if (!list.length) {
    setProgress(1, 1, L("sync.upToDate"));
    setTimeout(() => $("progressWrap").classList.add("hidden"), 2500); renderSync(); return;
  }
  S.running = true; S.stop = false;
  $("btnFetch").disabled = true; $("btnStop").classList.remove("hidden");
  let lastRender = 0;
  await syncScores(list, all, (done, total, text) => {
    setProgress(done, total, text);
    if (S.running && Date.now() - lastRender > 800) { lastRender = Date.now(); render(); }
  });
  S.running = false;
  $("btnFetch").disabled = false; $("btnStop").classList.add("hidden");
  render(); renderSync();
  const again = S.pending && !S.stop;
  S.pending = false;
  S.stop = false;
  if (again) runFetch(false);
}

export async function refreshOne(id) {
  const g = S.games.find((x) => x.id === id);
  if (!g) return;
  S.loading.add(id);
  render();
  await refreshScores(g);
  S.loading.delete(id);
  render();
}

export function bindSync() {
  $("btnConnect").onclick = connectXbox;
  $("btnManual").onclick = loadManual;
  $("btnFetch").onclick = () => runFetch(true);
  $("btnXbox").onclick = () => {
    const hasXbox = S.account || S.games.some((g) => g.source === "xbox");
    if (!hasXbox) { $("setup").classList.remove("hidden"); return setMsg(L("account.connectFirst"), "err"); }
    connectXbox();
  };
  $("btnStop").onclick = () => { S.stop = true; };
}
