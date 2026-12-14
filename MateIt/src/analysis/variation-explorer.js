const GLYPHS = { K:"♔",Q:"♕",R:"♖",B:"♗",N:"♘",P:"♙",k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟" };
export function renderFenBoard(fen, target) {
  if (!target) return;
  const placement = String(fen || "").trim().split(/\s+/)[0];
  const ranks = placement.split("/");
  if (ranks.length !== 8) { target.textContent = "Enter a valid FEN to preview the board."; return; }
  const board = document.createElement("div");
  board.className = "mate-board";
  ranks.forEach((rank, ri) => {
    const row = document.createElement("div"); row.className = "mate-rank";
    let files = [];
    for (const c of rank) {
      if (/\d/.test(c)) files.push(...Array(Number(c)).fill(""));
      else files.push(c);
    }
    if (files.length !== 8) throw new Error("Invalid FEN rank " + (8-ri));
    files.forEach((piece, fi) => {
      const square = document.createElement("div");
      square.className = "mate-square " + ((ri+fi)%2 ? "dark" : "light");
      square.textContent = GLYPHS[piece] || "";
      square.setAttribute("aria-label", (piece || "empty") + " " + "abcdefgh"[fi] + (8-ri));
      row.append(square);
    });
    board.append(row);
  });
  target.replaceChildren(board);
}
export function renderVariationLines(lines, target, onSelect) {
  if (!target) return;
  target.replaceChildren();
  (lines || []).forEach((line, index) => {
    const card = document.createElement("div"); card.className = "variation-card";
    const heading = document.createElement("div"); heading.className = "variation-heading";
    heading.textContent = "LINE " + (index+1) + " · " + (line.score?.type === "mate" ? "M"+line.score.value : ((line.score?.value || 0)/100).toFixed(2));
    const moves = document.createElement("div"); moves.className = "variation-moves";
    (line.pv || []).slice(0,12).forEach((uci, ply) => {
      const button = document.createElement("button"); button.className = "variation-move";
      button.textContent = uci; button.title = "Copy move " + uci;
      button.addEventListener("click", () => {
        navigator.clipboard?.writeText(uci);
        onSelect?.({line:index, ply, move:uci, pv:line.pv || []});
      });
      moves.append(button);
    });
    card.append(heading,moves); target.append(card);
  });
}
