import { getJson } from "../core/http.js";
import { L } from "../core/i18n.js";
import { hasChrome, store } from "../core/storage.js";

// ---------- Xbox (via the xbox.com session) ----------
const MARKET = (() => {
  const m = (globalThis.navigator?.language || "").match(/-([A-Za-z]{2})$/);
  return m ? m[1].toUpperCase() : "US";
})();

export function tokensValid(t) {
  return t && t.xbl && t.xbl.token && Date.parse(t.expiration) > Date.now() + 60 * 1000;
}
const authHeader = (tk) => `XBL3.0 x=${tk.userHash};${tk.token}`;

// Opens play.xbox.com and waits until the content script has stored the session token
export async function obtainTokens(report, timeoutMs = 4 * 60 * 1000) {
  const cur = (await store.get(["xbl"])).xbl;
  if (tokensValid(cur)) return cur;
  if (!hasChrome || !chrome.tabs) throw new Error(L("account.extensionOnly"));
  const me = await chrome.tabs.getCurrent();
  // The app may be open in its own window; xbox.com opens in a normal Chrome window
  const xurl = "https://play.xbox.com/library";
  const normals = await chrome.windows.getAll({ windowTypes: ["normal"] });
  let tab;
  if (normals.length) {
    tab = await chrome.tabs.create({ windowId: normals[0].id, url: xurl, active: true });
    try { await chrome.windows.update(normals[0].id, { focused: true }); } catch (e) { /* ignore */ }
  } else {
    tab = (await chrome.windows.create({ url: xurl, type: "normal", focused: true })).tabs[0];
  }
  report(L("account.waiting"));
  const tok = await new Promise((resolve, reject) => {
    const done = (fn, v) => { clearTimeout(timer); chrome.storage.onChanged.removeListener(on); chrome.tabs.onRemoved.removeListener(closed); fn(v); };
    const timer = setTimeout(() => done(reject, new Error(L("account.noSession"))), timeoutMs);
    function on(changes, area) {
      if (area !== "local" || !changes.xbl) return;
      if (tokensValid(changes.xbl.newValue)) done(resolve, changes.xbl.newValue);
    }
    // the user closed the Xbox tab: stop waiting right away
    function closed(id) {
      if (id === tab.id) done(reject, new Error(L("account.closed")));
    }
    chrome.storage.onChanged.addListener(on);
    chrome.tabs.onRemoved.addListener(closed);
  });
  try { await chrome.tabs.remove(tab.id); } catch (e) { /* the user may have closed it */ }
  if (me) {
    try { await chrome.tabs.update(me.id, { active: true }); await chrome.windows.update(me.windowId, { focused: true }); } catch (e) { /* ignore */ }
  }
  return tok;
}

export async function fetchPlayed(t, locale = "en-US") {
  const url = `https://titlehub.xboxlive.com/users/xuid(${t.xuid})/titles/titleHistory/decoration/achievement,image,gamepass?maxItems=10000`;
  const data = await getJson(url, {
    headers: { Authorization: authHeader(t.xbl), "x-xbl-contract-version": "2", "Accept-Language": locale, Accept: "application/json" },
  });
  return parseTitles(data || {});
}

