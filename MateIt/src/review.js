import { UciAnalysis } from "./analysis/uci-analysis.js";
import { renderFenBoard, renderVariationLines } from "./analysis/variation-explorer.js";

const $ = (id) => document.getElementById(id);
const status = $("engineStatus");
let engine = null;
let ready = false;
let active = false;
let lastBest = "";
let latestLines = [];

function setMessage(message) { $("message").textContent = message; }
function startEngine() {
  if (engine) return;
  try {
    const worker = new Worker(chrome.runtime.getURL("engine/stockfish.js"));
    engine = new UciAnalysis(worker);
    engine.onUpdate((event) => {
      if (event.type === "ready") {
        ready = true;
        status.textContent = "ENGINE · READY";
        status.style.color = "#b5ef54";
        $("analyse").disabled = false;
        setMessage("Stockfish is ready. Paste a FEN and analyse.");
      }
      if (event.type === "line") renderLines(event.lines);
      if (event.type === "complete") {
        active = false;
        $("stop").disabled = true;
        $("analyse").disabled = false;
        lastBest = event.bestmove || lastBest;
        $("best").textContent = lastBest === "(none)" ? "—" : lastBest;
        setMessage("Analysis complete. Select a candidate line to copy its continuation.");
      }
    });
    status.textContent = "ENGINE · LOADING";
    $("analyse").disabled = true;
  } catch (error) {
    status.textContent = "ENGINE · ERROR";
    setMessage("Could not start Stockfish: " + error.message);
  }
}
function formatScore(score) {
  if (!score) return "—";
  if (score.type === "mate") return "M" + score.value;
  const value = score.value / 100;
  return (value > 0 ? "+" : "") + value.toFixed(2);
}
function renderLines(lines) {
  latestLines = lines || [];
  renderVariationLines(latestLines, $("lines"), (selection) => { $("selectedVariation").textContent = "Selected " + selection.move + " · line " + (selection.line+1) + " · ply " + (selection.ply+1) + " (click to copy)"; });
  if (!latestLines.length) return;
  const top = latestLines[0];
  $("eval").textContent = formatScore(top.score);
  $("depthOut").textContent = String(top.depth || "—");
  if (top.pv?.length) $("best").textContent = top.pv[0];
  $("lines").replaceChildren();
  latestLines.forEach((line, index) => {
    const row = document.createElement("div");
    row.className = "line";
    const rank = document.createElement("span"); rank.className = "rank"; rank.textContent = "#" + (index + 1);
    const main = document.createElement("main");
    const pv = document.createElement("div"); pv.className = "pv"; pv.textContent = (line.pv || []).join(" ");
    const depth = document.createElement("div"); depth.style.cssText = "color:#9aa99d;font-size:10px;margin-top:4px"; depth.textContent = "Depth " + line.depth;
    main.append(pv, depth);
    const score = document.createElement("span"); score.className = "score"; score.textContent = formatScore(line.score);
    const copy = document.createElement("button"); copy.textContent = "Copy";
    copy.addEventListener("click", () => navigator.clipboard?.writeText((line.pv || []).join(" ")));
    row.append(rank, main, score, copy); $("lines").append(row);
  });
}
$("analyse").addEventListener("click", () => {
  if (!engine || !ready) { startEngine(); setMessage("Waiting for Stockfish to initialise…"); return; }
  const fen = $("fen").value.trim();
  if (fen.split(/\s+/).length < 4) { setMessage("That FEN looks incomplete. Include at least the first four FEN fields."); return; }
  try {
    active = true; lastBest = "";
    $("best").textContent = "…"; $("eval").textContent = "…"; $("depthOut").textContent = "…";
    $("analyse").disabled = true; $("stop").disabled = false;
    setMessage("Searching position…");
    engine.analyseFen(fen, { depth: Number($("depth").value), multiPV: Number($("multipv").value) });
  } catch (error) {
    active = false; $("analyse").disabled = false; $("stop").disabled = true;
    setMessage("Analysis failed: " + error.message);
  }
});
$("stop").addEventListener("click", () => {
  if (engine && active) { engine.stop(); active = false; $("stop").disabled = true; $("analyse").disabled = false; setMessage("Search stopped."); }
});
function parsePgn(text) {
  const headers = Object.fromEntries([...text.matchAll(/^\[(\w+)\s+"([^"]*)"\]\s*$/gm)].map(m => [m[1], m[2]]));
  const body = text.replace(/^\[[^\n]*\]\s*$/gm, " ").replace(/\{[^}]*\}/g, " ").replace(/;[^\n]*/g, " ");
  let clean = "", depth = 0;
  for (const char of body) {
    if (char === "(") { depth++; continue; }
    if (char === ")") { depth = Math.max(0, depth - 1); continue; }
    if (!depth) clean += char;
  }
  const tokens = clean.replace(/\$\d+/g, " ").split(/\s+/).filter(Boolean);
  return {headers, moves:tokens.filter(t => !/^\d+\.(\.\.)?$/.test(t) && !/^\.{3}$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) && !/^\d+\.+/.test(t)).map(t => t.replace(/[!?+#]+$/g, "")).filter(t => /^[KQRBN]?[a-h1-8x=O0-]+$/.test(t))};
}
$("loadPgn").addEventListener("click", () => {
  const {headers, moves} = parsePgn($("pgn").value);
  $("moveCount").textContent = String(moves.length);
  $("whiteName").textContent = headers.White || "—";
  $("blackName").textContent = headers.Black || "—";
  $("moves").replaceChildren();
  if (!moves.length) { $("moves").innerHTML = '<div class="empty">No moves found. Paste a PGN with move text such as 1. e4 e5 2. Nf3 Nc6.</div>'; return; }
  moves.forEach((san, index) => {
    const button = document.createElement("button"); button.className = "move";
    button.textContent = (index % 2 === 0 ? Math.floor(index / 2) + 1 + ". " : "") + san;
    button.title = "Copy " + san;
    button.addEventListener("click", () => navigator.clipboard?.writeText(san));
    $("moves").append(button);
  });
});
$("clearPgn").addEventListener("click", () => { $("pgn").value = ""; $("moves").innerHTML = '<div class="empty">Your imported moves will appear here.</div>'; $("moveCount").textContent = "0"; $("whiteName").textContent = "—"; $("blackName").textContent = "—"; });
startEngine();
