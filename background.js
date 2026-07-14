// SnapCards - service worker (MV3 background)
// Responsibilities:
//  1. Inject region selector into active tab when popup triggers "start-capture"
//  2. On region selected, captureVisibleTab -> stash {dataUrl, region, dpr, sourceUrl} into
//     chrome.storage.session and open editor.html in a new tab.

const SESSION_KEY = "snapcards_pending_capture";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "SNAPCARDS_REGION_SELECTED") {
    handleRegionSelected(message.payload, sender)
      .then(() => sendResponse({ ok: true }))
      .catch(err => {
        console.error("[SnapCards] capture error", err);
        sendResponse({ ok: false, error: String(err?.message || err) });
      });
    return true; // async response
  }
  if (message?.type === "SNAPCARDS_START_CAPTURE") {
    startCaptureFlow()
      .then(() => sendResponse({ ok: true }))
      .catch(err => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }
});

async function startCaptureFlow() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) throw new Error("No active tab");
  // Guard: cannot inject into chrome:// or chrome web store pages
  const url = tab.url || "";
  if (url.startsWith("chrome://") || url.startsWith("chrome-extension://") ||
      url.startsWith("edge://") || url.startsWith("about:") ||
      url.startsWith("https://chrome.google.com/webstore") ||
      url.startsWith("https://chromewebstore.google.com")) {
    throw new Error("SnapCards can't capture this page. Try it on a regular website.");
  }
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content.js"]
  });
  await chrome.tabs.sendMessage(tab.id, { type: "SNAPCARDS_BEGIN_SELECTION" });
}

async function handleRegionSelected(payload, sender) {
  // payload: { x, y, width, height, dpr, sourceUrl }
  const tab = sender.tab;
  if (!tab) throw new Error("Missing sender tab");

  // captureVisibleTab returns full visible tab as data URL (PNG)
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
    format: "png"
  });

  // Save to session storage so editor page can pick it up
  const pending = {
    id: crypto.randomUUID(),
    fullImage: dataUrl,
    region: payload,
    createdAt: new Date().toISOString(),
    sourceUrl: payload.sourceUrl || tab.url || ""
  };
  await chrome.storage.session.set({ [SESSION_KEY]: pending });

  // Open editor page
  const editorUrl = chrome.runtime.getURL("editor.html");
  await chrome.tabs.create({ url: editorUrl });
}
