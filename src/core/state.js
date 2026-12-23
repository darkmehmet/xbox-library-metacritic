// ---------- State ----------
export const S = {
  account: null,     // {xuid, gamertag}
  games: [],         // [{id,name,type,devices,img,lastPlayed,gamePass,progress,ach,minutes,owned,acquired,source}]
  mc: {},            // id → {status, slug, title, user, userCount, meta, metaCount, year, releaseDate, genres, ts, manual, matchScore, error}
  hltb: {},          // id → {status, id, title, year, main, plus, full, count, ts}
  overrides: {},     // id → Metacritic slug
  marks: {},         // id → {played, unplayed, later, rating (1–10), note}
  hidden: {},        // id → {name, ts}  (games the user removed; kept out of Xbox refreshes)
  view: "all",       // all | played | unplayed | later | stats
  layout: "list",    // list | grid
  settings: { rule: true, minHours: 2, minPct: 1 },
  sort: { key: "user", dir: "desc" },
  pickMood: "any",
  pickScope: "all",
  drawerId: null,
  running: false,
  pending: false,
  loading: new Set(),
  sync: {},
  stop: false,
};
