// SnapCards - review page
const $ = (s) => document.querySelector(s);

const state = {
  currentCollectionId: null,
  mode: "grid",
  studyIndex: 0,
  revealedAiFor: {}
};

function qs(name) {
  const p = new URLSearchParams(location.search);
  return p.get(name);
}

async function refreshTotals() {
  const { collections, cards } = await window.SNAPCARDS_STORE.getStats();
  $("#totals").textContent = `${collections} collection${collections === 1 ? "" : "s"} · ${cards} card${cards === 1 ? "" : "s"}`;
}

async function refreshSideList() {
  const cols = await window.SNAPCARDS_STORE.listCollections();
  const list = $("#collections-side");
  const empty = $("#side-empty");
  list.innerHTML = "";
  if (cols.length === 0) { empty.style.display = "block"; return; }
  empty.style.display = "none";
  cols.forEach(c => {
    const el = document.createElement("button");
    el.className = "side-item" + (c.id === state.currentCollectionId ? " active" : "");
    el.setAttribute("data-testid", `review-side-collection-${c.id}`);
    el.innerHTML = `<span class="si-title"></span><span class="si-count">${c.cards.length}</span>`;
    el.querySelector(".si-title").textContent = c.title;
    el.addEventListener("click", () => selectCollection(c.id));
    list.appendChild(el);
  });
}

async function selectCollection(id) {
  state.currentCollectionId = id;
  state.studyIndex = 0;
  state.revealedAiFor = {};
  const params = new URLSearchParams(location.search);
  params.set("c", id);
  history.replaceState(null, "", "?" + params.toString());
  await renderStage();
  await refreshSideList();
}

async function renderStage() {
  const empty = $("#stage-empty");
  const content = $("#stage-content");
  if (!state.currentCollectionId) {
    empty.style.display = "flex"; content.style.display = "none"; return;
  }
  const c = await window.SNAPCARDS_STORE.getCollection(state.currentCollectionId);
  if (!c) {
    empty.style.display = "flex"; content.style.display = "none";
    state.currentCollectionId = null; return;
  }
  empty.style.display = "none"; content.style.display = "block";
  $("#col-title-input").value = c.title;
  $("#col-card-count").textContent = `${c.cards.length} card${c.cards.length === 1 ? "" : "s"}`;

  if (state.mode === "grid") {
    $("#grid-view").style.display = "grid";
    $("#study-view").style.display = "none";
    $("#mode-grid").classList.add("active");
    $("#mode-study").classList.remove("active");
    renderGrid(c);
  } else {
    $("#grid-view").style.display = "none";
    $("#study-view").style.display = "block";
    $("#mode-grid").classList.remove("active");
    $("#mode-study").classList.add("active");
    renderStudy(c);
  }
}

function renderGrid(collection) {
  const grid = $("#grid-view");
  grid.innerHTML = "";
  if (collection.cards.length === 0) {
    const holder = document.createElement("div");
    holder.className = "grid-empty";
    holder.textContent = "No flashcards in this collection yet. Snap one!";
    grid.appendChild(holder);
    return;
  }
  collection.cards.forEach((card, i) => {
    const el = document.createElement("article");
    el.className = "card";
    el.setAttribute("data-testid", `review-card-${card.id}`);
    const answerText = card.userAnswer ? card.userAnswer : (card.aiAnswer || "");
    const badge = card.isAiAnswer
      ? `<span class="badge ai" data-testid="review-card-badge-ai-${card.id}">AI answer</span>`
      : (card.userAnswer ? `<span class="badge you" data-testid="review-card-badge-you-${card.id}">Your answer</span>` : `<span class="badge muted-badge">No answer</span>`);
    el.innerHTML = `
      <div class="card-img-wrap"><img class="card-img" alt="flashcard ${i + 1}" /></div>
      <div class="card-body">
        <input class="card-name-input" placeholder="+ name this flashcard" data-testid="card-name-input-${card.id}" />
        <div class="card-badges">${badge}</div>
        <div class="card-answer"></div>
        <div class="card-footer"><button class="tiny-btn" data-act="delete">Delete</button></div>
      </div>
    `;
    el.querySelector(".card-img").src = card.image;
    el.querySelector(".card-answer").textContent = answerText || "—";
    const nameInput = el.querySelector(".card-name-input");
    nameInput.value = card.name || "";
    let nameDebounce = null;
    nameInput.addEventListener("input", (e) => {
      clearTimeout(nameDebounce);
      const val = e.target.value;
      nameDebounce = setTimeout(async () => {
        await window.SNAPCARDS_STORE.updateCard(collection.id, card.id, { name: val.trim() || null });
      }, 400);
    });
    el.querySelector('[data-act="delete"]').addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm("Delete this flashcard?")) return;
      await window.SNAPCARDS_STORE.deleteCard(collection.id, card.id);
      await refreshTotals();
      await renderStage();
    });
    grid.appendChild(el);
  });
}

