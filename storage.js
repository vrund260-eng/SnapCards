// SnapCards - storage helpers (chrome.storage.local)
// Global namespace attached to window (loaded via <script> in editor/review/popup).

const STORAGE_KEY = "snapcards_data_v1";

async function loadData() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      const data = result[STORAGE_KEY] || { collections: [] };
      if (!Array.isArray(data.collections)) data.collections = [];
      resolve(data);
    });
  });
}

async function saveData(data) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [STORAGE_KEY]: data }, resolve);
  });
}

async function listCollections() {
  const data = await loadData();
  return data.collections;
}

async function createCollection(title) {
  const data = await loadData();
  const collection = {
    id: crypto.randomUUID(),
    title: (title || "Untitled").trim(),
    createdAt: new Date().toISOString(),
    cards: []
  };
  data.collections.unshift(collection);
  await saveData(data);
  return collection;
}

async function renameCollection(collectionId, newTitle) {
  const data = await loadData();
  const c = data.collections.find(c => c.id === collectionId);
  if (c) {
    c.title = (newTitle || "Untitled").trim();
    await saveData(data);
  }
  return c;
}

async function deleteCollection(collectionId) {
  const data = await loadData();
  data.collections = data.collections.filter(c => c.id !== collectionId);
  await saveData(data);
}

async function addCardToCollection(collectionId, card) {
  const data = await loadData();
  const c = data.collections.find(c => c.id === collectionId);
  if (!c) throw new Error("Collection not found");
  const newCard = {
    id: crypto.randomUUID(),
    name: (card.name || "").trim() || null,
    image: card.image,           // data URL
    userAnswer: card.userAnswer || null,
    aiAnswer: card.aiAnswer || null,
    isAiAnswer: !!card.isAiAnswer,
    questionText: card.questionText || null,
    choices: card.choices || null,
    questionNote: card.questionNote || null,
    createdAt: new Date().toISOString()
  };
  c.cards.push(newCard);
  await saveData(data);
  return newCard;
}

async function updateCard(collectionId, cardId, patch) {
  const data = await loadData();
  const c = data.collections.find(c => c.id === collectionId);
  if (!c) return null;
  const card = c.cards.find(cd => cd.id === cardId);
  if (!card) return null;
  Object.assign(card, patch);
  await saveData(data);
  return card;
}

async function deleteCard(collectionId, cardId) {
  const data = await loadData();
  const c = data.collections.find(c => c.id === collectionId);
  if (!c) return;
  c.cards = c.cards.filter(cd => cd.id !== cardId);
  await saveData(data);
}

async function getCollection(collectionId) {
  const data = await loadData();
  return data.collections.find(c => c.id === collectionId) || null;
}

// Total counts for popup
async function getStats() {
  const data = await loadData();
  const collections = data.collections.length;
  let cards = 0;
  data.collections.forEach(c => cards += c.cards.length);
  return { collections, cards };
}

window.SNAPCARDS_STORE = {
  loadData, saveData,
  listCollections, createCollection, renameCollection, deleteCollection,
  addCardToCollection, updateCard, deleteCard, getCollection, getStats
};
