import { openDrawer } from "./details.js";
import { $, esc, hueOf, imgUrl, initials, userClass } from "./ui.js";
import { HU, I18N, L, LOC, genreName, pctS } from "../core/i18n.js";
import { S } from "../core/state.js";
import { store } from "../core/storage.js";
import { deviceName, gameImage, gameName, isPlayed, mark, suspicious, touched, yearFor } from "../services/library.js";
import { cleanTitle } from "../services/matching.js";

// The Stats tab: fun analyses of the library, playtime, scores, lengths and achievements.

const ST = { scope: "all", hpd: 2, list: "backlog", lastAt: 0, lang: null, timer: null, loaded: false };
const YEAR = new Date().getFullYear();
const DAY = 864e5;
const separator = () => L("common.listSeparator");
const gamerscore = () => L("stats.gamerscore");
const metascore = () => L("sort.meta");
const MONTHS = () => L("calendar.months");
const MON3 = () => L("calendar.monthsShort");
const DAYS = () => L("calendar.weekdays");

// ---------- small helpers ----------
const fmt = (n, d = 0) => (n == null || !isFinite(n) ? "–" : Number(n).toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d }));
const fH = (h) => (h == null || !isFinite(h) ? "–" : h >= 10 ? fmt(h) : fmt(h, 1)) + " " + HU();
const fU = (u) => (u == null ? "–" : fmt(u, 1));
const pc = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const P = (a, b) => pctS(pc(a, b));          // "%42" / "42%"
const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => (a.length ? sum(a) / a.length : null);
const median = (a) => {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const clamp = (x) => Math.max(0, Math.min(1, x));
const by = (k, dir = -1) => (a, b) => (a[k] == null ? 1 : b[k] == null ? -1 : (a[k] - b[k]) * dir);
const dateL = (t, opts = { day: "numeric", month: "long", year: "numeric" }) => new Date(t).toLocaleDateString(LOC(), opts);
const games = (n) => `${fmt(n)} ${L(n === 1 ? "unit.game" : "unit.games")}`;

function rank(a) {
  const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
  const r = new Array(a.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
function pearson(x, y) {
  const n = x.length;
  if (n < 3) return null;
  const mx = mean(x), my = mean(y);
  let sxy = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sx += a * a; sy += b * b; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : null;
}
const spearman = (x, y) => pearson(rank(x), rank(y));

// game link (opens the detail panel) and a small cover
const gl = (r) => `<a class="gl" data-open="${esc(r.id)}" title="${esc(L("common.details"))}">${esc(r.name)}</a>`;
function th(r, px = 40) {
  const u = imgUrl(gameImage(r.g), px * 2);
  return u ? `<img class="th" style="width:${px}px;height:${px}px" loading="lazy" src="${esc(u)}" alt="">`
    : `<span class="th thp phc" style="width:${px}px;height:${px}px;--h:${hueOf(r.name)};font-size:${Math.max(9, px / 3.2)}px">${esc(initials(r.name))}</span>`;
}
const uPill = (u) => (u == null ? "" : `<span class="pill ${userClass(u)}">${fU(u)}</span>`);
const heart = (r) => `<button class="ib heart sm${r.later ? " on" : ""}" data-act="later" title="${esc(r.later ? L("stats.removePlayLater") : L("stats.addPlayLater"))}"><svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg></button>`;

function section(id, title, sub, body, cls = "w6") {
  if (!body) return "";
  return `<section class="sx ${cls}" id="sx-${id}"><header><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</header>${body}</section>`;
}
const legend = (items) => `<div class="lg">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("")}</div>`;
const C1 = "var(--c1)", C2 = "var(--c2)";
const LG2 = () => legend([[C1, L("app.played")], [C2, L("stats.notPlayed")]]);
// stacked vertical bar: not played (C2) on top, played (C1) at the bottom; empty parts aren't drawn
const segs = (u, p) => (u ? `<i style="flex:${u};background:${C2}"></i>` : "") + (p ? `<i style="flex:${p};background:${C1}"></i>` : "");

// ---------- data ----------
function buildData(scope = ST.scope) {
  const all = S.games.filter((g) => !g.type || g.type === "Game");
  const list = scope === "owned" ? all.filter((g) => g.owned !== false) : all;
  const R = list.map((g) => {
    const m = S.mc[g.id], ok = m && m.status === "ok";
    const h = S.hltb[g.id], hok = h && h.status === "ok";
    const acq = g.acquired ? Date.parse(g.acquired) : NaN;
    const last = g.lastPlayed ? Date.parse(g.lastPlayed) : NaN;
    const mk = mark(g);
    return {
      g, id: g.id, name: gameName(g),
      user: ok && m.user != null ? Number(m.user) : null,
      votes: ok ? Number(m.userCount) || 0 : 0,
      meta: ok && m.meta != null ? Number(m.meta) : null,
      year: yearFor(g) ? Number(yearFor(g)) : null,
      genres: ok && Array.isArray(m.genres) ? m.genres.filter(Boolean) : [],
      main: hok ? h.main ?? null : null,
      plus: hok ? h.plus ?? h.main ?? h.full ?? null : null,
      full: hok ? h.full ?? h.plus ?? h.main ?? null : null,
      hrs: g.minutes ? g.minutes / 60 : 0,
      hasMin: !!g.minutes,
      played: isPlayed(g), touched: touched(g),
      owned: g.owned !== false,
      prog: g.progress != null && isFinite(g.progress) ? Number(g.progress) : null,
      ach: g.ach && g.ach.total ? g.ach : null,
      later: mk.later || null,
      rating: mk.rating || null,
      acq: isFinite(acq) && acq > 9e11 ? acq : null,
      last: isFinite(last) && last > 9e11 ? last : null,
      devices: g.devices || [],
      sus: typeof suspicious === "function" ? suspicious(g) : false, // possibly wrong Metacritic match
    };
  });
  const D = { R, all };
  D.owned = R.filter((r) => r.owned);
  D.notOwned = R.filter((r) => !r.owned);
  D.played = R.filter((r) => r.played);
  D.unplayed = R.filter((r) => !r.played);
  D.backlog = D.owned.filter((r) => !r.played);
  D.touched = R.filter((r) => r.touched);
  D.withMin = R.filter((r) => r.hasMin);
  D.totalH = sum(R.map((r) => r.hrs));
  D.scored = R.filter((r) => r.user != null);
  D.progs = D.touched.filter((r) => r.prog != null);
  D.n100 = R.filter((r) => r.prog != null && r.prog >= 100).length;
  D.achR = R.filter((r) => r.ach);
  D.gsEarned = sum(D.achR.map((r) => r.ach.gs || 0));
  D.gsTotal = sum(D.achR.map((r) => r.ach.gsTotal || 0));
  D.laterR = R.filter((r) => r.later);
  D.rated = R.filter((r) => r.rating);
  return D;
}

// ---------- player personality ----------
function features(D) {
  const f = {};
  const pl = D.played;
  f.backlogRatio = D.owned.length >= 8 ? D.backlog.length / D.owned.length : null;
  f.avgProg = D.progs.length >= 5 ? mean(D.progs.map((r) => r.prog)) : null;
  const hs = D.withMin.map((r) => r.hrs).sort((a, b) => b - a);
  f.top3Share = hs.length >= 6 && D.totalH ? sum(hs.slice(0, 3)) / D.totalH : null;
  const plH = pl.filter((r) => r.plus != null);
  f.longShare = plH.length >= 6 ? plH.filter((r) => r.plus >= 40).length / plH.length : null;
  f.shortShare = plH.length >= 6 ? plH.filter((r) => r.plus <= 10).length / plH.length : null;
  const plS = pl.filter((r) => r.user != null);
  f.tasteAvg = plS.length >= 5 ? mean(plS.map((r) => r.user)) : null;
  f.libAvg = D.scored.length >= 5 ? mean(D.scored.map((r) => r.user)) : null;
  const plY = pl.filter((r) => r.year);
  f.oldShare = plY.length >= 6 ? plY.filter((r) => r.year <= 2012).length / plY.length : null;
  f.newShare = plY.length >= 6 ? plY.filter((r) => r.year >= YEAR - 2).length / plY.length : null;
  f.gpShare = D.touched.length >= 6 ? D.touched.filter((r) => !r.owned).length / D.touched.length : null;
  const tm = D.touched.filter((r) => r.hasMin);
  f.tasterShare = tm.length >= 6 ? tm.filter((r) => r.hrs < 2).length / tm.length : null;
  f.cultShare = plS.length >= 6 ? plS.filter((r) => r.votes < 150 && r.user >= 7.5).length / plS.length : null;
  const both = pl.filter((r) => r.user != null && r.meta != null);
  if (both.length >= 6) {
    const w = both.map((r) => Math.max(1, r.hrs));
    f.rebel = sum(both.map((r, i) => (r.user * 10 - r.meta) * w[i])) / sum(w);
  } else f.rebel = null;
  return f;
}

const ARCH = [
  { e: "🐉", n: () => L("stats.hoardingDragon"), s: (f) => f.backlogRatio == null ? 0 : clamp((f.backlogRatio - 0.3) / 0.4),
    d: (f) => L("stats.guardHoardGamesBoughtAreStill", pc(f.backlogRatio, 1)) },
  { e: "🏅", n: () => L("stats.completionist"), s: (f) => f.avgProg == null ? 0 : clamp((f.avgProg - 25) / 45),
    d: (f) => L("stats.onceStartGameUnlockAchievementsAverage", fmt(f.avgProg)) },
  { e: "💞", n: () => L("stats.devotedOne"), s: (f) => f.top3Share == null ? 0 : clamp((f.top3Share - 0.3) / 0.4),
    d: (f) => L("stats.hoursWentJustThreeGamesWhen", pc(f.top3Share, 1)) },
  { e: "🏃", n: () => L("stats.marathoner"), s: (f) => f.longShare == null ? 0 : clamp((f.longShare - 0.2) / 0.4),
    d: (f) => L("stats.gamesPlayedRunLongerThan40", pc(f.longShare, 1)) },
  { e: "🍿", n: () => L("stats.snacker"), s: (f) => f.shortShare == null ? 0 : clamp((f.shortShare - 0.3) / 0.4),
    d: (f) => L("stats.whatPlayedWrapsUpUnder10", pc(f.shortShare, 1)) },
  { e: "🍷", n: () => L("stats.gourmet"), s: (f) => f.tasteAvg == null ? 0 : clamp((f.tasteAvg - 7.2) / 1.0) * (f.libAvg != null && f.tasteAvg > f.libAvg ? 1 : 0.6),
    d: (f) => L("stats.gamesPlayAverageUserScoreNo", fU(f.tasteAvg)) },
  { e: "📼", n: () => L("stats.nostalgiaHunter"), s: (f) => f.oldShare == null ? 0 : clamp((f.oldShare - 0.15) / 0.35),
    d: (f) => L("stats.whatPlayed2012EarlierOldFlavours", pc(f.oldShare, 1)) },
  { e: "🚀", n: () => L("stats.hypeChaser"), s: (f) => f.newShare == null ? 0 : clamp((f.newShare - 0.15) / 0.35),
    d: (f) => L("stats.whatPlayedCameOutLastThree", pc(f.newShare, 1)) },
  { e: "🧭", n: () => L("stats.gamePassExplorer"), s: (f) => f.gpShare == null ? 0 : clamp((f.gpShare - 0.3) / 0.4),
    d: (f) => L("stats.gamesLaunchedArentPurchasesGamePass", pc(f.gpShare, 1)) },
  { e: "🔍", n: () => L("stats.taster"), s: (f) => f.tasterShare == null ? 0 : clamp((f.tasterShare - 0.3) / 0.4),
    d: (f) => L("stats.gamesLaunchedDidntEvenReach2", pc(f.tasterShare, 1)) },
  { e: "🕵️", n: () => L("stats.cultHunter"), s: (f) => f.cultShare == null ? 0 : clamp((f.cultShare - 0.08) / 0.22),
    d: (f) => L("stats.whatPlayedAreLesserKnownBut", pc(f.cultShare, 1)) },
  { e: "📣", n: () => L("stats.voicePeople"), s: (f) => f.rebel == null ? 0 : clamp((f.rebel - 2) / 8),
    d: (f) => L("stats.playersLikeGamesPlayMostPoints", fmt(f.rebel)) },
  { e: "🎩", n: () => L("stats.criticsFriend"), s: (f) => f.rebel == null ? 0 : clamp((-f.rebel - 2) / 8),
    d: (f) => L("stats.criticsLikeGamesPlayMostPoints", fmt(-f.rebel)) },
];
function archetypes(D) {
  const f = features(D);
  const list = ARCH.map((a) => ({ ...a, score: a.s(f) || 0 })).sort((a, b) => b.score - a.score);
  const main = list[0] && list[0].score > 0.15 ? list[0]
    : { e: "⚖️", n: () => L("stats.balancedPlayer"), d: () => L("stats.neverGoExtremesBitEverythingJust"), score: 0 };
  const traits = list.filter((a) => a !== main && a.score >= 0.25).slice(0, 3);
  return { f, main, traits };
}

// ---------- sections ----------
function hero(D, A) {
  const name = (S.account && S.account.gamertag) || L("stats.player");
  const gs = D.gsEarned;
  const xp = Math.round(D.totalH * 10 + D.played.length * 40 + (gs ? gs / 5 : sum(D.progs.map((r) => r.prog)) * 2) + D.n100 * 150 + D.rated.length * 20);
  const lvl = Math.floor(Math.sqrt(xp / 50)) + 1;
  const lo = 50 * (lvl - 1) ** 2, hi = 50 * lvl ** 2;
  const title = lvl < 5 ? L("stats.rookie") : lvl < 10 ? L("stats.enthusiast") : lvl < 15 ? L("stats.veteran") : lvl < 20 ? L("stats.master") : lvl < 30 ? L("stats.legend") : L("stats.immortal");
  const mini = [
    [L("stats.totalPlaytime"), D.totalH ? fH(D.totalH) : "–", D.totalH ? L("stats.days", fmt(D.totalH / 24)) : L("stats.refreshXboxSee")],
    [L("overview.games"), fmt(D.R.length), L("stats.purchased", fmt(D.owned.length))],
    [L("app.played"), fmt(D.played.length), P(D.played.length, D.R.length)],
    gs ? [gamerscore(), fmt(gs), L("stats.possible", pc(gs, D.gsTotal), fmt(D.gsTotal))]
      : [L("stats.avgAchievements"), D.progs.length ? pctS(fmt(mean(D.progs.map((r) => r.prog)))) : "–", D.n100 ? L("stats.fullyCompleted", games(D.n100)) : L("stats.no100Yet")],
  ];
  return `<section class="sx w12 hero">
    <div class="hero-l">
      <div class="avatar">${esc(initials(name))}</div>
      <div class="who">
        <div class="gt">${esc(name)}</div>
        <div class="lvl" data-tip="${esc(L("stats.levelComesPlaytimeGamesPlayedAchievements", fmt(hi - xp)))}">
          <b>${L("stats.level")} ${lvl}</b> · ${title} <span class="muted">${fmt(xp)} XP</span>
          <div class="xp"><i style="width:${pc(xp - lo, hi - lo)}%"></i></div>
        </div>
      </div>
    </div>
    <div class="arch">
      <div class="arch-e">${A.main.e}</div>
      <div>
        <div class="arch-k">${L("stats.playerType")}</div>
        <div class="arch-n">${A.main.n()}</div>
        <div class="arch-d">${esc(A.main.d(A.f))}</div>
        ${A.traits.length ? `<div class="traits">${A.traits.map((t) => `<span class="trait" data-tip="${esc(t.d(A.f))}">${t.e} ${t.n()}</span>`).join("")}</div>` : ""}
      </div>
    </div>
    <div class="hero-r">
      ${mini.map(([k, v, s]) => `<div class="mini"><span class="k">${k}</span><b>${v}</b><span class="s">${esc(s)}</span></div>`).join("")}
    </div>
  </section>`;
}

function karne(D, A) {
  const f = A.f;
  const subj = [];
  const g5 = (x, t) => (x == null ? null : x >= t[0] ? 5 : x >= t[1] ? 4 : x >= t[2] ? 3 : x >= t[3] ? 2 : 1);
  if (f.tasteAvg != null) subj.push([L("stats.taste"), g5(f.tasteAvg, [8.2, 7.6, 7.0, 6.3]), L("stats.gamesPlayedAverageUsers", fU(f.tasteAvg))]);
  if (f.avgProg != null) subj.push([L("stats.finishing"), g5(f.avgProg, [60, 40, 25, 12]), L("stats.averageAchievementsGamesLaunched", fmt(f.avgProg))]);
  if (f.backlogRatio != null) subj.push([L("stats.backlogDiscipline"), g5(1 - f.backlogRatio, [0.85, 0.7, 0.55, 0.4]), L("stats.purchasesAreUnplayed", pc(f.backlogRatio, 1))]);
  const gen = new Set(D.played.flatMap((r) => r.genres));
  if (gen.size) subj.push([L("stats.variety"), g5(gen.size, [14, 9, 6, 3]), L("stats.whatPlayedSpansGenres", fmt(gen.size))]);
  const medH = median(D.played.filter((r) => r.hasMin).map((r) => r.hrs));
  if (medH != null) subj.push([L("stats.patience"), g5(medH, [15, 8, 4, 2]), L("stats.givePlayedGameMedian", fH(medH))]);
  let keep = null;
  if (D.laterR.length) {
    const lt = D.laterR.filter((r) => !r.touched).length / D.laterR.length;
    keep = g5(1 - lt, [0.6, 0.45, 0.3, 0.15]);
    subj.push([L("stats.keepingPromises"), keep, L("stats.neverTouchedPlayLaterList", pc(lt, 1))]);
  }
  if (subj.length < 2) return "";
  const english = I18N.lang === "en";
  const NAMES = L("stats.gradeNames");
  const LETTER = { 5: "A", 4: "B", 3: "C", 2: "D", 1: "F" };
  const avg = mean(subj.map((s) => s[1]));
  const belge = avg >= 4.5 ? L("stats.honorRoll") : avg >= 3.5 ? L("stats.meritAward") : avg >= 2.5 ? L("stats.passedYear") : L("stats.summerSchool");
  let comment = L("stats.calmWellBehavedStudentWhoLoves");
  if (f.backlogRatio != null && f.backlogRatio > 0.55) comment = L("stats.shouldPlayGamesAlreadyShelfBefore");
  else if (D.laterR.length >= 5 && keep != null && keep <= 2) comment = L("stats.addsGamesPlayLaterListThen");
  else if (f.avgProg != null && f.avgProg >= 50) comment = L("stats.roleModelClassWhenComesAchievement");
  else if (f.tasterShare != null && f.tasterShare > 0.5) comment = L("stats.easilyDistractedClassPeeksEveryGame");
  else if (f.top3Share != null && f.top3Share > 0.6) comment = L("stats.neverLetsGoFavouriteGamePlays");
  return section("karne", L("stats.reportCard"), L("stats.gradesAreCalculatedOwnData"),
    `<table class="karne">${subj.map(([n, g, t]) => `<tr><td>${n}</td><td class="note n${g}">${english ? LETTER[g] : g}</td><td><b>${NAMES[g]}</b><span>${esc(t)}</span></td></tr>`).join("")}</table>
    <div class="karne-f"><div><span class="k">${L("stats.average")}</span><b>${english ? fmt(avg - 1, 2) + " GPA" : fmt(avg, 2)}</b></div><div class="belge">${belge}</div></div>
    <p class="davranis"><b>${L("stats.teachersComment")}</b> ${esc(comment)}</p>`, "w5");
}

function factsList(D) {
  const F = [];
  const H = D.totalH;
  if (H >= 5) {
    F.push(["🎬", L("stats.couldWatchedExtendedLordRingsTrilogy", fH(H), fmt(H / 11.4))]);
    F.push(["🚶", L("stats.walkingDistance", fH(H), fmt(H / 130, H / 130 < 10 ? 1 : 0), fmt(H / 90, H / 90 < 10 ? 1 : 0), fmt(H * 5))]);
    F.push(["🩺", L("stats.totalEqualsFull24HourDays", fmt(H / 24), fmt(H / 8))]);
  }
  const fullR = D.R.filter((r) => r.full);
  if (fullR.length >= 5) {
    const t = sum(fullR.map((r) => r.full));
    F.push(["♾️", L("stats.finishingEverythingLibrary100Takes8", fH(t), fmt(t / 8 / 365, 1))]);
  }
  const seq = D.R.filter((r) => /(\s|^)(2|3|4|5|6|7|8|ii|iii|iv|v|vi)(\s|:|$)/i.test(cleanTitle(r.g.name)));
  if (D.R.length >= 10 && seq.length) F.push(["🔁", L("stats.libraryAreSequels23Ii", pc(seq.length, D.R.length))]);
  const letters = {};
  for (const r of D.R) { const c = (cleanTitle(r.g.name).replace(/^the\s+/i, "").trim()[0] || "").toUpperCase(); if (/[A-Z]/.test(c)) letters[c] = (letters[c] || 0) + 1; }
  const topL = Object.entries(letters).sort((a, b) => b[1] - a[1])[0];
  if (topL && D.R.length >= 15) F.push(["🔤", L("stats.mostGamesStart", topL[0], games(topL[1]))]);
  const longName = D.R.slice().sort((a, b) => b.g.name.length - a.g.name.length)[0];
  if (longName && longName.g.name.length > 30) F.push(["📏", L("stats.longestTitleCharacters", gl(longName), longName.g.name.length)]);
  const votes = sum(D.R.map((r) => r.votes));
  if (votes) F.push(["🗳️", L("stats.metacriticUsersRatedGamesLibrary", fmt(votes))]);
  const shortest = D.R.filter((r) => r.plus).sort(by("plus", 1))[0];
  if (shortest) F.push(["⏱️", L("stats.shortestGameDoneLunchBreak", gl(shortest), fH(shortest.plus))]);
  const acqs = D.owned.filter((r) => r.acq);
  if (acqs.length >= 10) {
    const wd = [0, 0, 0, 0, 0, 0, 0];
    for (const r of acqs) wd[new Date(r.acq).getDay()]++;
    const best = wd.indexOf(Math.max(...wd));
    F.push(["🛒", L("stats.peakShoppingPeriod", DAYS()[best], games(wd[best]))]);
  }
  if (D.gsEarned && D.achR.length >= 3) {
    const top = D.achR.slice().sort((a, b) => b.ach.gs - a.ach.gs)[0];
    if (top.ach.gs) F.push(["🎮", L("stats.gamerscoreComesOneGameG", pc(top.ach.gs, D.gsEarned), gl(top), fmt(top.ach.gs))]);
  }
  const noMin = D.touched.filter((r) => !r.hasMin).length;
  if (noMin && D.touched.length >= 10) F.push(["🤫", L("stats.xboxDidntRecordPlaytimeLaunchedSo", games(noMin))]);
  return F;
}
function funFacts(D) {
  const F = factsList(D);
  if (!F.length) return "";
  return section("fun", L("stats.funFacts"), "",
    `<ul class="sfacts">${F.map(([e, t]) => `<li><span class="fe">${e}</span><span>${t}</span></li>`).join("")}</ul>`, "w7");
}

function funnel(D) {
  const N = D.R.length;
  if (N < 5) return "";
  const steps = [
    [L("stats.library"), N, L("stats.gamesBoughtPlusGamePassFree")],
    [L("stats.launchedLeastOnce"), D.touched.length, L("stats.gamesAnyTraceXbox")],
    [L("stats.countedPlayed"), D.played.length, L("stats.byRuleSettingsManualMarks")],
    [L("stats.halfAchievements"), D.R.filter((r) => r.prog != null && r.prog >= 50).length, L("stats.atLeastHalf")],
    [L("stats.allAchievements"), D.n100, L("stats.everyAchievementUnlocked")],
  ];
  return section("funnel", L("stats.libraryFunnel"), L("stats.gamesJourneyBoughtFinished"),
    `<div class="funnel">${steps.map(([n, v, t], i) => `<div class="fs" data-tip="${esc(t)}">
      <span class="fn">${n}</span>
      <div class="fb"><i style="width:${Math.max(1.5, pc(v, N))}%"></i></div>
      <span class="fv"><b>${fmt(v)}</b>${i ? ` <span class="muted">${P(v, steps[i - 1][1])}</span>` : ""}</span>
    </div>`).join("")}</div>
    <p class="note-s">${L("stats.percentagesAreRelativePreviousStep")}</p>`, "w6");
}

// backlog calculator (interactive)
const LISTS = {
  backlog: [() => L("stats.purchasedGamesIHaventPlayed"), (D) => D.backlog],
  later: [() => L("stats.myPlayLaterList"), (D) => D.laterR.filter((r) => !r.played)],
  good: [() => L("stats.unplayedGamesRated8"), (D) => D.unplayed.filter((r) => r.user != null && r.user >= 8)],
  all: [() => L("stats.everythingIHaventPlayed"), (D) => D.unplayed],
};
function calcBacklog(D) {
  const list = (LISTS[ST.list] || LISTS.backlog)[1](D);
  const withH = list.filter((r) => r.plus);
  const tot = sum(withH.map((r) => r.plus));
  const days = tot / (ST.hpd || 1);
  const end = Date.now() + days * DAY;
  let quip;
  const y = days / 365;
  if (!list.length) quip = L("stats.nothingListCongratulationsTimeGoShopping");
  else if (!withH.length) quip = L("stats.lengthTheseGamesIsntKnownYet");
  else if (y < 0.1) quip = L("stats.weeksWorkStartNow");
  else if (y < 0.5) quip = L("stats.thinkOneSummerHoliday");
  else if (y < 1.5) quip = L("stats.couldBeNewYearsResolution");
  else if (y < 4) quip = L("stats.fewBigReleasesWillLandList");
  else if (y < 10) quip = L("stats.byTimeFinishNewXboxGeneration");
  else quip = L("stats.collectionLeaveGrandchildren");
  return `<div class="bk-res">
    <div><span class="k">${L("stats.games")}</span><b>${fmt(list.length)}</b><span class="s">${withH.length < list.length ? L("stats.lengthUnknown", fmt(list.length - withH.length)) : L("stats.allLengthsKnown")}</span></div>
    <div><span class="k">${L("stats.totalTime")}</span><b>${fH(tot)}</b><span class="s">${L("stats.mainExtras")}</span></div>
    <div><span class="k">${L("stats.finishDate")}</span><b>${withH.length ? dateL(end, { month: "short", year: "numeric" }) : "–"}</b><span class="s">${withH.length ? L("stats.days", fmt(days)) : ""}</span></div>
  </div><p class="quip">${quip}</p>`;
}
const hpdLabel = () => `${fmt(ST.hpd, ST.hpd % 1 ? 1 : 0)} ${L(ST.hpd === 1 ? "unit.hour" : "unit.hours")}`;
function backlogCalc(D) {
  if (D.R.length < 3) return "";
  return section("backlog", L("stats.backlogCalculator"), L("stats.ifPlayEveryDayWhenWill"),
    `<div class="bk-ctl">
      <select id="bkList">${Object.entries(LISTS).map(([k, [n]]) => `<option value="${k}"${k === ST.list ? " selected" : ""}>${n()}</option>`).join("")}</select>
      <label>${L("stats.perDay")} <input id="bkHpd" type="range" min="0.5" max="8" step="0.5" value="${ST.hpd}"> <b id="bkHpdV">${hpdLabel()}</b></label>
    </div><div id="bkOut">${calcBacklog(D)}</div>`, "w6");
}

function scoreDist(D) {
  const sc = D.scored;
  if (sc.length < 8) return "";
  const bins = Array.from({ length: 10 }, (_, i) => ({ lo: i, p: 0, u: 0 }));
  for (const r of sc) { const b = bins[Math.min(9, Math.floor(r.user))]; r.played ? b.p++ : b.u++; }
  const first = bins.findIndex((b) => b.p + b.u), max = Math.max(...bins.map((b) => b.p + b.u));
  const use = bins.slice(Math.max(0, Math.min(first, 4)));
  const pS = D.played.filter((r) => r.user != null), uS = D.unplayed.filter((r) => r.user != null);
  const mp = mean(pS.map((r) => r.user)), mu = mean(uS.map((r) => r.user));
  let verdict = "";
  if (mp != null && mu != null) {
    const d = mp - mu;
    verdict = Math.abs(d) < 0.15 ? L("stats.whatPlayedWhatDidntAreEqually")
      : d > 0 ? L("stats.gamesPlayedScorePointsHigherAverage", fU(d))
        : L("stats.unplayedGamesScoreHigherByAverage", fU(-d));
  }
  const bars = use.map((b) => {
    const t = b.p + b.u;
    return `<div class="vb" data-tip="${esc(L("stats.scorePlayedNotPlayed", b.lo, b.lo + 1, games(t), b.p, b.u))}">
      <div class="vs" style="height:${(t / max) * 100}%">${segs(b.u, b.p)}</div>
      <span>${b.lo}–${b.lo + 1}</span></div>`;
  }).join("");
  return section("dist", L("stats.scoreDistribution"), L("stats.libraryByMetacriticUserScore"),
    `${LG2()}<div class="vbars">${bars}</div>
    <div class="cmp2"><div><span class="k">${L("stats.playedAvg")}</span><b>${fU(mp)}</b></div><div><span class="k">${L("stats.unplayedAvg")}</span><b>${fU(mu)}</b></div><div><span class="k">${L("stats.libraryMedian")}</span><b>${fU(median(sc.map((r) => r.user)))}</b></div></div>
    ${verdict ? `<p class="verdict">${verdict}</p>` : ""}`, "w6");
}

function scatter(D) {
  const PTS = D.R.filter((r) => r.user != null && r.meta != null);
  if (PTS.length < 10) return "";
  const W = 560, Hh = 370, pl = 46, pr = 12, pt = 12, pb = 42;
  const x0 = Math.max(0, Math.floor((Math.min(...PTS.map((r) => r.meta)) - 3) / 10) * 10), x1 = 100;
  const y0 = Math.max(0, Math.floor(Math.min(...PTS.map((r) => r.user)) - 0.3)), y1 = 10;
  const xt = [], yt = [];
  for (let v = x0 + 10; v <= 100; v += 10) xt.push(v);
  for (let v = y0 + 1; v <= 10; v += y1 - y0 > 6 ? 2 : 1) yt.push(v);
  const X = (v) => pl + ((Math.max(x0, v) - x0) / (x1 - x0)) * (W - pl - pr);
  const Y = (v) => pt + (1 - (Math.max(y0, v) - y0) / (y1 - y0)) * (Hh - pt - pb);
  const q = { tl: 0, tr: 0, bl: 0, br: 0 };
  for (const r of PTS) q[(r.user >= 7.5 ? "t" : "b") + (r.meta >= 75 ? "r" : "l")]++;
  const grid = xt.map((v) => `<line x1="${X(v)}" x2="${X(v)}" y1="${pt}" y2="${Hh - pb}" class="gl0"/><text x="${X(v)}" y="${Hh - pb + 16}" class="ax" text-anchor="middle">${v}</text>`).join("")
    + yt.map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" class="gl0"/><text x="${pl - 8}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}</text>`).join("");
  const dots = PTS.sort((a, b) => a.played - b.played).map((r) => `<circle cx="${X(r.meta).toFixed(1)}" cy="${Y(r.user).toFixed(1)}" r="4.5" style="fill:${r.played ? C1 : C2}" class="dot" data-open="${esc(r.id)}" data-tip="${esc(`${r.name}\n${L("details.users")} ${fU(r.user)} · ${metascore()} ${r.meta}${r.played ? "\n" + L("stats.played") : ""}`)}"/>`).join("");
  const qd = (t, x, y, a) => `<text x="${x}" y="${y}" class="ql" text-anchor="${a}">${t}</text>`;
  const svg = `<svg viewBox="0 0 ${W} ${Hh}" class="scat" role="img" aria-label="${esc(L("stats.metascoreVsUserScore"))}">
    ${grid}
    <line x1="${X(Math.max(x0, y0 * 10))}" y1="${Y(Math.max(x0, y0 * 10) / 10)}" x2="${X(x1)}" y2="${Y(x1 / 10)}" class="diag"/>
    <line x1="${X(75)}" x2="${X(75)}" y1="${pt}" y2="${Hh - pb}" class="qline"/><line x1="${pl}" x2="${W - pr}" y1="${Y(7.5)}" y2="${Y(7.5)}" class="qline"/>
    ${qd(`${L("stats.peoplesHeroes")} · ${q.tl}`, pl + 6, pt + 14, "start")}${qd(`${L("stats.everyoneLoves")} · ${q.tr}`, W - pr - 6, pt + 14, "end")}
    ${qd(`${L("stats.nobodyLoved")} · ${q.bl}`, pl + 6, Hh - pb - 8, "start")}${qd(`${L("stats.criticsDarlings")} · ${q.br}`, W - pr - 6, Hh - pb - 8, "end")}
    ${dots}
    <text x="${(W + pl) / 2}" y="${Hh - 4}" class="axt" text-anchor="middle">${L("score.critics")}</text>
    <text transform="translate(12 ${(Hh - pb + pt) / 2}) rotate(-90)" class="axt" text-anchor="middle">${L("sort.user")}</text>
  </svg>`;
  const dis = PTS.filter((r) => r.votes >= 30).map((r) => ({ ...r, d: r.user * 10 - r.meta }));
  const fans = dis.slice().sort(by("d")).filter((r) => r.d > 5).slice(0, 5);
  const crit = dis.slice().sort(by("d", 1)).filter((r) => r.d < -5).slice(0, 5);
  const r = spearman(PTS.map((x) => x.meta), PTS.map((x) => x.user));
  const li = (x, s) => `<li>${th(x, 28)}<span class="nm">${gl(x)}</span><span class="dv">${s}${fmt(Math.abs(x.d))}</span></li>`;
  return section("scatter", L("stats.playersVsCritics"),
    L("stats.eachDotGamePlayersLikedOnes", fmt(r, 2), strength(r)),
    `<div class="sc-wrap"><div>${LG2()}${svg}</div>
    <div class="sc-side">
      ${fans.length ? `<h3>${L("stats.playersLikedTheseMore")}</h3><ul class="mini-l">${fans.map((x) => li(x, "+")).join("")}</ul>` : ""}
      ${crit.length ? `<h3>${L("stats.criticsLikedTheseMore")}</h3><ul class="mini-l">${crit.map((x) => li(x, "−")).join("")}</ul>` : ""}
      <p class="note-s">${L("stats.differenceUserScore10MetascoreGames")}</p>
    </div></div>`, "w12");
}

function topHours(D) {
  const Lh = D.withMin.slice().sort(by("hrs"));
  if (Lh.length < 3) return "";
  const top = Lh.slice(0, 10), max = top[0].hrs;
  let cum = 0, k = 0;
  for (const r of Lh) { cum += r.hrs; k++; if (cum >= D.totalH / 2) break; }
  const extra = Lh.length > 10 ? L("stats.gamesPlaytime", pc(k, Lh.length), fmt(Lh.length)) : "";
  return section("top", L("stats.whereHoursWent"), L("stats.halfHoursWentJust", games(k), extra),
    `<div class="hbars">${top.map((r) => `<div class="hb">${th(r, 30)}<span class="nm">${gl(r)}</span>
      <div class="trk"><i style="width:${(r.hrs / max) * 100}%;background:${C1}"></i></div>
      <span class="v"><b>${fH(r.hrs)}</b> <span class="muted">${pctS(fmt((r.hrs / D.totalH) * 100, r.hrs / D.totalH < 0.1 ? 1 : 0))}</span></span></div>`).join("")}</div>`, "w6");
}

function hoursBuckets(D) {
  const Lh = D.withMin;
  if (Lh.length < 6) return "";
  const B = [[0, 1, L("stats.briefSession"), "<1"], [1, 5, L("stats.warmUp"), "1–5"], [5, 15, L("stats.gettingSerious"), "5–15"], [15, 40, L("stats.longTerm"), "15–40"], [40, 100, L("stats.marriage"), "40–100"], [100, 1e9, L("stats.lifelong"), "100+"]];
  const c = B.map(([a, b]) => Lh.filter((r) => r.hrs >= a && r.hrs < b));
  const max = Math.max(...c.map((x) => x.length));
  const hs = Lh.map((r) => r.hrs);
  const extra = `<div class="cmp2">
    <div><span class="k">${L("stats.medianPerGame")}</span><b>${fH(median(hs))}</b><span class="s">${L("stats.averageLabel")} ${fH(mean(hs))}</span></div>
    <div><span class="k">${L("stats.droppedWithinHour")}</span><b>${P(c[0].length, Lh.length)}</b><span class="s">${games(c[0].length)}</span></div>
    <div><span class="k">${L("stats.longCommitments")}</span><b>${fmt(c[4].length + c[5].length)}</b><span class="s">${L("stats.gamesTotal")} ${fH(sum([...c[4], ...c[5]].map((r) => r.hrs)))}</span></div>
  </div>`;
  return section("buckets", L("stats.relationshipStatus"), L("stats.gamesPlaytimeByHowLongPlayed"),
    `<div class="vbars tall">${B.map(([, , n, l], i) => `<div class="vb" data-tip="${esc(`${n} (${l} ${HU()}): ${games(c[i].length)}${c[i].length ? "\n" + L("stats.example") + c[i].slice().sort(by("hrs")).slice(0, 3).map((r) => r.name).join(separator()) : ""}`)}">
      <div class="vs" style="height:${(c[i].length / max) * 100}%"><b class="vt">${c[i].length}</b>${c[i].length ? `<i style="flex:1;background:${C1}"></i>` : ""}</div>
      <span>${n}<small>${l} ${HU()}</small></span></div>`).join("")}</div>${extra}`, "w6");
}

function youVsHltb(D) {
  const Lh = D.R.filter((r) => r.hasMin && r.main);
  if (Lh.length < 6) return "";
  for (const r of Lh) r.ratio = r.hrs / r.main;
  const B = [
    [L("stats.justTaste"), (r) => r.ratio < 0.25, "#6c7a73"],
    [L("stats.leftHalfway"), (r) => r.ratio >= 0.25 && r.ratio < 0.75, C2],
    [L("stats.probablyFinished"), (r) => r.ratio >= 0.75 && r.ratio < 1.5, C1],
    [L("stats.keptGoingGoing"), (r) => r.ratio >= 1.5, "var(--c3)"],
  ];
  const g = B.map(([n, f, col]) => ({ n, col, L: Lh.filter(f) }));
  const over = Lh.filter((r) => r.full && r.hrs > r.full * 1.2).map((r) => ({ ...r, x: r.hrs / r.full })).sort(by("x")).slice(0, 5);
  const fin = Lh.filter((r) => r.ratio >= 0.75 && r.ratio < 3);
  const med = median(fin.map((r) => r.ratio));
  const speed = med == null ? "" : med < 0.95 ? L("stats.gamesWherePassedMainStoryYoure", fmt((1 - med) * 100))
    : med > 1.1 ? L("stats.gamesWherePassedMainStoryPlay", fmt(med, 1))
      : L("stats.storyTimeExact");
  return section("hltb", L("stats.vsHowlongtobeat"), L("stats.playtimeComparedEachGamesMainStory"),
    `<div class="stack">${g.map((x) => `<i style="flex:${x.L.length || 0};background:${x.col}" data-tip="${esc(`${x.n}: ${games(x.L.length)}`)}"></i>`).join("")}</div>
    <div class="stack-l">${g.map((x) => `<div><span><i style="background:${x.col}"></i>${x.n}</span><b>${x.L.length}</b><small>${x.L.slice().sort(by("hrs")).slice(0, 2).map((r) => gl(r)).join(separator())}</small></div>`).join("")}</div>
    ${speed ? `<p class="verdict">${speed}</p>` : ""}
    ${over.length ? `<h3>${L("stats.beyondCompletionist")}</h3><ul class="mini-l">${over.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${L("stats.completionistTime", fmt(r.x, 1))}</span></li>`).join("")}</ul>` : ""}`, "w6");
}

