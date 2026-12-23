import { mergeLibrary } from "../src/services/library.js";
import { normalize } from "../src/services/matching.js";

import test from "node:test";
import assert from "node:assert/strict";

test("Chinese titles stay searchable and distinct when merging games", () => {
  assert.equal(normalize("极限竞速：地平线 ５"), "极限竞速 地平线 5");
  const games = mergeLibrary([{ name: "光环", productId: "P1" }, { name: "极限竞速", productId: "P2" }], []);
  assert.deepEqual(games.map((g) => g.name), ["光环", "极限竞速"]);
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
  const lib = mergeLibrary(owned, played);
  assert.equal(lib.length, 2);
  const h = lib.find((g) => g.name === "Hades");
  assert.equal(h.owned, true);
  assert.equal(h.played, true);
  assert.equal(h.progress, 30);
  assert.equal(h.ach.gs, 5);
  assert.equal(lib.find((g) => g.name === "Halo Infinite").owned, false);
});

test("purchases without a title ID merge with history by cleaned English title, not by translated names", () => {
  const [game] = mergeLibrary([{ productId: "9P1", name: "Forza Horizon 5 Premium Edition" }], [
    { id: "42", name: "Forza Horizon 5", devices: ["PC"] },
  ]);
  assert.equal(game.id, "p:9P1");
  assert.equal(game.titleId, "42");
  assert.equal(game.played, true);
  assert.equal(game.name, "Forza Horizon 5 Premium Edition");
});
