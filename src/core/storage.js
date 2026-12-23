// ---------- Storage (chrome.storage in the extension, localStorage on a plain page) ----------
export const hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
export const store = {
  async get(keys) {
    if (hasChrome) return chrome.storage.local.get(keys);
    const out = {};
    for (const k of keys) { const v = localStorage.getItem("xm_" + k); if (v != null) out[k] = JSON.parse(v); }
    return out;
  },
  async set(obj) {
    if (hasChrome) return chrome.storage.local.set(obj);
    for (const [k, v] of Object.entries(obj)) localStorage.setItem("xm_" + k, JSON.stringify(v));
  },
  async clear(keys) {
    if (hasChrome) return chrome.storage.local.remove(keys);
    for (const k of keys) localStorage.removeItem("xm_" + k);
  },
  async clearAll() {
    if (hasChrome) return chrome.storage.local.clear();
    for (const key of Object.keys(localStorage)) if (key.startsWith("xm_")) localStorage.removeItem(key);
  },
};