function eras(D) {
  const Ly = D.R.filter((r) => r.year);
  if (Ly.length < 8) return "";
  const lo = Math.max(Math.min(...Ly.map((r) => r.year)), 1990), b0 = Math.floor(lo / 5) * 5;
  const buckets = [];
  for (let y = b0; y <= YEAR; y += 5) buckets.push({ y, p: 0, u: 0, h: 0, us: [] });
  for (const r of Ly) {
    const b = buckets[Math.max(0, Math.floor((Math.max(r.year, b0) - b0) / 5))];
    if (!b) continue;
    r.played ? b.p++ : b.u++; b.h += r.hrs; if (r.user != null) b.us.push(r.user);
  }
  const max = Math.max(...buckets.map((b) => b.p + b.u));
  const gold = buckets.slice().sort((a, b) => b.h - a.h)[0];
  const best = buckets.filter((b) => b.us.length >= 3).sort((a, b) => mean(b.us) - mean(a.us))[0];
  const oldest = Ly.filter((r) => !r.sus).sort(by("year", 1))[0] || Ly.slice().sort(by("year", 1))[0], newest = Ly.slice().sort(by("year"))[0];
  const lbl = (b) => (b.y + 4 >= YEAR ? `${b.y}+` : `${b.y}–${String(b.y + 4).slice(2)}`);
  const medianYear = Math.round(median(Ly.map((r) => r.year)));
  return section("eras", L("stats.eras"), L("stats.medianReleaseYearLibraryOldestNewest", medianYear, gl(oldest), oldest.year, gl(newest), newest.year),
    `${LG2()}<div class="vbars">${buckets.map((b) => `<div class="vb" data-tip="${esc(L("stats.playedHours", lbl(b), games(b.p + b.u), b.p, fH(b.h), b.us.length ? L("stats.averageUserScoreLine", fU(mean(b.us))) : ""))}">
      <div class="vs" style="height:${((b.p + b.u) / max) * 100}%">${segs(b.u, b.p)}</div><span>${lbl(b)}</span></div>`).join("")}</div>
    <div class="cmp2">${gold && gold.h ? `<div><span class="k">${L("stats.goldenAge")}</span><b>${lbl(gold)}</b><span class="s">${L("stats.hoursWentGamesEra", pc(gold.h, D.totalH))}</span></div>` : ""}
    ${best ? `<div><span class="k">${L("stats.bestRatedEra")}</span><b>${lbl(best)}</b><span class="s">${L("stats.avgLibrary", fU(mean(best.us)))}</span></div>` : ""}</div>`, "w6");
}

