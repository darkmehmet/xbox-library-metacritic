// Pure helpers: title cleaning, similarity, parsing API responses.
// Exposed as the global `XL` in the browser and as module.exports in Node (for tests).
(function (root) {
  "use strict";

  // Strips edition/platform suffixes from Xbox store titles.
  const EDITION_WORDS =
    "standard|deluxe|ultimate|gold|premium|digital deluxe|complete|game of the year|goty|enhanced|anniversary|launch|special|collector'?s|day one|cross-gen|bundle|super deluxe|digital";

  function cleanTitle(name) {
    if (!name) return "";
    let s = String(name)
      .replace(/[™®©]/g, "") // ™ ® ©
      .replace(/–|—/g, "-")
      .replace(/\s+/g, " ")
      .trim();

    // Platform/edition notes in parentheses or brackets
    s = s.replace(/\s*[\(\[][^\)\]]*(xbox|windows|pc|edition|series|game preview|beta|win10|win 10|console)[^\)\]]*[\)\]]/gi, "");

    // Platform suffixes
    s = s
      .replace(/\s*[-:–]?\s*(for\s+)?windows\s*(10|11)?(\s+edition)?$/i, "")
      .replace(/\s*[-:–]?\s*xbox\s*(one|series\s*x\s*\|?\s*s|series\s*x|series\s*s|series|360)?(\s+edition)?$/i, "")
      .replace(/\s*[-:–]?\s*(pc|console)(\s+edition)?$/i, "")
      .replace(/\s*[-:–]?\s*(game\s+preview|early\s+access|beta)$/i, "");

    // Edition suffixes (Definitive/Remastered are kept, they can be separate entries)
    const ed = new RegExp("\\s*[-:–]?\\s*(" + EDITION_WORDS + ")(\\s+edition)?$", "i");
    for (let i = 0; i < 3; i++) s = s.replace(ed, "").replace(/\s*[-:–]\s*$/, "").trim();
    // Dash-separated special editions like "Game - Ragnarök Edition" (Definitive/Remastered kept)
    const dashEd = s.match(/\s+[-–]\s+([^-–:]{1,30}?)\s+edition$/i);
    if (dashEd && !/definitive|remaster|director/i.test(dashEd[1])) s = s.slice(0, dashEd.index).trim();
    // Second pass for platform suffixes (e.g. "X Deluxe Edition - Xbox Series X|S")
    s = s.replace(/\s*[-:–]?\s*xbox\s*(one|series\s*x\s*\|?\s*s|series)?$/i, "").trim();
    return s.replace(/[\s\-:–|]+$/, "").trim() || String(name).trim();
  }

  const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10", xi: "11", xii: "12", xiii: "13", xiv: "14", xv: "15", xvi: "16" };

  function normalize(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/['\u2019`]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => (ROMAN[w] && w !== "x" ? ROMAN[w] : w)) // "x" is usually a letter (e.g. "X-COM"), don't convert
      .filter((w) => w !== "the")
      .join(" ");
  }

  function bigrams(s) {
    const t = s.replace(/ /g, "");
    const out = [];
    for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
    return out;
  }

  // Similarity from 0 to 1 (Dice coefficient + word overlap + number agreement)
  function similarity(a, b) {
    const na = normalize(a), nb = normalize(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    const ba = bigrams(na), bb = bigrams(nb);
    if (!ba.length || !bb.length) return 0;
    const counts = new Map();
    for (const g of ba) counts.set(g, (counts.get(g) || 0) + 1);
    let inter = 0;
    for (const g of bb) {
      const c = counts.get(g);
      if (c) { inter++; counts.set(g, c - 1); }
    }
    const dice = (2 * inter) / (ba.length + bb.length);
    const wa = new Set(na.split(" ")), wb = new Set(nb.split(" "));
    let common = 0;
    for (const w of wa) if (wb.has(w)) common++;
    const jacc = common / (wa.size + wb.size - common);
    let sim = 0.55 * dice + 0.45 * jacc;

    // Heavy penalty when sequel numbers differ (Forza Horizon 4 ≠ 5)
    const numsA = na.match(/\b\d+\b/g) || [], numsB = nb.match(/\b\d+\b/g) || [];
    const sa = numsA.join(","), sb = numsB.join(",");
    if (sa !== sb) sim *= 0.5;

    // Small bonus when one title fully contains the other
    if ((" " + nb + " ").includes(" " + na + " ") || (" " + na + " ").includes(" " + nb + " ")) sim = Math.min(1, sim + 0.1);
    return sim;
  }

  // 2020 / "2020-09-17" → 2020
  // Metacritic uses placeholder years such as 2097 or the next year for undated games; those are skipped
  function yearOf(...vals) {
    const max = new Date().getFullYear() + 1;
    for (const v of vals) {
      const m = String(v ?? "").match(/\b(19[7-9]\d|20\d\d)\b/);
      if (m && Number(m[1]) < max) return Number(m[1]);
    }
    return null;
  }

  function findComponent(resp, name) {
    const comps = resp && Array.isArray(resp.components) ? resp.components : [];
    return comps.find((c) => c && c.meta && c.meta.componentName === name) || null;
  }

  // Metacritic search response → [{title, slug, metascore, typeId}]
  function parseSearch(resp) {
    const comp = findComponent(resp, "search");
    const items = comp && comp.data && Array.isArray(comp.data.items) ? comp.data.items : [];
    return items.map((it) => ({
      title: it.title,
      slug: it.slug,
      typeId: it.typeId,
      metascore: it.criticScoreSummary ? it.criticScoreSummary.score ?? null : null,
      releaseDate: it.releaseDate || it.premiereYear || null,
      year: yearOf(it.premiereYear, it.releaseDate),
    }));
  }

  function pickBest(query, altQuery, results, minScore) {
    let best = null;
    for (const r of results) {
      if (r.typeId != null && r.typeId !== 13) continue; // 13 = game
      if (!r.slug) continue;
      const s = Math.max(similarity(query, r.title), altQuery ? similarity(altQuery, r.title) : 0);
      if (!best || s > best.score) best = { ...r, score: s };
    }
    if (!best || best.score < (minScore ?? 0.55)) return null;
    return best;
  }

  function scoreOf(item) {
    if (!item) return { score: null, count: 0 };
    let v = item.score;
    if (v === undefined || v === null || v === "" || v === "tbd") v = null;
    else {
      v = Number(v);
      if (!isFinite(v)) v = null;
    }
    const count = Number(item.reviewCount ?? 0) || 0;
    // Metacritic sends 0 until a game has enough ratings ("tbd"); a real average of 0 doesn't happen
    if (v === 0) v = null;
    return { score: v, max: item.max ?? null, count };
  }

  // Metacritic game page response → scores
  function parseDetail(resp) {
    const prod = findComponent(resp, "product");
    const crit = findComponent(resp, "critic-score-summary");
    const usr = findComponent(resp, "user-score-summary");
    const p = prod && prod.data ? prod.data.item : null;
    const c = scoreOf(crit && crit.data ? crit.data.item : null);
    const u = scoreOf(usr && usr.data ? usr.data.item : null);
    let user = u.score;
    if (user != null && (u.max === 100 || user > 10)) user = user / 10;
    const meta = c.score === 0 ? null : c.score; // a Metascore of 0 never happens; it means "no critic score"
    return {
      title: p ? p.title : null,
      slug: p ? p.slug : null,
      user: user,
      userCount: u.count,
      meta: meta,
      metaCount: c.count,
      releaseDate: p ? p.releaseDate || null : null,
      year: p ? yearOf(p.premiereYear, p.releaseDate) : null,
      genres: p && Array.isArray(p.genres) ? p.genres.map((g) => g.name || g).filter(Boolean) : [],
    };
  }

  // Extracts a slug from a Metacritic URL or plain text
  function slugFromInput(input) {
    const s = String(input || "").trim();
    const m = s.replace(/[?#].*$/, "").match(/metacritic\.com\/game\/([^ ]+)/i);
    if (m) {
      const parts = m[1].split("/").filter(Boolean).map((x) => x.toLowerCase());
      const PLATFORMS = /^(pc|xbox|xbox-one|xbox-360|xbox-series-x|playstation(-\d)?|switch|wii(-u)?|3ds|ds|psp|ps-vita|stadia|ios|android)$/;
      // old format: /game/xbox-one/slug — new format: /game/slug/...
      return parts.length > 1 && PLATFORMS.test(parts[0]) ? parts[1] : parts[0];
    }
    if (/^[a-z0-9-]+$/i.test(s)) return s.toLowerCase();
    return null;
  }

  // xuid + gamertag from an account response (legacy, optional)
  function parseAccount(resp) {
    if (!resp) return {};
    const pu = (resp.profileUsers && resp.profileUsers[0]) || (resp.content && resp.content.profileUsers && resp.content.profileUsers[0]);
    if (pu) {
      const get = (id) => ((pu.settings || []).find((x) => x.id === id) || {}).value;
      return { xuid: String(pu.id), gamertag: get("Gamertag") || get("ModernGamertag") || null };
    }
    if (resp.xuid) return { xuid: String(resp.xuid), gamertag: resp.gamertag || null };
    return {};
  }

  // Xbox title history (titlehub) response → game list
  function parseTitles(resp) {
    const titles =
      (resp && resp.titles) ||
      (resp && resp.content && resp.content.titles) ||
      (Array.isArray(resp) ? resp : []);
    return titles
      .filter((t) => t && t.name)
      .map((t) => ({
        id: String(t.titleId || t.modernTitleId || t.pfn || t.name),
        name: t.name,
        type: t.type || null,
        devices: Array.isArray(t.devices) ? t.devices : [],
        img: t.displayImage || null,
        lastPlayed: (t.titleHistory && t.titleHistory.lastTimePlayed) || null,
        gamePass: !!(t.gamePass && t.gamePass.isGamePass),
        progress: t.achievement ? t.achievement.progressPercentage ?? null : null,
        ach: t.achievement ? {
          cur: Number(t.achievement.currentAchievements) || 0,
          total: Number(t.achievement.totalAchievements) || 0,
          gs: Number(t.achievement.currentGamerscore) || 0,
          gsTotal: Number(t.achievement.totalGamerscore) || 0,
        } : null,
      }));
  }

  // ---- Owned games (Microsoft Store Collections + DisplayCatalog) ----
  const EXTRA_RE = /\b(add-?on|upgrade|soundtrack|artbook|season pass|expansion pass|friend'?s pass|dlc|demo|beta|test server|trial|playtest)\b/i;
  function isExtra(name) { return EXTRA_RE.test(String(name || "")); }

  // collections items → unique product IDs (active, full games only)
  function parseCollection(items) {
    const out = new Map();
    for (const i of items || []) {
      if (!i || i.productKind !== "Game" || i.status !== "Active") continue;
      if (i.isTrial === true || i.skuType === "Trial") continue;
      const pid = String(i.productId || "").toUpperCase();
      if (!pid || /^CFQ7TTC0/.test(pid)) continue;
      if (!out.has(pid)) out.set(pid, { productId: pid, acquired: i.acquiredDate || null, titleId: i.productTitleId ? String(i.productTitleId) : null });
    }
    return [...out.values()];
  }

  function pickImage(images) {
    const imgs = Array.isArray(images) ? images : [];
    // Prefer the large square cover (the UI shrinks it with ?w=&h=)
    const order = [["BoxArt", 0], ["Tile", 300], ["Tile", 0], ["Poster", 0], ["Logo", 0]];
    for (const [purpose, w] of order) {
      const m = imgs.find((i) => i.ImagePurpose === purpose && (!w || i.Width === w));
      if (m && m.Uri) return (m.Uri.startsWith("//") ? "https:" : "") + m.Uri;
    }
    return null;
  }

  // displaycatalog products → productId → {name, titleId, img}
  function parseCatalog(products) {
    const map = new Map();
    for (const p of products || []) {
      if (!p || !p.ProductId) continue;
      const lp = (p.LocalizedProperties && p.LocalizedProperties[0]) || {};
      const alt = (p.AlternateIds || []).find((a) => a.IdType === "XboxTitleId");
      map.set(String(p.ProductId).toUpperCase(), {
        name: lp.ProductTitle || null,
        titleId: alt ? String(alt.Value) : null,
        img: pickImage(lp.Images),
        kind: p.ProductKind || p.ProductType || null,
      });
    }
    return map;
  }

  // Owned + played → one list (merged by titleId and cleaned title)
  function mergeLibrary(owned, played) {
    const games = [];
    const byTitle = new Map(), byName = new Map();
    const key = (n) => normalize(cleanTitle(n));
    for (const o of owned || []) {
      if (!o.name || isExtra(o.name)) continue;
      const nk = key(o.name);
      const existing = (o.titleId && byTitle.get(o.titleId)) || byName.get(nk);
      if (existing) { if (!existing.img && o.img) existing.img = o.img; continue; }
      const g = {
        id: o.titleId ? "t:" + o.titleId : "p:" + o.productId,
        name: o.name, titleId: o.titleId || null, productId: o.productId,
        type: "Game", devices: [], img: o.img || null, lastPlayed: null,
        gamePass: false, progress: null, owned: true, acquired: o.acquired || null, source: "xbox",
      };
      games.push(g);
      if (g.titleId) byTitle.set(g.titleId, g);
      byName.set(nk, g);
    }
    for (const p of played || []) {
      if (p.type && p.type !== "Game") continue;
      const tid = p.id && /^\d+$/.test(p.id) ? p.id : null;
      const g = (tid && byTitle.get(tid)) || byName.get(key(p.name));
      if (g) {
        g.devices = p.devices || g.devices;
        g.lastPlayed = p.lastPlayed || g.lastPlayed;
        g.progress = p.progress ?? g.progress;
        if (p.ach) g.ach = p.ach;
        g.gamePass = g.gamePass || p.gamePass;
        g.img = g.img || p.img;
        g.played = true;
        if (!g.titleId && tid) g.titleId = tid;
        continue;
      }
      if (isExtra(p.name)) continue;
      const ng = {
        id: tid ? "t:" + tid : "n:" + key(p.name),
        name: p.name, titleId: tid, type: "Game", devices: p.devices || [], img: p.img || null,
        lastPlayed: p.lastPlayed || null, gamePass: !!p.gamePass, progress: p.progress ?? null, ach: p.ach || null,
        owned: false, played: true, source: "xbox",
      };
      games.push(ng);
      if (tid) byTitle.set(tid, ng);
      byName.set(key(p.name), ng);
    }
    return games;
  }

  // ---- HowLongToBeat ----
  function hltbBody(query) {
    return {
      searchType: "games",
      searchTerms: String(query || "").replace(/[™®©:|–—]/g, " ").replace(/\s-\s/g, " ").split(/\s+/).filter(Boolean),
      searchPage: 1,
      size: 20,
      searchOptions: {
        games: { userId: 0, platform: "", sortCategory: "popular", rangeCategory: "main", rangeTime: { min: null, max: null },
          gameplay: { perspective: "", flow: "", genre: "", difficulty: "" }, rangeYear: { min: "", max: "" }, modifier: "" },
        users: { sortCategory: "postcount" }, lists: { sortCategory: "follows" }, filter: "", sort: 0, randomizer: 0,
      },
      useCache: true,
    };
  }

  // seconds → hours (null when 0)
  const hours = (sec) => { const n = Number(sec); return n > 0 ? Math.round(n / 360) / 10 : null; };

  function parseHltb(resp) {
    const data = resp && Array.isArray(resp.data) ? resp.data : [];
    return data.filter((d) => d && d.game_id).map((d) => ({
      id: d.game_id,
      title: d.game_name,
      type: d.game_type || null,
      year: Number(d.release_world) || null,
      main: hours(d.comp_main),
      plus: hours(d.comp_plus),
      full: hours(d.comp_100),
      count: (Number(d.comp_main_count) || 0) + (Number(d.comp_plus_count) || 0) + (Number(d.comp_100_count) || 0),
    }));
  }

  // Best HLTB match: title similarity + year agreement; DLC and mods are skipped
  function pickHltb(query, altQuery, results, year, minScore) {
    let best = null;
    for (const r of results) {
      if (r.type && /^(dlc|mod|hack)$/i.test(r.type)) continue; // game, compil, endless… are kept
      let s = Math.max(similarity(query, r.title), altQuery ? similarity(altQuery, r.title) : 0);
      if (year && r.year) {
        const dy = Math.abs(year - r.year);
        if (dy === 0) s += 0.05; else if (dy > 2) s -= 0.15;
      }
      if (!r.main && !r.plus && !r.full) s -= 0.05;
      if (!best || s > best.score) best = { ...r, score: s };
    }
    if (!best || best.score < (minScore ?? 0.6)) return null;
    return best;
  }

  const api = { yearOf, hltbBody, parseHltb, pickHltb, isExtra, parseCollection, parseCatalog, mergeLibrary, cleanTitle, normalize, similarity, parseSearch, pickBest, parseDetail, slugFromInput, parseAccount, parseTitles };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.XL = api;
})(typeof self !== "undefined" ? self : this);
