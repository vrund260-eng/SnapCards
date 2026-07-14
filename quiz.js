// SnapCards - Live Quiz page
const $ = (s) => document.querySelector(s);

const state = {
  collection: null,
  order: [],       // shuffled indices into collection.cards
  cursor: 0,       // position in order
  score: 0,
  answered: 0,
  awaitingSelfGrade: false
};

function qs(name) {
  return new URLSearchParams(location.search).get(name);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normalizeAnswer(s) {
  return (s || "").toLowerCase().replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
}

// Heuristic: user typed the correct multiple-choice letter (a/b/c/d) or the answer text substring
function looksCorrect(userInput, correctAnswer) {
  const u = normalizeAnswer(userInput);
  const c = normalizeAnswer(correctAnswer);
  if (!u || !c) return false;
  if (u === c) return true;
  // First-line-only compare (correct answer often has explanation after)
  const cFirstLine = normalizeAnswer(correctAnswer.split("\n")[0]);
  if (u === cFirstLine) return true;
  // MCQ letter check: "b" or "b chloroplast"
  const mcqMatch = cFirstLine.match(/^([a-d])\b/);
  if (mcqMatch) {
    const letter = mcqMatch[1];
    const uLetter = u.match(/^([a-d])\b/);
    if (uLetter && uLetter[1] === letter) return true;
  }
  // Substring: user typed the key part of the answer
  const keyPart = cFirstLine.replace(/^[a-d]\.?\s*/, "");
  if (keyPart.length >= 3 && u.includes(keyPart)) return true;
  if (keyPart.length >= 3 && keyPart.includes(u) && u.length >= 3) return true;
  return false;
}

function currentCard() {
  const cards = state.collection.cards;
  const idx = state.order[state.cursor];
  return cards[idx];
}

function updateProgress() {
  const total = state.order.length;
  $("#q-idx").textContent = Math.min(state.cursor + 1, total);
  $("#q-total").textContent = total;
  $("#q-score").textContent = state.score;
  $("#q-score-total").textContent = state.answered;
  const pct = total > 0 ? Math.round((state.cursor / total) * 100) : 0;
  $("#quiz-progress-fill").style.width = pct + "%";
}

function renderQuestion() {
  updateProgress();
  const card = currentCard();
  $("#quiz-question").style.display = "block";
  $("#quiz-reveal").style.display = "none";
  $("#quiz-finish").style.display = "none";

  // Update the "Question" badge to show the card's name when available
  const badgeEl = document.querySelector("#quiz-question .quiz-badge");
  if (badgeEl) badgeEl.textContent = card.name ? `Question · ${card.name}` : "Question";

  const qtext = (card.questionText && card.questionText.trim()) || "";
  const q = $("#quiz-question-text");
  const choicesEl = $("#quiz-choices");
  const img = $("#quiz-img");

  if (qtext) {
    q.textContent = qtext;
    q.style.display = "block";
  } else {
    q.textContent = "";
    q.style.display = "none";
  }

  choicesEl.innerHTML = "";
  if (Array.isArray(card.choices) && card.choices.length > 0) {
    card.choices.forEach(ch => {
      const li = document.createElement("div");
      li.className = "quiz-choice";
      li.textContent = ch;
      choicesEl.appendChild(li);
    });
    choicesEl.style.display = "flex";
  } else {
    choicesEl.style.display = "none";
  }

  // Always show the image (as a fallback if no question text, or as a reference)
  if (card.image) {
    img.src = card.image;
    img.style.display = qtext ? "none" : "block";
    // If we have qtext, keep image hidden by default; user could still see original in library
  } else {
    img.style.display = "none";
  }

  const input = $("#quiz-input");
  input.value = "";
  input.disabled = false;
  input.focus();
  $("#quiz-submit").disabled = false;
  $("#quiz-skip").disabled = false;
}

function renderReveal(userInput, autoVerdict) {
  const card = currentCard();
  $("#quiz-question").style.display = "none";
  $("#quiz-reveal").style.display = "block";

  const correct = (card.userAnswer && card.userAnswer.trim())
                || (card.aiAnswer && card.aiAnswer.trim())
                || "(no saved answer)";
  const source = card.userAnswer ? "Your saved answer" : (card.isAiAnswer ? "AI answer (GPT-5.2)" : "Saved answer");
  $("#reveal-correct").textContent = correct;
  $("#reveal-source").textContent = "— " + source;

  const badge = $("#reveal-badge");
  const yourEl = $("#reveal-your");

  if (userInput == null) {
    badge.textContent = "Skipped";
    badge.className = "reveal-badge skipped";
    yourEl.textContent = "";
    state.awaitingSelfGrade = false;
  } else {
    yourEl.textContent = "You said: " + (userInput || "(nothing)");
    if (autoVerdict === true) {
      badge.textContent = "Correct ✓";
      badge.className = "reveal-badge correct";
      state.score++;
      state.answered++;
      state.awaitingSelfGrade = false;
    } else {
      // Not clearly correct — ask user to self-grade
      badge.textContent = "Close call — self-grade";
      badge.className = "reveal-badge unsure";
      state.awaitingSelfGrade = true;
      state.answered++;
    }
  }
  updateProgress();
  showSelfGradeButtons(state.awaitingSelfGrade);
}

function showSelfGradeButtons(show) {
  $("#quiz-mark-right").style.display = show ? "inline-flex" : "none";
  $("#quiz-mark-wrong").style.display = show ? "inline-flex" : "none";
}

function onSubmit() {
  const card = currentCard();
  const input = $("#quiz-input").value.trim();
  if (!input) {
    // Treat empty as skip prompt
    onSkip();
    return;
  }
  const correct = (card.userAnswer && card.userAnswer.trim())
                || (card.aiAnswer && card.aiAnswer.trim())
                || "";
  const verdict = looksCorrect(input, correct);
  renderReveal(input, verdict);
}

function onSkip() {
  renderReveal(null, null);
}

function onNext() {
  state.cursor++;
  if (state.cursor >= state.order.length) {
    finish();
    return;
  }
  renderQuestion();
}

function finish() {
  $("#quiz-question").style.display = "none";
  $("#quiz-reveal").style.display = "none";
  $("#quiz-finish").style.display = "flex";
  $("#finish-score-num").textContent = state.score;
  $("#finish-score-tot").textContent = state.answered;
  const pct = state.answered > 0 ? Math.round((state.score / state.answered) * 100) : 0;
  const msg = pct >= 80 ? "Great work." : pct >= 50 ? "Solid — keep going." : "Let's do another pass.";
  $("#finish-pct").textContent = `${pct}%  ·  ${msg}`;
  updateProgress();
  $("#quiz-progress-fill").style.width = "100%";
}

function restart() {
  state.order = shuffle(state.collection.cards.map((_, i) => i));
  state.cursor = 0;
  state.score = 0;
  state.answered = 0;
  state.awaitingSelfGrade = false;
  renderQuestion();
}

function initEvents() {
  $("#quiz-submit").addEventListener("click", onSubmit);
  $("#quiz-skip").addEventListener("click", onSkip);
  $("#quiz-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); onSubmit(); }
  });
  $("#quiz-next").addEventListener("click", () => {
    if (state.awaitingSelfGrade) {
      // Default to "wrong" if user hits next without grading
      state.awaitingSelfGrade = false;
    }
    onNext();
  });
  $("#quiz-mark-right").addEventListener("click", () => {
    if (state.awaitingSelfGrade) { state.score++; state.awaitingSelfGrade = false; updateProgress(); }
    onNext();
  });
  $("#quiz-mark-wrong").addEventListener("click", () => {
    state.awaitingSelfGrade = false;
    onNext();
  });
  $("#finish-restart").addEventListener("click", restart);

  const backUrl = chrome.runtime.getURL("review.html") + (state.collection ? `?c=${encodeURIComponent(state.collection.id)}` : "");
  $("#quiz-back").href = backUrl;
  $("#finish-back").href = backUrl;
}

(async function init() {
  const cid = qs("c");
  if (!cid) {
    document.body.innerHTML = "<p style='padding:40px;color:#8a9099;font-family:sans-serif;'>No collection specified. <a href='review.html' style='color:#fbbf24;'>Back to library</a>.</p>";
    return;
  }
  const col = await window.SNAPCARDS_STORE.getCollection(cid);
  if (!col || col.cards.length === 0) {
    document.body.innerHTML = "<p style='padding:40px;color:#8a9099;font-family:sans-serif;'>Collection is empty or missing. <a href='review.html' style='color:#fbbf24;'>Back to library</a>.</p>";
    return;
  }
  state.collection = col;
  $("#quiz-collection").textContent = col.title;
  state.order = shuffle(col.cards.map((_, i) => i));
  initEvents();
  renderQuestion();
})();