function purchases(D) {
  const La = D.owned.filter((r) => r.acq);
  if (La.length < 6) return "";
  const ys = {};
  for (const r of La) { const y = new Date(r.acq).getFullYear(); (ys[y] = ys[y] || { y, p: 0, u: 0 }); r.played ? ys[y].p++ : ys[y].u++; }
  const arr = Object.values(ys).sort((a, b) => a.y - b.y);
  const max = Math.max(...arr.map((b) => b.p + b.u));
  const top = arr.slice().sort((a, b) => b.p + b.u - (a.p + a.u))[0];
  const mo = new Array(12).fill(0);
  for (const r of La) mo[new Date(r.acq).getMonth()]++;
  const mMax = Math.max(...mo), mBest = mo.indexOf(mMax);
  const fossil = La.filter((r) => !r.touched).sort(by("acq", 1))[0];
  const thisY = La.filter((r) => new Date(r.acq).getFullYear() === YEAR);
  const thisYUn = thisY.filter((r) => !r.touched).length;
  const fossilDate = fossil && dateL(fossil.acq, { month: "long", year: "numeric" });
  const months = MONTHS(), labels = MON3();
  return section("buy", L("stats.shoppingHistory"), L("stats.biggestShoppingYearWasPlayedThem", top.y, games(top.p + top.u), pc(top.p, top.p + top.u)),
    `${LG2()}<div class="vbars">${arr.map((b) => `<div class="vb" data-tip="${esc(L("stats.boughtPlayedWaiting", b.y, games(b.p + b.u), b.p, b.u))}">
      <div class="vs" style="height:${((b.p + b.u) / max) * 100}%">${segs(b.u, b.p)}</div><span>${String(b.y).slice(arr.length > 8 ? 2 : 0)}</span></div>`).join("")}</div>
    <h3>${L("stats.whichMonthDoBuy")}</h3>
    <div class="months">${mo.map((v, i) => `<div data-tip="${esc(`${months[i]}: ${games(v)}`)}"><i style="height:${mMax ? Math.max(4, (v / mMax) * 100) : 0}%;${i === mBest ? "" : "opacity:.45"}"></i><span>${labels[i]}</span></div>`).join("")}</div>
    <div class="cmp2">
      <div><span class="k">${L("stats.favouriteShoppingMonth")}</span><b>${months[mBest]}</b><span class="s">${games(mMax)}${[10, 11, 5, 6].includes(mBest) ? L("stats.saleSeason") : ""}</span></div>
      ${thisY.length ? `<div><span class="k">${L("stats.bought", YEAR)}</span><b>${games(thisY.length)}</b><span class="s">${thisYUn ? L("stats.neverLaunched", thisYUn) : L("stats.allLaunched")}</span></div>` : ""}
      ${fossil ? `<div><span class="k">${L("stats.fossil")}</span><b class="sm">${gl(fossil)}</b><span class="s">${L("stats.waitingBeLaunchedSinceYears", fossilDate, fmt((Date.now() - fossil.acq) / DAY / 365, 1))}</span></div>` : ""}
    </div>`, "w6");
}

