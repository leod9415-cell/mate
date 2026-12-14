(() => {
  "use strict";

  // Enhance the existing MateIt panel; do not create a second panel.
  const BOARD_SELECTORS = "wc-chess-board, chess-board";
  const MOVE_LIST_SELECTORS = "wc-move-list, wc-simple-move-list, wc-vertical-move-list";
  const MOVE_SELECTORS = "[data-node]";
  const FALLBACK_MOVE_SELECTORS = ".node";
  const PANEL_ID = "sf-panel";
  const STYLE_ID = "mateit-live-style";

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #sf-panel .sf-mode-group, #sf-panel .sf-limit-wrap,
    #sf-panel #sf-depth-in, #sf-panel #sf-time-in,
    #sf-panel hr, #sf-panel #sf-eval-container,
    #sf-panel #sf-best-display { display:none !important; }
    #sf-panel #sf-content { padding-top:8px; }
    #sf-panel .mateit-live-row { display:flex;justify-content:space-between;gap:10px;
      margin:7px 0;color:#e5e7eb;font:12px/1.4 system-ui,sans-serif; }
    #sf-panel .mateit-live-label {color:#9ca3af}
    #sf-panel .mateit-live-value {font-weight:700;text-align:right}
    .mateit-move-mark {display:inline-flex;align-items:center;justify-content:center;
      margin-left:4px;min-width:14px;font-size:11px;line-height:1;vertical-align:middle;
      border-radius:4px;color:#a7f3d0}
  `;
  (document.head || document.documentElement).appendChild(style);

  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];

  function ensurePanel() {
    const panel = document.getElementById(PANEL_ID);
    if (!panel) return null;
    const title = $("#sf-title", panel);
    if (title) title.textContent = "MATEIT · LIVE";
    const content = $("#sf-content", panel);
    if (!content) return null;
    let live = $("#mateit-live-info", content);
    if (!live) {
      live = document.createElement("section");
      live.id = "mateit-live-info";
      live.innerHTML = `
        <div class="mateit-live-row"><span class="mateit-live-label">Your colour</span><strong class="mateit-live-value" id="mateit-colour">Detecting…</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">Moves played</span><strong class="mateit-live-value" id="mateit-count">0</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">Last move</span><strong class="mateit-live-value" id="mateit-last">—</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">To move</span><strong class="mateit-live-value" id="mateit-turn">—</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">Clocks</span><strong class="mateit-live-value" id="mateit-clocks">—</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">Move markers</span><span class="mateit-live-value">× capture · + check · # mate · ♕ promotion</span></div>
        <div class="mateit-live-row" style="color:#9ca3af;font-size:10px">Live board tracker · no engine move suggestions</div>`;
      content.appendChild(live);
    }
    return live;
  }

  function sanFor(node) {
    const target = node.querySelector(".node-highlight-content") || node;
    const figurine = target.querySelector("[data-figurine]")?.getAttribute("data-figurine") || "";
    const raw = target.textContent.trim().replace(/\s+/g, " ");
    return (figurine && !raw.startsWith(figurine) ? figurine + raw : raw).replace(/[!?]+$/, "");
  }

  function markMove(node) {
    if (node.querySelector(":scope > .mateit-move-mark")) return;
    const san = sanFor(node);
    let mark = "•", description = "Move played";
    if (san.includes("#")) { mark = "♚"; description = "Checkmate"; }
    else if (san.includes("+")) { mark = "+"; description = "Check"; }
    else if (san.includes("=")) { mark = "♕"; description = "Promotion"; }
    else if (san.includes("x")) { mark = "×"; description = "Capture"; }
    else if (/^O-O(-O)?/.test(san)) { mark = "↔"; description = "Castling"; }
    const badge = document.createElement("span");
    badge.className = "mateit-move-mark";
    badge.textContent = mark;
    badge.title = description;
    badge.setAttribute("aria-label", description);
    node.appendChild(badge);
  }

  function read() {
    const board = $(BOARD_SELECTORS);
    const panel = ensurePanel();
    if (!panel) return;
    const lists = board ? $(MOVE_LIST_SELECTORS).filter(el =>
      !el.hasAttribute("hidden") && el.getClientRects().length) : [];
    const list = lists.find(el => board.id &&
      el.getAttribute("board-id") === board.id) ||
      (lists.length === 1 && !lists[0].hasAttribute("board-id") ? lists[0] : lists[0]);
    const dataNodes = list ? $(MOVE_SELECTORS, list) : [];
    const nodes = (dataNodes.length ? dataNodes : list ? $(FALLBACK_MOVE_SELECTORS, list) : [])
      .filter(node => !node.closest(".variation-line"));
    nodes.forEach(markMove);

    // Chess.com normally flips the board so the logged-in player's pieces
    // are at the bottom. If orientation is unavailable, say unknown.
    const flipped = board?.classList.contains("flipped");
    const colour = !board ? "Waiting for board" :
      flipped ? "Black (auto)" : "White (auto)";
    const fen = board?.getAttribute("data-fen") || board?.getAttribute("fen") || "";
    const turn = fen.split(/\s+/)[1];
    const clockNodes = $$('[data-cy*="clock"], [class*="clock-component"], [class*="clock"]')
      .filter(node => node.getClientRects().length);
    const clockValues = [...new Set(clockNodes.map(node =>
      node.textContent.trim().replace(/\s+/g, " "))
      .filter(value => /^\d{1,2}:\d{2}(?:\.\d)?$/.test(value)))].slice(0,2);
    const selected = nodes.find(node =>
      node.matches(".selected, [aria-current='true']") ||
      node.querySelector(".selected, [aria-current='true']"));
    const last = selected ? sanFor(selected) : (nodes.length ? sanFor(nodes[nodes.length-1]) : "—");
    const set = (id, value) => { const el = $("#"+id, panel); if (el) el.textContent = value; };
    set("mateit-colour", colour);
    set("mateit-count", String(nodes.length));
    set("mateit-last", last);
    set("mateit-turn", turn === "w" ? "White" : turn === "b" ? "Black" : "—");
    set("mateit-clocks", clockValues.length ? clockValues.join(" · ") : "Not detected");
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; read(); });
  }
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, {
    childList:true, subtree:true, characterData:true, attributes:true,
    attributeFilter:["class","hidden","aria-current","data-fen","fen"]
  });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", schedule, {once:true});
  } else schedule();
  window.addEventListener("pagehide", () => observer.disconnect(), {once:true});
})();