import { L, LOC, nf } from "../core/i18n.js";
import { S } from "../core/state.js";
import { deviceName, isPlayed, mark, touched } from "../services/library.js";

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- UI helpers ----------
export function setMsg(text, kind) {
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
export function renderSync() {
  const f = (t) => new Date(t).toLocaleString(LOC(), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const parts = [];
  if (S.sync.libAt) parts.push(L("sync.lastXbox", f(S.sync.libAt)));
  if (S.sync.fetchAt) parts.push(L("sync.lastScores", f(S.sync.fetchAt)));
  parts.push(L("sync.schedule"));
  $("syncInfo").textContent = S.games.length ? parts.join(" · ") : "";
}
export function setProgress(done, total, text) {
  $("progressWrap").classList.remove("hidden");
  $("progressBar").style.width = (total ? (100 * done) / total : 100) + "%";
  $("progressText").textContent = text || `${done} / ${total}`;
}
export function renderAccount() {
  const a = S.account;
  $("account").textContent = a && a.gamertag ? a.gamertag : a ? L("account.connected") : L("account.disconnected");
}

// small notifications, optionally with an "Undo" button
export function toast(text, opts = {}) {
  const el = document.createElement("div");
  el.className = "toast" + (opts.kind ? " " + opts.kind : "");
  el.innerHTML = `<span>${esc(text)}</span>${opts.undo ? `<button class="btn ghost sm">${L("common.undo")}</button>` : ""}`;
  const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 250); };
  if (opts.undo) el.querySelector("button").onclick = () => { opts.undo(); close(); };
  $("toasts").appendChild(el);
  setTimeout(close, opts.ms || (opts.undo ? 7000 : 3500));
}

// a short burst of confetti (skipped when the user prefers reduced motion)
export function confetti() {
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
export const ICON = {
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

export function userClass(v) { return v == null ? "s-none" : v >= 7.5 ? "s-green" : v >= 5 ? "s-yellow" : "s-red"; }
export function metaClass(v) { return v == null ? "s-none" : v >= 75 ? "s-green" : v >= 50 ? "s-yellow" : "s-red"; }

// Xbox covers are large; ask for a size that fits the screen
export function imgUrl(u, px) {
  if (!u) return null;
  u = u.replace(/^http:/, "https:");
  if (/store-images\.s-microsoft\.com/.test(u) && !/[?&]w=/.test(u)) u += (u.includes("?") ? "&" : "?") + `w=${px}&h=${px}`;
  return u;
}
// a stable hue per title, for coloured placeholders when a game has no cover
export const hueOf = (s) => { let h = 7; for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
export const initials = (n) => String(n || "?").replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

export function ruleText() {
  return L("settings.rule", S.settings.minHours, S.settings.minPct);
}

function playTag(g) {
  const mk = mark(g);
  if (mk.played) return `<span class="tag mk-played">✓ ${L("tag.played")}</span>`;
  if (mk.unplayed) return `<span class="tag mk-unplayed">${L("tag.unplayed")}</span>`;
  if (touched(g) && !isPlayed(g)) return `<span class="tag light" data-tip="${esc(L("tag.briefTitle"))}">${L("tag.brief")}</span>`;
  return "";
}
export function scoreCell(g) {
  const m = S.mc[g.id];
  if (S.loading.has(g.id) || (m && m.status === "loading")) return `<span class="score u s-wait">⟳</span>`;
  if (!m) return `<span class="score u s-wait">…</span>`;
  if (m.status === "error") return `<span class="score u s-err" data-tip="${esc(m.error)}">${L("common.error")}</span>`;
  if (m.status === "notfound") return `<span class="score u s-none" data-tip="${esc(L("match.notFound"))}">${L("match.na")}</span>`;
  if (m.user == null) return `<span class="score u s-none" data-tip="${esc(L("match.fewVotes"))}">${L("match.pending")}</span>`;
  return `<span class="score u ${userClass(m.user)}" data-tip="${esc(L("match.userScore", nf(m.userCount || 0)))}">${nf(m.user, 1)}</span>`;
}
export function tagsHtml(g) {
  const devs = [...new Set((g.devices || []).map(deviceName).filter(Boolean))];
  return devs.map((d) => `<span class="tag">${esc(d)}</span>`).join("") +
    (g.gamePass && g.owned !== false ? `<span class="tag gp">${L("device.gamePass")}</span>` : "") +
    (g.owned === false ? `<span class="tag np">${L("tag.free")}</span>` : "") + playTag(g);
}

export function closeMenus() {
  $("rowMenu").classList.add("hidden");
  $("moreMenu").classList.add("hidden");
}

// ---- tooltip ----
export function bindTips() {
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

export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---- confirmation dialog ----
export function ask(title, text, okLabel, danger) {
  const dlg = $("askDlg");
  $("askTitle").textContent = title;
  $("askText").textContent = text;
  $("askOk").textContent = okLabel;
  $("askOk").className = "btn " + (danger ? "danger fill" : "primary");
  dlg.returnValue = "";
  dlg.showModal();
  return new Promise((res) => dlg.addEventListener("close", () => res(dlg.returnValue === "ok"), { once: true }));
}