function activity(D) {
  const Ll = D.R.filter((r) => r.last);
  if (Ll.length < 5) return "";
  const now = new Date(), months = [];
  for (let i = 23; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ y: d.getFullYear(), m: d.getMonth(), L: [] }); }
  for (const r of Ll) { const d = new Date(r.last); const mm = months.find((x) => x.y === d.getFullYear() && x.m === d.getMonth()); if (mm) mm.L.push(r); }
  const max = Math.max(1, ...months.map((x) => x.L.length));
  const fridge = D.played.filter((r) => r.hrs >= 15 && r.last && Date.now() - r.last > 365 * DAY).sort(by("hrs")).slice(0, 5);
  const recent = Ll.slice().sort(by("last")).slice(0, 5);
  const mon = (r) => fmt((Date.now() - r.last) / DAY / 30);
  const names = MONTHS(), labels = MON3();
  const monthYear = (x, short) => {
    const month = (short ? labels : names)[x.m], year = short ? String(x.y).slice(2) : x.y;
    return L("stats.monthLabel", month, year);
  };
  return section("act", L("stats.recentActivity"), L("stats.last24MonthsByMonthLast"),
    `<div class="months wide">${months.map((x) => `<div data-tip="${esc(`${monthYear(x, false)}: ${L("stats.lastSession", games(x.L.length))}${x.L.length ? "\n" + x.L.slice(0, 4).map((r) => r.name).join(separator()) : ""}`)}"><i style="height:${x.L.length ? Math.max(5, (x.L.length / max) * 100) : 0}%"></i><span>${x.m === 0 || x === months[0] ? monthYear(x, true) : labels[x.m]}</span></div>`).join("")}</div>
    <div class="two">
      <div><h3>${L("stats.latestCrushes")}</h3><ul class="mini-l">${recent.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${dateL(r.last, { day: "numeric", month: "short" })}</span></li>`).join("")}</ul></div>
      ${fridge.length ? `<div><h3>${L("stats.oldFlamesIce")}</h3><ul class="mini-l">${fridge.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${fH(r.hrs)} · ${L("stats.monthsAgo", mon(r))}</span></li>`).join("")}</ul></div>` : ""}
    </div>`, "w12");
}

