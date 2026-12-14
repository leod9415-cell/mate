/**
 * UCI adapter for a Stockfish Worker, intended for PGN/game-review workflows.
 */
export class UciAnalysis {
  constructor(worker) {
    if (!worker || typeof worker.postMessage !== "function") throw new TypeError("A Stockfish-compatible Worker is required");
    this.worker = worker;
    this.listeners = new Set();
    this.lines = new Map();
    this.ready = false;
    this._onMessage = (event) => this._handle(String(event?.data ?? event));
    worker.addEventListener?.("message", this._onMessage);
    if (!worker.addEventListener) worker.onmessage = this._onMessage;
    worker.postMessage("uci");
  }
  onUpdate(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  _emit(update) {
    for (const listener of this.listeners) listener(update);
  }
  _handle(line) {
    if (line === "uciok") { this.ready = true; this._emit({ type: "ready" }); return; }
    if (line.startsWith("info ")) {
      const multipv = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1);
      const depth = Number(line.match(/\bdepth (\d+)/)?.[1] ?? 0);
      const cp = Number(line.match(/\bscore cp (-?\d+)/)?.[1]);
      const mate = Number(line.match(/\bscore mate (-?\d+)/)?.[1]);
      const pv = line.match(/\bpv (.+)$/)?.[1];
      const previous = this.lines.get(multipv) ?? {};
      const result = {
        multipv, depth,
        score: Number.isFinite(cp) ? { type: "cp", value: cp } :
          Number.isFinite(mate) ? { type: "mate", value: mate } : previous.score,
        pv: pv ? pv.split(/\s+/) : previous.pv ?? [],
      };
      this.lines.set(multipv, result);
      this._emit({ type: "line", line: result, lines: this.getLines() });
    }
    if (line.startsWith("bestmove ")) this._emit({ type: "complete", bestmove: line.split(/\s+/)[1], lines: this.getLines() });
  }
  getLines() { return [...this.lines.values()].sort((a, b) => a.multipv - b.multipv); }
  analyseFen(fen, { depth = 16, multiPV = 3 } = {}) {
    if (!this.ready) throw new Error("Stockfish UCI is not ready yet");
    if (typeof fen !== "string" || !fen.trim()) throw new TypeError("A valid FEN string is required");
    this.lines.clear();
    this.worker.postMessage("stop");
    this.worker.postMessage("setoption name MultiPV value " + Math.max(1, Math.min(5, multiPV | 0)));
    this.worker.postMessage("position fen " + fen);
    this.worker.postMessage("go depth " + Math.max(1, Math.min(30, depth | 0)));
  }
  stop() { this.worker.postMessage("stop"); }
  dispose() {
    this.stop();
    this.worker.removeEventListener?.("message", this._onMessage);
    this.listeners.clear();
  }
}
