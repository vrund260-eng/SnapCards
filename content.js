// SnapCards - content script for region selection
// Injects a full-screen overlay that lets the user drag a rectangle over the question.
// Coordinates are sent to background.js which then captures the visible tab.

(function () {
  if (window.__SNAPCARDS_CONTENT_LOADED__) {
    // Just wait for message
  } else {
    window.__SNAPCARDS_CONTENT_LOADED__ = true;

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === "SNAPCARDS_BEGIN_SELECTION") {
        beginSelection();
        sendResponse({ ok: true });
      }
    });
  }

  function beginSelection() {
    // Remove any previous overlay
    const prev = document.getElementById("snapcards-overlay-root");
    if (prev) prev.remove();

    const root = document.createElement("div");
    root.id = "snapcards-overlay-root";
    root.style.cssText = `
      position: fixed; inset: 0; z-index: 2147483647;
      cursor: crosshair; user-select: none;
      background: transparent;
    `;

    // Dark backdrop (4 divs so the selected region stays clear)
    const backdropParts = ["top", "bottom", "left", "right"].map(pos => {
      const d = document.createElement("div");
      d.dataset.pos = pos;
      d.style.cssText = `
        position: fixed; background: rgba(6, 8, 12, 0.55);
        transition: none; pointer-events: none;
      `;
      root.appendChild(d);
      return d;
    });

    // Selection rectangle (border only)
    const rect = document.createElement("div");
    rect.style.cssText = `
      position: fixed; border: 2px solid #fbbf24;
      box-shadow: 0 0 0 1px rgba(0,0,0,0.35);
      pointer-events: none; display: none;
    `;
    root.appendChild(rect);

    // Hint label
    const hint = document.createElement("div");
    hint.textContent = "Drag to snap a question  ·  Press Esc to cancel";
    hint.style.cssText = `
      position: fixed; top: 20px; left: 50%; transform: translateX(-50%);
      background: #0f1115; color: #fbbf24; border: 1px solid #fbbf24;
      font: 500 13px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
      padding: 10px 16px; border-radius: 999px; letter-spacing: 0.02em;
      pointer-events: none; z-index: 2;
      box-shadow: 0 8px 24px rgba(0,0,0,0.4);
    `;
    root.appendChild(hint);

    // Size readout badge
    const sizeBadge = document.createElement("div");
    sizeBadge.style.cssText = `
      position: fixed; background: #fbbf24; color: #0f1115;
      font: 600 12px/1 ui-monospace, "SF Mono", Menlo, monospace;
      padding: 6px 10px; border-radius: 6px; display: none;
      pointer-events: none;
    `;
    root.appendChild(sizeBadge);

    document.documentElement.appendChild(root);

    let start = null;
    let current = null;
    let dragging = false;

    function updateBackdrops(sel) {
      const [topEl, bottomEl, leftEl, rightEl] = backdropParts;
      if (!sel) {
        topEl.style.cssText += "top:0;left:0;right:0;bottom:0;";
        bottomEl.style.cssText += "display:none;";
        leftEl.style.cssText += "display:none;";
        rightEl.style.cssText += "display:none;";
        return;
      }
      const vw = window.innerWidth, vh = window.innerHeight;
      // top strip
      topEl.style.top = "0px"; topEl.style.left = "0px";
      topEl.style.width = vw + "px"; topEl.style.height = sel.y + "px";
      // bottom strip
      bottomEl.style.display = "block";
      bottomEl.style.top = (sel.y + sel.height) + "px"; bottomEl.style.left = "0px";
      bottomEl.style.width = vw + "px"; bottomEl.style.height = Math.max(0, vh - (sel.y + sel.height)) + "px";
      // left strip
      leftEl.style.display = "block";
      leftEl.style.top = sel.y + "px"; leftEl.style.left = "0px";
      leftEl.style.width = sel.x + "px"; leftEl.style.height = sel.height + "px";
      // right strip
      rightEl.style.display = "block";
      rightEl.style.top = sel.y + "px"; rightEl.style.left = (sel.x + sel.width) + "px";
      rightEl.style.width = Math.max(0, vw - (sel.x + sel.width)) + "px"; rightEl.style.height = sel.height + "px";
    }
    updateBackdrops(null);

    function computeSel(a, b) {
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const width = Math.abs(a.x - b.x);
      const height = Math.abs(a.y - b.y);
      return { x, y, width, height };
    }

    function onMouseDown(e) {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      dragging = true;
      start = { x: e.clientX, y: e.clientY };
      current = start;
      rect.style.display = "block";
      sizeBadge.style.display = "block";
      hint.style.display = "none";
      draw();
    }
    function onMouseMove(e) {
      if (!dragging) return;
      e.preventDefault(); e.stopPropagation();
      current = { x: e.clientX, y: e.clientY };
      draw();
    }
    function onMouseUp(e) {
      if (!dragging) return;
      e.preventDefault(); e.stopPropagation();
      dragging = false;
      const sel = computeSel(start, current);
      if (sel.width < 8 || sel.height < 8) {
        cleanup();
        return;
      }
      // Send to background
      const payload = {
        x: sel.x,
        y: sel.y,
        width: sel.width,
        height: sel.height,
        dpr: window.devicePixelRatio || 1,
        sourceUrl: location.href
      };
      cleanup();
      chrome.runtime.sendMessage(
        { type: "SNAPCARDS_REGION_SELECTED", payload },
        (resp) => {
          if (chrome.runtime.lastError) {
            console.warn("[SnapCards] send err", chrome.runtime.lastError.message);
          }
        }
      );
    }
    function onKey(e) {
      if (e.key === "Escape") { cleanup(); }
    }
    function draw() {
      const sel = computeSel(start, current);
      rect.style.left = sel.x + "px";
      rect.style.top = sel.y + "px";
      rect.style.width = sel.width + "px";
      rect.style.height = sel.height + "px";
      sizeBadge.style.left = (sel.x + sel.width - 4) + "px";
      sizeBadge.style.top = (sel.y + sel.height + 8) + "px";
      sizeBadge.style.transform = "translateX(-100%)";
      sizeBadge.textContent = `${Math.round(sel.width)} × ${Math.round(sel.height)}`;
      updateBackdrops(sel);
    }
    function cleanup() {
      root.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mousemove", onMouseMove, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      window.removeEventListener("keydown", onKey, true);
      if (root.parentNode) root.parentNode.removeChild(root);
    }

    root.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mousemove", onMouseMove, true);
    window.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("keydown", onKey, true);
  }
})();