function genres(D) {
  const map = new Map();
  for (const r of D.R) for (const gname of r.genres) {
    const x = map.get(gname) || { n: gname, c: 0, p: 0, h: 0, us: [] };
    x.c++; if (r.played) x.p++; x.h += r.hrs; if (r.user != null) x.us.push(r.user);
    map.set(gname, x);
  }
  const arr = [...map.values()].filter((x) => x.c >= 2);
  if (arr.length < 3) return "";
  const top = arr.sort((a, b) => b.c - a.c).slice(0, 10);
  const maxC = top[0].c, maxH = Math.max(1, ...top.map((x) => x.h));
  const byH = arr.slice().sort((a, b) => b.h - a.h)[0];
  const loyal = arr.filter((x) => x.p >= 2).sort((a, b) => b.h / b.p - a.h / a.p)[0];
  const bestS = arr.filter((x) => x.us.length >= 3).sort((a, b) => mean(b.us) - mean(a.us))[0];
  const ignored = arr.filter((x) => x.p === 0 && x.c >= 3).sort((a, b) => b.c - a.c)[0];
  return section("genre", L("stats.genres"), L("stats.basedMetacriticGenreTagsGameCan"),
    `<table class="gtab"><thead><tr><th>${L("app.genre")}</th><th>${L("stats.games")}</th><th>${L("stats.playedColumn")}</th><th>${L("stats.hours")}</th><th>${L("stats.avgScore")}</th></tr></thead><tbody>
    ${top.map((x) => `<tr><td>${esc(genreName(x.n))}</td><td><div class="cbar"><i style="width:${(x.c / maxC) * 60}%;background:${C2}"></i><b>${x.c}</b></div></td><td>${P(x.p, x.c)}</td>
      <td><div class="cbar"><i style="width:${(x.h / maxH) * 60}%;background:${C1}"></i><b>${x.h ? fH(x.h) : "–"}</b></div></td><td>${x.us.length ? uPill(mean(x.us)) : ""}</td></tr>`).join("")}
    </tbody></table>
    <div class="cmp2">
      ${byH && byH.h ? `<div><span class="k">${L("stats.mostHours")}</span><b class="sm">${esc(genreName(byH.n))}</b><span class="s">${fH(byH.h)}</span></div>` : ""}
      ${loyal && loyal.h ? `<div><span class="k">${L("stats.mostLoyalPerGame")}</span><b class="sm">${esc(genreName(loyal.n))}</b><span class="s">${L("stats.perGame")} ${fH(loyal.h / loyal.p)}</span></div>` : ""}
      ${bestS ? `<div><span class="k">${L("stats.bestRatedLibrary")}</span><b class="sm">${esc(genreName(bestS.n))}</b><span class="s">${L("stats.avg")} ${fU(mean(bestS.us))}</span></div>` : ""}
      ${ignored ? `<div><span class="k">${L("stats.neverTouched")}</span><b class="sm">${esc(genreName(ignored.n))}</b><span class="s">${L("stats.waiting", games(ignored.c))}</span></div>` : ""}
    </div>`, "w6");
}