function currentStudyCard(collection) {
  if (collection.cards.length === 0) return null;
  const idx = Math.max(0, Math.min(state.studyIndex, collection.cards.length - 1));
  state.studyIndex = idx;
  return collection.cards[idx];
}

function renderStudy(collection) {
  const total = collection.cards.length;
  $("#study-total").textContent = total;
  $("#study-index").textContent = total ? (state.studyIndex + 1) : 0;
  const answerEl = $("#study-answer");
  const revealBtn = $("#study-reveal");
  const revealAiBtn = $("#study-reveal-ai");
  answerEl.style.display = "none";
  answerEl.innerHTML = "";
  revealBtn.style.display = "inline-flex";
  revealAiBtn.style.display = "none";

  const card = currentStudyCard(collection);
  if (!card) { $("#study-img").removeAttribute("src"); revealBtn.disabled = true; return; }
  revealBtn.disabled = false;
  $("#study-img").src = card.image;

  // Show card name if present
  let nameEl = document.getElementById("study-card-name");
  if (!nameEl) {
    nameEl = document.createElement("div");
    nameEl.id = "study-card-name";
    nameEl.className = "study-card-name";
    $("#study-img").parentNode.insertBefore(nameEl, $("#study-img"));
  }
  nameEl.textContent = card.name || "";
  nameEl.style.display = card.name ? "block" : "none";
}

async function onStudyReveal() {
  const col = await window.SNAPCARDS_STORE.getCollection(state.currentCollectionId);
  if (!col) return;
  const card = currentStudyCard(col);
  if (!card) return;

  const answerEl = $("#study-answer");
  const revealBtn = $("#study-reveal");
  const revealAiBtn = $("#study-reveal-ai");

  let isAi = card.isAiAnswer;
  const sessionAi = state.revealedAiFor[card.id];

  answerEl.innerHTML = "";
  const label = document.createElement("div");
  label.className = "answer-label " + (isAi || (!card.userAnswer && sessionAi) ? "ai" : "you");
  label.textContent = (isAi ? "AI Answer" : (card.userAnswer ? "Your Answer" : (sessionAi ? "AI Answer" : "No Answer")));
  const body = document.createElement("div");
  body.className = "answer-body";
  body.textContent = card.userAnswer ? card.userAnswer : (sessionAi || card.aiAnswer || "No answer saved. Click 'Ask AI now'.");
  answerEl.appendChild(label);
  answerEl.appendChild(body);
  answerEl.style.display = "block";
  revealBtn.style.display = "none";

  if (card.userAnswer && !sessionAi) {
    revealAiBtn.textContent = "Also ask AI";
    revealAiBtn.style.display = "inline-flex";
  } else if (!card.userAnswer && !card.aiAnswer && !sessionAi) {
    revealAiBtn.textContent = "Ask AI now";
    revealAiBtn.style.display = "inline-flex";
  }
}

async function onStudyAskAi() {
  const col = await window.SNAPCARDS_STORE.getCollection(state.currentCollectionId);
  if (!col) return;
  const card = currentStudyCard(col);
  if (!card) return;

  const revealAiBtn = $("#study-reveal-ai");
  revealAiBtn.disabled = true;
  const prev = revealAiBtn.textContent;
  revealAiBtn.textContent = "Asking GPT-5.2…";
  try {
    const backend = (window.SNAPCARDS_CONFIG && window.SNAPCARDS_CONFIG.BACKEND_URL) || "";
    const endpoint = backend.replace(/\/+$/, "") + "/api/ai/answer";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image_base64: card.image,
        question_text: card.questionNote || null,
        collection_title: col.title
      })
    });
    if (!res.ok) throw new Error(`AI request failed (${res.status})`);
    const data = await res.json();
    const answer = data.answer || "";
    state.revealedAiFor[card.id] = answer;
    if (!card.aiAnswer) {
      await window.SNAPCARDS_STORE.updateCard(col.id, card.id, {
        aiAnswer: answer,
        isAiAnswer: !card.userAnswer,
        questionText: card.questionText || data.question || null,
        choices: card.choices || data.choices || null
      });
    }
    await renderStage();
    onStudyReveal();
  } catch (e) {
    alert("AI request failed: " + e.message);
  } finally {
    revealAiBtn.disabled = false;
    revealAiBtn.textContent = prev;
  }
}

