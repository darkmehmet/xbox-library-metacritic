import { openDrawer } from "./details.js";
import { quickFacts } from "./stats.js";
import { $, confetti, esc, hueOf, imgUrl, initials, toast, userClass } from "./ui.js";
import { HU, I18N, L, LOC, fmtH, genreName, nf } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";
import { gameImage, gameName, hltbVal, isPlayed, mark, suspicious, yearFor } from "../services/library.js";

// The home strip above the game list: greeting, game of the day, monthly goal,
// "Did you know?" and "On this day".

const H = { collapsed: false, factIdx: null, dayOffset: 0, challenge: null, loaded: false, facts: [], factsAt: 0, factsLang: null };
const DAY = 864e5;
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const todayKey = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const isGame = (g) => !g.type || g.type === "Game";
const playedIds = () => S.games.filter((g) => isGame(g) && isPlayed(g)).map((g) => g.id);

// small deterministic random generator so the game of the day stays the same all day
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

async function load() {
  if (H.loaded) return;
  H.loaded = true;
  const d = await store.get(["home"]);
  const h = d.home || {};
  H.collapsed = !!h.collapsed;
  H.challenge = h.challenge || null;
}
const save = () => store.set({ home: { collapsed: H.collapsed, challenge: H.challenge } });

// ---------- monthly goal ----------
// Progress = games that count as played now but didn't at the start of the month (or when the goal was set).
function challenge() {
  const mk = monthKey();
  if (!H.challenge || H.challenge.month !== mk) {
    const goal = (H.challenge && H.challenge.goal) || 2;
    H.challenge = { month: mk, goal, base: playedIds(), celebrated: false };
    save();
  }
  const base = new Set(H.challenge.base);
  const done = S.games.filter((g) => isGame(g) && isPlayed(g) && !base.has(g.id));
  return { ...H.challenge, done };
}

// ---------- game of the day ----------
// Unplayed, well-rated games; when everything is played, a favourite worth replaying instead.
function dailyPick() {
  const good = (g) => { const m = S.mc[g.id]; return m && m.status === "ok" && m.user != null && m.user >= 7.5; };
  let pool = S.games.filter((g) => isGame(g) && !isPlayed(g) && good(g));
  let replay = false;
  if (!pool.length) {
    replay = true;
    pool = S.games.filter((g) => isGame(g) && isPlayed(g) && ((mark(g).rating || 0) >= 8 || (good(g) && S.mc[g.id].user >= 8.3))
      && (!g.lastPlayed || Date.now() - Date.parse(g.lastPlayed) > 120 * DAY));
  }
  pool.sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!pool.length) return null;
  // owned games, better scores (or your own rating) get more weight
  const sc = (g) => mark(g).rating || (S.mc[g.id] && S.mc[g.id].user) || 7;
  const w = pool.map((g) => Math.pow(Math.max(0.5, sc(g) - 6.5), 2) * (g.owned !== false ? 1.6 : 1) * (mark(g).later ? 1.5 : 1) * (suspicious(g) ? 0.3 : 1));
  const r = rng(todayKey());
  let pick = null;
  for (let k = 0; k <= H.dayOffset; k++) {
    let x = r() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) { pick = pool[i]; break; } }
    if (!pick) pick = pool[pool.length - 1];
  }
  return { g: pick, replay };
}
function whyText(g, replay) {
  const m = S.mc[g.id] || {}, len = hltbVal(g), y = yearFor(g);
  if (replay) {
    const mo = g.lastPlayed ? Math.round((Date.now() - Date.parse(g.lastPlayed)) / DAY / 30) : null;
    const r = mark(g).rating;
    return L("home.replayReason", mo ? L("home.monthsSinceLastPlay", mo) : "", r ? L("home.pastRating", r) : "");
  }
  const acq = g.acquired ? Date.parse(g.acquired) : null;
  const years = acq ? (Date.now() - acq) / DAY / 365 : 0;
  if (mark(g).later) return L("home.laterReason");
  if (years >= 2) return L("home.waitingYears", nf(years, 0));
  if (len != null && len <= 8) return L("home.weekendReason", nf(m.user, 1), fmtH(len), HU());
  if (len != null && len >= 40) return L("home.adventureReason", fmtH(len), nf(m.user, 1));
  if (m.userCount < 300) return L("home.gemReason", nf(m.userCount), nf(m.user, 1));
  if (y && y <= 2012) return L("home.classicReason", y, nf(m.user, 1));
  return L("home.unplayedReason", nf(m.user, 1));
}

// ---------- on this day ----------
function onThisDay() {
  const now = new Date(), out = [];
  for (const g of S.games) {
    if (!g.acquired) continue;
    const d = new Date(g.acquired);
    if (d.getFullYear() >= now.getFullYear()) continue;
    if (d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) out.push({ g, y: now.getFullYear() - d.getFullYear() });
  }
  return out.sort((a, b) => b.y - a.y).slice(0, 3);
}

