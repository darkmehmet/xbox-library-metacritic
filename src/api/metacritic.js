import { getJson } from "../core/http.js";

const MC = "https://backend.metacritic.com/composer/metacritic/pages/";

export async function mcSearch(q) {
  const url = MC + "search/" + encodeURIComponent(q) + "/web?mcoTypeId=13&offset=0&limit=20";
  return parseSearch(await getJson(url, { headers: { Accept: "application/json" } }));
}
export async function mcDetail(slug) {
  const data = await getJson(MC + "games/" + encodeURIComponent(slug) + "/web", { headers: { Accept: "application/json" } });
  return data ? parseDetail(data) : null;
}

// 2020 / "2020-09-17" → 2020
// Metacritic uses placeholder years such as 2097 or the next year for undated games; those are skipped
export function yearOf(...vals) {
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
export function parseDetail(resp) {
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
