(() => {
  "use strict";

  const BOARD_SELECTORS = "wc-chess-board, chess-board";
  const MOVE_LIST_SELECTORS =
    "wc-move-list, wc-simple-move-list, wc-vertical-move-list";
  const MOVE_SELECTORS = "[data-node], .node";
  const ROOT_ID = "mateit-live-observer";

  if (document.getElementById(ROOT_ID)) return;

  const host = document.createElement("aside");
  host.id = ROOT_ID;
  host.style.cssText =
    "position:fixed;right:18px;bottom:18px;z-index:2147483000;";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      .card {
        width: 270px; color: #f4f4f5; background: #17191f;
        border: 1px solid #383d49; border-radius: 12px;
        box-shadow: 0 8px 28px #0008; font: 12px/1.45 system-ui,sans-serif;
        overflow: hidden;
      }
      header { display:flex; align-items:center; justify-content:space-between;
        padding:10px 12px; background:#20232b; font-weight:700; letter-spacing:.06em; }
      header span { color:#9fe3bd; }
      button { color:#ddd; background:transparent; border:0; cursor:pointer;
        font:inherit; font-size:16px; padding:0 2px; }
      main { padding:10px 12px; display:grid; gap:8px; }
      .row { display:flex; justify-content:space-between; gap:10px; }
      .label { color:#9ca3af; }
      .value { color:#fff; text-align:right; overflow-wrap:anywhere; }
      .muted { color:#9ca3af; font-size:11px; }
      .actions { display:flex; gap:7px; } .actions button { font-size:11px; background:#303642; border:1px solid #48505e; border-radius:7px; padding:6px 8px; }
      .hidden main { display:none; }
    </style>
    <section class="card">
      <header><span>● LIVE GAME</span><button aria-label="Collapse panel">−</button></header>
      <main aria-live="polite">
        <div class="row"><span class="label">Board</span><strong class="value" id="board">Waiting…</strong></div>
        <div class="row"><span class="label">Moves</span><strong class="value" id="count">—</strong></div>
        <div class="row"><span class="label">Current move</span><strong class="value" id="move">—</strong></div>
        <div class="row"><span class="label">Side to move</span><strong class="value" id="turn">—</strong></div>
        <div class="row"><span class="label">Clocks</span><strong class="value" id="clocks">—</strong></div>
        <div class="actions"><button id="copyLog" type="button">Copy move log</button></div>
        <div class="muted" id="status">Waiting for a Chess.com board.</div>
      </main>
    </section>`;

  const card = shadow.querySelector(".card");
  shadow.querySelector("button").addEventListener("click", () => {
    const collapsed = card.classList.toggle("hidden");
    shadow.querySelector("button").textContent = collapsed ? "+" : "−";
  });

  const set = (id, value) => {
    shadow.getElementById(id).textContent = value;
  };
  let latestMoveLog = "";
  shadow.getElementById("copyLog").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(latestMoveLog || "No moves detected yet."); set("status", "Move log copied. Observer only; no engine advice."); }
    catch (_) { set("status", "Clipboard unavailable in this browser context."); }
  });

  function readGame() {
    const board = document.querySelector(BOARD_SELECTORS);
    const list = board
      ? [...document.querySelectorAll(MOVE_LIST_SELECTORS)].find((node) =>
          !node.hasAttribute("hidden") && node.getClientRects().length
        )
      : null;

    if (!board) {
      return {
        found: false, count: 0, move: "—", turn: "—",
        status: "Waiting for a Chess.com board.", clocks: "—", moveLog: ""
      };
    }

    const boardFen = board.getAttribute("data-fen") ||
      board.getAttribute("fen") || "";
    const turnField = boardFen.split(/\s+/)[1];
    const turn = turnField === "w" ? "White" :
      turnField === "b" ? "Black" : "Unknown";

    const nodes = list
      ? [...list.querySelectorAll(MOVE_SELECTORS)].filter(
          (node) => !node.closest(".variation-line")
        )
      : [];
    const selected = nodes.find((node) =>
      node.matches(".selected, [aria-current='true']") ||
      node.querySelector(".selected, [aria-current='true']")
    );
    const activeIndex = selected ? nodes.indexOf(selected) : -1;
    const current = selected
      ? (selected.querySelector(".node-highlight-content") || selected)
          .textContent.trim().replace(/[!?]+$/, "")
      : "Waiting for first move";

    const clockNodes = [...document.querySelectorAll('[data-cy*="clock"], [class*="clock-component"], [class*="clock"]')].filter(node => node.getClientRects().length);
    const clockValues = [...new Set(clockNodes.map(node => node.textContent.trim().replace(/\s+/g, " ")).filter(text => /^\d{1,2}:\d{2}(?:\.\d)?$/.test(text)))].slice(0, 2);
    const clocks = clockValues.length ? clockValues.join(" · ") : "Not detected";
    const moveLog = nodes.map(node => (node.querySelector(".node-highlight-content") || node).textContent.trim().replace(/\s+/g, " ")).filter(Boolean).join(" ");
    const resultText = list?.textContent || "";
    const result = resultText.match(/1-0|0-1|1\/2-1\/2/);
    const status = result
      ? "Game result detected: " + result[0]
      : "Observing board and move list. No move advice is shown.";

    return {
      found: true,
      count: activeIndex >= 0 ? activeIndex + 1 : nodes.length,
      move: current || "—",
      turn, clocks, moveLog,
      status
    };
  }

  let scheduled = false;
  function update() {
    scheduled = false;
    const game = readGame();
    set("board", game.found ? "Detected" : "Not found");
    set("count", String(game.count));
    set("move", game.move);
    set("turn", game.turn);
    set("clocks", game.clocks || "—");
    latestMoveLog = game.moveLog || "";
    set("status", game.status);
  }

  function scheduleUpdate() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  }

  const observer = new MutationObserver(scheduleUpdate);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "hidden", "aria-current", "data-fen", "fen"]
  });

  const mount = () => {
    if (!host.isConnected && document.body) document.body.appendChild(host);
    update();
  };

  if (document.body) mount();
  else new MutationObserver((_, obs) => {
    if (!document.body) return;
    obs.disconnect();
    mount();
  }).observe(document.documentElement, { childList: true, subtree: true });

  window.addEventListener("pagehide", () => observer.disconnect(), { once: true });
})();