// ---------- greeting ----------
function greeting() {
  const h = new Date().getHours();
  const name = S.account && S.account.gamertag ? `${I18N.lang === "zh-CN" ? "，" : ", "}${esc(S.account.gamertag)}` : "";
  const hi = h >= 5 && h < 12 ? L("home.morning") : h >= 5 && h < 17 ? L("home.afternoon") : h >= 5 && h < 22 ? L("home.evening") : L("home.night");
  const emoji = h >= 5 && h < 12 ? "☀️" : h >= 5 && h < 17 ? "👋" : h >= 5 && h < 22 ? "🌆" : "🦉";
  const games = S.games.filter(isGame);
  const backlog = games.filter((g) => g.owned !== false && !isPlayed(g)).length;
  const last = Math.max(0, ...games.map((g) => (g.lastPlayed ? Date.parse(g.lastPlayed) : 0)).filter(isFinite));
  const days = last ? Math.floor((Date.now() - last) / DAY) : null;
  const lines = [];
  if (days != null && days >= 7) lines.push(L("home.daysAway", days));
  if (days != null && days <= 1) lines.push(L("home.streak"));
  if (backlog) lines.push(L(backlog === 1 ? "home.backlogOne" : "home.backlogMany", backlog));
  if (h >= 22 || h < 5) lines.push(L("home.lateNight"));
  const line = lines.length ? lines[todayKey() % lines.length] : "";
  return `<div class="hm-greet"><h2>${hi}${name} ${emoji}</h2>${line ? `<p>${line}</p>` : ""}</div>`;
}

// ---------- cards ----------
function pickCard() {
  const P = dailyPick();
  if (!P) {
    const loading = S.running || !Object.keys(S.mc).length;
    return `<div class="hm-card hm-pick empty"><div class="hm-k">${L("home.dailyPick")}</div><p class="hm-why">${loading
      ? L("home.waitingForScores")
      : L("home.noSuggestions")}</p></div>`;
  }
  const g = P.g, m = S.mc[g.id] || {}, len = hltbVal(g);
  const name = gameName(g), src = imgUrl(gameImage(g), 220);
  const cover = src ? `<img src="${esc(src)}" alt="">` : `<span class="ph phc" style="--h:${hueOf(g.name)}">${esc(initials(name))}</span>`;
  const genre = Array.isArray(m.genres) && m.genres.length ? m.genres[0] : null;
  return `<div class="hm-card hm-pick" data-id="${esc(g.id)}">
    <div class="hm-cv" data-open="${esc(g.id)}">${cover}</div>
    <div class="hm-body">
      <div class="hm-k">${P.replay ? L("home.replay") : L("home.dailyPick")}</div>
      <h3 data-open="${esc(g.id)}">${esc(name)}</h3>
      <div class="hm-chips">${m.user != null ? `<span class="pill ${userClass(m.user)}">${nf(m.user, 1)}</span>` : ""}${len != null ? `<span>⏱ ${fmtH(len)} ${HU()}</span>` : ""}${yearFor(g) ? `<span>${yearFor(g)}</span>` : ""}${genre ? `<span>${esc(genreName(genre))}</span>` : ""}</div>
      <p class="hm-why">${whyText(g, P.replay)}</p>
      <div class="hm-acts">
        <button class="btn sm" data-open="${esc(g.id)}">${L("common.details")}</button>
        <button class="btn sm heartb${mark(g).later ? " on" : ""}" data-act="later"><svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-7.5-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.9c0 6-7.5 10.6-7.5 10.6z"/></svg>${mark(g).later ? L("home.inList") : L("views.later")}</button>
        <button class="btn sm ghost" data-hm="next" title="${esc(L("home.nextTitle"))}">🎲 ${L("home.next")}</button>
      </div>
    </div>
  </div>`;
}

