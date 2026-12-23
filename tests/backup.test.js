import { parseBackup } from "../src/services/backup.js";

import test from "node:test";
import assert from "node:assert/strict";

test("restoring a backup never imports an Xbox session or unrelated local keys", () => {
  const games = [{ id: "p:1", name: "Forza", localized: { "zh-CN": { name: "极限竞速" } } }];
  const data = { games, lang: "zh-CN", xbl: { xuid: "42" }, winBounds: { left: 5 } };
  const backup = parseBackup(JSON.stringify({ app: "xbox-metacritic", data }));
  assert.deepEqual(backup.data, { games, lang: "zh-CN" });
  assert.equal(parseBackup('{"app":"xbox-metacritic","data":{"games":{}}}'), null);
});