// Minutes played per title (userstats MinutesPlayed), in batches of 100
export async function fetchPlaytime(t, titleIds, report) {
  const out = new Map();
  const ids = [...new Set(titleIds.filter((x) => /^\d+$/.test(String(x))).map(String))];
  for (let i = 0; i < ids.length; i += 100) {
    const j = await getJson("https://userstats.xboxlive.com/batch", {
      method: "POST",
      headers: { Authorization: authHeader(t.xbl), "x-xbl-contract-version": "2", "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ arrangebyfield: "xuid", xuids: [String(t.xuid)], stats: ids.slice(i, i + 100).map((id) => ({ name: "MinutesPlayed", titleid: id })) }),
    });
    for (const col of (j && j.statlistscollection) || []) {
      for (const st of col.stats || []) {
        const v = Number(st.value);
        if (st.titleid && isFinite(v) && v > 0) out.set(String(st.titleid), v);
      }
    }
    report(L("sync.playtime", Math.min(i + 100, ids.length), ids.length));
  }
  return out;
}

export async function catalogBatch(ids, locale = "en-US") {
  const languages = locale === "en-US" ? "en-us,neutral" : locale.toLowerCase() + ",en-us,neutral";
  const url = `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${ids.map(encodeURIComponent).join(",")}&market=${MARKET}&languages=${languages}`;
  const data = await getJson(url, { headers: { Accept: "application/json" } });
  return parseCatalog(data?.Products || [], locale);
}

export async function fetchOwned(t, report) {
  if (!t.mp) return null;
  const body = {
    maxPageSize: 1000, excludeDuplicates: true, market: MARKET, validityType: "All",
    beneficiaries: [{ identityType: "xuid", identityValue: String(t.xuid), localTicketReference: "xbox-metacritic" }],
  };
  const items = [];
  for (let page = 0; page < 30; page++) {
    const j = await getJson("https://collections.mp.microsoft.com/v7.0/collections/query", {
      method: "POST",
      headers: { Authorization: authHeader(t.mp), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    const got = (j && j.items) || [];
    items.push(...got);
    report(L("sync.owned", items.length));
    if (!j || !j.continuationToken || !got.length) break;
    body.continuationToken = j.continuationToken;
  }
  const owned = parseCollection(items);
  const ids = owned.map((o) => o.productId);
  const cat = new Map();
  for (let i = 0; i < ids.length; i += 20) {
    for (const [k, v] of await catalogBatch(ids.slice(i, i + 20))) cat.set(k, v);
    report(L("sync.titles", Math.min(i + 20, ids.length), ids.length));
  }
  return owned.map((o) => {
    const c = cat.get(o.productId) || {};
    return { ...o, name: c.name, titleId: c.titleId || o.titleId, img: c.img };
  }).filter((o) => o.name);
}

// xuid + gamertag from an account response (legacy, optional)
export function parseAccount(resp) {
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
export function parseTitles(resp) {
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

// collections items → unique product IDs (active, full games only)
export function parseCollection(items) {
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

function titleScript(script) {
  // Latin letters can't distinguish a local title from the store's English fallback.
  if (!script || script === "Latn") return null;
  if (script === "Hans" || script === "Hant") return /\p{Script=Han}/u;
  if (script === "Jpan") return /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
  if (script === "Kore") return /\p{Script=Hangul}/u;
  try { return new RegExp(`\\p{Script=${script}}`, "u"); }
  catch { return null; } // Not every locale script is a Unicode regex property.
}

// DisplayCatalog can return zh-Hans for zh-CN and tr for tr-TR.
function matchesLocale(value, target) {
  if (!value || value === "neutral") return false;
  try {
    const candidate = new Intl.Locale(value).maximize();
    return candidate.language === target.language && candidate.script === target.script;
  } catch { return false; } // Ignore malformed catalog language tags.
}

// displaycatalog products → productId → {name, titleId, img}
export function parseCatalog(products, locale = "en-US") {
  const tag = locale.toLowerCase();
  const target = new Intl.Locale(locale).maximize();
  const script = titleScript(target.script);
  const map = new Map();
  for (const p of products || []) {
    if (!p || !p.ProductId) continue;
    const props = p.LocalizedProperties || [];
    const localized = props.find((x) => x.Language?.toLowerCase() === tag)
      || props.find((x) => matchesLocale(x.Language, target));
    const lp = localized || props.find((x) => !x.Language || x.Language === "neutral") || {};
    const alt = (p.AlternateIds || []).find((a) => a.IdType === "XboxTitleId");
    let name = lp.ProductTitle || null;
    if (localized && script && !script.test(name) && script.test(lp.ShortTitle)) name = lp.ShortTitle.trim();
    map.set(String(p.ProductId).toUpperCase(), {
      name,
      titleId: alt ? String(alt.Value) : null,
      img: pickImage(lp.Images),
      kind: p.ProductKind || p.ProductType || null,
    });
  }
  return map;
}
