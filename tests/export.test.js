import { I18N } from "../src/core/i18n.js";
import { S } from "../src/core/state.js";
import { buildCsv } from "../src/services/export.js";

import test from "node:test";
import assert from "node:assert/strict";

test("CSV preserves localized titles, quoted notes and locale-specific separators", () => {
  const game = { id: "g", name: "Game", localized: { "zh-CN": { name: "游戏" } } };
  S.marks.g = { note: 'He said "yes", twice' };
  S.mc.g = { status: "ok", title: "Game", user: 8.5, genres: ["Action"] };
  I18N.messages = { "export.columns": ["Game", "Match"], genres: { action: "动作" } };
  I18N.lang = "zh-CN";
  const zh = buildCsv([game]);
  assert.ok(zh.includes('"游戏","Game","8.5"'));
  assert.ok(zh.includes('"动作"'));
  assert.ok(zh.includes('"He said ""yes"", twice"'));
  I18N.lang = "tr";
  assert.ok(buildCsv([game]).includes('"Game";"Game";"8,5"'));
});