// series detection: shared leading words of the titles
const STOPW = new Set(["the", "dead", "dark", "super", "red", "new", "final", "total", "age", "world", "black", "grand", "just", "mass", "rise", "shadow", "god", "little", "lost", "night", "sea", "state", "death", "far", "star", "call", "need", "tom", "middle", "sid", "lego", "disney", "marvel", "dragon", "sniper", "monster", "a", "battle", "kingdom", "crash", "sonic", "crimson", "ark", "my", "two", "one", "street", "space", "hello", "into"]);
const LINKW = new Set(["of", "the", "and", "de", "for", "a", "to", "in"]);
function franchises(D) {
  const words = (n) => cleanTitle(n).replace(/[™®©]/g, "").split(/[\s:–—-]+/).map((w) => w.replace(/[^\p{L}\p{N}']/gu, "")).filter(Boolean);
  const groupBy = (list, k) => { const m = new Map(); for (const x of list) { if (x.w.length < k) continue; const key = x.w.slice(0, k).join(" ").toLowerCase(); (m.get(key) || m.set(key, []).get(key)).push(x); } return m; };
  const items = D.R.map((r) => ({ r, w: words(r.g.name) })).filter((x) => x.w.length);
  const out = [];
  for (const [key, Lg] of groupBy(items, 1)) {
    if (Lg.length < 2) continue;
    if (STOPW.has(key) || key.length < 3 || /^\d+$/.test(key)) {
      for (const [k2, L2] of groupBy(Lg, 2)) {
        if (L2.length < 2) continue;
        // "Call of …", "Lord of the …": two words are not enough, so group by three
        if (LINKW.has(k2.split(" ")[1])) { for (const [, L3] of groupBy(L2, 3)) if (L3.length >= 2) out.push(L3); }
        else out.push(L2);
      }
    } else out.push(Lg);
  }
  const S2 = out.map((Lg) => {
    let k = 1;
    while (Lg.every((x) => x.w.length > k && x.w[k].toLowerCase() === Lg[0].w[k].toLowerCase()) && k < 3) k++;
    // label from the best-cased title ("Resident Evil", not "resident evil")
    const cands = Lg.map((x) => x.w.slice(0, k).join(" "));
    const mixed = cands.find((c) => c !== c.toLowerCase() && c !== c.toUpperCase());
    const label = mixed || (cands.find((c) => c !== c.toLowerCase()) || cands[0].replace(/\p{L}+/gu, (w) => w[0].toUpperCase() + w.slice(1)));
    const rs = Lg.map((x) => x.r);
    return { label, rs, h: sum(rs.map((r) => r.hrs)), p: rs.filter((r) => r.played).length, us: rs.filter((r) => r.user != null).map((r) => r.user) };
  }).filter((x) => x.rs.length >= 2 && x.label.length >= 3).sort((a, b) => b.rs.length - a.rs.length || b.h - a.h).slice(0, 8);
  if (S2.length < 2) return "";
  // Keep series membership independent of language; translate the label only when the titles agree.
  if (I18N.lang === "zh-CN") for (const x of S2) {
    const first = x.rs[0].name;
    let i = 0;
    while (i < first.length && x.rs.every((r) => r.name[i] === first[i])) i++;
    const prefix = first.slice(0, i).replace(/[\s:：–—-]+$/, "");
    if (/\p{Script=Han}.*\p{Script=Han}/u.test(prefix)) x.label = prefix;
  }
  const fav = S2.slice().sort((a, b) => b.h - a.h)[0];
  return section("series", L("stats.series"), fav.h ? L("stats.favouriteSeries", esc(fav.label), games(fav.rs.length), fH(fav.h)) : L("stats.seriesMoreThanOneGameLibrary"),
    `<div class="series">${S2.map((x) => `<div class="ser" data-tip="${esc(x.rs.map((r) => `${r.name}${r.hrs ? ` — ${fH(r.hrs)}` : ""}`).join("\n"))}">
      <div class="covers">${x.rs.slice(0, 4).map((r) => th(r, 34)).join("")}</div>
      <div class="sn">${esc(x.label)}</div>
      <div class="ss">${games(x.rs.length)} · ${L("stats.playedCount", x.p)}${x.h ? ` · ${fH(x.h)}` : ""}${x.us.length ? ` · ${L("stats.avg")} ${fU(mean(x.us))}` : ""}</div>
      <div class="fb"><i style="width:${pc(x.p, x.rs.length)}%"></i></div>
    </div>`).join("")}</div>
    <p class="note-s">${L("stats.seriesAreGuessedSharedTitleBeginnings")}</p>`, "w12");
}

function devicesGp(D) {
  const devs = Object.create(null);
  for (const r of D.touched) {
    const ds = [...new Set(r.devices.map(deviceName))];
    for (const d of ds) { (devs[d] = devs[d] || { n: d, c: 0, h: 0 }); devs[d].c++; devs[d].h += r.hrs / ds.length; }
  }
  const dv = Object.values(devs).sort((a, b) => b.c - a.c);
  const grp = (Lg) => {
    const pl = Lg.filter((r) => r.played), sc = Lg.filter((r) => r.user != null);
    return { n: Lg.length, pr: P(pl.length, Lg.length), h: sum(Lg.map((r) => r.hrs)), hp: mean(pl.filter((r) => r.hasMin).map((r) => r.hrs)), u: mean(sc.map((r) => r.user)) };
  };
  const A = grp(D.owned), B = grp(D.notOwned);
  let verdict = "";
  if (A.n >= 3 && B.n >= 3 && A.hp && B.hp) {
    const x = A.hp / B.hp;
    verdict = x >= 1.25 ? L("stats.spendMoreTimePerGamePurchases", fmt(x, 1))
      : x <= 0.8 ? L("stats.spendMoreTimePerGameGame", fmt(1 / x, 1))
        : L("stats.givePurchasesGamePassGamesAbout");
  }
  const rows = [[L("stats.games"), fmt(A.n), fmt(B.n)], [L("stats.playedLabel"), A.pr, B.pr], [L("stats.totalHours"), fH(A.h), fH(B.h)], [L("stats.perPlayedGame"), fH(A.hp), fH(B.hp)], [L("stats.avgUserScore"), fU(A.u), fU(B.u)]];
  const maxD = Math.max(1, ...dv.map((x) => x.c));
  if (!dv.length && !(ST.scope === "all" && B.n)) return "";
  const body = `${ST.scope === "all" && B.n ? `<table class="vs-t"><thead><tr><th></th><th>${L("stats.purchasedHeading")}</th><th>${L("stats.gamePassFree")}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("")}</tbody></table>${verdict ? `<p class="verdict">${verdict}</p>` : ""}` : ""}
    ${dv.length ? `<h3>${L("stats.devices")}</h3><div class="hbars">${dv.map((x) => `<div class="hb nt"><span class="nm">${esc(x.n)}</span><div class="trk"><i style="width:${(x.c / maxD) * 100}%;background:${C2}"></i></div><span class="v"><b>${x.c}</b> ${L(x.c === 1 ? "unit.game" : "unit.games")}${x.h ? ` <span class="muted">· ${fH(x.h)}</span>` : ""}</span></div>`).join("")}</div>
    <p class="note-s">${L("stats.hoursGamesPlayedSeveralDevicesAre")}</p>` : ""}`;
  return section("gp", L("stats.purchasesVsGamePassDevices"), "", body, "w6");
}

function achievements(D) {
  const Lp = D.progs;
  if (Lp.length < 5) return "";
  const B = [[0, 1, "0"], [1, 25, "1–24"], [25, 50, "25–49"], [50, 75, "50–74"], [75, 100, "75–99"], [100, 1e9, "100"]];
  const c = B.map(([a, b]) => Lp.filter((r) => r.prog >= a && r.prog < b).length);
  const max = Math.max(...c);
  const near = Lp.filter((r) => r.prog >= 75 && r.prog < 100).sort(by("prog")).slice(0, 6);
  const eff = Lp.filter((r) => r.hrs >= 2 && r.prog > 0).map((r) => ({ ...r, e: r.prog / r.hrs })).sort(by("e")).slice(0, 3);
  const totalAchievements = D.gsTotal ? fmt(sum(D.achR.map((r) => r.ach.total))) : null;
  const gsBlock = D.gsTotal ? `<div class="cmp2"><div><span class="k">${gamerscore()}</span><b>${fmt(D.gsEarned)}</b><span class="s">${L("stats.libraryShare", pc(D.gsEarned, D.gsTotal), fmt(D.gsTotal))}</span></div>
    <div><span class="k">${L("stats.unlocked")}</span><b>${fmt(sum(D.achR.map((r) => r.ach.cur)))}</b><span class="s">${L("stats.achievements", totalAchievements)}</span></div>
    <div><span class="k">${L("stats.leftTable")}</span><b>${fmt(D.gsTotal - D.gsEarned)} G</b><span class="s">${L("stats.waitingBeEarned")}</span></div></div>`
    : `<p class="note-s">${L("stats.pressRefreshXboxOnceLoadGamerscore")}</p>`;
  const avgProgress = fmt(mean(Lp.map((r) => r.prog)));
  return section("ach", L("stats.achievementsHeading"), L("stats.averageAchievementsGamesLaunchedCompleted100", avgProgress, games(D.n100)),
    `<div class="vbars">${B.map(([, , n], i) => `<div class="vb" data-tip="${esc(`${pctS(n)}: ${games(c[i])}`)}"><div class="vs" style="height:${(c[i] / max) * 100}%"><b class="vt">${c[i]}</b>${c[i] ? `<i style="flex:1;background:${i === 5 ? "var(--yellow)" : C1}"></i>` : ""}</div><span>${pctS(n)}</span></div>`).join("")}</div>
    ${gsBlock}
    <div class="two">
      ${near.length ? `<div><h3>${L("stats.almostThere")}</h3><ul class="mini-l">${near.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${pctS(fmt(r.prog))}${r.ach ? L("stats.left", r.ach.total - r.ach.cur) : ""}</span></li>`).join("")}</ul></div>` : ""}
      ${eff.length ? `<div><h3>${L("stats.mostGenerousGames")}</h3><ul class="mini-l">${eff.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${L("stats.perHour", fmt(r.e, 1))}</span></li>`).join("")}</ul></div>` : ""}
    </div>`, "w6");
}

function awards(D) {
  const A = [];
  const add = (e, t, r, v, why) => { if (r) A.push({ e, t, r, v, why }); };
  const wm = D.withMin.slice();
  add("👑", L("stats.lifeConsumer"), wm.sort(by("hrs"))[0], (r) => fH(r.hrs), L("stats.gamePlayedMost"));
  add("🫣", L("stats.guiltyPleasure"), D.played.filter((r) => r.user != null && r.user < 7 && r.hrs >= 5).sort(by("hrs"))[0], (r) => L("stats.rated", fH(r.hrs), fU(r.user)), L("stats.notManyLovedButPlayedHours"));
  add("🤷", L("stats.everyoneLovesBut"), D.R.filter((r) => r.user != null && r.user >= 8.3 && r.votes >= 100 && r.touched && r.hasMin && r.hrs < 2).sort(by("user"))[0], (r) => L("stats.awardScorePair", fU(r.user), fH(r.hrs)), L("stats.belovedGameLaunchedDropped"));
  add("💎", L("stats.hiddenGem"), D.R.filter((r) => r.user != null && r.votes >= 15 && r.votes < 200).sort((a, b) => b.user - a.user || a.votes - b.votes)[0], (r) => L("stats.onlyRatings", fU(r.user), fmt(r.votes)), L("stats.littleKnownButMuchLoved"));
  add("📣", L("stats.crowdFavourite"), D.R.filter((r) => r.votes).sort(by("votes"))[0], (r) => L("stats.ratings", fmt(r.votes)), L("stats.gameMostMetacriticRatings"));
  add("🎢", L("stats.mostDivisive"), D.R.filter((r) => r.user != null && r.meta != null && r.votes >= 50).sort((a, b) => Math.abs(b.user * 10 - b.meta) - Math.abs(a.user * 10 - a.meta))[0], (r) => L("stats.usersCritics", fU(r.user), r.meta), L("stats.wherePlayersCriticsDisagreeMost"));
  add("🗻", L("stats.everest"), D.R.filter((r) => r.full).sort(by("full"))[0], (r) => L("stats.awardPerfect", fH(r.full)), L("stats.longestGameLibrary"));
  add("⚡", L("stats.oneSitting"), D.R.filter((r) => r.plus && r.user != null && r.user >= 7).sort(by("plus", 1))[0], (r) => L("stats.rated", fH(r.plus), fU(r.user)), L("stats.shortestGoodGame"));
  add("🦕", L("stats.grandpa"), D.R.filter((r) => r.year && !r.sus).sort(by("year", 1))[0], (r) => String(r.year), L("stats.oldestGameLibrary"));
  add("🐣", L("stats.newborn"), D.R.filter((r) => r.year).sort(by("year"))[0], (r) => String(r.year), L("stats.newestGameLibrary"));
  add("🐌", L("stats.mostPatient"), D.owned.filter((r) => r.acq && !r.touched).sort(by("acq", 1))[0], (r) => L("stats.years", fmt((Date.now() - r.acq) / DAY / 365, 1)), L("stats.oldestPurchaseNeverLaunched"));
  add("🏅", L("stats.bullseye"), D.R.filter((r) => r.prog >= 100).sort((a, b) => (b.full || b.hrs) - (a.full || a.hrs))[0], (r) => r.ach ? `${fmt(r.ach.gs)} G` : "100%", L("stats.biggestGameCompleted100"));
  add("🔁", L("stats.overtime"), D.R.filter((r) => r.hasMin && r.full && r.hrs > r.full && !r.sus).sort((a, b) => b.hrs / b.full - a.hrs / a.full)[0], (r) => L("stats.completionistTime", fmt(r.hrs / r.full, 1)), L("stats.passionHowlongtobeatCouldntPredict"));
  add("🍷", L("stats.finestTaste"), D.played.filter((r) => r.user != null && r.votes >= 50).sort(by("user"))[0], (r) => L("stats.awardScore", fU(r.user)), L("stats.bestRatedGamePlayed"));
  add("⭐", L("stats.numberOne"), D.rated.slice().sort((a, b) => b.rating - a.rating || b.hrs - a.hrs)[0], (r) => L("stats.rating10", r.rating), L("stats.gameRatedHighest"));
  if (A.length < 4) return "";
  return section("awards", L("stats.libraryAwards"), L("stats.awardGoes"),
    `<div class="awards">${A.map((a) => `<div class="aw" data-tip="${esc(a.why)}"><div class="aw-h"><span class="aw-e">${a.e}</span><span class="aw-t">${a.t}</span></div>
      <div class="aw-b">${th(a.r, 46)}<div><div class="aw-n">${gl(a.r)}</div><div class="aw-v">${esc(a.v(a.r))}</div></div></div></div>`).join("")}</div>`, "w12");
}

// your own ratings compared with the crowd
function myRatings(D) {
  const R = D.rated;
  if (!D.R.length) return "";
  if (R.length < 3) {
    return section("mine", L("stats.ratingsHeading"), "",
      `<p class="verdict">${L("stats.clickAnyGameGive110", R.length)}</p>`, "w12");
  }
  const both = R.filter((r) => r.user != null);
  const myAvg = mean(R.map((r) => r.rating));
  const crowd = mean(both.map((r) => r.user));
  const diff = both.length ? mean(both.map((r) => r.rating - r.user)) : null;
  const rr = both.length >= 5 ? spearman(both.map((r) => r.rating), both.map((r) => r.user)) : null;
  const dist = Array.from({ length: 10 }, (_, i) => R.filter((r) => r.rating === i + 1).length);
  const dmax = Math.max(...dist);
  const ds = both.map((r) => ({ ...r, d: r.rating - r.user }));
  const higher = ds.filter((r) => r.d >= 1).sort(by("d")).slice(0, 4);
  const lower = ds.filter((r) => r.d <= -1).sort(by("d", 1)).slice(0, 4);
  let verdict = "";
  if (diff != null) {
    verdict = Math.abs(diff) < 0.3 ? L("stats.ratingsAreAlmostIdenticalCrowdsYoure")
      : diff > 0 ? L("stats.yourePointsMoreGenerousThanCrowd", fU(diff))
        : L("stats.yourePointsHarsherThanCrowdAverage", fU(-diff));
  }
  const li = (r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${L("stats.personalRating")} <b>${r.rating}</b> · ${L("stats.crowd")} ${fU(r.user)}</span></li>`;
  return section("mine", L("stats.ratingsVsCrowd"),
    L("stats.ratedSummary", games(R.length), rr != null ? L("stats.agreementWithPlayers", fmt(rr, 2), strength(rr)) : ""),
    `<div class="mine-g">
      <div>
        <div class="cmp2"><div><span class="k">${L("stats.personalAverage")}</span><b>${fU(myAvg)}</b></div><div><span class="k">${L("stats.crowdSameGames")}</span><b>${fU(crowd)}</b></div></div>
        <h3>${L("stats.ratingSpread")}</h3>
        <div class="vbars short">${dist.map((v, i) => `<div class="vb" data-tip="${esc(`${i + 1}/10: ${games(v)}`)}"><div class="vs" style="height:${dmax ? (v / dmax) * 100 : 0}%"><b class="vt">${v || ""}</b>${v ? `<i style="flex:1;background:var(--yellow)"></i>` : ""}</div><span>${i + 1}</span></div>`).join("")}</div>
        ${verdict ? `<p class="verdict">${verdict}</p>` : ""}
      </div>
      <div class="two one">
        ${higher.length ? `<div><h3>${L("stats.likedTheseMoreThanCrowd")}</h3><ul class="mini-l">${higher.map(li).join("")}</ul></div>` : ""}
        ${lower.length ? `<div><h3>${L("stats.crowdLikedTheseMoreThan")}</h3><ul class="mini-l">${lower.map(li).join("")}</ul></div>` : ""}
      </div>
    </div>`, "w12");
}

function picks(D) {
  const pool = D.unplayed.filter((r) => r.user != null && !r.sus); // a likely wrong match has an unreliable score
  if (pool.length < 3) return "";
  const score = (r) => r.user + Math.min(1, Math.log10(Math.max(1, r.votes)) / 4);
  const col = (t, sub, Lg, val) => Lg.length ? `<div class="pcol"><h3>${t}</h3><p class="note-s">${sub}</p><ul class="mini-l">${Lg.map((r) => `<li data-id="${esc(r.id)}">${th(r, 34)}<span class="nm">${gl(r)}<small>${val(r)}</small></span>${uPill(r.user)}${heart(r)}</li>`).join("")}</ul></div>` : "";
  const wk = pool.filter((r) => r.plus && r.plus <= 12 && r.votes >= 30).sort((a, b) => score(b) - score(a)).slice(0, 5);
  const lng = pool.filter((r) => r.plus && r.plus >= 35 && r.user >= 7.8).sort((a, b) => score(b) - score(a)).slice(0, 5);
  const used = new Set([...wk, ...lng].map((r) => r.id));
  const gem = pool.filter((r) => r.owned && !used.has(r.id)).sort((a, b) => score(b) - score(a)).slice(0, 5);
  const body = col(L("stats.doneWeekend"), L("stats.under12HoursMuchLoved"), wk, (r) => fH(r.plus))
    + col(L("stats.longWinterProject"), L("stats.longGameCriteria"), lng, (r) => fH(r.plus))
    + col(L("stats.treasuresShelf"), L("stats.bestRatedUnplayedPurchases"), gem, (r) => (r.plus ? fH(r.plus) : L("stats.noLength")) + (r.year ? ` · ${r.year}` : ""));
  return body ? section("picks", L("stats.nextGame"), L("stats.pickedUnplayedGamesUseAddThem"), `<div class="picks">${body}</div>`, "w12") : "";
}

function laterList(D) {
  const Lt = D.laterR;
  if (!Lt.length) return "";
  const open = Lt.filter((r) => !r.played);
  const withH = open.filter((r) => r.plus);
  const tot = sum(withH.map((r) => r.plus));
  const oldest = open.slice().sort(by("later", 1))[0];
  // high score and fairly short: (score − 6)² / √length
  const sv = (r) => Math.max(0, r.user - 6) ** 2 / Math.sqrt(r.plus);
  const start = open.filter((r) => r.user != null && r.user >= 7 && r.plus).sort((a, b) => sv(b) - sv(a))[0];
  const sc = open.filter((r) => r.user != null);
  const shortN = withH.filter((r) => r.plus <= 15).length, longN = withH.filter((r) => r.plus > 40).length;
  const doneN = Lt.length - open.length;
  return section("later", L("stats.playLaterList"), L("stats.laterSummary", games(Lt.length), doneN ? L("stats.alreadyPlayed", doneN) : ""),
    `<div class="cmp2">
      <div><span class="k">${L("stats.timeWaiting")}</span><b>${fH(tot)}</b><span class="s">${withH.length < open.length ? L("stats.missingLengths", open.length - withH.length) : L("stats.mainExtras")}</span></div>
      <div><span class="k">${L("stats.averageScore")}</span><b>${fU(mean(sc.map((r) => r.user)))}</b><span class="s">${L("stats.libraryAvg")} ${fU(mean(D.scored.map((r) => r.user)))}</span></div>
      <div><span class="k">${L("stats.shortLong")}</span><b>${shortN} / ${longN}</b><span class="s">${L("stats.under15HOver40H")}</span></div>
    </div>
    ${start ? `<p class="verdict">${L("stats.startRatedLongBestScoreLength", gl(start), fU(start.user), fH(start.plus))}</p>` : ""}
    ${oldest ? `<p class="note-s">${L("stats.waitingLongestListDays", gl(oldest), fmt((Date.now() - oldest.later) / DAY))}</p>` : ""}`, "w12");
}

function strength(r) {
  if (r == null) return L("stats.notEnoughData");
  const a = Math.abs(r);
  return a < 0.1 ? L("stats.noRelationship") : a < 0.3 ? (r > 0 ? L("stats.weakPositive") : L("stats.weakNegative"))
    : a < 0.5 ? (r > 0 ? L("stats.moderatePositive") : L("stats.moderateNegative")) : r > 0 ? L("stats.strongPositive") : L("stats.strongNegative");
}
function correlations(D) {
  const pl = D.played.filter((r) => r.hasMin);
  const C = [
    [L("stats.userScoreHours"), L("stats.userScore"), true, pl.filter((r) => r.user != null), (r) => r.user, (r) => r.hrs,
      [L("stats.spendMoreTimeWellRatedGames"), L("stats.spendMoreTimeLowerRatedGames"), L("stats.gamesScoreSaysNothingAboutHow")]],
    [L("stats.metascoreHours"), metascore(), true, pl.filter((r) => r.meta != null), (r) => r.meta, (r) => r.hrs,
      [L("stats.giveMoreTimeGamesCriticsLove"), L("stats.stayLongerGamesCriticsDidntLove"), L("stats.criticScoresDontShowUpPlaytime")]],
    [L("stats.gameLengthHours"), L("stats.gameLength"), true, pl.filter((r) => r.plus), (r) => r.plus, (r) => r.hrs,
      [L("stats.reallyDoGiveLongGamesLong"), L("stats.spendLessTimeLongGamesBig"), L("stats.gamesLengthDoesntDecideHowLong")]],
    [L("stats.releaseYearHours"), L("stats.releaseYear"), true, pl.filter((r) => r.year), (r) => r.year, (r) => r.hrs,
      [L("stats.spendMoreTimeNewerGames"), L("stats.spendMoreTimeOlderGamesClassics"), L("stats.gamesAgeDoesntMatter")]],
    [L("stats.achievementsHours"), L("stats.achievement"), "outcome", pl.filter((r) => r.prog != null), (r) => r.prog, (r) => r.hrs,
      [L("stats.morePlayMoreUnlockEffortPays"), L("stats.gamesPlayLongYoureNotChasing"), L("stats.noLinkBetweenHoursAchievements")]],
    [L("stats.criticsPlayersLibrary"), "", false, D.R.filter((r) => r.user != null && r.meta != null), (r) => r.meta, (r) => r.user,
      [L("stats.libraryCriticsPlayersMostlyAgree"), L("stats.libraryCriticsPlayersDisagree"), L("stats.libraryTwoSidesScoresDontLine")]],
    [L("stats.gameLengthScoreLibrary"), "", false, D.R.filter((r) => r.user != null && r.plus), (r) => r.plus, (r) => r.user,
      [L("stats.libraryLongerGamesAreLikedMore"), L("stats.libraryShorterGamesAreLikedMore"), L("stats.lengthDoesntDecideHowMuchGame")]],
    [L("stats.releaseYearScoreLibrary"), "", false, D.R.filter((r) => r.user != null && r.year), (r) => r.year, (r) => r.user,
      [L("stats.libraryNewerGamesScoreHigher"), L("stats.libraryOlderGamesScoreHigherWere"), L("stats.oldNewScoresAreSimilar")]],
    [L("stats.popularityScoreLibrary"), "", false, D.R.filter((r) => r.user != null && r.votes >= 5), (r) => Math.log(r.votes), (r) => r.user,
      [L("stats.gamesMoreRatingsScoreHigherCrowd"), L("stats.gamesMoreRatingsScoreLowerPopularity"), L("stats.noLinkBetweenNumberRatingsScore")]],
  ];
  const cards = [];
  for (const [t, short, mine, Lg, fx, fy, txt] of C) {
    if (Lg.length < 8) continue;
    const r = spearman(Lg.map(fx), Lg.map(fy));
    if (r == null) continue;
    const msg = Math.abs(r) < 0.1 ? txt[2] : r > 0 ? txt[0] : txt[1];
    // achievements grow with playtime, so they're shown but never named as the "best predictor"
    cards.push({ t, short, r, n: Lg.length, msg, w: Math.abs(r) * 50, mine: mine === true });
  }
  if (cards.length < 2) return "";
  const best = cards.filter((c) => c.mine).sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0];
  const lead = best && Math.abs(best.r) >= 0.1 ? L("stats.bestPredictorHowLongYoullPlay", esc(best.short), fmt(best.r, 2))
    : L("stats.nothingClearlyPredictsPlaytimePlayPurely");
  return section("corr", L("stats.relationships"), `${lead} <span class="muted">${L("stats.correlationHelp")}</span>`,
    `<div class="corrs">${cards.map((c) => `<div class="cr">
      <div class="cr-t">${esc(c.t)}</div>
      <div class="cr-bar"><span class="mid"></span><i style="${c.r >= 0 ? `left:50%;width:${c.w}%` : `left:${50 - c.w}%;width:${c.w}%`};background:${c.r >= 0 ? C1 : "var(--c3)"}"></i></div>
      <div class="cr-v"><b>r = ${fmt(c.r, 2)}</b> <span class="muted">${strength(c.r)} · ${games(c.n)}</span></div>
      <div class="cr-m">${esc(c.msg)}</div></div>`).join("")}</div>`, "w12");
}

function playedVsNot(D) {
  const Pl = D.played, U = D.backlog.length ? D.backlog : D.unplayed;
  if (Pl.length < 5 || U.length < 5) return "";
  const m = (Lg, f) => mean(Lg.map(f).filter((v) => v != null));
  const rows = [
    [L("sort.user"), (r) => r.user, fU, 0.2, L("stats.gamesPlayedScoreHigherPickGood"), L("stats.waitingOnesScoreHigherYoureSaving")],
    [metascore(), (r) => r.meta, (v) => fmt(v), 2, "", ""],
    [L("sort.length"), (r) => r.plus, fH, 3, L("stats.gamesPlayedAreLonger"), L("stats.waitingOnesAreLongerAverageBig")],
    [L("stats.yearLabel"), (r) => r.year, (v) => String(Math.round(v)), 1, L("stats.gamesPlayedAreNewer"), L("stats.waitingOnesAreNewerRecentBuys")],
    [L("stats.ratingsPopularity"), (r) => r.votes || null, (v) => fmt(v), 0, "", ""],
  ];
  const ins = [];
  const tr = rows.map(([n, f, fm, thr, a, b]) => {
    const x = m(Pl, f), y = m(U, f);
    if (x != null && y != null && thr && Math.abs(x - y) >= thr) { const t = x > y ? a : b; if (t) ins.push(t); }
    return `<tr><td>${n}</td><td>${x == null ? "–" : fm(x)}</td><td>${y == null ? "–" : fm(y)}</td></tr>`;
  }).join("");
  return section("pvn", L("stats.playedVsWaiting"), L("stats.twoGroupsAveragesSideBySide"),
    `<table class="vs-t"><thead><tr><th></th><th>${L("stats.playedHeading")}</th><th>⏳ ${D.backlog.length ? L("stats.boughtNotPlayed") : L("stats.notPlayedLabel")}</th></tr></thead><tbody>${tr}</tbody></table>
    ${ins.length ? `<ul class="sfacts small">${ins.map((t) => `<li><span class="fe">💡</span><span>${t}</span></li>`).join("")}</ul>` : ""}`, "w6");
}

// ---------- shareable summary ----------
function summaryText(D, A) {
  const lines = [`🎮 ${(S.account && S.account.gamertag) || L("stats.player")} · ${L("stats.xboxLibrarySummary")}`, `${A.main.e} ${L("stats.myPlayerType")} ${A.main.n()}`];
  if (A.traits.length) lines.push(`   + ${A.traits.map((t) => t.n()).join(separator())}`);
  lines.push(`📚 ${games(D.R.length)} · ✅ ${fmt(D.played.length)} ${L("stats.playedSuffix")} (${P(D.played.length, D.R.length)})`);
  if (D.totalH) lines.push(`⏰ ${L("stats.total")} ${fH(D.totalH)} (≈ ${fmt(D.totalH / 24)} ${L("stats.daysUnit")})`);
  const top = D.withMin.slice().sort(by("hrs"))[0];
  if (top) lines.push(`👑 ${L("stats.mostPlayed")} ${top.name} — ${fH(top.hrs)}`);
  if (D.gsEarned) lines.push(`🏆 ${I18N.lang === "zh-CN" ? `${gamerscore()} ${fmt(D.gsEarned)}` : `${fmt(D.gsEarned)} ${gamerscore()}`}`);
  else if (D.progs.length) lines.push(`🏆 ${L("stats.avgAchievements")} ${pctS(fmt(mean(D.progs.map((r) => r.prog))))} · ${L("stats.fullCompletionCount", D.n100)}`);
  const tot = sum(D.backlog.filter((r) => r.plus).map((r) => r.plus));
  if (D.backlog.length) lines.push(`⏳ ${L("stats.backlog")} ${games(D.backlog.length)}${L("stats.approximate")} ${fH(tot)}`);
  return lines.join("\n");
}

// ---------- rendering ----------
let lastD = null, lastA = null;
function renderPage() {
  const root = $("statsView");
  if (!S.games.length) { root.innerHTML = `<p class="empty">${L("stats.loadGameListFirstSeeStats")}</p>`; return; }
  const D = buildData(), A = archetypes(D);
  lastD = D; lastA = A;
  const missing = [];
  if (!D.totalH) missing.push(L("stats.playtimeRefreshXbox"));
  if (D.scored.length < D.R.length * 0.5 && !S.running) missing.push(L("stats.someScores"));
  const parts = [
    `<div class="sx-top"><div class="seg" id="sxScope"><button data-scope="all" class="${ST.scope === "all" ? "active" : ""}">${L("stats.wholeLibrary")}</button><button data-scope="owned" class="${ST.scope === "owned" ? "active" : ""}">${L("filters.owned")}</button></div>
      <span class="spacer"></span>${S.running ? `<span class="muted live">● ${L("stats.updatingData")}</span>` : ""}<button class="btn" id="sxCopy" title="${esc(L("stats.copiesSummaryClipboard"))}">📋 ${L("stats.copySummary")}</button></div>`,
    hero(D, A),
    karne(D, A), funFacts(D),
    funnel(D), backlogCalc(D),
    scoreDist(D), playedVsNot(D),
    scatter(D),
    myRatings(D),
    topHours(D), hoursBuckets(D),
    youVsHltb(D), achievements(D),
    awards(D),
    correlations(D),
    eras(D), purchases(D),
    activity(D),
    genres(D), devicesGp(D),
    franchises(D),
    picks(D), laterList(D),
    missing.length ? `<p class="note-s">${L("stats.someSectionsWereCalculatedMissingData")} ${missing.join(separator())}${I18N.lang === "zh-CN" ? "。" : "."}</p>` : "",
  ];
  root.innerHTML = `<div class="sxg">${parts.join("")}</div>`;
  ST.lastAt = Date.now();
  ST.lang = I18N.lang;
}

function renderThrottled() {
  clearTimeout(ST.timer);
  const wait = S.running && ST.lang === I18N.lang ? 2500 - (Date.now() - ST.lastAt) : 0;
  if (wait > 0) ST.timer = setTimeout(renderPage, wait);
  else renderPage();
}

async function loadPrefs() {
  if (ST.loaded) return;
  ST.loaded = true;
  try {
    const d = await store.get(["statsPrefs"]);
    if (d.statsPrefs) Object.assign(ST, { scope: d.statsPrefs.scope || "all", hpd: Number(d.statsPrefs.hpd) || 2, list: d.statsPrefs.list || "backlog" });
  } catch (e) { /* ignore */ }
}
const savePrefs = () => store.set({ statsPrefs: { scope: ST.scope, hpd: ST.hpd, list: ST.list } });

export function bindStats() {
  const root = $("statsView");
  root.addEventListener("click", (e) => {
    const sc = e.target.closest("[data-scope]");
    if (sc) { ST.scope = sc.dataset.scope; savePrefs(); renderPage(); return; }
    if (e.target.closest("#sxCopy")) {
      const b = e.target.closest("#sxCopy");
      const reset = () => { b.textContent = `📋 ${L("stats.copySummary")}`; };
      navigator.clipboard.writeText(summaryText(lastD, lastA)).then(() => { b.textContent = `✓ ${L("stats.copied")}`; setTimeout(reset, 1800); }, () => { b.textContent = L("stats.couldntCopy"); setTimeout(reset, 1800); });
      return;
    }
    const go = e.target.closest("[data-open]");
    if (go && !e.target.closest("[data-act]")) { e.preventDefault(); openDrawer(go.dataset.open); }
  });
  root.addEventListener("input", (e) => {
    if (e.target.id === "bkHpd") {
      ST.hpd = Number(e.target.value) || 2;
      $("bkHpdV").textContent = hpdLabel();
      $("bkOut").innerHTML = calcBacklog(lastD);
      savePrefs();
    } else if (e.target.id === "bkList") {
      ST.list = e.target.value;
      $("bkOut").innerHTML = calcBacklog(lastD);
      savePrefs();
    }
  });
}

export async function renderStatsPage() {
  await loadPrefs();
  renderThrottled();
}

// short one-liners for the home screen's "Did you know?" card
export function quickFacts() {
  if (!S.games.length) return [];
  const D = buildData("all"), A = archetypes(D);
  const F = factsList(D);
  if (A.main.score > 0.15) F.unshift([A.main.e, L("stats.typeSummary", A.main.n(), esc(A.main.d(A.f)))]);
  const top = D.withMin.slice().sort(by("hrs"))[0];
  if (top) F.push(["👑", L("stats.mostPlayedGame", gl(top), fH(top.hrs))]);
  const gem = D.backlog.filter((r) => r.user != null && r.votes >= 30).sort(by("user"))[0];
  if (gem) F.push(["💎", L("stats.bestRatedGameOwnButHavent", gl(gem), fU(gem.user))]);
  const bl = D.backlog.filter((r) => r.plus);
  if (bl.length >= 5) {
    const t = sum(bl.map((r) => r.plus));
    const finishDate = dateL(Date.now() + (t / 2) * DAY, { month: "long", year: "numeric" });
    F.push(["⏳", L("stats.backlogFinishDate", finishDate)]);
  }
  if (D.n100) F.push(["🏅", L("stats.unlockedEveryAchievement", games(D.n100))]);
  return F;
}
