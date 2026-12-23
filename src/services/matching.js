import { hltbSearch } from "../api/hltb.js";
import { mcDetail, mcSearch } from "../api/metacritic.js";
import { S } from "../core/state.js";

// Strips edition/platform suffixes from Xbox store titles.
const EDITION_WORDS =
  "standard|deluxe|ultimate|gold|premium|digital deluxe|complete|game of the year|goty|enhanced|anniversary|launch|special|collector'?s|day one|cross-gen|bundle|super deluxe|digital";

export function cleanTitle(name) {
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

export function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['\u2019`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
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
export function similarity(a, b) {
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

export function pickBest(query, altQuery, results, minScore) {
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

// Extracts a slug from a Metacritic URL or plain text
export function slugFromInput(input) {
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

// Best HLTB match: title similarity + year agreement; DLC and mods are skipped
export function pickHltb(query, altQuery, results, year, minScore) {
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

export async function lookup(game) {
  const ov = S.overrides[game.id];
  let best = null, slug = ov;
  if (!slug) {
    const q = cleanTitle(game.name);
    let results = await mcSearch(q);
    best = pickBest(q, game.name, results);
    if (!best && q !== game.name) {
      results = await mcSearch(game.name);
      best = pickBest(q, game.name, results);
    }
    if (!best) return { status: "notfound", ts: Date.now() };
    slug = best.slug;
  }
  const d = await mcDetail(slug);
  if (!d) return { status: "notfound", ts: Date.now(), manual: !!ov, slug };
  return {
    status: "ok",
    slug: d.slug || slug,
    title: d.title || (best && best.title) || slug,
    user: d.user,
    userCount: d.userCount,
    meta: d.meta ?? (best ? best.metascore : null),
    metaCount: d.metaCount || 0,
    year: d.year ?? (best ? best.year : null) ?? null,
    releaseDate: d.releaseDate || null,
    genres: d.genres || [],
    matchScore: best ? best.score : 1,
    manual: !!ov,
    ts: Date.now(),
  };
}

export async function hltbLookup(game) {
  const m = S.mc[game.id];
  const mcTitle = m && m.status === "ok" && m.title ? m.title : null;
  const year = (m && m.year) || null;
  const clean = cleanTitle(game.name);
  const q = mcTitle || clean;
  let best = pickHltb(q, clean, await hltbSearch(q), year);
  if (!best && clean !== q) best = pickHltb(clean, q, await hltbSearch(clean), year);
  if (!best) return { status: "notfound", ts: Date.now() };
  return {
    status: "ok", id: best.id, title: best.title, year: best.year,
    main: best.main, plus: best.plus, full: best.full, count: best.count,
    matchScore: best.score, ts: Date.now(),
  };
}
