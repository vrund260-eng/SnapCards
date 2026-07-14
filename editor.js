// SnapCards - editor page
// Loads pending capture from chrome.storage.session, crops to region,
// lets user pick collection + optional answer, calls AI if empty.

const SESSION_KEY = "snapcards_pending_capture";
const $ = (s) => document.querySelector(s);

const state = {
  croppedDataUrl: null,
  sourceUrl: "",
};

async function loadPending() {
  return new Promise((resolve) => {
    chrome.storage.session.get([SESSION_KEY], (r) => resolve(r[SESSION_KEY] || null));
  });
}

async function clearPending() {
  return new Promise((resolve) => chrome.storage.session.remove([SESSION_KEY], resolve));
}

function cropRegionToDataUrl(fullImageDataUrl, region) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const dpr = region.dpr || 1;
        // captureVisibleTab returns the tab at its native device pixel ratio, so
        // client-space coords must be multiplied by dpr to get bitmap coords.
        const sx = Math.max(0, Math.round(region.x * dpr));
        const sy = Math.max(0, Math.round(region.y * dpr));
        const sw = Math.max(1, Math.round(region.width * dpr));
        const sh = Math.max(1, Math.round(region.height * dpr));

        const canvas = document.createElement("canvas");
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        // JPEG at high quality for smaller payload to backend
        const out = canvas.toDataURL("image/jpeg", 0.92);
        resolve(out);
      } catch (e) { reject(e); }
    };
    img.onerror = () => reject(new Error("Failed to load capture image"));
    img.src = fullImageDataUrl;
  });
}

async function refreshCollectionsDropdown(selectedId) {
  const sel = $("#collection-select");
  const cols = await window.SNAPCARDS_STORE.listCollections();
  // Rebuild
  sel.innerHTML = "";
  const optNew = document.createElement("option");
  optNew.value = "__new__";
  optNew.textContent = "+ Create new collection…";
  sel.appendChild(optNew);
  cols.forEach(c => {
    const o = document.createElement("option");
    o.value = c.id;
    o.textContent = `${c.title}  (${c.cards.length})`;
    sel.appendChild(o);
  });
  if (selectedId && cols.some(c => c.id === selectedId)) {
    sel.value = selectedId;
  } else if (cols.length > 0) {
    sel.value = cols[0].id;
  } else {
    sel.value = "__new__";
  }
  syncCollectionInputVisibility();
}

function syncCollectionInputVisibility() {
  const sel = $("#collection-select");
  const inp = $("#new-collection-input");
  if (sel.value === "__new__") {
    inp.style.display = "block";
    inp.focus();
  } else {
    inp.style.display = "none";
  }
}

function setStatus(msg, kind = "info") {
  const el = $("#status-msg");
  if (!msg) { el.style.display = "none"; el.textContent = ""; return; }
  el.style.display = "block";
  el.textContent = msg;
  el.className = "status status-" + kind;
}

async function generateAiAnswer(imageDataUrl, questionNote, collectionTitle) {
  const backend = (window.SNAPCARDS_CONFIG && window.SNAPCARDS_CONFIG.BACKEND_URL) || "";
  if (!backend) throw new Error("Backend URL not configured");
  const endpoint = backend.replace(/\/+$/, "") + "/api/ai/answer";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      image_base64: imageDataUrl,
      question_text: questionNote || null,
      collection_title: collectionTitle || null
    })
  });
  if (!res.ok) {
    let msg = `AI request failed (${res.status})`;
    try { const j = await res.json(); if (j?.detail) msg += `: ${j.detail}`; } catch {}
    throw new Error(msg);
  }
  const data = await res.json();
  return {
    answer: data.answer || "",
    question: data.question || null,
    choices: data.choices || null
  };
}

async function onSave() {
  const btn = $("#btn-save");
  const btnLabel = $("#btn-save-label");
  const sel = $("#collection-select");
  const newInp = $("#new-collection-input");
  const userAnswer = $("#user-answer").value.trim();
  const questionNote = $("#question-note").value.trim();
  const cardName = $("#card-name").value.trim();

  if (!state.croppedDataUrl) { setStatus("No screenshot captured.", "error"); return; }

  // Resolve collection
  let collectionId = sel.value;
  let collectionTitle = "";
  if (collectionId === "__new__") {
    const title = newInp.value.trim();
    if (!title) { setStatus("Give your new collection a title.", "error"); newInp.focus(); return; }
    const c = await window.SNAPCARDS_STORE.createCollection(title);
    collectionId = c.id;
    collectionTitle = c.title;
  } else {
    const c = await window.SNAPCARDS_STORE.getCollection(collectionId);
    collectionTitle = c ? c.title : "";
  }

  btn.disabled = true;

  let aiAnswer = null;
  let aiQuestion = null;
  let aiChoices = null;
  let isAiAnswer = false;
  try {
    if (!userAnswer) {
      // Ask AI
      btnLabel.textContent = "Asking GPT-5.2…";
      setStatus("Generating AI answer from screenshot…", "info");
      const result = await generateAiAnswer(state.croppedDataUrl, questionNote, collectionTitle);
      aiAnswer = result.answer;
      aiQuestion = result.question;
      aiChoices = result.choices;
      isAiAnswer = true;
    }
  } catch (e) {
    setStatus("Couldn't generate AI answer: " + e.message, "error");
    btn.disabled = false;
    btnLabel.textContent = "Save flashcard";
    return;
  }

  try {
    await window.SNAPCARDS_STORE.addCardToCollection(collectionId, {
      image: state.croppedDataUrl,
      name: cardName || null,
      userAnswer: userAnswer || null,
      aiAnswer: aiAnswer,
      isAiAnswer,
      questionText: aiQuestion,
      choices: aiChoices,
      questionNote: questionNote || null
    });
    await clearPending();
    setStatus("Saved! Opening your collection…", "success");
    setTimeout(() => {
      const url = chrome.runtime.getURL("review.html") + `?c=${encodeURIComponent(collectionId)}`;
      location.replace(url);
    }, 650);
  } catch (e) {
    setStatus("Save failed: " + e.message, "error");
    btn.disabled = false;
    btnLabel.textContent = "Save flashcard";
  }
}

async function init() {
  // Wire review link
  $("#link-review").href = chrome.runtime.getURL("review.html");

  $("#collection-select").addEventListener("change", syncCollectionInputVisibility);
  $("#btn-save").addEventListener("click", onSave);
  $("#btn-cancel").addEventListener("click", async () => {
    await clearPending();
    window.close();
  });

  const pending = await loadPending();
  if (!pending) {
    setStatus("No pending capture found. Take a screenshot from the extension popup.", "error");
    $("#preview-empty").querySelector(".preview-empty-label").textContent = "No capture found";
    return;
  }

  state.sourceUrl = pending.sourceUrl || "";
  $("#src-url").textContent = state.sourceUrl;

  try {
    const cropped = await cropRegionToDataUrl(pending.fullImage, pending.region);
    state.croppedDataUrl = cropped;
    const img = $("#preview-img");
    img.src = cropped;
    img.style.display = "block";
    $("#preview-empty").style.display = "none";
  } catch (e) {
    setStatus("Failed to crop screenshot: " + e.message, "error");
  }

  await refreshCollectionsDropdown();
}

init();
