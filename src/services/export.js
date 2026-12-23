import { I18N, L, LOC, genreName } from "../core/i18n.js";
import { S } from "../core/state.js";
import { deviceName, gameName, isPlayed, mark, yearFor } from "./library.js";

// ---- CSV export (Turkish: ";" and decimal comma for Excel; English: "," and decimal point) ----
export function buildCsv(rows) {
  const tr = I18N.lang === "tr";
  const sep = tr ? ";" : ",";
  const num = (v, d = 1) => (v == null ? "" : tr ? Number(v).toFixed(d).replace(".", ",") : Number(v).toFixed(d));
  const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const yes = L("common.yes"), no = L("common.no");
  const head = L("export.columns");
  const lines = [head.map(q).join(sep)];
  const d = (t) => (t ? new Date(t).toLocaleDateString(LOC()) : "");
  for (const g of rows) {
    const m = S.mc[g.id] || {};
    const ok = m.status === "ok";
    const h = S.hltb[g.id] || {}, hok = h.status === "ok";
    const mk = mark(g);
    lines.push([
      gameName(g), ok ? m.title : "", ok ? num(m.user) : "", ok ? m.userCount || "" : "", ok && m.meta != null ? m.meta : "",
      yearFor(g) || "", ok && m.genres ? m.genres.map(genreName).join(", ") : "", hok ? num(h.main) : "", hok ? num(h.plus) : "", hok ? num(h.full) : "", g.minutes ? num(g.minutes / 60) : "",
      mk.rating || "", mk.note || "",
      [...new Set((g.devices || []).map(deviceName).filter(Boolean))].join(", "), g.gamePass ? yes : "", g.owned === false ? no : yes,
      d(g.acquired), d(g.lastPlayed), isPlayed(g) ? yes : "", mk.later ? yes : "", g.progress ?? "",
      ok && m.slug ? `https://www.metacritic.com/game/${m.slug}/` : "",
    ].map(q).join(sep));
  }
  return "\uFEFF" + lines.join("\r\n");
}
