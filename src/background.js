// Clicking the toolbar icon opens the app in its own window (no tabs or address bar).
// If it's already open (in a tab or a window) that one is brought to the front.
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL("app.html");
  // Find an open app page (getContexts needs no extra permission; tabs.query can't see URLs without one)
  const open = chrome.runtime.getContexts
    ? await chrome.runtime.getContexts({ contextTypes: ["TAB"], documentUrls: [url] })
    : [];
  if (open.length) {
    try {
      await chrome.tabs.update(open[0].tabId, { active: true });
      await chrome.windows.update(open[0].windowId, { focused: true });
      return;
    } catch (e) { /* it may have closed; open a new one */ }
  }
  const { winBounds: b } = await chrome.storage.local.get("winBounds");
  const opts = { url, type: "popup", focused: true, width: 1280, height: 860 };
  if (b && b.width >= 400 && b.height >= 300) Object.assign(opts, { left: b.left, top: b.top, width: b.width, height: b.height });
  try { await chrome.windows.create(opts); }
  catch (e) {
    // the saved position may be off-screen: open with the default size
    await chrome.windows.create({ url, type: "popup", focused: true, width: 1280, height: 860 });
  }
});
