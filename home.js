/* global S, $, esc, mark, isPlayed, hltbVal, yearFor, imgUrl, initials, hueOf, userClass, nf, fmtH, HU, L, LOC, store, openDrawer, toggleMark, toast, confetti, I18N */
// The home strip above the game list: greeting, game of the day, monthly goal,
// "Did you know?" and "On this day". Reads S from app.js; stores only its own small state.
(function () {
  "use strict";

  const H = { collapsed: false, factIdx: null, dayOffset: 0, challenge: null, loaded: false, facts: [], factsAt: 0 };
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
      return L(`Kütüphanendeki her şeyi oynamışsın, o zaman eski bir sevgiliye dönelim${mo ? `: en son ${mo} ay önce açtın` : ""}${r ? `, sen ${r}/10 vermişsin` : ""}. 🔁`,
        `You've played everything, so here's an old favourite${mo ? `: last played ${mo} months ago` : ""}${r ? `, and you rated it ${r}/10` : ""}. 🔁`);
    }
    const acq = g.acquired ? Date.parse(g.acquired) : null;
    const years = acq ? (Date.now() - acq) / DAY / 365 : 0;
    if (mark(g).later) return L("Zaten “sonra oyna” listende. Belki “sonra” bugündür?", "It's already on your play-later list. Maybe “later” is today?");
    if (years >= 2) return L(`${nf(years, 0)} yıldır kütüphanende bekliyor. Artık sırası geldi.`, `It's been waiting in your library for ${nf(years, 0)} years. Its time has come.`);
    if (len != null && len <= 8) return L(`Puanı ${nf(m.user, 1)} ve ${fmtH(len)} ${HU()} sürüyor. Bir hafta sonu için biçilmiş kaftan.`, `Rated ${nf(m.user, 1)} and only ${fmtH(len)} ${HU()} long. Perfect for a weekend.`);
    if (len != null && len >= 40) return L(`${fmtH(len)} saatlik büyük bir macera; puanı ${nf(m.user, 1)}. Uzun kış geceleri için.`, `A big ${fmtH(len)}-hour adventure rated ${nf(m.user, 1)}. Made for long winter nights.`);
    if (m.userCount < 300) return L(`Az bilinen bir cevher: yalnızca ${nf(m.userCount)} oy ama puanı ${nf(m.user, 1)}.`, `A lesser-known gem: only ${nf(m.userCount)} ratings, but a ${nf(m.user, 1)} score.`);
    if (y && y <= 2012) return L(`${y} yılından bir klasik. Puanı hâlâ ${nf(m.user, 1)}.`, `A classic from ${y}, still rated ${nf(m.user, 1)}.`);
    return L(`Oyuncuların ${nf(m.user, 1)} verdiği, henüz oynamadığın bir oyun.`, `Players rate it ${nf(m.user, 1)}, and you haven't played it yet.`);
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
    const name = S.account && S.account.gamertag ? `, ${esc(S.account.gamertag)}` : "";
    const hi = h >= 5 && h < 12 ? L("Günaydın", "Good morning") : h < 17 ? L("İyi günler", "Good afternoon") : h < 22 ? L("İyi akşamlar", "Good evening") : L("Selam gece kuşu", "Hey night owl");
    const emoji = h >= 5 && h < 12 ? "☀️" : h < 17 ? "👋" : h < 22 ? "🌆" : "🦉";
    const games = S.games.filter(isGame);
    const backlog = games.filter((g) => g.owned !== false && !isPlayed(g)).length;
    const last = Math.max(0, ...games.map((g) => (g.lastPlayed ? Date.parse(g.lastPlayed) : 0)).filter(isFinite));
    const days = last ? Math.floor((Date.now() - last) / DAY) : null;
    const lines = [];
    if (days != null && days >= 7) lines.push(L(`Kumanda seni özledi: son oyun oturumun ${days} gün önceydi. 🎮`, `Your controller misses you: your last session was ${days} days ago. 🎮`));
    if (days != null && days <= 1) lines.push(L("Dün de oynamışsın. Seriyi bozma! 🔥", "You played just yesterday. Keep the streak going! 🔥"));
    if (backlog) lines.push(L(`Rafında ${backlog} oyun seni bekliyor. Bugün hangisi?`, `${nGames(backlog)} on your shelf ${backlog === 1 ? "is" : "are"} waiting for you. Which one today?`));
    if (h >= 22 || h < 5) lines.push(L("“Bir bölüm daha” deyip sabahı etme. 😴", "Don't let “just one more level” turn into sunrise. 😴"));
    const line = lines.length ? lines[todayKey() % lines.length] : "";
    return `<div class="hm-greet"><h2>${hi}${name} ${emoji}</h2>${line ? `<p>${line}</p>` : ""}</div>`;
  }

  // ---------- cards ----------
  function pickCard() {
    const P = dailyPick();
    if (!P) {
      const loading = S.running || !Object.keys(S.mc).length;
      return `<div class="hm-card hm-pick empty"><div class="hm-k">${L("🎯 Günün oyunu", "🎯 Game of the day")}</div><p class="hm-why">${loading
        ? L("Puanlar yüklenince burada her gün yeni bir öneri olacak.", "Once scores load, you'll get a new pick here every day.")
        : L("Önerecek oyun kalmadı: puanı yüksek oynamadığın oyun yok. Kütüphanende yer açıldı, alışveriş zamanı! 🛍️", "Nothing left to suggest: you've played every well-rated game you have. Time to go shopping! 🛍️")}</p></div>`;
    }
    const g = P.g, m = S.mc[g.id] || {}, len = hltbVal(g);
    const src = imgUrl(g.img, 220);
    const cover = src ? `<img src="${esc(src)}" alt="">` : `<span class="ph phc" style="--h:${hueOf(g.name)}">${esc(initials(g.name))}</span>`;
    const genre = Array.isArray(m.genres) && m.genres.length ? m.genres[0] : null;
    return `<div class="hm-card hm-pick" data-id="${esc(g.id)}">
      <div class="hm-cv" data-open="${esc(g.id)}">${cover}</div>
      <div class="hm-body">
        <div class="hm-k">${P.replay ? L("🔁 Yeniden oynamaya değer", "🔁 Worth a replay") : L("🎯 Günün oyunu", "🎯 Game of the day")}</div>
        <h3 data-open="${esc(g.id)}">${esc(g.name)}</h3>
        <div class="hm-chips">${m.user != null ? `<span class="pill ${userClass(m.user)}">${nf(m.user, 1)}</span>` : ""}${len != null ? `<span>⏱ ${fmtH(len)} ${HU()}</span>` : ""}${yearFor(g) ? `<span>${yearFor(g)}</span>` : ""}${genre ? `<span>${esc(genre)}</span>` : ""}</div>
        <p class="hm-why">${whyText(g, P.replay)}</p>
        <div class="hm-acts">
          <button class="btn sm" data-open="${esc(g.id)}">${L("Ayrıntılar", "Details")}</button>
          <button class="btn sm heartb${mark(g).later ? " on" : ""}" data-act="later"><svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-7.5-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.9c0 6-7.5 10.6-7.5 10.6z"/></svg>${mark(g).later ? L("Listede", "In list") : L("Sonra oyna", "Play later")}</button>
          <button class="btn sm ghost" data-hm="next" title="${esc(L("Bugün için başka bir öneri", "Another pick for today"))}">🎲 ${L("Başka", "Another")}</button>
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
    const quip = n >= goal ? L("Hedef tamam! 🎉 Çıtayı yükseltmeye ne dersin?", "Goal reached! 🎉 How about raising the bar?")
      : n === 0 ? L(`Bu ay henüz yeni bir oyuna başlamadın. ${left} gün var, haydi! 💪`, `No new game played this month yet. ${left} days left, let's go! 💪`)
        : L(`${goal - n} oyun kaldı, ayın bitmesine ${left} gün var.`, `${goal - n} to go, ${left} days left this month.`);
    if (n >= goal && !c.celebrated) {
      H.challenge.celebrated = true; save();
      setTimeout(() => { confetti(); toast(L(`${month} hedefini tamamladın! 🎉`, `You hit your ${month} goal! 🎉`), { kind: "ok" }); }, 300);
    }
    return `<div class="hm-card hm-goal">
      <div class="hm-k">📅 ${L(`${month} hedefi`, `${month} goal`)}</div>
      <div class="hm-goal-row">
        <svg viewBox="0 0 84 84" class="ring${n >= goal ? " done" : ""}"><circle cx="42" cy="42" r="${R}" class="rt"/><circle cx="42" cy="42" r="${R}" class="rv" style="stroke-dasharray:${CIRC};stroke-dashoffset:${CIRC * (1 - pct)}"/>
          <text x="42" y="40" text-anchor="middle" class="rn">${n}/${goal}</text><text x="42" y="56" text-anchor="middle" class="rl">${L("oyun", "games")}</text></svg>
        <div>
          <div class="hm-goal-t">${L("Bu ay oynadım listene giren yeni oyunlar", "New games that made it onto your played list this month")}</div>
          <div class="hm-step"><button class="ib sm" data-hm="goal-" title="${esc(L("Hedefi azalt", "Lower the goal"))}">−</button><b>${L(`Hedef: ${goal}`, `Goal: ${goal}`)}</b><button class="ib sm" data-hm="goal+" title="${esc(L("Hedefi artır", "Raise the goal"))}">+</button></div>
        </div>
      </div>
      ${c.done.length ? `<div class="hm-done">${c.done.slice(0, 4).map((g) => `<span data-open="${esc(g.id)}">✓ ${esc(g.name)}</span>`).join("")}${c.done.length > 4 ? `<span class="muted">+${c.done.length - 4}</span>` : ""}</div>` : ""}
      <p class="hm-why">${quip}</p>
    </div>`;
  }

  function factsCard() {
    // facts are rebuilt at most every 30 seconds (they're computed from the whole library)
    if (!H.facts.length || Date.now() - H.factsAt > 30000) {
      H.facts = window.StatsPage && window.StatsPage.quickFacts ? window.StatsPage.quickFacts() : [];
      H.factsAt = Date.now();
    }
    const F = H.facts;
    if (H.factIdx == null) H.factIdx = F.length ? Math.floor(Math.random() * F.length) : 0;
    const f = F.length ? F[H.factIdx % F.length] : null;
    const otd = onThisDay();
    return `<div class="hm-card hm-facts">
      <div class="hm-k">💡 ${L("Biliyor muydun?", "Did you know?")}${F.length > 1 ? `<button class="ib sm hm-next" data-hm="fact" title="${esc(L("Başka bir bilgi", "Another fact"))}">↻</button>` : ""}</div>
      ${f ? `<p class="hm-fact"><span class="fe">${f[0]}</span><span>${f[1]}</span></p>` : `<p class="muted">${L("Veriler yüklenince burada kütüphanenle ilgili ilginç bilgiler çıkacak.", "Fun facts about your library will show up here once data loads.")}</p>`}
      ${otd.length ? `<div class="hm-otd"><div class="hm-k">📜 ${L("Bugün geçmişte", "On this day")}</div>${otd.map((x) => `<p>${L(`${x.y} yıl önce bugün satın aldın:`, `${x.y} year${x.y > 1 ? "s" : ""} ago today you bought`)} <a class="gl" data-open="${esc(x.g.id)}">${esc(x.g.name)}</a>${isPlayed(x.g) ? "" : L(" (hâlâ oynanmadı 👀)", " (still unplayed 👀)")}</p>`).join("")}</div>` : ""}
      <div class="hm-keys">${L("Kısayollar:", "Shortcuts:")} <kbd>/</kbd> ${L("ara", "search")} · <kbd>R</kbd> ${L("ne oynasam?", "what to play")} · <kbd>S</kbd> ${L("istatistikler", "stats")}</div>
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
    const toggle = `<button class="ib sm hm-toggle" data-hm="toggle" title="${esc(H.collapsed ? L("Göster", "Show") : L("Gizle", "Collapse"))}">${H.collapsed ? "▾" : "▴"}</button>`;
    root.innerHTML = `<div class="hm-top">${greeting()}${toggle}</div>` + (H.collapsed ? "" : `<div class="hm-grid">${pickCard()}${goalCard()}${factsCard()}</div>`);
    last = Date.now();
  }
  // re-rendering is throttled while data is being fetched
  function render(now) {
    clearTimeout(timer);
    const wait = S.running && !now ? 2000 - (Date.now() - last) : 0;
    if (wait > 0) timer = setTimeout(draw, wait); else draw();
  }

  function bind() {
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

  let bound = false;
  window.Home = {
    // now = true skips throttling (after a user action)
    async render(now) {
      if (!bound) { bound = true; bind(); }
      await load();
      render(now);
    },
  };
})();
