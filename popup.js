// SnapCards - popup

const $ = (s) => document.querySelector(s);

async function refreshStats() {
  const { collections, cards } = await window.SNAPCARDS_STORE.getStats();
  $("#stat-collections").textContent = collections;
  $("#stat-cards").textContent = cards;
}

async function refreshCollections() {
  const collections = await window.SNAPCARDS_STORE.listCollections();
  const list = $("#collections-list");
  const empty = $("#empty-state");
  list.innerHTML = "";
  if (collections.length === 0) {
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";
  collections.slice(0, 12).forEach((c) => {
    const el = document.createElement("div");
    el.className = "collection-item";
    el.setAttribute("data-testid", `popup-collection-${c.id}`);
    el.innerHTML = `
      <div class="ci-title"></div>
      <div class="ci-count">${c.cards.length} ${c.cards.length === 1 ? "card" : "cards"}</div>
    `;
    el.querySelector(".ci-title").textContent = c.title;
    el.addEventListener("click", () => openReview(c.id));
    list.appendChild(el);
  });
}

function openReview(collectionId) {
  const url = chrome.runtime.getURL("review.html") + (collectionId ? `?c=${encodeURIComponent(collectionId)}` : "");
  chrome.tabs.create({ url });
  window.close();
}

$("#btn-capture").addEventListener("click", async () => {
  const btn = $("#btn-capture");
  const hint = $("#capture-hint");
  btn.disabled = true;
  hint.textContent = "Opening region selector on this tab…";
  chrome.runtime.sendMessage({ type: "SNAPCARDS_START_CAPTURE" }, (resp) => {
    if (chrome.runtime.lastError || !resp || !resp.ok) {
      const err = (resp && resp.error) || (chrome.runtime.lastError && chrome.runtime.lastError.message) || "Failed to start capture";
      hint.textContent = err;
      hint.style.color = "#f87171";
      btn.disabled = false;
      return;
    }
    // Selection UI is now up in the tab; close popup
    window.close();
  });
});

$("#btn-open-review").addEventListener("click", () => openReview(null));

(async function init() {
  await refreshStats();
  await refreshCollections();
})();
