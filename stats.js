/* global S, $, esc, mark, isPlayed, touched, yearFor, imgUrl, initials, hueOf, suspicious, userClass, XL, store, DEV, openDrawer, L, LOC, pctS, HU, I18N */
// The Stats tab: fun analyses of the library, playtime, scores, lengths and achievements.
// Uses the state (S) and helpers from app.js; this file only reads data.
(function () {
  "use strict";

  const ST = { scope: "all", hpd: 2, list: "backlog", lastAt: 0, timer: null, loaded: false };
  const YEAR = new Date().getFullYear();
  const DAY = 864e5;
  const MONTHS = () => L(["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"],
    ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]);
  const MON3 = () => L(["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"], ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  const DAYS = () => L(["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"], ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);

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
  const games = (n) => `${fmt(n)} ${L("oyun", n === 1 ? "game" : "games")}`;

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
  const gl = (r) => `<a class="gl" data-open="${esc(r.id)}" title="${esc(L("Ayrıntılar", "Details"))}">${esc(r.name)}</a>`;
  function th(r, px = 40) {
    const u = imgUrl(r.g.img, px * 2);
    return u ? `<img class="th" style="width:${px}px;height:${px}px" loading="lazy" src="${esc(u)}" alt="">`
      : `<span class="th thp phc" style="width:${px}px;height:${px}px;--h:${hueOf(r.name)};font-size:${Math.max(9, px / 3.2)}px">${esc(initials(r.name))}</span>`;
  }
  const uPill = (u) => (u == null ? "" : `<span class="pill ${userClass(u)}">${fU(u)}</span>`);
  const heart = (r) => `<button class="ib heart sm${r.later ? " on" : ""}" data-act="later" title="${esc(r.later ? L("Sonra oynama listesinden çıkar", "Remove from play later") : L("Sonra oynama listesine ekle", "Add to play later"))}"><svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg></button>`;

  function section(id, title, sub, body, cls = "w6") {
    if (!body) return "";
    return `<section class="sx ${cls}" id="sx-${id}"><header><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</header>${body}</section>`;
  }
  const legend = (items) => `<div class="lg">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("")}</div>`;
  const C1 = "var(--c1)", C2 = "var(--c2)";
  const LG2 = () => legend([[C1, L("Oynadım", "Played")], [C2, L("Oynamadım", "Not played")]]);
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
        g, id: g.id, name: g.name,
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
    { e: "🐉", n: () => L("Koleksiyoncu Ejderha", "Hoarding Dragon"), s: (f) => f.backlogRatio == null ? 0 : clamp((f.backlogRatio - 0.3) / 0.4),
      d: (f) => L(`Hazineni biriktiriyorsun: satın aldığın oyunların %${pc(f.backlogRatio, 1)} kadarı henüz oynanmayı bekliyor.`, `You guard your hoard: ${pc(f.backlogRatio, 1)}% of the games you bought are still waiting to be played.`) },
    { e: "🏅", n: () => L("Tamamlayıcı", "Completionist"), s: (f) => f.avgProg == null ? 0 : clamp((f.avgProg - 25) / 45),
      d: (f) => L(`Bir oyunu açtın mı başarımlarının ortalama %${fmt(f.avgProg)} kadarını topluyorsun.`, `Once you start a game, you unlock ${fmt(f.avgProg)}% of its achievements on average.`) },
    { e: "💞", n: () => L("Sadık Âşık", "Devoted One"), s: (f) => f.top3Share == null ? 0 : clamp((f.top3Share - 0.3) / 0.4),
      d: (f) => L(`Saatlerinin %${pc(f.top3Share, 1)} kadarı yalnızca üç oyuna gitti. Gönül verdiğin oyunu kolay kolay bırakmıyorsun.`, `${pc(f.top3Share, 1)}% of your hours went to just three games. When you fall for a game, you stay.`) },
    { e: "🏃", n: () => L("Maratoncu", "Marathoner"), s: (f) => f.longShare == null ? 0 : clamp((f.longShare - 0.2) / 0.4),
      d: (f) => L(`Oynadığın oyunların %${pc(f.longShare, 1)} kadarı 40 saatten uzun. Kısa yollar sana göre değil.`, `${pc(f.longShare, 1)}% of the games you played run longer than 40 hours. Shortcuts aren't your thing.`) },
    { e: "🍿", n: () => L("Atıştırmalıkçı", "Snacker"), s: (f) => f.shortShare == null ? 0 : clamp((f.shortShare - 0.3) / 0.4),
      d: (f) => L(`Oynadıklarının %${pc(f.shortShare, 1)} kadarı 10 saatin altında biten oyunlar. Kısa ve öz seviyorsun.`, `${pc(f.shortShare, 1)}% of what you played wraps up in under 10 hours. Short and sweet.`) },
    { e: "🍷", n: () => L("Gurme", "Gourmet"), s: (f) => f.tasteAvg == null ? 0 : clamp((f.tasteAvg - 7.2) / 1.0) * (f.libAvg != null && f.tasteAvg > f.libAvg ? 1 : 0.6),
      d: (f) => L(`Oynadıklarının kullanıcı puanı ortalaması ${fU(f.tasteAvg)}. Kötü oyuna vaktin yok.`, `The games you play average a ${fU(f.tasteAvg)} user score. No time for bad games.`) },
    { e: "📼", n: () => L("Nostalji Avcısı", "Nostalgia Hunter"), s: (f) => f.oldShare == null ? 0 : clamp((f.oldShare - 0.15) / 0.35),
      d: (f) => L(`Oynadıklarının %${pc(f.oldShare, 1)} kadarı 2012 ya da öncesinden. Eski tadı bir başka.`, `${pc(f.oldShare, 1)}% of what you played is from 2012 or earlier. Old flavours hit different.`) },
    { e: "🚀", n: () => L("Yenilik Kovalayıcı", "Hype Chaser"), s: (f) => f.newShare == null ? 0 : clamp((f.newShare - 0.15) / 0.35),
      d: (f) => L(`Oynadıklarının %${pc(f.newShare, 1)} kadarı son üç yılda çıktı. Gündemi kaçırmıyorsun.`, `${pc(f.newShare, 1)}% of what you played came out in the last three years. You never miss a release.`) },
    { e: "🧭", n: () => L("Game Pass Gezgini", "Game Pass Explorer"), s: (f) => f.gpShare == null ? 0 : clamp((f.gpShare - 0.3) / 0.4),
      d: (f) => L(`Açtığın oyunların %${pc(f.gpShare, 1)} kadarı satın almadıkların (Game Pass, ücretsiz). Abonelik sana yarıyor.`, `${pc(f.gpShare, 1)}% of the games you launched aren't purchases (Game Pass, free-to-play). The subscription pays off.`) },
    { e: "🔍", n: () => L("Tadımcı", "Taster"), s: (f) => f.tasterShare == null ? 0 : clamp((f.tasterShare - 0.3) / 0.4),
      d: (f) => L(`Açtığın oyunların %${pc(f.tasterShare, 1)} kadarında 2 saati bile doldurmadın. Her kapıyı çalıp bir bakıyorsun.`, `In ${pc(f.tasterShare, 1)}% of the games you launched you didn't even reach 2 hours. You knock on every door.`) },
    { e: "🕵️", n: () => L("Kült Avcısı", "Cult Hunter"), s: (f) => f.cultShare == null ? 0 : clamp((f.cultShare - 0.08) / 0.22),
      d: (f) => L(`Oynadıklarının %${pc(f.cultShare, 1)} kadarı az bilinen ama yüksek puanlı oyunlar. Gizli cevherleri sen buluyorsun.`, `${pc(f.cultShare, 1)}% of what you played are lesser-known but highly rated games. You find the hidden gems.`) },
    { e: "📣", n: () => L("Halkın Adamı", "Voice of the People"), s: (f) => f.rebel == null ? 0 : clamp((f.rebel - 2) / 8),
      d: (f) => L(`En çok oynadıkların oyuncuların eleştirmenlerden ortalama ${fmt(f.rebel)} puan (100 üzerinden) daha çok sevdiği oyunlar.`, `Players like the games you play most ${fmt(f.rebel)} points (out of 100) more than critics do.`) },
    { e: "🎩", n: () => L("Eleştirmen Dostu", "Critic's Friend"), s: (f) => f.rebel == null ? 0 : clamp((-f.rebel - 2) / 8),
      d: (f) => L(`En çok oynadıklarını eleştirmenler oyunculardan ortalama ${fmt(-f.rebel)} puan (100 üzerinden) daha çok seviyor.`, `Critics like the games you play most ${fmt(-f.rebel)} points (out of 100) more than players do.`) },
  ];
  function archetypes(D) {
    const f = features(D);
    const list = ARCH.map((a) => ({ ...a, score: a.s(f) || 0 })).sort((a, b) => b.score - a.score);
    const main = list[0] && list[0].score > 0.15 ? list[0]
      : { e: "⚖️", n: () => L("Dengeli Oyuncu", "Balanced Player"), d: () => L("Hiçbir uca kaçmıyorsun: biraz her şeyden, tadında.", "You never go to extremes: a bit of everything, just right."), score: 0 };
    const traits = list.filter((a) => a !== main && a.score >= 0.25).slice(0, 3);
    return { f, main, traits };
  }

  // ---------- sections ----------
  function hero(D, A) {
    const name = (S.account && S.account.gamertag) || L("Oyuncu", "Player");
    const gs = D.gsEarned;
    const xp = Math.round(D.totalH * 10 + D.played.length * 40 + (gs ? gs / 5 : sum(D.progs.map((r) => r.prog)) * 2) + D.n100 * 150 + D.rated.length * 20);
    const lvl = Math.floor(Math.sqrt(xp / 50)) + 1;
    const lo = 50 * (lvl - 1) ** 2, hi = 50 * lvl ** 2;
    const title = lvl < 5 ? L("Çaylak", "Rookie") : lvl < 10 ? L("Hevesli", "Enthusiast") : lvl < 15 ? L("Deneyimli", "Veteran") : lvl < 20 ? L("Usta", "Master") : lvl < 30 ? L("Efsane", "Legend") : L("Ölümsüz", "Immortal");
    const mini = [
      [L("Toplam oynama", "Total playtime"), D.totalH ? fH(D.totalH) : "–", D.totalH ? L(`≈ ${fmt(D.totalH / 24)} gün`, `≈ ${fmt(D.totalH / 24)} days`) : L("Xbox'tan yenileyince gelir", "Refresh from Xbox to see it")],
      [L("Oyun", "Games"), fmt(D.R.length), L(`${fmt(D.owned.length)} satın alınmış`, `${fmt(D.owned.length)} purchased`)],
      [L("Oynadım", "Played"), fmt(D.played.length), P(D.played.length, D.R.length)],
      gs ? ["Gamerscore", fmt(gs), L(`olası ${fmt(D.gsTotal)} puanın %${pc(gs, D.gsTotal)} kadarı`, `${pc(gs, D.gsTotal)}% of ${fmt(D.gsTotal)} possible`)]
        : [L("Ort. başarım", "Avg. achievements"), D.progs.length ? pctS(fmt(mean(D.progs.map((r) => r.prog)))) : "–", D.n100 ? L(`${fmt(D.n100)} oyunda %100`, `100% in ${games(D.n100)}`) : L("henüz %100 yok", "no 100% yet")],
    ];
    return `<section class="sx w12 hero">
      <div class="hero-l">
        <div class="avatar">${esc(initials(name))}</div>
        <div class="who">
          <div class="gt">${esc(name)}</div>
          <div class="lvl" data-tip="${esc(L(`Seviye; oynama saatin, oynadığın oyun sayısı, başarımların, %100 bitirdiklerin ve verdiğin puanlardan hesaplanır.\nSonraki seviyeye ${fmt(hi - xp)} XP kaldı.`, `Your level comes from your playtime, games played, achievements, 100% completions and the ratings you've given.\n${fmt(hi - xp)} XP to the next level.`))}">
            <b>${L("Seviye", "Level")} ${lvl}</b> · ${title} <span class="muted">${fmt(xp)} XP</span>
            <div class="xp"><i style="width:${pc(xp - lo, hi - lo)}%"></i></div>
          </div>
        </div>
      </div>
      <div class="arch">
        <div class="arch-e">${A.main.e}</div>
        <div>
          <div class="arch-k">${L("Oyuncu tipin", "Your player type")}</div>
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
    if (f.tasteAvg != null) subj.push([L("Seçicilik", "Taste"), g5(f.tasteAvg, [8.2, 7.6, 7.0, 6.3]), L(`Oynadıklarının ortalama kullanıcı puanı ${fU(f.tasteAvg)}`, `The games you played average ${fU(f.tasteAvg)} from users`)]);
    if (f.avgProg != null) subj.push([L("Bitiricilik", "Finishing"), g5(f.avgProg, [60, 40, 25, 12]), L(`Açtığın oyunlarda ortalama başarım %${fmt(f.avgProg)}`, `Average ${fmt(f.avgProg)}% achievements in games you launched`)]);
    if (f.backlogRatio != null) subj.push([L("Backlog disiplini", "Backlog discipline"), g5(1 - f.backlogRatio, [0.85, 0.7, 0.55, 0.4]), L(`Satın aldıklarının %${pc(f.backlogRatio, 1)} kadarı oynanmadı`, `${pc(f.backlogRatio, 1)}% of your purchases are unplayed`)]);
    const gen = new Set(D.played.flatMap((r) => r.genres));
    if (gen.size) subj.push([L("Çeşitlilik", "Variety"), g5(gen.size, [14, 9, 6, 3]), L(`Oynadıkların ${fmt(gen.size)} farklı türe yayılıyor`, `What you played spans ${fmt(gen.size)} genres`)]);
    const medH = median(D.played.filter((r) => r.hasMin).map((r) => r.hrs));
    if (medH != null) subj.push([L("Sabır", "Patience"), g5(medH, [15, 8, 4, 2]), L(`Oynadığın bir oyuna medyan ${fH(medH)} ayırıyorsun`, `You give a played game a median of ${fH(medH)}`)]);
    let keep = null;
    if (D.laterR.length) {
      const lt = D.laterR.filter((r) => !r.touched).length / D.laterR.length;
      keep = g5(1 - lt, [0.6, 0.45, 0.3, 0.15]);
      subj.push([L("Söz tutma", "Keeping promises"), keep, L(`“Sonra oyna” listendekilerin %${pc(lt, 1)} kadarına hiç dokunmadın`, `You never touched ${pc(lt, 1)}% of your play-later list`)]);
    }
    if (subj.length < 2) return "";
    const tr = I18N.lang === "tr";
    const NAMES = tr ? { 5: "Pekiyi", 4: "İyi", 3: "Orta", 2: "Geçer", 1: "Zayıf" } : { 5: "Excellent", 4: "Good", 3: "Average", 2: "Pass", 1: "Fail" };
    const LETTER = { 5: "A", 4: "B", 3: "C", 2: "D", 1: "F" };
    const avg = mean(subj.map((s) => s[1]));
    const belge = avg >= 4.5 ? L("🏆 Takdir Belgesi", "🏆 Honor roll") : avg >= 3.5 ? L("🎖️ Teşekkür Belgesi", "🎖️ Merit award") : avg >= 2.5 ? L("📘 Sınıfı geçti", "📘 Passed the year") : L("📕 Bütünlemeye kaldı", "📕 Summer school");
    let comment = L("Uslu, sakin ve oyun sever bir öğrenci.", "A calm, well-behaved student who loves games.");
    if (f.backlogRatio != null && f.backlogRatio > 0.55) comment = L("Yeni oyun almadan önce elindekileri oynaması önerilir.", "Should play the games already on the shelf before buying new ones.");
    else if (D.laterR.length >= 5 && keep != null && keep <= 2) comment = L("Oyunları “sonra oyna” listesine ekliyor, sonra unutuyor.", "Adds games to the play-later list, then forgets them.");
    else if (f.avgProg != null && f.avgProg >= 50) comment = L("Başarım avında sınıfa örnek oluyor.", "A role model for the class when it comes to achievement hunting.");
    else if (f.tasterShare != null && f.tasterShare > 0.5) comment = L("Derste dikkati çabuk dağılıyor; her oyuna biraz bakıp geçiyor.", "Easily distracted in class; peeks at every game and moves on.");
    else if (f.top3Share != null && f.top3Share > 0.6) comment = L("Sevdiği oyunu bırakmıyor, teneffüste bile oynuyor.", "Never lets go of a favourite game, plays it even at recess.");
    return section("karne", L("📒 Oyuncu karnesi", "📒 Report card"), L("Notlar 5 üzerinden; senin verinden hesaplandı.", "Grades are calculated from your own data."),
      `<table class="karne">${subj.map(([n, g, t]) => `<tr><td>${n}</td><td class="note n${g}">${tr ? g : LETTER[g]}</td><td><b>${NAMES[g]}</b><span>${esc(t)}</span></td></tr>`).join("")}</table>
      <div class="karne-f"><div><span class="k">${L("Ortalama", "Average")}</span><b>${tr ? fmt(avg, 2) : fmt(avg - 1, 2) + " GPA"}</b></div><div class="belge">${belge}</div></div>
      <p class="davranis"><b>${L("Davranış notu:", "Teacher's comment:")}</b> ${esc(comment)}</p>`, "w5");
  }

  function factsList(D) {
    const F = [];
    const H = D.totalH;
    if (H >= 5) {
      F.push(["🎬", L(`Oynadığın ${fH(H)} ile <b>Yüzüklerin Efendisi</b> uzatılmış üçlemesini (≈11,4 sa) <b>${fmt(H / 11.4)}</b> kez izleyebilirdin.`, `With your ${fH(H)} you could have watched the extended <b>Lord of the Rings</b> trilogy (≈11.4 h) <b>${fmt(H / 11.4)}</b> times.`)]);
      F.push(["🚶", L(`Oynadığın ${fH(H)} sürede İstanbul'dan Ankara'ya (≈450 km) <b>${fmt(H / 90, H / 90 < 10 ? 1 : 0)}</b> kez yürüyerek gidebilirdin.`, `In your ${fH(H)} of play you could have walked from London to Edinburgh (≈650 km) <b>${fmt(H / 130, H / 130 < 10 ? 1 : 0)}</b> times.`)]);
      F.push(["🩺", L(`Toplam süren <b>${fmt(H / 24)}</b> adet 24 saatlik nöbete ya da <b>${fmt(H / 8)}</b> mesai gününe denk.`, `Your total equals <b>${fmt(H / 24)}</b> full 24-hour days or <b>${fmt(H / 8)}</b> working days.`)]);
    }
    const fullR = D.R.filter((r) => r.full);
    if (fullR.length >= 5) {
      const t = sum(fullR.map((r) => r.full));
      F.push(["♾️", L(`Kütüphanendeki her şeyi %100 bitirmek ≈ <b>${fH(t)}</b> sürer. Günde 8 saat oynasan <b>${fmt(t / 8 / 365, 1)}</b> yıl.`, `Finishing everything in your library at 100% takes ≈ <b>${fH(t)}</b>. At 8 hours a day that's <b>${fmt(t / 8 / 365, 1)}</b> years.`)]);
    }
    const seq = D.R.filter((r) => /(\s|^)(2|3|4|5|6|7|8|ii|iii|iv|v|vi)(\s|:|$)/i.test(XL.cleanTitle(r.name)));
    if (D.R.length >= 10 && seq.length) F.push(["🔁", L(`Kütüphanenin %${pc(seq.length, D.R.length)} kadarı devam oyunu (adında 2, 3, II… geçiyor).`, `${pc(seq.length, D.R.length)}% of your library are sequels (a 2, 3, II… in the title).`)]);
    const letters = {};
    for (const r of D.R) { const c = (XL.cleanTitle(r.name).replace(/^the\s+/i, "").trim()[0] || "").toUpperCase(); if (/[A-Z]/.test(c)) letters[c] = (letters[c] || 0) + 1; }
    const topL = Object.entries(letters).sort((a, b) => b[1] - a[1])[0];
    if (topL && D.R.length >= 15) F.push(["🔤", L(`En çok oyunun “${topL[0]}” harfiyle başlıyor: ${games(topL[1])}.`, `Most of your games start with “${topL[0]}”: ${games(topL[1])}.`)]);
    const longName = D.R.slice().sort((a, b) => b.name.length - a.name.length)[0];
    if (longName && longName.name.length > 30) F.push(["📏", L(`En uzun adlı oyunun ${gl(longName)}: tam ${longName.name.length} karakter.`, `Your longest title is ${gl(longName)}: ${longName.name.length} characters.`)]);
    const votes = sum(D.R.map((r) => r.votes));
    if (votes) F.push(["🗳️", L(`Kütüphanendeki oyunlara Metacritic'te toplam <b>${fmt(votes)}</b> kullanıcı oy vermiş.`, `<b>${fmt(votes)}</b> Metacritic users have rated the games in your library.`)]);
    const shortest = D.R.filter((r) => r.plus).sort(by("plus", 1))[0];
    if (shortest) F.push(["⏱️", L(`En kısa oyunun ${gl(shortest)}: ${fH(shortest.plus)}. Bir öğle arasında biter.`, `Your shortest game is ${gl(shortest)}: ${fH(shortest.plus)}. Done in a lunch break.`)]);
    const acqs = D.owned.filter((r) => r.acq);
    if (acqs.length >= 10) {
      const wd = [0, 0, 0, 0, 0, 0, 0];
      for (const r of acqs) wd[new Date(r.acq).getDay()]++;
      const best = wd.indexOf(Math.max(...wd));
      F.push(["🛒", L(`En çok oyunu <b>${DAYS()[best]}</b> günleri almışsın (${games(wd[best])}).`, `You buy the most games on <b>${DAYS()[best]}s</b> (${games(wd[best])}).`)]);
    }
    if (D.gsEarned && D.achR.length >= 3) {
      const top = D.achR.slice().sort((a, b) => b.ach.gs - a.ach.gs)[0];
      if (top.ach.gs) F.push(["🎮", L(`Gamerscore'unun %${pc(top.ach.gs, D.gsEarned)} kadarı tek oyundan: ${gl(top)} (${fmt(top.ach.gs)} G).`, `${pc(top.ach.gs, D.gsEarned)}% of your Gamerscore comes from one game: ${gl(top)} (${fmt(top.ach.gs)} G).`)]);
    }
    const noMin = D.touched.filter((r) => !r.hasMin).length;
    if (noMin && D.touched.length >= 10) F.push(["🤫", L(`Açtığın ${games(noMin)} için Xbox oynama süresi kaydetmemiş; gerçek toplamın daha da fazla.`, `Xbox didn't record playtime for ${games(noMin)} you launched, so your real total is even higher.`)]);
    return F;
  }
  function funFacts(D) {
    const F = factsList(D);
    if (!F.length) return "";
    return section("fun", L("🎲 Eğlenceli gerçekler", "🎲 Fun facts"), "",
      `<ul class="sfacts">${F.map(([e, t]) => `<li><span class="fe">${e}</span><span>${t}</span></li>`).join("")}</ul>`, "w7");
  }

  function funnel(D) {
    const N = D.R.length;
    if (N < 5) return "";
    const steps = [
      [L("Kütüphanede", "In your library"), N, L("satın aldıkların ve oynadığın Game Pass / ücretsiz oyunlar", "games you bought plus Game Pass / free games you played")],
      [L("En az bir kez açıldı", "Launched at least once"), D.touched.length, L("Xbox'ta izi olan oyunlar", "games with any trace on Xbox")],
      [L("Oynadım sayılan", "Counted as played"), D.played.length, L("Ayarlar'daki kurala ve elle işaretlerine göre", "by the rule in Settings and your manual marks")],
      [L("Başarımların yarısı", "Half the achievements"), D.R.filter((r) => r.prog != null && r.prog >= 50).length, L("%50 ve üstü başarım", "50% achievements or more")],
      [L("%100 tamamlandı", "100% completed"), D.n100, L("bütün başarımlar açık", "every achievement unlocked")],
    ];
    return section("funnel", L("🔻 Kütüphane hunisi", "🔻 Library funnel"), L("Bir oyunun “satın aldım”dan “bitirdim”e yolculuğu.", "A game's journey from “bought it” to “finished it”."),
      `<div class="funnel">${steps.map(([n, v, t], i) => `<div class="fs" data-tip="${esc(t)}">
        <span class="fn">${n}</span>
        <div class="fb"><i style="width:${Math.max(1.5, pc(v, N))}%"></i></div>
        <span class="fv"><b>${fmt(v)}</b>${i ? ` <span class="muted">${P(v, steps[i - 1][1])}</span>` : ""}</span>
      </div>`).join("")}</div>
      <p class="note-s">${L("Yüzdeler bir önceki adıma göre.", "Percentages are relative to the previous step.")}</p>`, "w6");
  }

  // backlog calculator (interactive)
  const LISTS = {
    backlog: [() => L("Oynamadığım satın aldıklarım", "Purchased games I haven't played"), (D) => D.backlog],
    later: [() => L("“Sonra oyna” listem", "My play-later list"), (D) => D.laterR.filter((r) => !r.played)],
    good: [() => L("Oynamadığım 8+ puanlılar", "Unplayed games rated 8+"), (D) => D.unplayed.filter((r) => r.user != null && r.user >= 8)],
    all: [() => L("Oynamadığım her şey", "Everything I haven't played"), (D) => D.unplayed],
  };
  function calcBacklog(D) {
    const list = (LISTS[ST.list] || LISTS.backlog)[1](D);
    const withH = list.filter((r) => r.plus);
    const tot = sum(withH.map((r) => r.plus));
    const days = tot / (ST.hpd || 1);
    const end = Date.now() + days * DAY;
    let quip;
    const y = days / 365;
    if (!list.length) quip = L("Bu listede oyun yok. Tebrikler, ya da alışverişe çıkma zamanı! 🛍️", "Nothing in this list. Congratulations, or time to go shopping! 🛍️");
    else if (!withH.length) quip = L("Bu oyunların süresi henüz bilinmiyor. HowLongToBeat süreleri gelince hesaplanır.", "The length of these games isn't known yet. It's calculated once HowLongToBeat times arrive.");
    else if (y < 0.1) quip = L("Bir haftalık iş. Hemen başla! 💪", "A week's work. Start now! 💪");
    else if (y < 0.5) quip = L("Bir yaz tatili gibi düşün. ☀️", "Think of it as one summer holiday. ☀️");
    else if (y < 1.5) quip = L("Yeni yıl kararı olarak yazılabilir. 🎆", "Could be a New Year's resolution. 🎆");
    else if (y < 4) quip = L("Bu arada birkaç büyük oyun daha çıkar ve listeye eklenir… 🙃", "A few big releases will land on the list in the meantime… 🙃");
    else if (y < 10) quip = L("Bitirdiğinde yeni bir Xbox nesli çıkmış olacak. 🕹️", "By the time you finish, a new Xbox generation will be out. 🕹️");
    else quip = L("Torunlarına miras bırakabileceğin bir koleksiyon. 👴", "A collection to leave to your grandchildren. 👴");
    return `<div class="bk-res">
      <div><span class="k">${L("Oyun", "Games")}</span><b>${fmt(list.length)}</b><span class="s">${withH.length < list.length ? L(`${fmt(list.length - withH.length)} oyunun süresi bilinmiyor`, `length unknown for ${fmt(list.length - withH.length)}`) : L("hepsinin süresi biliniyor", "all lengths known")}</span></div>
      <div><span class="k">${L("Toplam süre", "Total time")}</span><b>${fH(tot)}</b><span class="s">${L("ana + ekstra", "main + extras")}</span></div>
      <div><span class="k">${L("Bitiş tarihi", "Finish date")}</span><b>${withH.length ? dateL(end, { month: "short", year: "numeric" }) : "–"}</b><span class="s">${withH.length ? L(`≈ ${fmt(days)} gün`, `≈ ${fmt(days)} days`) : ""}</span></div>
    </div><p class="quip">${quip}</p>`;
  }
  const hpdLabel = () => `${fmt(ST.hpd, ST.hpd % 1 ? 1 : 0)} ${L("saat", ST.hpd === 1 ? "hour" : "hours")}`;
  function backlogCalc(D) {
    if (D.R.length < 3) return "";
    return section("backlog", L("⏳ Backlog hesaplayıcı", "⏳ Backlog calculator"), L("Her gün oynarsan listeyi ne zaman bitirirsin? Süreler HowLongToBeat ana + ekstra.", "If you play every day, when will you finish? Lengths are HowLongToBeat main + extras."),
      `<div class="bk-ctl">
        <select id="bkList">${Object.entries(LISTS).map(([k, [n]]) => `<option value="${k}"${k === ST.list ? " selected" : ""}>${n()}</option>`).join("")}</select>
        <label>${L("Günde", "Per day")} <input id="bkHpd" type="range" min="0.5" max="8" step="0.5" value="${ST.hpd}"> <b id="bkHpdV">${hpdLabel()}</b></label>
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
      verdict = Math.abs(d) < 0.15 ? L("Oynadıkların ve oynamadıkların aynı kalitede. Zevkin değil, şans belirliyor gibi. 🎲", "What you played and what you didn't are equally good. Looks like luck decides, not taste. 🎲")
        : d > 0 ? L(`Oynadıkların oynamadıklarından ortalama <b>${fU(d)}</b> puan daha iyi. Seçerek oynuyorsun. 👌`, `The games you played score <b>${fU(d)}</b> points higher on average than the rest. You choose well. 👌`)
          : L(`Oynamadıkların daha yüksek puanlı (ortalama <b>${fU(-d)}</b> puan fark). Kütüphanende seni bekleyen cevherler var. 💎`, `Your unplayed games score higher (by <b>${fU(-d)}</b> on average). There are gems waiting in your library. 💎`);
    }
    const bars = use.map((b) => {
      const t = b.p + b.u;
      return `<div class="vb" data-tip="${esc(L(`${b.lo}–${b.lo + 1} puan: ${t} oyun\n${b.p} oynadın · ${b.u} oynamadın`, `Score ${b.lo}–${b.lo + 1}: ${nGames(t)}\n${b.p} played · ${b.u} not played`))}">
        <div class="vs" style="height:${(t / max) * 100}%">${segs(b.u, b.p)}</div>
        <span>${b.lo}–${b.lo + 1}</span></div>`;
    }).join("");
    return section("dist", L("📊 Puan dağılımı", "📊 Score distribution"), L("Metacritic kullanıcı puanına göre kütüphanen.", "Your library by Metacritic user score."),
      `${LG2()}<div class="vbars">${bars}</div>
      <div class="cmp2"><div><span class="k">${L("Oynadıklarının ort.", "Played avg.")}</span><b>${fU(mp)}</b></div><div><span class="k">${L("Oynamadıklarının ort.", "Unplayed avg.")}</span><b>${fU(mu)}</b></div><div><span class="k">${L("Kütüphane medyanı", "Library median")}</span><b>${fU(median(sc.map((r) => r.user)))}</b></div></div>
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
    const dots = PTS.sort((a, b) => a.played - b.played).map((r) => `<circle cx="${X(r.meta).toFixed(1)}" cy="${Y(r.user).toFixed(1)}" r="4.5" style="fill:${r.played ? C1 : C2}" class="dot" data-open="${esc(r.id)}" data-tip="${esc(`${r.name}\n${L("Kullanıcı", "Users")} ${fU(r.user)} · Metascore ${r.meta}${r.played ? "\n" + L("Oynadın", "You played it") : ""}`)}"/>`).join("");
    const qd = (t, x, y, a) => `<text x="${x}" y="${y}" class="ql" text-anchor="${a}">${t}</text>`;
    const svg = `<svg viewBox="0 0 ${W} ${Hh}" class="scat" role="img" aria-label="${esc(L("Metascore ve kullanıcı puanı dağılımı", "Metascore vs user score"))}">
      ${grid}
      <line x1="${X(Math.max(x0, y0 * 10))}" y1="${Y(Math.max(x0, y0 * 10) / 10)}" x2="${X(x1)}" y2="${Y(x1 / 10)}" class="diag"/>
      <line x1="${X(75)}" x2="${X(75)}" y1="${pt}" y2="${Hh - pb}" class="qline"/><line x1="${pl}" x2="${W - pr}" y1="${Y(7.5)}" y2="${Y(7.5)}" class="qline"/>
      ${qd(`${L("Halkın kahramanları", "People's heroes")} · ${q.tl}`, pl + 6, pt + 14, "start")}${qd(`${L("Herkes seviyor", "Everyone loves")} · ${q.tr}`, W - pr - 6, pt + 14, "end")}
      ${qd(`${L("Kimse sevmedi", "Nobody loved")} · ${q.bl}`, pl + 6, Hh - pb - 8, "start")}${qd(`${L("Eleştirmen gözdeleri", "Critics' darlings")} · ${q.br}`, W - pr - 6, Hh - pb - 8, "end")}
      ${dots}
      <text x="${(W + pl) / 2}" y="${Hh - 4}" class="axt" text-anchor="middle">${L("Metascore (eleştirmen)", "Metascore (critics)")}</text>
      <text transform="translate(12 ${(Hh - pb + pt) / 2}) rotate(-90)" class="axt" text-anchor="middle">${L("Kullanıcı puanı", "User score")}</text>
    </svg>`;
    const dis = PTS.filter((r) => r.votes >= 30).map((r) => ({ ...r, d: r.user * 10 - r.meta }));
    const fans = dis.slice().sort(by("d")).filter((r) => r.d > 5).slice(0, 5);
    const crit = dis.slice().sort(by("d", 1)).filter((r) => r.d < -5).slice(0, 5);
    const r = spearman(PTS.map((x) => x.meta), PTS.map((x) => x.user));
    const li = (x, s) => `<li>${th(x, 28)}<span class="nm">${gl(x)}</span><span class="dv">${s}${fmt(Math.abs(x.d))}</span></li>`;
    return section("scatter", L("⚔️ Oyuncu mu, eleştirmen mi?", "⚔️ Players vs critics"),
      L(`Her nokta bir oyun. Çapraz çizginin üstündekileri oyuncular eleştirmenlerden çok sevmiş. Kütüphanende iki tarafın uyumu: <b>r = ${fmt(r, 2)}</b> (${strength(r)}).`,
        `Each dot is a game. Players liked the ones above the diagonal more than critics did. Agreement between the two in your library: <b>r = ${fmt(r, 2)}</b> (${strength(r)}).`),
      `<div class="sc-wrap"><div>${LG2()}${svg}</div>
      <div class="sc-side">
        ${fans.length ? `<h3>${L("👥 Oyuncuların daha çok sevdikleri", "👥 Players liked these more")}</h3><ul class="mini-l">${fans.map((x) => li(x, "+")).join("")}</ul>` : ""}
        ${crit.length ? `<h3>${L("🎩 Eleştirmenlerin daha çok sevdikleri", "🎩 Critics liked these more")}</h3><ul class="mini-l">${crit.map((x) => li(x, "−")).join("")}</ul>` : ""}
        <p class="note-s">${L("Fark: kullanıcı puanı × 10 − Metascore. En az 30 oyu olanlar.", "Difference: user score × 10 − Metascore. Games with at least 30 ratings.")}</p>
      </div></div>`, "w12");
  }

  function topHours(D) {
    const Lh = D.withMin.slice().sort(by("hrs"));
    if (Lh.length < 3) return "";
    const top = Lh.slice(0, 10), max = top[0].hrs;
    let cum = 0, k = 0;
    for (const r of Lh) { cum += r.hrs; k++; if (cum >= D.totalH / 2) break; }
    const extra = Lh.length > 10 ? L(` (oynama süresi olan ${fmt(Lh.length)} oyunun %${pc(k, Lh.length)} kadarı)`, ` (${pc(k, Lh.length)}% of the ${fmt(Lh.length)} games with playtime)`) : "";
    return section("top", L("⏰ Saatlerini yiyenler", "⏰ Where your hours went"), L(`Saatlerinin yarısı yalnızca <b>${fmt(k)} oyuna</b> gitmiş${extra}.`, `Half of your hours went to just <b>${games(k)}</b>${extra}.`),
      `<div class="hbars">${top.map((r) => `<div class="hb">${th(r, 30)}<span class="nm">${gl(r)}</span>
        <div class="trk"><i style="width:${(r.hrs / max) * 100}%;background:${C1}"></i></div>
        <span class="v"><b>${fH(r.hrs)}</b> <span class="muted">${pctS(fmt((r.hrs / D.totalH) * 100, r.hrs / D.totalH < 0.1 ? 1 : 0))}</span></span></div>`).join("")}</div>`, "w6");
  }

  function hoursBuckets(D) {
    const Lh = D.withMin;
    if (Lh.length < 6) return "";
    const B = [[0, 1, L("Tadımlık", "A taste"), "<1"], [1, 5, L("Isınma turu", "Warm-up"), "1–5"], [5, 15, L("Ciddi ilişki", "Getting serious"), "5–15"], [15, 40, L("Uzun soluklu", "Long-term"), "15–40"], [40, 100, L("Evlilik", "Marriage"), "40–100"], [100, 1e9, L("Ömür boyu", "Lifelong"), "100+"]];
    const c = B.map(([a, b]) => Lh.filter((r) => r.hrs >= a && r.hrs < b));
    const max = Math.max(...c.map((x) => x.length));
    const hs = Lh.map((r) => r.hrs);
    const extra = `<div class="cmp2">
      <div><span class="k">${L("Oyun başına medyan", "Median per game")}</span><b>${fH(median(hs))}</b><span class="s">${L("ortalama", "average")} ${fH(mean(hs))}</span></div>
      <div><span class="k">${L("1 saatte bırakılan", "Dropped within an hour")}</span><b>${P(c[0].length, Lh.length)}</b><span class="s">${games(c[0].length)}</span></div>
      <div><span class="k">${L("40+ saatlik bağlılık", "40+ hour commitments")}</span><b>${fmt(c[4].length + c[5].length)}</b><span class="s">${L("oyun · toplam", "games · total")} ${fH(sum([...c[4], ...c[5]].map((r) => r.hrs)))}</span></div>
    </div>`;
    return section("buckets", L("💘 İlişki durumu", "💘 Relationship status"), L("Oynama süresi olan oyunların, ne kadar oynadığına göre.", "Games with playtime, by how long you played them."),
      `<div class="vbars tall">${B.map(([, , n, l], i) => `<div class="vb" data-tip="${esc(`${n} (${l} ${HU()}): ${games(c[i].length)}${c[i].length ? "\n" + L("Ör. ", "E.g. ") + c[i].slice().sort(by("hrs")).slice(0, 3).map((r) => r.name).join(", ") : ""}`)}">
        <div class="vs" style="height:${(c[i].length / max) * 100}%"><b class="vt">${c[i].length}</b>${c[i].length ? `<i style="flex:1;background:${C1}"></i>` : ""}</div>
        <span>${n}<small>${l} ${HU()}</small></span></div>`).join("")}</div>${extra}`, "w6");
  }

  function youVsHltb(D) {
    const Lh = D.R.filter((r) => r.hasMin && r.main);
    if (Lh.length < 6) return "";
    for (const r of Lh) r.ratio = r.hrs / r.main;
    const B = [
      [L("Tadımlık bıraktım", "Just a taste"), (r) => r.ratio < 0.25, "#6c7a73"],
      [L("Yarıda kaldı", "Left halfway"), (r) => r.ratio >= 0.25 && r.ratio < 0.75, C2],
      [L("Bitirmiş olabilirsin", "Probably finished"), (r) => r.ratio >= 0.75 && r.ratio < 1.5, C1],
      [L("Uzattıkça uzattım", "Kept going and going"), (r) => r.ratio >= 1.5, "var(--c3)"],
    ];
    const g = B.map(([n, f, col]) => ({ n, col, L: Lh.filter(f) }));
    const over = Lh.filter((r) => r.full && r.hrs > r.full * 1.2).map((r) => ({ ...r, x: r.hrs / r.full })).sort(by("x")).slice(0, 5);
    const fin = Lh.filter((r) => r.ratio >= 0.75 && r.ratio < 3);
    const med = median(fin.map((r) => r.ratio));
    const speed = med == null ? "" : med < 0.95 ? L(`Ana hikâyesini geçtiğin oyunlarda HowLongToBeat'ten medyan <b>%${fmt((1 - med) * 100)}</b> daha hızlısın. ⚡`, `In games where you passed the main story, you're a median <b>${fmt((1 - med) * 100)}%</b> faster than HowLongToBeat. ⚡`)
      : med > 1.1 ? L(`Ana hikâyesini geçtiğin oyunlarda HowLongToBeat süresinin medyan <b>${fmt(med, 1)} katını</b> oynuyorsun. Acele etmeyen, keşfeden birisin. 🧭`, `In games where you passed the main story, you play a median <b>${fmt(med, 1)}×</b> the HowLongToBeat time. You take your time and explore. 🧭`)
        : L("Ana hikâyesini geçtiğin oyunlarda tam HowLongToBeat'in dediği kadar oynuyorsun. Tıkır tıkır. ⏱️", "In games where you passed the main story, you play almost exactly as long as HowLongToBeat says. Like clockwork. ⏱️");
    return section("hltb", L("🏁 Sen vs HowLongToBeat", "🏁 You vs HowLongToBeat"), L("Senin oynama sürenin, oyunun ana hikâye süresine oranı.", "Your playtime compared with each game's main story length."),
      `<div class="stack">${g.map((x) => `<i style="flex:${x.L.length || 0};background:${x.col}" data-tip="${esc(`${x.n}: ${games(x.L.length)}`)}"></i>`).join("")}</div>
      <div class="stack-l">${g.map((x) => `<div><span><i style="background:${x.col}"></i>${x.n}</span><b>${x.L.length}</b><small>${x.L.slice().sort(by("hrs")).slice(0, 2).map((r) => gl(r)).join(", ")}</small></div>`).join("")}</div>
      ${speed ? `<p class="verdict">${speed}</p>` : ""}
      ${over.length ? `<h3>${L("🚀 Sınırı aşanlar", "🚀 Beyond completionist")}</h3><ul class="mini-l">${over.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${L(`%100 süresinin ${fmt(r.x, 1)} katı`, `${fmt(r.x, 1)}× the completionist time`)}</span></li>`).join("")}</ul>` : ""}`, "w6");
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
    return section("eras", L("📅 Dönemler", "📅 Eras"), L(`Kütüphanenin medyan çıkış yılı <b>${Math.round(median(Ly.map((r) => r.year)))}</b>. En eskisi ${gl(oldest)} (${oldest.year}), en yenisi ${gl(newest)} (${newest.year}).`,
      `The median release year of your library is <b>${Math.round(median(Ly.map((r) => r.year)))}</b>. The oldest is ${gl(oldest)} (${oldest.year}), the newest ${gl(newest)} (${newest.year}).`),
      `${LG2()}<div class="vbars">${buckets.map((b) => `<div class="vb" data-tip="${esc(L(`${lbl(b)}: ${b.p + b.u} oyun (${b.p} oynadın)\nSenin saatin: ${fH(b.h)}${b.us.length ? `\nOrt. kullanıcı puanı: ${fU(mean(b.us))}` : ""}`, `${lbl(b)}: ${nGames(b.p + b.u)} (${b.p} played)\nYour hours: ${fH(b.h)}${b.us.length ? `\nAvg. user score: ${fU(mean(b.us))}` : ""}`))}">
        <div class="vs" style="height:${((b.p + b.u) / max) * 100}%">${segs(b.u, b.p)}</div><span>${lbl(b)}</span></div>`).join("")}</div>
      <div class="cmp2">${gold && gold.h ? `<div><span class="k">${L("Altın çağın", "Your golden age")}</span><b>${lbl(gold)}</b><span class="s">${L(`saatlerinin %${pc(gold.h, D.totalH)} kadarı bu dönemin oyunlarına`, `${pc(gold.h, D.totalH)}% of your hours went to games from this era`)}</span></div>` : ""}
      ${best ? `<div><span class="k">${L("En iyi puanlı dönem", "Best-rated era")}</span><b>${lbl(best)}</b><span class="s">${L(`kütüphanende ort. ${fU(mean(best.us))} puan`, `avg. ${fU(mean(best.us))} in your library`)}</span></div>` : ""}</div>`, "w6");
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
    return section("buy", L("🛍️ Alışveriş geçmişi", "🛍️ Shopping history"), L(`En çok oyun aldığın yıl <b>${top.y}</b>: ${games(top.p + top.u)}, bunların %${pc(top.p, top.p + top.u)} kadarını oynadın.`, `Your biggest shopping year was <b>${top.y}</b>: ${games(top.p + top.u)}, and you've played ${pc(top.p, top.p + top.u)}% of them.`),
      `${LG2()}<div class="vbars">${arr.map((b) => `<div class="vb" data-tip="${esc(L(`${b.y}: ${b.p + b.u} oyun alındı\n${b.p} oynandı · ${b.u} bekliyor`, `${b.y}: ${nGames(b.p + b.u)} bought\n${b.p} played · ${b.u} waiting`))}">
        <div class="vs" style="height:${((b.p + b.u) / max) * 100}%">${segs(b.u, b.p)}</div><span>${String(b.y).slice(arr.length > 8 ? 2 : 0)}</span></div>`).join("")}</div>
      <h3>${L("Hangi ay alıyorsun?", "Which month do you buy in?")}</h3>
      <div class="months">${mo.map((v, i) => `<div data-tip="${esc(`${MONTHS()[i]}: ${games(v)}`)}"><i style="height:${mMax ? Math.max(4, (v / mMax) * 100) : 0}%;${i === mBest ? "" : "opacity:.45"}"></i><span>${MON3()[i]}</span></div>`).join("")}</div>
      <div class="cmp2">
        <div><span class="k">${L("Favori alışveriş ayı", "Favourite shopping month")}</span><b>${MONTHS()[mBest]}</b><span class="s">${games(mMax)}${[10, 11, 5, 6].includes(mBest) ? L(" · indirim sezonu? 🏷️", " · sale season? 🏷️") : ""}</span></div>
        ${thisY.length ? `<div><span class="k">${L(`${YEAR} alışverişi`, `Bought in ${YEAR}`)}</span><b>${games(thisY.length)}</b><span class="s">${thisYUn ? L(`${thisYUn} tanesi hiç açılmadı 🙈`, `${thisYUn} never launched 🙈`) : L("hepsi açıldı 👏", "all launched 👏")}</span></div>` : ""}
        ${fossil ? `<div><span class="k">${L("🦴 Fosil", "🦴 Fossil")}</span><b class="sm">${gl(fossil)}</b><span class="s">${L(`${dateL(fossil.acq, { month: "long", year: "numeric" })} tarihinden beri açılmayı bekliyor (${fmt((Date.now() - fossil.acq) / DAY / 365, 1)} yıl)`, `waiting to be launched since ${dateL(fossil.acq, { month: "long", year: "numeric" })} (${fmt((Date.now() - fossil.acq) / DAY / 365, 1)} years)`)}</span></div>` : ""}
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
    return section("act", L("📆 Son dokunuşlar", "📆 Recent activity"), L("Her oyunu en son hangi ay oynadığına göre son 24 ay (Xbox yalnızca son oynama tarihini veriyor).", "The last 24 months, by the month you last played each game (Xbox only reports the last session)."),
      `<div class="months wide">${months.map((x) => `<div data-tip="${esc(`${MONTHS()[x.m]} ${x.y}: ${L(`${x.L.length} oyunun son oturumu`, `last session of ${games(x.L.length)}`)}${x.L.length ? "\n" + x.L.slice(0, 4).map((r) => r.name).join(", ") : ""}`)}"><i style="height:${x.L.length ? Math.max(5, (x.L.length / max) * 100) : 0}%"></i><span>${x.m === 0 || x === months[0] ? `${MON3()[x.m]} ${String(x.y).slice(2)}` : MON3()[x.m]}</span></div>`).join("")}</div>
      <div class="two">
        <div><h3>${L("🔥 Son göz ağrıların", "🔥 Latest crushes")}</h3><ul class="mini-l">${recent.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${dateL(r.last, { day: "numeric", month: "short" })}</span></li>`).join("")}</ul></div>
        ${fridge.length ? `<div><h3>${L("🧊 Buzdolabındaki eski aşklar", "🧊 Old flames on ice")}</h3><ul class="mini-l">${fridge.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${fH(r.hrs)} · ${L(`${mon(r)} aydır yok`, `${mon(r)} months ago`)}</span></li>`).join("")}</ul></div>` : ""}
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
    return section("genre", L("🎭 Türler", "🎭 Genres"), L("Metacritic tür etiketlerine göre (bir oyun birden çok türde olabilir).", "Based on Metacritic genre tags (a game can have several)."),
      `<table class="gtab"><thead><tr><th>${L("Tür", "Genre")}</th><th>${L("Oyun", "Games")}</th><th>${L("Oynadım", "Played")}</th><th>${L("Senin saatin", "Your hours")}</th><th>${L("Ort. puan", "Avg. score")}</th></tr></thead><tbody>
      ${top.map((x) => `<tr><td>${esc(x.n)}</td><td><div class="cbar"><i style="width:${(x.c / maxC) * 60}%;background:${C2}"></i><b>${x.c}</b></div></td><td>${P(x.p, x.c)}</td>
        <td><div class="cbar"><i style="width:${(x.h / maxH) * 60}%;background:${C1}"></i><b>${x.h ? fH(x.h) : "–"}</b></div></td><td>${x.us.length ? uPill(mean(x.us)) : ""}</td></tr>`).join("")}
      </tbody></table>
      <div class="cmp2">
        ${byH && byH.h ? `<div><span class="k">${L("En çok saat verdiğin", "Most hours")}</span><b class="sm">${esc(byH.n)}</b><span class="s">${fH(byH.h)}</span></div>` : ""}
        ${loyal && loyal.h ? `<div><span class="k">${L("Oyun başına en sadık", "Most loyal per game")}</span><b class="sm">${esc(loyal.n)}</b><span class="s">${L("oyun başına", "per game")} ${fH(loyal.h / loyal.p)}</span></div>` : ""}
        ${bestS ? `<div><span class="k">${L("Kütüphanende en iyi puanlı", "Best rated in your library")}</span><b class="sm">${esc(bestS.n)}</b><span class="s">${L("ort.", "avg.")} ${fU(mean(bestS.us))}</span></div>` : ""}
        ${ignored ? `<div><span class="k">${L("Hiç dokunmadığın", "Never touched")}</span><b class="sm">${esc(ignored.n)}</b><span class="s">${L(`${ignored.c} oyun bekliyor 👀`, `${nGames(ignored.c)} waiting 👀`)}</span></div>` : ""}
      </div>`, "w6");
  }

  // series detection: shared leading words of the titles
  const STOPW = new Set(["the", "dead", "dark", "super", "red", "new", "final", "total", "age", "world", "black", "grand", "just", "mass", "rise", "shadow", "god", "little", "lost", "night", "sea", "state", "death", "far", "star", "call", "need", "tom", "middle", "sid", "lego", "disney", "marvel", "dragon", "sniper", "monster", "a", "battle", "kingdom", "crash", "sonic", "crimson", "ark", "my", "two", "one", "street", "space", "hello", "into"]);
  const LINKW = new Set(["of", "the", "and", "de", "for", "a", "to", "in"]);
  function franchises(D) {
    const words = (n) => XL.cleanTitle(n).replace(/[™®©]/g, "").split(/[\s:–—-]+/).map((w) => w.replace(/[^\p{L}\p{N}']/gu, "")).filter(Boolean);
    const groupBy = (list, k) => { const m = new Map(); for (const x of list) { if (x.w.length < k) continue; const key = x.w.slice(0, k).join(" ").toLowerCase(); (m.get(key) || m.set(key, []).get(key)).push(x); } return m; };
    const items = D.R.map((r) => ({ r, w: words(r.name) })).filter((x) => x.w.length);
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
    const fav = S2.slice().sort((a, b) => b.h - a.h)[0];
    return section("series", L("🧬 Seriler", "🧬 Series"), fav.h ? L(`Favori serin <b>${esc(fav.label)}</b>: ${games(fav.rs.length)}, ${fH(fav.h)}.`, `Your favourite series is <b>${esc(fav.label)}</b>: ${games(fav.rs.length)}, ${fH(fav.h)}.`) : L("Kütüphanende birden çok oyunu olan seriler.", "Series with more than one game in your library."),
      `<div class="series">${S2.map((x) => `<div class="ser" data-tip="${esc(x.rs.map((r) => `${r.name}${r.hrs ? ` — ${fH(r.hrs)}` : ""}`).join("\n"))}">
        <div class="covers">${x.rs.slice(0, 4).map((r) => th(r, 34)).join("")}</div>
        <div class="sn">${esc(x.label)}</div>
        <div class="ss">${games(x.rs.length)} · ${L(`${x.p} oynandı`, `${x.p} played`)}${x.h ? ` · ${fH(x.h)}` : ""}${x.us.length ? ` · ${L("ort.", "avg.")} ${fU(mean(x.us))}` : ""}</div>
        <div class="fb"><i style="width:${pc(x.p, x.rs.length)}%"></i></div>
      </div>`).join("")}</div>
      <p class="note-s">${L("Seriler oyun adlarının ortak başlangıcından tahmin edilir; arada yanlış gruplama olabilir.", "Series are guessed from shared title beginnings, so the odd grouping may be wrong.")}</p>`, "w12");
  }

  function devicesGp(D) {
    const devs = {};
    for (const r of D.touched) {
      const ds = [...new Set(r.devices.map((d) => DEV[d] || d))];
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
      verdict = x >= 1.25 ? L(`Satın aldığın oyunlara oyun başına <b>${fmt(x, 1)} kat</b> daha çok zaman ayırıyorsun. Para verince sahipleniyorsun. 💰`, `You spend <b>${fmt(x, 1)}×</b> more time per game on purchases. Paying makes you commit. 💰`)
        : x <= 0.8 ? L(`Game Pass / ücretsiz oyunlara oyun başına <b>${fmt(1 / x, 1)} kat</b> daha çok zaman ayırıyorsun. Abonelik kendini fazlasıyla ödüyor. 🧭`, `You spend <b>${fmt(1 / x, 1)}×</b> more time per game on Game Pass / free games. The subscription more than pays for itself. 🧭`)
          : L("Satın aldıklarına da Game Pass'tekilere de oyun başına benzer süre ayırıyorsun. ⚖️", "You give purchases and Game Pass games about the same time per game. ⚖️");
    }
    const rows = [[L("Oyun", "Games"), fmt(A.n), fmt(B.n)], [L("Oynama oranı", "Played"), A.pr, B.pr], [L("Toplam saat", "Total hours"), fH(A.h), fH(B.h)], [L("Oyun başına (oynadıkların)", "Per played game"), fH(A.hp), fH(B.hp)], [L("Ort. kullanıcı puanı", "Avg. user score"), fU(A.u), fU(B.u)]];
    const maxD = Math.max(1, ...dv.map((x) => x.c));
    if (!dv.length && !(ST.scope === "all" && B.n)) return "";
    const body = `${ST.scope === "all" && B.n ? `<table class="vs-t"><thead><tr><th></th><th>${L("💳 Satın aldıklarım", "💳 Purchased")}</th><th>${L("🎟️ Game Pass / ücretsiz", "🎟️ Game Pass / free")}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("")}</tbody></table>${verdict ? `<p class="verdict">${verdict}</p>` : ""}` : ""}
      ${dv.length ? `<h3>${L("🖥️ Cihazlar", "🖥️ Devices")}</h3><div class="hbars">${dv.map((x) => `<div class="hb nt"><span class="nm">${esc(x.n)}</span><div class="trk"><i style="width:${(x.c / maxD) * 100}%;background:${C2}"></i></div><span class="v"><b>${x.c}</b> ${L("oyun", x.c === 1 ? "game" : "games")}${x.h ? ` <span class="muted">· ${fH(x.h)}</span>` : ""}</span></div>`).join("")}</div>
      <p class="note-s">${L("Birden çok cihazda açılan oyunların saati cihazlara eşit bölünür.", "Hours of games played on several devices are split evenly between them.")}</p>` : ""}`;
    return section("gp", L("💳 Satın alma vs Game Pass · Cihazlar", "💳 Purchases vs Game Pass · Devices"), "", body, "w6");
  }

  function achievements(D) {
    const Lp = D.progs;
    if (Lp.length < 5) return "";
    const B = [[0, 1, "0"], [1, 25, "1–24"], [25, 50, "25–49"], [50, 75, "50–74"], [75, 100, "75–99"], [100, 1e9, "100"]];
    const c = B.map(([a, b]) => Lp.filter((r) => r.prog >= a && r.prog < b).length);
    const max = Math.max(...c);
    const near = Lp.filter((r) => r.prog >= 75 && r.prog < 100).sort(by("prog")).slice(0, 6);
    const eff = Lp.filter((r) => r.hrs >= 2 && r.prog > 0).map((r) => ({ ...r, e: r.prog / r.hrs })).sort(by("e")).slice(0, 3);
    const gsBlock = D.gsTotal ? `<div class="cmp2"><div><span class="k">Gamerscore</span><b>${fmt(D.gsEarned)}</b><span class="s">${L(`kütüphanedeki ${fmt(D.gsTotal)} puanın %${pc(D.gsEarned, D.gsTotal)} kadarı`, `${pc(D.gsEarned, D.gsTotal)}% of the ${fmt(D.gsTotal)} in your library`)}</span></div>
      <div><span class="k">${L("Açılan başarım", "Unlocked")}</span><b>${fmt(sum(D.achR.map((r) => r.ach.cur)))}</b><span class="s">${L(`${fmt(sum(D.achR.map((r) => r.ach.total)))} başarımdan`, `of ${fmt(sum(D.achR.map((r) => r.ach.total)))} achievements`)}</span></div>
      <div><span class="k">${L("Masada kalan", "Left on the table")}</span><b>${fmt(D.gsTotal - D.gsEarned)} G</b><span class="s">${L("toplanmayı bekliyor", "waiting to be earned")}</span></div></div>`
      : `<p class="note-s">${L("Gamerscore ve başarım sayıları için bir kez “Xbox'tan yenile”ye basın.", "Press “Refresh from Xbox” once to load Gamerscore and achievement counts.")}</p>`;
    return section("ach", L("🏆 Başarımlar", "🏆 Achievements"), L(`Açtığın oyunlarda ortalama başarım <b>%${fmt(mean(Lp.map((r) => r.prog)))}</b>, ${fmt(D.n100)} oyunu %100 bitirdin.`, `You average <b>${fmt(mean(Lp.map((r) => r.prog)))}%</b> achievements in games you launched and completed ${games(D.n100)} at 100%.`),
      `<div class="vbars">${B.map(([, , n], i) => `<div class="vb" data-tip="${esc(`${pctS(n)}: ${games(c[i])}`)}"><div class="vs" style="height:${(c[i] / max) * 100}%"><b class="vt">${c[i]}</b>${c[i] ? `<i style="flex:1;background:${i === 5 ? "var(--yellow)" : C1}"></i>` : ""}</div><span>${pctS(n)}</span></div>`).join("")}</div>
      ${gsBlock}
      <div class="two">
        ${near.length ? `<div><h3>${L("🎯 Son bir gayret", "🎯 Almost there")}</h3><ul class="mini-l">${near.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${pctS(fmt(r.prog))}${r.ach ? L(` · ${r.ach.total - r.ach.cur} kaldı`, ` · ${r.ach.total - r.ach.cur} left`) : ""}</span></li>`).join("")}</ul></div>` : ""}
        ${eff.length ? `<div><h3>${L("⚡ En cömert oyunlar", "⚡ Most generous games")}</h3><ul class="mini-l">${eff.map((r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${L(`saatte %${fmt(r.e, 1)}`, `${fmt(r.e, 1)}% per hour`)}</span></li>`).join("")}</ul></div>` : ""}
      </div>`, "w6");
  }

  function awards(D) {
    const A = [];
    const add = (e, t, r, v, why) => { if (r) A.push({ e, t, r, v, why }); };
    const wm = D.withMin.slice();
    add("👑", L("Ömür tüketen", "Life consumer"), wm.sort(by("hrs"))[0], (r) => fH(r.hrs), L("En çok oynadığın oyun", "The game you played the most"));
    add("🫣", L("Gizli zevk", "Guilty pleasure"), D.played.filter((r) => r.user != null && r.user < 7 && r.hrs >= 5).sort(by("hrs"))[0], (r) => L(`${fH(r.hrs)} · puanı ${fU(r.user)}`, `${fH(r.hrs)} · rated ${fU(r.user)}`), L("Herkes pek sevmedi ama sen saatlerce oynadın", "Not many loved it, but you played it for hours"));
    add("🤷", L("Herkes seviyor, sen değil", "Everyone loves it but you"), D.R.filter((r) => r.user != null && r.user >= 8.3 && r.votes >= 100 && r.touched && r.hasMin && r.hrs < 2).sort(by("user"))[0], (r) => L(`puanı ${fU(r.user)} · sen ${fH(r.hrs)}`, `rated ${fU(r.user)} · you ${fH(r.hrs)}`), L("Çok sevilen ama açıp bıraktığın oyun", "A beloved game you launched and dropped"));
    add("💎", L("Gizli cevher", "Hidden gem"), D.R.filter((r) => r.user != null && r.votes >= 15 && r.votes < 200).sort((a, b) => b.user - a.user || a.votes - b.votes)[0], (r) => L(`${fU(r.user)} · yalnızca ${fmt(r.votes)} oy`, `${fU(r.user)} · only ${fmt(r.votes)} ratings`), L("Az bilinen ama çok sevilen", "Little known but much loved"));
    add("📣", L("Halkın sesi", "Crowd favourite"), D.R.filter((r) => r.votes).sort(by("votes"))[0], (r) => L(`${fmt(r.votes)} oy`, `${fmt(r.votes)} ratings`), L("Metacritic'te en çok oy alan oyunun", "Your game with the most Metacritic ratings"));
    add("🎢", L("En tartışmalı", "Most divisive"), D.R.filter((r) => r.user != null && r.meta != null && r.votes >= 50).sort((a, b) => Math.abs(b.user * 10 - b.meta) - Math.abs(a.user * 10 - a.meta))[0], (r) => L(`kullanıcı ${fU(r.user)} · eleştirmen ${r.meta}`, `users ${fU(r.user)} · critics ${r.meta}`), L("Oyuncularla eleştirmenlerin en çok ayrıştığı oyun", "Where players and critics disagree the most"));
    add("🗻", "Everest", D.R.filter((r) => r.full).sort(by("full"))[0], (r) => L(`%100: ${fH(r.full)}`, `100%: ${fH(r.full)}`), L("Kütüphanendeki en uzun oyun", "The longest game in your library"));
    add("⚡", L("Tek oturumluk", "One sitting"), D.R.filter((r) => r.plus && r.user != null && r.user >= 7).sort(by("plus", 1))[0], (r) => L(`${fH(r.plus)} · puanı ${fU(r.user)}`, `${fH(r.plus)} · rated ${fU(r.user)}`), L("En kısa iyi oyun", "The shortest good game"));
    add("🦕", L("Dede", "Grandpa"), D.R.filter((r) => r.year && !r.sus).sort(by("year", 1))[0], (r) => String(r.year), L("Kütüphanendeki en eski oyun", "The oldest game in your library"));
    add("🐣", L("Bebek", "Newborn"), D.R.filter((r) => r.year).sort(by("year"))[0], (r) => String(r.year), L("Kütüphanendeki en yeni oyun", "The newest game in your library"));
    add("🐌", L("En sabırlı bekleyen", "Most patient"), D.owned.filter((r) => r.acq && !r.touched).sort(by("acq", 1))[0], (r) => L(`${fmt((Date.now() - r.acq) / DAY / 365, 1)} yıldır`, `${fmt((Date.now() - r.acq) / DAY / 365, 1)} years`), L("Satın alınıp hiç açılmamış en eski oyun", "The oldest purchase you've never launched"));
    add("🏅", L("Tam isabet", "Bullseye"), D.R.filter((r) => r.prog >= 100).sort((a, b) => (b.full || b.hrs) - (a.full || a.hrs))[0], (r) => r.ach ? `${fmt(r.ach.gs)} G` : "100%", L("%100 bitirdiğin en büyük oyun", "The biggest game you completed 100%"));
    add("🔁", L("Uzatmalar", "Overtime"), D.R.filter((r) => r.hasMin && r.full && r.hrs > r.full && !r.sus).sort((a, b) => b.hrs / b.full - a.hrs / a.full)[0], (r) => L(`%100 süresinin ${fmt(r.hrs / r.full, 1)} katı`, `${fmt(r.hrs / r.full, 1)}× the completionist time`), L("HowLongToBeat'in hesaplayamadığı tutku", "A passion HowLongToBeat couldn't predict"));
    add("🍷", L("En lezzetli", "Finest taste"), D.played.filter((r) => r.user != null && r.votes >= 50).sort(by("user"))[0], (r) => L(`puanı ${fU(r.user)}`, `rated ${fU(r.user)}`), L("Oynadığın en yüksek puanlı oyun", "The best-rated game you've played"));
    add("⭐", L("Senin bir numaran", "Your number one"), D.rated.slice().sort((a, b) => b.rating - a.rating || b.hrs - a.hrs)[0], (r) => L(`senin puanın ${r.rating}/10`, `your rating ${r.rating}/10`), L("Senin en yüksek puan verdiğin oyun", "The game you rated highest"));
    if (A.length < 4) return "";
    return section("awards", L("🎖️ Kütüphane ödülleri", "🎖️ Library awards"), L("Ve ödül gidiyor…", "And the award goes to…"),
      `<div class="awards">${A.map((a) => `<div class="aw" data-tip="${esc(a.why)}"><div class="aw-h"><span class="aw-e">${a.e}</span><span class="aw-t">${a.t}</span></div>
        <div class="aw-b">${th(a.r, 46)}<div><div class="aw-n">${gl(a.r)}</div><div class="aw-v">${esc(a.v(a.r))}</div></div></div></div>`).join("")}</div>`, "w12");
  }

  // your own ratings compared with the crowd
  function myRatings(D) {
    const R = D.rated;
    if (!D.R.length) return "";
    if (R.length < 3) {
      return section("mine", L("⭐ Senin puanların", "⭐ Your ratings"), "",
        `<p class="verdict">${L(`Bir oyuna tıklayıp ayrıntılar panelinden 1–10 arası puan ver. En az 3 oyuna puan verince zevkinin kalabalıkla ne kadar uyuştuğunu burada göreceksin. (Şu an: ${R.length})`,
          `Click any game and give it a 1–10 rating in the details panel. Rate at least 3 games to see how your taste compares with the crowd. (So far: ${R.length})`)}</p>`, "w12");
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
      verdict = Math.abs(diff) < 0.3 ? L("Puanların kalabalıkla neredeyse aynı. Metacritic'in sesi gibisin. 🎙️", "Your ratings are almost identical to the crowd's. You're the voice of Metacritic. 🎙️")
        : diff > 0 ? L(`Kalabalıktan ortalama <b>${fU(diff)}</b> puan daha cömertsin. İyi niyetli bir eleştirmensin. 😇`, `You're <b>${fU(diff)}</b> points more generous than the crowd on average. A kind-hearted critic. 😇`)
          : L(`Kalabalıktan ortalama <b>${fU(-diff)}</b> puan daha sertsin. Seni memnun etmek zor. 🧐`, `You're <b>${fU(-diff)}</b> points harsher than the crowd on average. Hard to please. 🧐`);
    }
    const li = (r) => `<li>${th(r, 28)}<span class="nm">${gl(r)}</span><span class="dv">${L("sen", "you")} <b>${r.rating}</b> · ${L("kalabalık", "crowd")} ${fU(r.user)}</span></li>`;
    return section("mine", L("⭐ Senin puanların vs kalabalık", "⭐ Your ratings vs the crowd"),
      L(`${R.length} oyuna puan verdin.${rr != null ? ` Kalabalıkla uyumun: <b>r = ${fmt(rr, 2)}</b> (${strength(rr)}).` : ""}`, `You've rated ${games(R.length)}.${rr != null ? ` Agreement with the crowd: <b>r = ${fmt(rr, 2)}</b> (${strength(rr)}).` : ""}`),
      `<div class="mine-g">
        <div>
          <div class="cmp2"><div><span class="k">${L("Senin ortalaman", "Your average")}</span><b>${fU(myAvg)}</b></div><div><span class="k">${L("Aynı oyunlarda kalabalık", "Crowd, same games")}</span><b>${fU(crowd)}</b></div></div>
          <h3>${L("Puan dağılımın", "Your rating spread")}</h3>
          <div class="vbars short">${dist.map((v, i) => `<div class="vb" data-tip="${esc(`${i + 1}/10: ${games(v)}`)}"><div class="vs" style="height:${dmax ? (v / dmax) * 100 : 0}%"><b class="vt">${v || ""}</b>${v ? `<i style="flex:1;background:var(--yellow)"></i>` : ""}</div><span>${i + 1}</span></div>`).join("")}</div>
          ${verdict ? `<p class="verdict">${verdict}</p>` : ""}
        </div>
        <div class="two one">
          ${higher.length ? `<div><h3>${L("💛 Senin kalabalıktan çok sevdiklerin", "💛 You liked these more than the crowd")}</h3><ul class="mini-l">${higher.map(li).join("")}</ul></div>` : ""}
          ${lower.length ? `<div><h3>${L("🥶 Kalabalığın senden çok sevdikleri", "🥶 The crowd liked these more than you")}</h3><ul class="mini-l">${lower.map(li).join("")}</ul></div>` : ""}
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
    const body = col(L("🌅 Bir hafta sonunda biter", "🌅 Done in a weekend"), L("12 saatin altında, çok sevilen", "under 12 hours, much loved"), wk, (r) => fH(r.plus))
      + col(L("❄️ Uzun kış projesi", "❄️ Long winter project"), L("35+ saat, 7,8+ puan", "35+ hours, rated 7.8+"), lng, (r) => fH(r.plus))
      + col(L("💎 Rafındaki hazineler", "💎 Treasures on your shelf"), L("satın aldığın, en yüksek puanlı oynamadıkların", "your best-rated unplayed purchases"), gem, (r) => (r.plus ? fH(r.plus) : L("süre yok", "no length")) + (r.year ? ` · ${r.year}` : ""));
    return body ? section("picks", L("🎯 Sıradaki oyunun", "🎯 Your next game"), L("Oynamadıklarından seçtim. ♡ ile “sonra oyna” listene ekleyebilirsin.", "Picked from your unplayed games. Use ♡ to add them to your play-later list."), `<div class="picks">${body}</div>`, "w12") : "";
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
    return section("later", L("♡ “Sonra oyna” listen", "♡ Your play-later list"), L(`${games(Lt.length)}${doneN ? `, ${doneN} tanesini oynadın bile 👏` : ""}.`, `${games(Lt.length)}${doneN ? `, and you've already played ${doneN} 👏` : ""}.`),
      `<div class="cmp2">
        <div><span class="k">${L("Bekleyen süre", "Time waiting")}</span><b>${fH(tot)}</b><span class="s">${withH.length < open.length ? L(`${open.length - withH.length} oyunun süresi yok`, `no length for ${open.length - withH.length}`) : L("ana + ekstra", "main + extras")}</span></div>
        <div><span class="k">${L("Ortalama puan", "Average score")}</span><b>${fU(mean(sc.map((r) => r.user)))}</b><span class="s">${L("kütüphane ort.", "library avg.")} ${fU(mean(D.scored.map((r) => r.user)))}</span></div>
        <div><span class="k">${L("Kısa / uzun", "Short / long")}</span><b>${shortN} / ${longN}</b><span class="s">${L("15 saat altı / 40 saat üstü", "under 15 h / over 40 h")}</span></div>
      </div>
      ${start ? `<p class="verdict">${L(`▶️ İlk başlaman gereken: ${gl(start)}. Puanı ${fU(start.user)}, süresi ${fH(start.plus)}; puan-süre dengesi en iyisi.`, `▶️ Start with ${gl(start)}. Rated ${fU(start.user)}, ${fH(start.plus)} long: the best score-to-length balance.`)}</p>` : ""}
      ${oldest ? `<p class="note-s">${L(`En uzun süredir bekleyen: ${gl(oldest)} (${fmt((Date.now() - oldest.later) / DAY)} gündür listede).`, `Waiting the longest: ${gl(oldest)} (on the list for ${fmt((Date.now() - oldest.later) / DAY)} days).`)}</p>` : ""}`, "w12");
  }

  function strength(r) {
    if (r == null) return L("yetersiz veri", "not enough data");
    const a = Math.abs(r);
    return a < 0.1 ? L("ilişki yok", "no relationship") : a < 0.3 ? (r > 0 ? L("zayıf pozitif", "weak positive") : L("zayıf negatif", "weak negative"))
      : a < 0.5 ? (r > 0 ? L("orta pozitif", "moderate positive") : L("orta negatif", "moderate negative")) : r > 0 ? L("güçlü pozitif", "strong positive") : L("güçlü negatif", "strong negative");
  }
  function correlations(D) {
    const pl = D.played.filter((r) => r.hasMin);
    const C = [
      [L("Kullanıcı puanı ↔ senin saatin", "User score ↔ your hours"), L("kullanıcı puanı", "user score"), true, pl.filter((r) => r.user != null), (r) => r.user, (r) => r.hrs,
        [L("İyi puanlı oyunlara daha çok zaman ayırıyorsun. Zevkin kalabalıkla uyumlu.", "You spend more time on well-rated games. Your taste matches the crowd's."), L("Puanı düşük oyunlarda daha çok vakit geçiriyorsun. Kalabalığı dinlemiyorsun!", "You spend more time on lower-rated games. You don't listen to the crowd!"), L("Bir oyunun puanı, ne kadar oynayacağını hiç belirlemiyor.", "A game's score says nothing about how long you'll play it.")]],
      [L("Metascore ↔ senin saatin", "Metascore ↔ your hours"), "Metascore", true, pl.filter((r) => r.meta != null), (r) => r.meta, (r) => r.hrs,
        [L("Eleştirmenlerin sevdiklerine daha çok zaman veriyorsun.", "You give more time to the games critics love."), L("Eleştirmenlerin pek sevmediği oyunlarda daha uzun kalıyorsun.", "You stay longer in games critics didn't love."), L("Eleştirmen notları oyun sürene yansımıyor.", "Critic scores don't show up in your playtime.")]],
      [L("Oyun uzunluğu ↔ senin saatin", "Game length ↔ your hours"), L("oyun uzunluğu", "game length"), true, pl.filter((r) => r.plus), (r) => r.plus, (r) => r.hrs,
        [L("Uzun oyunlara gerçekten uzun zaman veriyorsun; yarıda bırakmıyorsun.", "You really do give long games a long time; you don't drop them halfway."), L("Uzun oyunlarda daha az vakit geçiriyorsun; büyük oyunlar seni yoruyor.", "You spend less time in long games; big games wear you out."), L("Oyunun uzunluğu, senin ne kadar oynayacağını belirlemiyor.", "A game's length doesn't decide how long you'll play it.")]],
      [L("Çıkış yılı ↔ senin saatin", "Release year ↔ your hours"), L("çıkış yılı", "release year"), true, pl.filter((r) => r.year), (r) => r.year, (r) => r.hrs,
        [L("Yeni oyunlarda daha çok vakit geçiriyorsun.", "You spend more time in newer games."), L("Eski oyunlarda daha çok vakit geçiriyorsun. Klasikler sende kalıcı.", "You spend more time in older games. Classics stick with you."), L("Oyunun yaşı senin için önemli değil.", "A game's age doesn't matter to you.")]],
      [L("Başarım % ↔ senin saatin", "Achievements % ↔ your hours"), L("başarım yüzdesi", "achievement %"), "outcome", pl.filter((r) => r.prog != null), (r) => r.prog, (r) => r.hrs,
        [L("Çok oynadıkça başarım da topluyorsun; çaban karşılıksız kalmıyor.", "The more you play, the more you unlock; the effort pays off."), L("Uzun oynadığın oyunlarda başarım peşinde değilsin.", "In games you play for long, you're not chasing achievements."), L("Saatlerin ile başarımların arasında bağ yok.", "No link between your hours and your achievements.")]],
      [L("Eleştirmen ↔ oyuncu (kütüphane)", "Critics ↔ players (library)"), "", false, D.R.filter((r) => r.user != null && r.meta != null), (r) => r.meta, (r) => r.user,
        [L("Kütüphanende eleştirmenler ve oyuncular genelde aynı fikirde.", "In your library, critics and players mostly agree."), L("Kütüphanende eleştirmenler ve oyuncular ters düşüyor!", "In your library, critics and players disagree!"), L("Kütüphanende iki tarafın puanları birbirini tutmuyor.", "In your library the two sides' scores don't line up.")]],
      [L("Oyun uzunluğu ↔ puan (kütüphane)", "Game length ↔ score (library)"), "", false, D.R.filter((r) => r.user != null && r.plus), (r) => r.plus, (r) => r.user,
        [L("Kütüphanende uzun oyunlar daha çok seviliyor.", "In your library, longer games are liked more."), L("Kütüphanende kısa oyunlar daha çok seviliyor. Az olsun, öz olsun.", "In your library, shorter games are liked more. Less is more."), L("Uzunluk, oyunun ne kadar sevildiğini belirlemiyor.", "Length doesn't decide how much a game is liked.")]],
      [L("Çıkış yılı ↔ puan (kütüphane)", "Release year ↔ score (library)"), "", false, D.R.filter((r) => r.user != null && r.year), (r) => r.year, (r) => r.user,
        [L("Kütüphanende yeni oyunlar daha yüksek puanlı.", "In your library, newer games score higher."), L("Kütüphanende eski oyunlar daha yüksek puanlı. “Eskiden oyunlar daha iyiydi” diyenler haklı mı?", "In your library, older games score higher. Were games really better back then?"), L("Eski ya da yeni, puanlar benzer.", "Old or new, the scores are similar.")]],
      [L("Popülerlik ↔ puan (kütüphane)", "Popularity ↔ score (library)"), "", false, D.R.filter((r) => r.user != null && r.votes >= 5), (r) => Math.log(r.votes), (r) => r.user,
        [L("Çok oy alan oyunlar daha yüksek puanlı: kalabalık iyiyi buluyor.", "Games with more ratings score higher: the crowd finds the good ones."), L("Çok oy alan oyunlar daha düşük puanlı: popülerlik tepki de getiriyor.", "Games with more ratings score lower: popularity brings backlash too."), L("Oy sayısı ile puan arasında bağ yok.", "No link between the number of ratings and the score.")]],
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
    const lead = best && Math.abs(best.r) >= 0.1 ? L(`Bir oyuna ne kadar zaman ayıracağını en iyi tahmin eden şey: <b>${esc(best.short)}</b> (r = ${fmt(best.r, 2)}).`, `The best predictor of how long you'll play a game: <b>${esc(best.short)}</b> (r = ${fmt(best.r, 2)}).`)
      : L("Hiçbir ölçü oynama süreni belirgin şekilde tahmin etmiyor. Tamamen keyfine göre oynuyorsun. 🎈", "Nothing clearly predicts your playtime. You play purely by mood. 🎈");
    return section("corr", L("🔗 İlişkiler", "🔗 Relationships"), `${lead} <span class="muted">${L("r: Spearman sıra korelasyonu, −1 ile +1 arası.", "r: Spearman rank correlation, from −1 to +1.")}</span>`,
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
      [L("Kullanıcı puanı", "User score"), (r) => r.user, fU, 0.2, L("Oynadıkların daha yüksek puanlı: iyiyi seçiyorsun.", "The games you played score higher: you pick the good ones."), L("Bekleyenler daha yüksek puanlı: en iyilerini sona saklıyorsun.", "The waiting ones score higher: you're saving the best for last.")],
      ["Metascore", (r) => r.meta, (v) => fmt(v), 2, "", ""],
      [L("Süre (ana + ekstra)", "Length (main + extras)"), (r) => r.plus, fH, 3, L("Oynadıkların daha uzun oyunlar.", "The games you played are longer."), L("Bekleyenler ortalamada daha uzun: büyük oyunlar seni korkutuyor olabilir.", "The waiting ones are longer on average: big games may be scaring you off.")],
      [L("Çıkış yılı", "Release year"), (r) => r.year, (v) => String(Math.round(v)), 1, L("Oynadıkların daha yeni oyunlar.", "The games you played are newer."), L("Bekleyenler daha yeni: yeni aldıklarına sıra gelmedi.", "The waiting ones are newer: your recent buys haven't had their turn.")],
      [L("Oy sayısı (popülerlik)", "Ratings (popularity)"), (r) => r.votes || null, (v) => fmt(v), 0, "", ""],
    ];
    const ins = [];
    const tr = rows.map(([n, f, fm, thr, a, b]) => {
      const x = m(Pl, f), y = m(U, f);
      if (x != null && y != null && thr && Math.abs(x - y) >= thr) { const t = x > y ? a : b; if (t) ins.push(t); }
      return `<tr><td>${n}</td><td>${x == null ? "–" : fm(x)}</td><td>${y == null ? "–" : fm(y)}</td></tr>`;
    }).join("");
    return section("pvn", L("🪞 Oynadıkların vs bekleyenler", "🪞 Played vs waiting"), L("İki grubun ortalamaları yan yana.", "The two groups' averages side by side."),
      `<table class="vs-t"><thead><tr><th></th><th>${L("✅ Oynadıkların", "✅ Played")}</th><th>⏳ ${D.backlog.length ? L("Satın alıp oynamadıkların", "Bought, not played") : L("Oynamadıkların", "Not played")}</th></tr></thead><tbody>${tr}</tbody></table>
      ${ins.length ? `<ul class="sfacts small">${ins.map((t) => `<li><span class="fe">💡</span><span>${t}</span></li>`).join("")}</ul>` : ""}`, "w6");
  }

  // ---------- shareable summary ----------
  function summaryText(D, A) {
    const lines = [`🎮 ${(S.account && S.account.gamertag) || L("Oyuncu", "Player")} · ${L("Xbox kütüphane özeti", "Xbox library summary")}`, `${A.main.e} ${L("Oyuncu tipim", "My player type")}: ${A.main.n()}`];
    if (A.traits.length) lines.push(`   + ${A.traits.map((t) => t.n()).join(", ")}`);
    lines.push(`📚 ${games(D.R.length)} · ✅ ${fmt(D.played.length)} ${L("oynandı", "played")} (${P(D.played.length, D.R.length)})`);
    if (D.totalH) lines.push(`⏰ ${L("Toplam", "Total")} ${fH(D.totalH)} (≈ ${fmt(D.totalH / 24)} ${L("gün", "days")})`);
    const top = D.withMin.slice().sort(by("hrs"))[0];
    if (top) lines.push(`👑 ${L("En çok", "Most played")}: ${top.name} — ${fH(top.hrs)}`);
    if (D.gsEarned) lines.push(`🏆 ${fmt(D.gsEarned)} Gamerscore`);
    else if (D.progs.length) lines.push(`🏆 ${L("Ort. başarım", "Avg. achievements")} ${pctS(fmt(mean(D.progs.map((r) => r.prog))))} · ${D.n100} × 100%`);
    const tot = sum(D.backlog.filter((r) => r.plus).map((r) => r.plus));
    if (D.backlog.length) lines.push(`⏳ Backlog: ${games(D.backlog.length)}, ≈ ${fH(tot)}`);
    return lines.join("\n");
  }

  // ---------- rendering ----------
  let lastD = null, lastA = null;
  function renderPage() {
    const root = $("statsView");
    if (!S.games.length) { root.innerHTML = `<p class="empty">${L("İstatistikler için önce oyun listenizi yükleyin.", "Load your game list first to see stats.")}</p>`; return; }
    const D = buildData(), A = archetypes(D);
    lastD = D; lastA = A;
    const missing = [];
    if (!D.totalH) missing.push(L("oynama süreleri (“Xbox'tan yenile”)", "playtime (“Refresh from Xbox”)"));
    if (D.scored.length < D.R.length * 0.5 && !S.running) missing.push(L("puanların bir kısmı", "some scores"));
    const parts = [
      `<div class="sx-top"><div class="seg" id="sxScope"><button data-scope="all" class="${ST.scope === "all" ? "active" : ""}">${L("Tüm kütüphane", "Whole library")}</button><button data-scope="owned" class="${ST.scope === "owned" ? "active" : ""}">${L("Sadece satın aldıklarım", "Purchased only")}</button></div>
        <span class="spacer"></span>${S.running ? `<span class="muted live">● ${L("veriler güncelleniyor", "updating data")}</span>` : ""}<button class="btn" id="sxCopy" title="${esc(L("Özeti panoya kopyalar", "Copies a summary to the clipboard"))}">📋 ${L("Özeti kopyala", "Copy summary")}</button></div>`,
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
      missing.length ? `<p class="note-s">${L("Bazı bölümler eksik veriyle hesaplandı:", "Some sections were calculated with missing data:")} ${missing.join(", ")}.</p>` : "",
    ];
    root.innerHTML = `<div class="sxg">${parts.join("")}</div>`;
    ST.lastAt = Date.now();
  }

  function renderThrottled() {
    clearTimeout(ST.timer);
    const wait = S.running ? 2500 - (Date.now() - ST.lastAt) : 0;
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

  function bind() {
    const root = $("statsView");
    root.addEventListener("click", (e) => {
      const sc = e.target.closest("[data-scope]");
      if (sc) { ST.scope = sc.dataset.scope; savePrefs(); renderPage(); return; }
      if (e.target.closest("#sxCopy")) {
        const b = e.target.closest("#sxCopy");
        const reset = () => { b.textContent = `📋 ${L("Özeti kopyala", "Copy summary")}`; };
        navigator.clipboard.writeText(summaryText(lastD, lastA)).then(() => { b.textContent = `✓ ${L("Kopyalandı", "Copied")}`; setTimeout(reset, 1800); }, () => { b.textContent = L("Kopyalanamadı", "Couldn't copy"); setTimeout(reset, 1800); });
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

  let bound = false;
  window.StatsPage = {
    async render() {
      if (!bound) { bound = true; bind(); }
      await loadPrefs();
      renderThrottled();
    },
    // short one-liners for the home screen's "Did you know?" card
    quickFacts() {
      if (!S.games.length) return [];
      const D = buildData("all"), A = archetypes(D);
      const F = factsList(D);
      if (A.main.score > 0.15) F.unshift([A.main.e, L(`Oyuncu tipin: <b>${A.main.n()}</b>. ${esc(A.main.d(A.f))}`, `Your player type: <b>${A.main.n()}</b>. ${esc(A.main.d(A.f))}`)]);
      const top = D.withMin.slice().sort(by("hrs"))[0];
      if (top) F.push(["👑", L(`En çok oynadığın oyun ${gl(top)}: tam <b>${fH(top.hrs)}</b>.`, `Your most played game is ${gl(top)}: <b>${fH(top.hrs)}</b>.`)]);
      const gem = D.backlog.filter((r) => r.user != null && r.votes >= 30).sort(by("user"))[0];
      if (gem) F.push(["💎", L(`Rafındaki en yüksek puanlı oynamadığın oyun ${gl(gem)} (${fU(gem.user)}).`, `The best-rated game you own but haven't played is ${gl(gem)} (${fU(gem.user)}).`)]);
      const bl = D.backlog.filter((r) => r.plus);
      if (bl.length >= 5) {
        const t = sum(bl.map((r) => r.plus));
        F.push(["⏳", L(`Günde 2 saat oynarsan backlog'un <b>${dateL(Date.now() + (t / 2) * DAY, { month: "long", year: "numeric" })}</b> tarihinde biter.`, `At 2 hours a day you'd clear your backlog by <b>${dateL(Date.now() + (t / 2) * DAY, { month: "long", year: "numeric" })}</b>.`)]);
      }
      if (D.n100) F.push(["🏅", L(`<b>${fmt(D.n100)}</b> oyunda başarımların hepsini açtın.`, `You've unlocked every achievement in <b>${games(D.n100)}</b>.`)]);
      return F;
    },
    _test: { spearman, buildData, archetypes, summary: () => summaryText(lastD, lastA) },
  };
})();
