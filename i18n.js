/* Two-language support (English / Turkish).
   Static text lives in app.html in English; the Turkish version sits next to it in data-tr,
   data-tr-title and data-tr-ph attributes. Dynamic text uses L("türkçe", "english"). */
"use strict";

const I18N = { lang: "en" };
const L = (tr, en) => (I18N.lang === "tr" ? tr : en);
const LOC = () => (I18N.lang === "tr" ? "tr-TR" : "en-US");
// "%42" in Turkish, "42%" in English
const pctS = (n) => (I18N.lang === "tr" ? `%${n}` : `${n}%`);
// English count with the right plural: nGames(1) → "1 game", nGames(5, "5") → "5 games"
const nGames = (n, shown = String(n)) => `${shown} ${n === 1 ? "game" : "games"}`;
// short hour unit
const HU = () => L("sa", "h");

function applyI18n(root = document) {
  const tr = I18N.lang === "tr";
  root.querySelectorAll("[data-tr]").forEach((el) => {
    if (el.dataset.en == null) el.dataset.en = el.innerHTML;
    el.innerHTML = tr ? el.dataset.tr : el.dataset.en;
  });
  for (const [attr, key] of [["title", "trTitle"], ["placeholder", "trPh"]]) {
    const enKey = key.replace("tr", "en");
    root.querySelectorAll(`[data-${key === "trTitle" ? "tr-title" : "tr-ph"}]`).forEach((el) => {
      if (el.dataset[enKey] == null) el.dataset[enKey] = el.getAttribute(attr) || "";
      el.setAttribute(attr, tr ? el.dataset[key] : el.dataset[enKey]);
    });
  }
  document.documentElement.lang = I18N.lang;
  document.title = L("Xbox Kütüphanem", "Xbox Library");
  document.querySelectorAll("[data-lang]").forEach((b) => b.classList.toggle("active", b.dataset.lang === I18N.lang));
}