// ---------------- EXPORT / LIVE QUIZ ----------------

function setExportStatus(msg, kind = "info") {
  const el = $("#export-status");
  if (!el) return;
  if (!msg) { el.style.display = "none"; el.textContent = ""; return; }
  el.style.display = "block";
  el.textContent = msg;
  el.className = "export-status status-" + kind;
}

function cardBestQuestion(card) {
  return (card.questionText && card.questionText.trim()) || null;
}
function cardBestAnswer(card) {
  return (card.userAnswer && card.userAnswer.trim())
      || (card.aiAnswer && card.aiAnswer.trim())
      || "";
}

async function withCurrentCollection(fn) {
  if (!state.currentCollectionId) { alert("Select a collection first."); return; }
  const col = await window.SNAPCARDS_STORE.getCollection(state.currentCollectionId);
  if (!col) return;
  if (col.cards.length === 0) { alert("This collection has no flashcards yet."); return; }
  return fn(col);
}

function startLiveQuiz() {
  if (!state.currentCollectionId) return alert("Select a collection first.");
  const url = chrome.runtime.getURL("quiz.html") + `?c=${encodeURIComponent(state.currentCollectionId)}`;
  window.open(url, "_blank");
}

async function copyQAToClipboard() {
  return withCurrentCollection(async (col) => {
    const missing = col.cards.filter(c => !cardBestQuestion(c)).length;
    const lines = [];
    lines.push(`# ${col.title}`); lines.push("");
    col.cards.forEach((c, i) => {
      const q = cardBestQuestion(c) || "[Question text not extracted — click 'Extract questions from images']";
      const a = cardBestAnswer(c) || "(no answer)";
      lines.push(`${i + 1}. ${q}`);
      if (c.choices && c.choices.length) c.choices.forEach(ch => lines.push(`   ${ch}`));
      lines.push(`   Answer: ${a}`);
      lines.push("");
    });
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      const extra = missing > 0 ? ` (${missing} card${missing === 1 ? "" : "s"} missing question text — click "Extract questions" first.)` : "";
      setExportStatus(`Copied ${col.cards.length} Q&A to clipboard. Paste into Google Forms, Docs, or anywhere.${extra}`, "success");
    } catch (e) {
      setExportStatus("Copy failed: " + e.message, "error");
    }
  });
}

function csvEscape(v) {
  if (v == null) return "";
  const s = String(v);
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

async function downloadCsv() {
  return withCurrentCollection(async (col) => {
    const rows = [["question", "answer"]];
    col.cards.forEach(c => {
      let q = cardBestQuestion(c) || "";
      if (c.choices && c.choices.length) q += "\n" + c.choices.join("\n");
      rows.push([q, cardBestAnswer(c)]);
    });
    const csv = rows.map(r => r.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${col.title.replace(/[^\w\-]+/g, "_")}_snapcards.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportStatus(`Downloaded ${col.cards.length} cards as CSV. Import into Quizlet, Kahoot, or Anki.`, "success");
  });
}

async function openExternalForm(kind) {
  return withCurrentCollection(async (col) => {
    await copyQAToClipboard();
    const url = kind === "google"
      ? "https://docs.google.com/forms/create"
      : "https://forms.office.com/Pages/DesignPageV2.aspx";
    const label = kind === "google" ? "Google Forms" : "Microsoft Forms";
    window.open(url, "_blank");
    setExportStatus(`Opened ${label} in a new tab — your ${col.cards.length} questions are on your clipboard, just paste them in.`, "success");
  });
}

async function extractAllQuestions() {
  return withCurrentCollection(async (col) => {
    const btn = $("#btn-extract-all");
    btn.disabled = true;
    const backend = (window.SNAPCARDS_CONFIG && window.SNAPCARDS_CONFIG.BACKEND_URL) || "";
    const endpoint = backend.replace(/\/+$/, "") + "/api/ai/extract";
    const missing = col.cards.filter(c => !cardBestQuestion(c));
    if (missing.length === 0) {
      setExportStatus("All cards already have extracted question text ✓", "success");
      btn.disabled = false;
      return;
    }
    let done = 0;
    for (const card of missing) {
      setExportStatus(`Extracting question text ${done + 1} / ${missing.length}…`, "info");
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image_base64: card.image, collection_title: col.title })
        });
        if (res.ok) {
          const data = await res.json();
          await window.SNAPCARDS_STORE.updateCard(col.id, card.id, {
            questionText: data.question || null,
            choices: data.choices || card.choices || null
          });
        }
      } catch (e) { console.warn("[SnapCards] extract failed", e); }
      done++;
    }
    setExportStatus(`Extracted question text from ${done} card${done === 1 ? "" : "s"}. You can now copy or export.`, "success");
    btn.disabled = false;
    await renderStage();
  });
}

