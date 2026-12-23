const locales = { en: "en-US", tr: "tr-TR", "zh-CN": "zh-CN" };
export const I18N = { lang: "en", messages: {}, english: {} };
export const LOC = () => locales[I18N.lang];
export const pctS = (n) => I18N.lang === "tr" ? `%${n}` : `${n}%`;
export const HU = () => L("time.hourShort");
export const nGames = (n, shown = String(n)) => L(n === 1 ? "count.game" : "count.games", shown);

// Only bundled, static rich text uses data-i18n-html. API text stays out of the dictionary.
const dictionaries = new Map();
function dictionary(lang) {
  if (!dictionaries.has(lang)) {
    const url = `_locales/${lang.replace("-", "_")}/ui.json`;
    dictionaries.set(lang, fetch(url).then((response) => {
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      return response.json();
    }).catch((error) => {
      dictionaries.delete(lang);
      if (lang === "en") throw error;
      console.warn(error);
      return null;
    }));
  }
  return dictionaries.get(lang);
}

export function L(key, ...values) {
  const text = I18N.messages[key] ?? I18N.english[key] ?? key;
  return values.length ? text.replace(/\{(\d+)\}/g, (_, i) => values[i]) : text;
}

let languageRequest = 0;
export async function applyI18n(lang) {
  if (typeof lang !== "string" || !Object.hasOwn(locales, lang)) lang = "en";
  const request = ++languageRequest;
  const [english, messages] = await Promise.all([dictionary("en"), dictionary(lang)]);
  if (request !== languageRequest) return false;
  I18N.lang = messages ? lang : "en";
  I18N.english = english;
  I18N.messages = messages || english;
  document.documentElement.lang = I18N.lang;
  for (const [attr, prop] of [["data-i18n", "textContent"], ["data-i18n-html", "innerHTML"], ["data-i18n-title", "title"], ["data-i18n-placeholder", "placeholder"]]) {
    document.querySelectorAll(`[${attr}]`).forEach((el) => { el[prop] = L(el.getAttribute(attr)); });
  }
  document.querySelectorAll("[data-lang]").forEach((b) => b.classList.toggle("active", b.dataset.lang === I18N.lang));
  return true;
}

// Keep the original Metacritic genre as the filter and statistics key.
export function genreName(raw) {
  if (I18N.lang === "en") return raw;
  const key = raw.toLowerCase().replace(/[-/\s]+/g, " ").replace(/&/g, "and").replace(/’/g, "'").trim();
  const label = I18N.messages.genres?.[key];
  return typeof label === "string" ? label : raw;
}

export const nf = (n, d = 0) => (n == null || !isFinite(n) ? "–" : Number(n).toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d }));
export const dateS = (t, o = { day: "numeric", month: "short", year: "numeric" }) => new Date(t).toLocaleDateString(LOC(), o);

export const fmtH = (v) => (v == null ? "–" : v >= 10 ? String(Math.round(v)) : (Math.round(v * 2) / 2).toLocaleString(LOC()));
export function fmtMin(min) {
  if (!min) return "";
  if (min < 60) return `${min} ${L("time.minutes")}`;
  const h = min / 60;
  return (h < 10 ? (Math.round(h * 10) / 10).toLocaleString(LOC()) : Math.round(h).toLocaleString(LOC())) + " " + HU();
}
