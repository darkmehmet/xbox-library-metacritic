import { cleanTitle, normalize, pickBest, similarity, slugFromInput } from "../src/services/matching.js";

import test from "node:test";
import assert from "node:assert/strict";

test("cleanTitle strips editions and platforms", () => {
  assert.equal(cleanTitle("Forza Horizon 5 Premium Edition"), "Forza Horizon 5");
  assert.equal(cleanTitle("Halo Infinite (Campaign) - Xbox Series X|S"), "Halo Infinite (Campaign)");
  assert.equal(cleanTitle("Cyberpunk 2077 for Windows 10"), "Cyberpunk 2077");
  assert.equal(cleanTitle("DOOM Eternal Standard Edition"), "DOOM Eternal");
  assert.equal(cleanTitle("Mafia: Definitive Edition"), "Mafia: Definitive Edition");
  assert.equal(cleanTitle("God of War - Ragnarök Edition"), "God of War");
});

test("normalize lowercases, drops punctuation and converts roman numerals", () => {
  assert.equal(normalize("The Witcher III: Wild Hunt"), "witcher 3 wild hunt");
  assert.equal(normalize("Assassin’s Creed"), "assassins creed");
  assert.equal(normalize("X-COM"), "x com");
});

test("similarity prefers same titles and punishes different sequel numbers", () => {
  assert.equal(similarity("Hades", "Hades"), 1);
  assert.ok(similarity("Forza Horizon 4", "Forza Horizon 5") < 0.6);
  assert.ok(similarity("Ori and the Will of the Wisps", "Ori and the Will of the Wisps (Xbox)") > 0.8);
});

test("slugFromInput understands URLs and plain slugs", () => {
  assert.equal(slugFromInput("https://www.metacritic.com/game/hades/user-reviews/"), "hades");
  assert.equal(slugFromInput("https://www.metacritic.com/game/xbox-one/halo-5-guardians"), "halo-5-guardians");
  assert.equal(slugFromInput("forza-horizon-5"), "forza-horizon-5");
  assert.equal(slugFromInput("not a slug!"), null);
});

test("an exact title from another media type cannot displace a game", () => {
  const best = pickBest("Control", null, [
    { title: "Control", slug: "control-movie", typeId: 2 },
    { title: "Control", slug: "control", typeId: 13 },
  ]);
  assert.equal(best.slug, "control");
});
