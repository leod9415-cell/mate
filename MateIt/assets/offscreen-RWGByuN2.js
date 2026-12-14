// Persistent Stockfish host for MateIt's offscreen extension document.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "mateit-engine" || !port.sender?.tab) return;

  let worker = null;
  let ready = false;
  let active = null;
  let startupTimer = null;
  let searchTimer = null;
  let lines = new Map();
  let discardStoppedBestmove = false;

  const clearTimers = () => {
    clearTimeout(startupTimer);
    clearTimeout(searchTimer);
    startupTimer = null;
    searchTimer = null;
  };

  const stopActive = () => {
    clearTimeout(searchTimer);
    searchTimer = null;
    if (worker && active) { discardStoppedBestmove = true; worker.postMessage("stop"); }
    active = null;
  };

  const fail = (message) => {
    const id = active?.id;
    clearTimers();
    active = null;
    if (id !== undefined) port.postMessage({ id, error: String(message) });
  };

  const scoreText = (type, value) =>
    type === "mate"
      ? (value > 0 ? "+" : "-") + "M" + Math.abs(value)
      : (value > 0 ? "+" : "") + (value / 100).toFixed(2);

  const finish = () => {
    if (!active) return;
    const id = active.id;
    const result = [...lines.values()]
      .sort((a, b) => a.multipv - b.multipv)
      .map((line) => ({
        multipv: line.multipv,
        depth: line.depth,
        pv: line.pv,
        score: line.score
      }));
    clearTimeout(searchTimer);
    searchTimer = null;
    active = null;
    port.postMessage({ id, lines: result });
  };

  const handleLine = (raw) => {
    const line = String(raw).trim();
    if (line === "uciok") {
      ready = true;
      if (active) beginSearch();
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
    if (line.startsWith("bestmove ")) {
      if (discardStoppedBestmove) { discardStoppedBestmove = false; return; }
      finish();
    }
  };

  const ensureWorker = () => {
    if (worker) return;
    worker = new Worker(chrome.runtime.getURL("engine/stockfish.js"));
    worker.addEventListener("message", (event) => {
      if (worker !== event.currentTarget) return;
      for (const line of String(event.data || "").split("\n")) handleLine(line);
    });
    worker.addEventListener("error", (event) => {
      fail(event.message || "Stockfish worker failed");
    });
    startupTimer = setTimeout(() => {
      if (!ready) fail("Stockfish startup timed out");
    }, 15000);
    worker.postMessage("uci");
  };

  const beginSearch = () => {
    if (!active || !ready || !worker) return;
    clearTimeout(startupTimer);
    startupTimer = null;
    const request = active;
    lines = new Map();
    worker.postMessage("setoption name MultiPV value 5");
    worker.postMessage("setoption name Skill Level value 20");
    worker.postMessage("setoption name UCI_LimitStrength value false");
    worker.postMessage("position fen " + request.fen);
    worker.postMessage("go movetime " + request.limit.value);
    searchTimer = setTimeout(() => fail("Stockfish search timed out"), request.limit.value + 6000);
  };

  port.onMessage.addListener((message) => {
    if (message?.type === "cancel") {
      if (active?.id === message.id) stopActive();
      return;
    }
    if (message?.type !== "search") return;
    stopActive();
    active = message;
    lines = new Map();
    try {
      ensureWorker();
      if (ready) beginSearch();
    } catch (error) {
      fail(error?.message || error);
    }
  });

  port.onDisconnect.addListener(() => {
    clearTimers();
    active = null;
    worker?.terminate();
    worker = null;
    ready = false;
  });
});
