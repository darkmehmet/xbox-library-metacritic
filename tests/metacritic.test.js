import { parseDetail, yearOf } from "../src/api/metacritic.js";

import test from "node:test";
import assert from "node:assert/strict";

test("yearOf skips placeholder future years", () => {
  assert.equal(yearOf(2097, "2019-02-19"), 2019);
  assert.equal(yearOf("2020-09-17"), 2020);
  assert.equal(yearOf(2097), null);
});

test("parseDetail treats a 0 score as no score (tbd)", () => {
  const comp = (name, item) => ({ meta: { componentName: name }, data: { item } });
  const few = parseDetail({ components: [comp("user-score-summary", { score: 0, reviewCount: 3 })] });
  assert.equal(few.user, null);
  assert.equal(few.userCount, 3);
});

test("parseDetail treats a 0 score without reviews as no score", () => {
  const comp = (name, item) => ({ meta: { componentName: name }, data: { item } });
  const d = parseDetail({ components: [
    comp("product", { title: "Clue", slug: "clue", premiereYear: 1998, genres: [{ name: "Board" }] }),
    comp("critic-score-summary", { score: 0, reviewCount: 0 }),
    comp("user-score-summary", { score: 0, reviewCount: 0 }),
  ] });
  assert.equal(d.user, null);
  assert.equal(d.meta, null);
  assert.deepEqual(d.genres, ["Board"]);
});