// ----------------------------------------------------

function initEvents() {
  $("#mode-grid").addEventListener("click", () => { state.mode = "grid"; renderStage(); });
  $("#mode-study").addEventListener("click", () => { state.mode = "study"; renderStage(); });

  $("#study-reveal").addEventListener("click", onStudyReveal);
  $("#study-reveal-ai").addEventListener("click", onStudyAskAi);

  $("#study-prev").addEventListener("click", async () => {
    const col = await window.SNAPCARDS_STORE.getCollection(state.currentCollectionId);
    if (!col) return;
    state.studyIndex = (state.studyIndex - 1 + col.cards.length) % Math.max(1, col.cards.length);
    renderStage();
  });
  $("#study-next").addEventListener("click", async () => {
    const col = await window.SNAPCARDS_STORE.getCollection(state.currentCollectionId);
    if (!col) return;
    state.studyIndex = (state.studyIndex + 1) % Math.max(1, col.cards.length);
    renderStage();
  });

  $("#btn-live-quiz").addEventListener("click", startLiveQuiz);
  $("#btn-copy-qa").addEventListener("click", copyQAToClipboard);
  $("#btn-export-csv").addEventListener("click", downloadCsv);
  $("#btn-google-forms").addEventListener("click", () => openExternalForm("google"));
  $("#btn-ms-forms").addEventListener("click", () => openExternalForm("microsoft"));
  $("#btn-extract-all").addEventListener("click", extractAllQuestions);

  $("#btn-new-col").addEventListener("click", async () => {
    const title = prompt("New collection name?");
    if (!title) return;
    const c = await window.SNAPCARDS_STORE.createCollection(title.trim());
    await refreshTotals();
    await selectCollection(c.id);
  });

  $("#btn-delete-col").addEventListener("click", async () => {
    if (!state.currentCollectionId) return;
    if (!confirm("Delete this entire collection and all its cards?")) return;
    await window.SNAPCARDS_STORE.deleteCollection(state.currentCollectionId);
    state.currentCollectionId = null;
    const params = new URLSearchParams(location.search);
    params.delete("c");
    history.replaceState(null, "", location.pathname + (params.toString() ? "?" + params.toString() : ""));
    await refreshTotals();
    await refreshSideList();
    await renderStage();
  });

  let renameDebounce = null;
  $("#col-title-input").addEventListener("input", (e) => {
    if (!state.currentCollectionId) return;
    clearTimeout(renameDebounce);
    const val = e.target.value;
    renameDebounce = setTimeout(async () => {
      await window.SNAPCARDS_STORE.renameCollection(state.currentCollectionId, val);
      await refreshSideList();
    }, 400);
  });
}

(async function init() {
  initEvents();
  await refreshTotals();
  const cid = qs("c");
  if (cid) {
    state.currentCollectionId = cid;
  } else {
    const cols = await window.SNAPCARDS_STORE.listCollections();
    if (cols.length > 0) state.currentCollectionId = cols[0].id;
  }
  await refreshSideList();
  await renderStage();
})();