function goalCard() {
  const c = challenge();
  const n = c.done.length, goal = c.goal;
  const pct = Math.min(1, n / goal);
  const R = 34, CIRC = 2 * Math.PI * R;
  const month = new Date().toLocaleDateString(LOC(), { month: "long" });
  const left = Math.max(0, Math.ceil((new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1) - Date.now()) / DAY));
  const quip = n >= goal ? L("goal.reached")
    : n === 0 ? L("goal.notStarted", left)
      : L("goal.remaining", goal - n, left);
  if (n >= goal && !c.celebrated) {
    H.challenge.celebrated = true; save();
    setTimeout(() => { confetti(); toast(L("goal.congratulations", month), { kind: "ok" }); }, 300);
  }
  return `<div class="hm-card hm-goal">
    <div class="hm-k">📅 ${L("goal.month", month)}</div>
    <div class="hm-goal-row">
      <svg viewBox="0 0 84 84" class="ring${n >= goal ? " done" : ""}"><circle cx="42" cy="42" r="${R}" class="rt"/><circle cx="42" cy="42" r="${R}" class="rv" style="stroke-dasharray:${CIRC};stroke-dashoffset:${CIRC * (1 - pct)}"/>
        <text x="42" y="40" text-anchor="middle" class="rn">${n}/${goal}</text><text x="42" y="56" text-anchor="middle" class="rl">${L("unit.games")}</text></svg>
      <div>
        <div class="hm-goal-t">${L("goal.explanation")}</div>
        <div class="hm-step"><button class="ib sm" data-hm="goal-" title="${esc(L("goal.lower"))}">−</button><b>${L("goal.count", goal)}</b><button class="ib sm" data-hm="goal+" title="${esc(L("goal.raise"))}">+</button></div>
      </div>
    </div>
    ${c.done.length ? `<div class="hm-done">${c.done.slice(0, 4).map((g) => `<span data-open="${esc(g.id)}">✓ ${esc(gameName(g))}</span>`).join("")}${c.done.length > 4 ? `<span class="muted">+${c.done.length - 4}</span>` : ""}</div>` : ""}
    <p class="hm-why">${quip}</p>
  </div>`;
}

function factsCard() {
  // facts are rebuilt at most every 30 seconds (they're computed from the whole library)
  if (H.factsLang !== I18N.lang || !H.facts.length || Date.now() - H.factsAt > 30000) {
    H.facts = quickFacts();
    H.factsAt = Date.now();
    H.factsLang = I18N.lang;
  }
  const F = H.facts;
  if (H.factIdx == null) H.factIdx = F.length ? Math.floor(Math.random() * F.length) : 0;
  const f = F.length ? F[H.factIdx % F.length] : null;
  const otd = onThisDay();
  return `<div class="hm-card hm-facts">
    <div class="hm-k">💡 ${L("home.facts")}${F.length > 1 ? `<button class="ib sm hm-next" data-hm="fact" title="${esc(L("home.anotherFact"))}">↻</button>` : ""}</div>
    ${f ? `<p class="hm-fact"><span class="fe">${f[0]}</span><span>${f[1]}</span></p>` : `<p class="muted">${L("home.noFacts")}</p>`}
    ${otd.length ? `<div class="hm-otd"><div class="hm-k">📜 ${L("home.onThisDay")}</div>${otd.map((x) => `<p>${L(x.y === 1 ? "home.boughtOne" : "home.boughtMany", x.y)} <a class="gl" data-open="${esc(x.g.id)}">${esc(gameName(x.g))}</a>${isPlayed(x.g) ? "" : L("home.unplayed")}</p>`).join("")}</div>` : ""}
    <div class="hm-keys">${L("home.shortcuts")} <kbd>/</kbd> ${L("home.search")} · <kbd>R</kbd> ${L("home.pick")} · <kbd>S</kbd> ${L("home.stats")}</div>
  </div>`;
}

// ---------- rendering ----------
let last = 0, timer = null;
function draw() {
  const root = $("home");
  const games = S.games.filter(isGame);
  if (!games.length || S.view === "stats") { root.classList.add("hidden"); return; }
  root.classList.remove("hidden");
  root.classList.toggle("collapsed", H.collapsed);
  const toggle = `<button class="ib sm hm-toggle" data-hm="toggle" title="${esc(H.collapsed ? L("home.show") : L("home.collapse"))}">${H.collapsed ? "▾" : "▴"}</button>`;
  root.innerHTML = `<div class="hm-top">${greeting()}${toggle}</div>` + (H.collapsed ? "" : `<div class="hm-grid">${pickCard()}${goalCard()}${factsCard()}</div>`);
  last = Date.now();
}
// re-rendering is throttled while data is being fetched
export async function renderHome(now) {
  await load();
  clearTimeout(timer);
  if (now) H.facts = [];
  const wait = S.running && !now ? 2000 - (Date.now() - last) : 0;
  if (wait > 0) timer = setTimeout(draw, wait); else draw();
}

export function bindHome() {
  $("home").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-hm]");
    if (b) {
      const a = b.dataset.hm;
      if (a === "toggle") { H.collapsed = !H.collapsed; save(); draw(); }
      else if (a === "next") { H.dayOffset++; draw(); }
      else if (a === "fact") { H.factIdx = (H.factIdx + 1) % Math.max(1, H.facts.length); draw(); }
      else if (a === "goal+" || a === "goal-") {
        H.challenge.goal = Math.max(1, Math.min(30, H.challenge.goal + (a === "goal+" ? 1 : -1)));
        if (challenge().done.length < H.challenge.goal) H.challenge.celebrated = false;
        save(); draw();
      }
      return;
    }
    const o = e.target.closest("[data-open]");
    if (o && !e.target.closest("[data-act]")) openDrawer(o.dataset.open);
  });
}
