// Reads the Xbox Live token of your signed-in xbox.com session and saves it only to
// this extension's local storage. It is never sent anywhere else.
(function () {
  "use strict";

  const fresh = (td) => td && td.token && Date.parse(td.expiration) > Date.now() + 2 * 60 * 1000;

  function readToken() {
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith("Auth.User.")) continue;
        const data = JSON.parse(localStorage.getItem(key));
        const tokens = (data && data.tokens) || [];
        const pick = (rp) => { const t = tokens.find((x) => x && x.relyingParty === rp); return t ? t.tokenData : null; };
        const live = pick("http://xboxlive.com");   // game history (titlehub)
        const mp = pick("http://mp.microsoft.com/"); // purchases (collections)
        if (!fresh(live)) continue;
        return {
          xbl: { token: live.token, userHash: live.userHash },
          mp: fresh(mp) ? { token: mp.token, userHash: mp.userHash } : null,
          xuid: live.userXuid,
          gamertag: live.userModernGamertag || live.userGamertag || null,
          expiration: live.expiration,
          savedAt: Date.now(),
        };
      }
    } catch (e) { /* page not ready yet */ }
    return null;
  }

  let tries = 0;
  const timer = setInterval(async () => {
    tries++;
    const tok = readToken();
    if (tok) {
      clearInterval(timer);
      try {
        const { xbl } = await chrome.storage.local.get(["xbl"]);
        if (!xbl || !xbl.xbl || xbl.xbl.token !== tok.xbl.token || (!xbl.mp && tok.mp)) await chrome.storage.local.set({ xbl: tok });
      } catch (e) { /* extension was reloaded: ignore */ }
    } else if (tries > 90) {
      clearInterval(timer);
    }
  }, 1500);
})();
