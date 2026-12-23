import { parseAccount, parseCatalog, parseCollection, parseTitles } from "../src/api/xbox.js";

import test from "node:test";
import assert from "node:assert/strict";

test("catalog titles and covers use the requested language, never another locale's first entry", () => {
  const products = [{ ProductId: "p1", LocalizedProperties: [
    { Language: "zh-Hant", ProductTitle: "極限競速" },
    { Language: "tr", ProductTitle: "Yarış" },
    { Language: "en-US", ProductTitle: "Forza Motorsport" },
    { Language: "zh-hans", ProductTitle: "极限竞速", Images: [{ ImagePurpose: "BoxArt", Uri: "//example.org/zh.png" }] },
  ] }];
  const entry = (locale) => parseCatalog(products, locale).get("P1");
  assert.equal(entry("zh-CN").name, "极限竞速");
  assert.equal(entry("zh-CN").img, "https://example.org/zh.png");
  assert.equal(entry("tr-TR").name, "Yarış");
  assert.equal(entry().name, "Forza Motorsport");
  products[0].LocalizedProperties.pop();
  assert.equal(entry("zh-CN").name, null);
  assert.equal(entry("zh-CN").img, null);
});

test("catalog uses a short title only when it supplies the requested script missing from the product title", () => {
  const products = [{ ProductId: "P1", LocalizedProperties: [
    { Language: "zh-hans", ProductTitle: "Age of Mythology: Retold", ShortTitle: "《神话时代：重述版》 " },
    { Language: "en-US", ProductTitle: "Age of Mythology: Retold", ShortTitle: "神话时代" },
    { Language: "tr", ProductTitle: "Age of Mythology", ShortTitle: "AoM" },
    { Language: "ru", ProductTitle: "Age of Mythology", ShortTitle: "Эпоха мифов" },
  ] }];
  const name = (locale) => parseCatalog(products, locale).get("P1").name;
  assert.equal(name("zh-CN"), "《神话时代：重述版》");
  assert.equal(name(), "Age of Mythology: Retold");
  assert.equal(name("tr-TR"), "Age of Mythology");
  assert.equal(name("ru-RU"), "Эпоха мифов");
  assert.equal(name("zh-TW"), null);

  const zh = products[0].LocalizedProperties[0];
  zh.ProductTitle = "神话时代：重述版 标准版";
  assert.equal(name("zh-CN"), "神话时代：重述版 标准版");
  zh.ProductTitle = null;
  assert.equal(name("zh-CN"), "《神话时代：重述版》");
  zh.ProductTitle = "Age of Mythology: Retold";
  zh.ShortTitle = "AoM";
  zh.SortTitle = "神话时代, Age of Mythology";
  assert.equal(name("zh-CN"), "Age of Mythology: Retold");
});

test("parseTitles keeps achievement counts and gamerscore", () => {
  const t = parseTitles({ titles: [{ titleId: "123", name: "Hades", type: "Game", devices: ["PC"],
    achievement: { currentAchievements: 10, totalAchievements: 49, currentGamerscore: 300, totalGamerscore: 1000, progressPercentage: 30 } }] });
  assert.equal(t[0].progress, 30);
  assert.deepEqual(t[0].ach, { cur: 10, total: 49, gs: 300, gsTotal: 1000 });
});

test("collection deduplicates case variants and skips trials and inactive purchases", () => {
  const item = { productId: "9game", productKind: "Game", status: "Active", productTitleId: 42 };
  const products = parseCollection([item, { ...item, productId: "9GAME" },
    { ...item, productId: "9TRIAL", isTrial: true }, { ...item, productId: "9OLD", status: "Expired" }]);
  assert.deepEqual(products, [{ productId: "9GAME", acquired: null, titleId: "42" }]);
});

test("account response preserves the string Xbox ID and falls back to the modern gamertag", () => {
  const profile = { id: "12345678901234567", settings: [{ id: "ModernGamertag", value: "Player" }] };
  assert.deepEqual(parseAccount({ content: { profileUsers: [profile] } }), { xuid: profile.id, gamertag: "Player" });
});
