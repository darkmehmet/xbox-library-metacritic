import { parseHltb } from "../src/api/hltb.js";
import { pickHltb } from "../src/services/matching.js";

import test from "node:test";
import assert from "node:assert/strict";

test("parseHltb converts seconds to hours and pickHltb skips DLC", () => {
  const res = parseHltb({ data: [
    { game_id: 1, game_name: "Hades", game_type: "game", release_world: 2020, comp_main: 79200, comp_plus: 144000, comp_100: 345600 },
    { game_id: 2, game_name: "Hades DLC", game_type: "dlc", release_world: 2021, comp_main: 3600 },
  ] });
  assert.deepEqual([res[0].main, res[0].plus, res[0].full], [22, 40, 96]);
  assert.equal(pickHltb("Hades", null, res, 2020).id, 1);
});
