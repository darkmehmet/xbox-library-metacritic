import { S } from "../src/core/state.js";
import { pendingScores } from "../src/services/sync.js";

import test from "node:test";
import assert from "node:assert/strict";

test("only a missing genre list refreshes Metacritic without discarding a fresh length", () => {
  const fresh = { status: "ok", ts: Date.now() };
  S.games = [{ id: "game", type: "Game" }, { id: "app", type: "App" }];
  S.mc = { game: fresh };
  S.hltb = { game: { ...fresh, main: 14 } };
  assert.deepEqual(pendingScores(false, true), [{ g: S.games[0], n: { mc: true, hl: false } }]);
  S.mc.game.genres = [];
  assert.deepEqual(pendingScores(false, true), []);
  assert.deepEqual(pendingScores(true, true), [{ g: S.games[0], n: { mc: true, hl: true } }]);
});
