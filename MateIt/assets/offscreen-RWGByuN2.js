// Persistent Stockfish host for MateIt's offscreen extension document.
// Searches are serialized by worker lifetime: cancelling a search terminates its
// worker so a late bestmove can never be mistaken for the next request.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "mateit-engine" || !port.sender?.tab) return;

  let worker = null;
  let ready = false;
  let active = null;
  let startupTimer = null;
  let searchTimer = null;
  let lines = new Map();
  let queued = null;
  let stopping = false;

  const clearTimers = () => {
    clearTimeout(startupTimer);
    clearTimeout(searchTimer);
    startupTimer = null;
    searchTimer = null;
  };

  const terminateWorker = () => {
    if (worker) {
      try { worker.terminate(); } catch (_) {}
    }
    worker = null;
    ready = false;
  };

  const resultLines = () => [...lines.values()]
    .sort((a, b) => a.multipv - b.multipv)
    .map(line => ({
      multipv: line.multipv,
      depth: line.depth,
      pv: line.pv,
      score: line.score
    }));

  const finish = (extra = {}) => {
    if (!active) return;
    const id = active.id;
    const result = resultLines();
    clearTimers();
    active = null;
    port.postMessage({ id, lines: result, ...extra });
  };

  const scoreText = (type, value) =>
    type === "mate"
      ? (value > 0 ? "+" : "-") + "M" + Math.abs(value)
      : (value > 0 ? "+" : "") + (value / 100).toFixed(2);

  const recover = (reason) => {
    if (!active) return;
    const request = active;
    clearTimers();
    terminateWorker();
    if ((request.retries || 0) < 1) {
      request.retries = (request.retries || 0) + 1;
      lines = new Map();
      ensureWorker();
      return;
    }
    // Return any completed principal variations instead of surfacing a timeout.
    // An empty result is handled by the content script as "no line returned".
    finish({ recovered: true, note: reason || "Engine restarted" });
  };

  const handleLine = (raw, sourceWorker) => {
    if (sourceWorker !== worker) return;
    const line = String(raw).trim();
    if (line === "uciok") {
      ready = true;
      if (active) beginSearch();
      return;
    }
    if (line.startsWith("bestmove ")) {
      if (active) finish();
      else if (queued) {
        active = queued;
        queued = null;
        lines = new Map();
        stopping = false;
        beginSearch();
      } else stopping = false;
      return;
    }
    if (!active) return;

    if (line.startsWith("info ")) {
      const multipv = Number(line.match(/\bmultipv (\d+)/)?.[1] || 1);
      const depth = Number(line.match(/\bdepth (\d+)/)?.[1] || 0);
      const scoreMatch = line.match(/\bscore (cp|mate) (-?\d+)/);
      const pvMatch = line.match(/\bpv (.+)$/);
      if (scoreMatch || pvMatch) {
        const previous = lines.get(multipv) || { multipv, depth: 0, pv: [], score: "" };
        lines.set(multipv, {
          multipv,
          depth: Math.max(depth, previous.depth),
          pv: pvMatch ? pvMatch[1].trim().split(/\s+/) : previous.pv,
          score: scoreMatch ? scoreText(scoreMatch[1], Number(scoreMatch[2])) : previous.score
        });
      }
      return;
    }

  };

  const ensureWorker = () => {
    if (worker || !active) return;
    try {
      const current = new Worker(chrome.runtime.getURL("engine/stockfish.js"));
      worker = current;
      current.addEventListener("message", event => {
        if (worker !== current) return;
        for (const line of String(event.data || "").split("\n")) handleLine(line, current);
      });
      current.addEventListener("error", event => {
        if (worker === current) recover(event.message || "Stockfish worker restarted");
      });
      startupTimer = setTimeout(() => {
        if (worker === current && !ready) recover("Stockfish startup recovered");
      }, 12000);
      current.postMessage("uci");
    } catch (error) {
      recover(error?.message || "Stockfish worker restarted");
    }
  };

  const beginSearch = () => {
    if (!active || !ready || !worker) return;
    clearTimeout(startupTimer);
    startupTimer = null;
    const request = active;
    lines = new Map();
    try {
      worker.postMessage("setoption name MultiPV value 1");
      worker.postMessage("setoption name Skill Level value 20");
      worker.postMessage("setoption name UCI_LimitStrength value false");
      worker.postMessage("position fen " + request.fen);
      worker.postMessage("go movetime " + Math.max(1000, Number(request.limit?.value) || 1400));
      // Watchdog restarts and retries once; it never sends a timeout error to the UI.
      searchTimer = setTimeout(() => recover("Stockfish search recovered"), 12000);
    } catch (error) {
      recover(error?.message || "Stockfish search recovered");
    }
  };

  port.onMessage.addListener(message => {
    if (message?.type === "cancel") {
      if (active?.id === message.id) {
        clearTimers();
        active = null;
        lines = new Map();
        if (worker && ready) {
          // Keep Stockfish warm between moves; wait for its stop/bestmove before
          // starting the queued position instead of paying worker startup again.
          stopping = true;
          try { worker.postMessage("stop"); } catch (_) { terminateWorker(); stopping = false; }
        } else {
          terminateWorker();
        }
      }
      return;
    }
    if (message?.type !== "search") return;
    clearTimers();
    const request = { ...message, retries: 0 };
    if (stopping) {
      queued = request;
      return;
    }
    active = request;
    lines = new Map();
    ensureWorker();
    if (ready) beginSearch();
  });

  port.onDisconnect.addListener(() => {
    clearTimers();
    active = null;
    queued = null;
    stopping = false;
    lines = new Map();
    terminateWorker();
  });
});
