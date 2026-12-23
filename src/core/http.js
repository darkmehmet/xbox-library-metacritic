import { L } from "./i18n.js";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function getJson(url, opts = {}, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...opts, credentials: "omit", cache: "no-store" });
      if (res.status === 404) return null;
      if (res.status === 401 || res.status === 403) {
        const e = new Error("HTTP " + res.status); e.status = res.status; throw e;
      }
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error("HTTP " + res.status);
        await sleep(2000 * (i + 1) + Math.random() * 500);
        continue;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } catch (e) {
      if (e.status === 401 || e.status === 403) throw e;
      lastErr = e;
      await sleep(800 * (i + 1));
    }
  }
  throw lastErr || new Error(L("error.unknown"));
}
