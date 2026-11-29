// Unit tests for the pure helpers in lib.js. Run with: node --test tests/
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const XL = require("../lib.js");

test("cleanTitle strips editions and platforms", () => {
  assert.equal(XL.cleanTitle("Forza Horizon 5 Premium Edition"), "Forza Horizon 5");
  assert.equal(XL.cleanTitle("Halo Infinite (Campaign) - Xbox Series X|S"), "Halo Infinite (Campaign)");
  assert.equal(XL.cleanTitle("Cyberpunk 2077 for Windows 10"), "Cyberpunk 2077");
  assert.equal(XL.cleanTitle("DOOM Eternal Standard Edition"), "DOOM Eternal");
  assert.equal(XL.cleanTitle("Mafia: Definitive Edition"), "Mafia: Definitive Edition");
  assert.equal(XL.cleanTitle("God of War - Ragnarök Edition"), "God of War");
});

test("normalize lowercases, drops punctuation and converts roman numerals", () => {
  assert.equal(XL.normalize("The Witcher III: Wild Hunt"), "witcher 3 wild hunt");
  assert.equal(XL.normalize("Assassin’s Creed"), "assassins creed");
  assert.equal(XL.normalize("X-COM"), "x com");
});

test("similarity prefers same titles and punishes different sequel numbers", () => {
  assert.equal(XL.similarity("Hades", "Hades"), 1);
  assert.ok(XL.similarity("Forza Horizon 4", "Forza Horizon 5") < 0.6);
  assert.ok(XL.similarity("Ori and the Will of the Wisps", "Ori and the Will of the Wisps (Xbox)") > 0.8);
});

test("slugFromInput understands URLs and plain slugs", () => {
  assert.equal(XL.slugFromInput("https://www.metacritic.com/game/hades/user-reviews/"), "hades");
  assert.equal(XL.slugFromInput("https://www.metacritic.com/game/xbox-one/halo-5-guardians"), "halo-5-guardians");
  assert.equal(XL.slugFromInput("forza-horizon-5"), "forza-horizon-5");
  assert.equal(XL.slugFromInput("not a slug!"), null);
});

test("yearOf skips placeholder future years", () => {
  assert.equal(XL.yearOf(2097, "2019-02-19"), 2019);
  assert.equal(XL.yearOf("2020-09-17"), 2020);
  assert.equal(XL.yearOf(2097), null);
});

test("parseHltb converts seconds to hours and pickHltb skips DLC", () => {
  const res = XL.parseHltb({ data: [
    { game_id: 1, game_name: "Hades", game_type: "game", release_world: 2020, comp_main: 79200, comp_plus: 144000, comp_100: 345600 },
    { game_id: 2, game_name: "Hades DLC", game_type: "dlc", release_world: 2021, comp_main: 3600 },
  ] });
  assert.deepEqual([res[0].main, res[0].plus, res[0].full], [22, 40, 96]);
  assert.equal(XL.pickHltb("Hades", null, res, 2020).id, 1);
});

test("parseDetail treats a 0 score as no score (tbd)", () => {
  const comp = (name, item) => ({ meta: { componentName: name }, data: { item } });
  const few = XL.parseDetail({ components: [comp("user-score-summary", { score: 0, reviewCount: 3 })] });
  assert.equal(few.user, null);
  assert.equal(few.userCount, 3);
});

test("parseDetail treats a 0 score without reviews as no score", () => {
  const comp = (name, item) => ({ meta: { componentName: name }, data: { item } });
  const d = XL.parseDetail({ components: [
    comp("product", { title: "Clue", slug: "clue", premiereYear: 1998, genres: [{ name: "Board" }] }),
    comp("critic-score-summary", { score: 0, reviewCount: 0 }),
    comp("user-score-summary", { score: 0, reviewCount: 0 }),
  ] });
  assert.equal(d.user, null);
  assert.equal(d.meta, null);
  assert.deepEqual(d.genres, ["Board"]);
});

test("parseTitles keeps achievement counts and gamerscore", () => {
  const t = XL.parseTitles({ titles: [{ titleId: "123", name: "Hades", type: "Game", devices: ["PC"],
    achievement: { currentAchievements: 10, totalAchievements: 49, currentGamerscore: 300, totalGamerscore: 1000, progressPercentage: 30 } }] });
  assert.equal(t[0].progress, 30);
  assert.deepEqual(t[0].ach, { cur: 10, total: 49, gs: 300, gsTotal: 1000 });
});

test("mergeLibrary joins owned and played games and drops add-ons", () => {
  const owned = [
    { productId: "9P1", name: "Hades", titleId: "123", acquired: "2021-01-02T00:00:00Z" },
    { productId: "9P2", name: "Hades Soundtrack", titleId: "999" },
  ];
  const played = [
    { id: "123", name: "Hades", type: "Game", devices: ["PC"], progress: 30, ach: { cur: 1, total: 2, gs: 5, gsTotal: 10 } },
    { id: "456", name: "Halo Infinite", type: "Game", devices: ["XboxSeries"], gamePass: true },
  ];
  const lib = XL.mergeLibrary(owned, played);
  assert.equal(lib.length, 2);
  const h = lib.find((g) => g.name === "Hades");
  assert.equal(h.owned, true);
  assert.equal(h.played, true);
  assert.equal(h.progress, 30);
  assert.equal(h.ach.gs, 5);
  assert.equal(lib.find((g) => g.name === "Halo Infinite").owned, false);
});
