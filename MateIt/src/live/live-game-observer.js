(() => {
  "use strict";
  // Enhances the existing MateIt panel. Engine analysis is opt-in and available
  // on every supported board, including local sandbox live-game pages.
  const BOARD = "wc-chess-board, chess-board, cg-board";
  const LIST = "wc-move-list, wc-simple-move-list, wc-vertical-move-list, .moves, .analyse__moves, [class*=move-list], [class*=MoveList], [data-testid*=move-list], [data-cy*=move-list]";
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => [...r.querySelectorAll(s)];
  const panelId = "sf-panel";
  let boardEl = null, latestFen = "", flipped = false, engine = null, analysisTimer = 0;
  let engineReady = false, practiceEnabled = false, searchToken = 0;
  let latestLines = [];

  const style = document.createElement("style");
  style.id = "mateit-live-style";
  style.textContent = `
    #sf-panel .sf-mode-group,#sf-panel .sf-limit-wrap,#sf-panel #sf-depth-in,
    #sf-panel #sf-time-in,#sf-panel hr,#sf-panel #sf-eval-container,
    #sf-panel #sf-best-display{display:none!important}
    #sf-panel #sf-content{padding-top:8px}
    #sf-panel .mateit-live-row{display:flex;justify-content:space-between;gap:10px;margin:7px 0;color:#e5e7eb;font:12px/1.4 system-ui,sans-serif}
    #sf-panel .mateit-live-label{color:#9ca3af}
    #sf-panel .mateit-live-value{font-weight:700;text-align:right}
    #sf-panel .mateit-live-controls{display:flex;align-items:center;gap:8px;margin:10px 0;padding:8px;border:1px solid #374151;border-radius:8px;font:12px system-ui}
    #sf-panel .mateit-live-controls input{accent-color:#a3e635}
    #sf-panel .mateit-live-note{font:10px/1.4 system-ui;color:#9ca3af;margin:6px 0}
    #sf-panel .mateit-lines{display:grid;gap:5px;margin-top:8px}
    #sf-panel .mateit-line{display:block;width:100%;text-align:left;padding:7px;border:1px solid #374151;border-radius:6px;background:#111827;color:#e5e7eb;font:11px/1.4 system-ui;cursor:pointer}
    #sf-panel .mateit-line.active{border-color:#a3e635;background:#1f2937}
    #sf-panel .mateit-line small{display:block;color:#9ca3af;margin-top:2px}
    .mateit-move-mark{display:inline-flex;align-items:center;justify-content:center;margin-left:4px;min-width:14px;font-size:11px;line-height:1;vertical-align:middle;border-radius:4px;color:#a7f3d0}
    #mateit-engine-arrows{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;z-index:20!important;pointer-events:none!important;overflow:visible}
    #mateit-move-markers{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;z-index:20!important;pointer-events:none!important;overflow:visible}
    .mateit-square-mark{position:absolute;width:12.5%;height:12.5%;box-sizing:border-box}
    .mateit-square-mark i{position:absolute;top:2px;right:2px;min-width:19px;height:19px;padding:0 3px;display:flex;align-items:center;justify-content:center;border-radius:4px;border:2px solid currentColor;background:#111827;color:white;font:700 10px system-ui;box-shadow:0 1px 4px #0009}
    .mateit-square-mark b{position:absolute;top:-15px;right:-8px;padding:1px 3px;border-radius:4px;background:#111827;color:white;font:700 10px system-ui;white-space:nowrap;box-shadow:0 1px 4px #0009}
    .mateit-brilliant{position:absolute;top:2px;left:2px;width:23px;height:23px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#10b99a;color:white;font:900 15px/1 system-ui;box-shadow:0 1px 4px #0009;border:1px solid #d1fae5}
  `;
  (document.head || document.documentElement).appendChild(style);

  function ensurePanel() {
    let panel = document.getElementById(panelId);
    const lichess = location.hostname === "lichess.org" || location.hostname.endsWith(".lichess.org");
    const takeTakeTake = location.hostname === "taketaketake.com" || location.hostname.endsWith(".taketaketake.com");
    // The bundled legacy observer does not always mount its panel on these
    // supported live-board hosts. Keep this observer self-contained.
    if (!panel && (lichess || takeTakeTake)) {
      panel = document.createElement("aside");
      panel.id = panelId;
      panel.innerHTML = '<div id="sf-header" style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid #374151;font:700 12px system-ui"><span id="sf-title">MATEIT · LIVE</span><span>♟</span></div><div id="sf-content" style="padding:8px 12px"></div>';
      (document.body || document.documentElement).appendChild(panel);
    }
    if (!panel) return null;
    const title = $("#sf-title", panel);
    if (title) title.textContent = lichess ? "MATEIT · LICHESS" : takeTakeTake ? "MATEIT · TAKE TAKE TAKE" : "MATEIT · LIVE";
    if (lichess || takeTakeTake) {
      panel.hidden = false;
      Object.assign(panel.style, { position:"fixed", top:"76px", right:"14px", left:"auto", zIndex:"999999", width:"280px", maxHeight:"75vh", overflowY:"auto", background:"#111827", color:"#f9fafb", border:"1px solid #374151", borderRadius:"10px", boxShadow:"0 8px 28px #0008" });
    }
    const content = $("#sf-content", panel);
    if (!content) return null;
    let root = $("#mateit-live-info", content);
    if (!root) {
      root = document.createElement("section");
      root.id = "mateit-live-info";
      root.innerHTML = `
        <div class="mateit-live-row"><span class="mateit-live-label">Your colour</span><strong class="mateit-live-value" id="mateit-colour">Detecting…</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">Moves played</span><strong class="mateit-live-value" id="mateit-count">0</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">Last move</span><strong class="mateit-live-value" id="mateit-last">—</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">To move</span><strong class="mateit-live-value" id="mateit-turn">—</strong></div>
        <div class="mateit-live-row"><span class="mateit-live-label">Clocks</span><strong class="mateit-live-value" id="mateit-clocks">—</strong></div>
        <div class="mateit-live-controls"><input id="mateit-practice-toggle" type="checkbox"><label for="mateit-practice-toggle">Aggressive practice analysis</label></div>
        <div class="mateit-live-note" id="mateit-engine-status">Engine off. Enable to analyse the current board and show move markers.</div>
        <div class="mateit-live-row"><span class="mateit-live-label">Aggressive line</span><strong class="mateit-live-value" id="mateit-line-count">—</strong></div>
        <div class="mateit-lines" id="mateit-lines"></div>
        <div class="mateit-live-note">Brilliant Hunter scans up to five engine lines and flags qualifying exchange-sacrifice candidates close to the best evaluation. Experimental: quiet sacrifices may be missed. Arrows show the strongest engine line.</div>`;
      content.appendChild(root);
      const practiceToggle = $("#mateit-practice-toggle", root);
      // Do not infer game type from the hostname or route: local sandbox sites
      // can use Lichess URLs while serving bot-only test games.
      practiceToggle.disabled = false;
      practiceToggle.title = "Enable Stockfish analysis and confidence markers for this board.";
      practiceToggle.addEventListener("change", event => {
        practiceEnabled = event.target.checked;
        clearArrows();
        if (!practiceEnabled) { clearTimeout(analysisTimer); stopSearch(); setStatus("Engine off."); $("#mateit-lines").replaceChildren(); return; }
        setStatus("Starting Stockfish…");
        startEngine();
        if (latestFen) analyse(latestFen);
      });
    }
    return root;
  }

  function setStatus(value) {
    const el = $("#mateit-engine-status");
    if (el) el.textContent = value;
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
    badge.className = "mateit-move-mark"; badge.textContent = mark;
    badge.title = description; badge.setAttribute("aria-label", description);
    node.appendChild(badge);
  }

  let turnTrackerBoard=null, turnTrackerPlacement="", trackedTurn="w";
  function inferTurnFromPlacement(placement,moveCount) {
    if(moveCount>0)return moveCount%2===0?"w":"b";
    const rows=placement.split("/");
    let whiteMoved=0,blackMoved=0;
    const home={
      w:{a1:"R",b1:"N",c1:"B",d1:"Q",e1:"K",f1:"B",g1:"N",h1:"R",a2:"P",b2:"P",c2:"P",d2:"P",e2:"P",f2:"P",g2:"P",h2:"P"},
      b:{a8:"r",b8:"n",c8:"b",d8:"q",e8:"k",f8:"b",g8:"n",h8:"r",a7:"p",b7:"p",c7:"p",d7:"p",e7:"p",f7:"p",g7:"p",h7:"p"}
    };
    const boardPieces=new Map();
    rows.forEach((row,rowIndex)=>{
      let file=0;
      for(const ch of row) {
        if(/[1-8]/.test(ch)){file+=Number(ch);continue;}
        const square="abcdefgh"[file]+(8-rowIndex);
        boardPieces.set(square,ch);file++;
      }
    });
    for(const [square,piece] of boardPieces) {
      if(piece===piece.toUpperCase()&&piece!=="K"&&piece!=="Q"&&piece!=="R"&&piece!=="B"&&piece!=="N"&&piece!=="P")continue;
      if(piece===piece.toUpperCase()&&!home.w[square])whiteMoved++;
      if(piece===piece.toLowerCase()&&!home.b[square])blackMoved++;
    }
    if(whiteMoved>blackMoved)return "b";
    if(blackMoved>whiteMoved)return "w";
    return "w";
  }
  function detectedTurn(board,moveCount=0,placement="") {
    const nodes=[];
    let node=board;
    for(let i=0;node&&i<7;i++,node=node.parentElement)nodes.push(node);
    const readValue=value=>{
      const v=String(value||"").toLowerCase();
      if(["black","b","black-to-move","black_to_move"].includes(v))return "b";
      if(["white","w","white-to-move","white_to_move"].includes(v))return "w";
      return null;
    };
    for(const el of nodes) {
      for(const attr of ["data-turn","data-side-to-move","data-player-to-move","data-active-color","data-current-player","turn","side-to-move"]) {
        const turn=readValue(el.getAttribute(attr));
        if(turn)return turn;
      }
      const classes=[...el.classList].map(v=>v.toLowerCase());
      if(classes.some(v=>/(^|[-_])(black|dark)([-_]|$)/.test(v)&&/(turn|move|active)/.test(v)))return "b";
      if(classes.some(v=>/(^|[-_])(white|light)([-_]|$)/.test(v)&&/(turn|move|active)/.test(v)))return "w";
      if(el.hasAttribute("data-ply")||el.hasAttribute("ply")) {
        const ply=Number(el.getAttribute("data-ply")??el.getAttribute("ply"));
        if(Number.isFinite(ply))return ply%2===0?"w":"b";
      }
    }
    for(const el of document.querySelectorAll("[data-turn],[data-side-to-move],[data-player-to-move],[data-ply],.turn-white,.turn-black,.white-to-move,.black-to-move")) {
      if(!el.getClientRects().length)continue;
      const turn=readValue(el.getAttribute("data-turn")||el.getAttribute("data-side-to-move")||el.getAttribute("data-player-to-move"));
      if(turn)return turn;
      const cls=[...el.classList].join(" ").toLowerCase();
      if(/turn-white|white-to-move/.test(cls))return "w";
      if(/turn-black|black-to-move/.test(cls))return "b";
      const ply=Number(el.getAttribute("data-ply"));
      if(el.hasAttribute("data-ply")&&Number.isFinite(ply))return ply%2===0?"w":"b";
    }
    if(placement) {
      if(turnTrackerBoard!==board||!turnTrackerPlacement) {
        turnTrackerBoard=board;
        turnTrackerPlacement=placement;
        trackedTurn=inferTurnFromPlacement(placement,moveCount);
      } else if(placement!==turnTrackerPlacement) {
        // A changed piece placement means a move happened since the previous
        // observation. Flip once per distinct board position, even without a
        // readable move list or explicit side-to-move attribute.
        trackedTurn=trackedTurn==="w"?"b":"w";
        turnTrackerPlacement=placement;
      }
      return trackedTurn;
    }
    if(moveCount>0)return moveCount%2===0?"w":"b";
    return null;
  }

  function boardFen(board, moveCount = 0) {
    const direct = board?.getAttribute("data-fen") || board?.getAttribute("fen") ||
      board?.closest("[data-fen]")?.getAttribute("data-fen") || board?.closest("[fen]")?.getAttribute("fen");
    if (direct && direct.split(/\s+/).length === 6) return direct;
    if (!board) return "";
    if (board.matches("cg-board")) {
      const wrap = board.closest(".cg-wrap") || board.parentElement;
      const blackBottom = !!wrap?.classList.contains("orientation-black");
      const pieces = new Map();
      // Lichess/Chessground renders pieces as <piece> custom elements,
      // not necessarily elements carrying the .piece class.
      for (const piece of board.querySelectorAll("piece, .piece")) {
        const classes = [...piece.classList];
        const colour = classes.includes("white") ? "w" : classes.includes("black") ? "b" : "";
        const type = ["pawn","knight","bishop","rook","queen","king"].find(name => classes.includes(name));
        if (!colour || !type) continue;
        const transform = piece.style.transform || getComputedStyle(piece).transform;
        const percent = transform.match(/translate(?:3d)?\(\s*(-?[\d.]+)%\s*,\s*(-?[\d.]+)%/);
        let file, rank;
        if (percent) {
          file = Math.round(Number(percent[1]) / 100);
          rank = 8 - Math.round(Number(percent[2]) / 100);
        } else {
          const br = board.getBoundingClientRect(), pr = piece.getBoundingClientRect();
          if (!br.width || !br.height) continue;
          file = Math.floor((pr.left + pr.width/2 - br.left) / br.width * 8);
          rank = 8 - Math.floor((pr.top + pr.height/2 - br.top) / br.height * 8);
        }
        if (blackBottom) { file = 7-file; rank = 9-rank; }
        if (file<0||file>7||rank<1||rank>8) continue;
        const square = "abcdefgh"[file]+rank;
        const symbol = ({pawn:"p",knight:"n",bishop:"b",rook:"r",queen:"q",king:"k"})[type];
        pieces.set(square,colour==="w"?symbol.toUpperCase():symbol);
      }
      const ranks=[];
      for(let rank=8;rank>=1;rank--){let row="",empty=0;for(let file=0;file<8;file++){const piece=pieces.get("abcdefgh"[file]+rank);if(!piece)empty++;else{if(empty)row+=empty,empty=0;row+=piece;}}if(empty)row+=empty;ranks.push(row);}
      const placement=ranks.join("/");
      if(!placement.includes("K")||!placement.includes("k")) return "";
      const turn=detectedTurn(board,moveCount,placement)||"w";
      const full=Math.max(1,Math.floor(moveCount/2)+1);
      return placement+" "+turn+" - - 0 "+full;
    }
    const pieces = new Map();
    for (const piece of board.querySelectorAll("piece, .piece")) {
      const classes = [...piece.classList];
      const squareClass = classes.find(c => /^square-[1-8]{2}$/.test(c));
      const pieceClass = classes.find(c => /^[wb][pnbrqk]$/.test(c));
      if (!squareClass || !pieceClass) continue;
      const square = squareClass.slice(-2);
      if (pieces.has(square)) return "";
      const [file, rank] = square.split("").map(Number);
      pieces.set(square, pieceClass[0] === "w" ? pieceClass[1].toUpperCase() : pieceClass[1]);
    }
    const ranks = [];
    for (let rank=8; rank>=1; rank--) {
      let row="", empty=0;
      for (let file=1; file<=8; file++) {
        const piece=pieces.get(String(file)+String(rank));
        if (!piece) empty++;
        else { if (empty) row+=empty, empty=0; row+=piece; }
      }
      if (empty) row+=empty;
      ranks.push(row);
    }
    const placement=ranks.join("/");
    if (!placement.includes("K") || !placement.includes("k")) return "";
    const turn=detectedTurn(board,moveCount,placement)||"w";
    return placement+" "+turn+" - - 0 1";
  }

  function stopSearch() {
    const previous = searchToken;
    searchToken++;
    if (engine && engineReady) {
      try { engine.postMessage({ type: "cancel", id: previous }); } catch (_) {}
    }
  }
  function startEngine() {
    if (engine || !practiceEnabled) return;
    setStatus("Opening extension engine host…");
    chrome.runtime.sendMessage({ type: "mateit-open-engine" }, response => {
      if (!practiceEnabled) return;
      if (chrome.runtime.lastError) {
        setStatus("Could not open engine host: " + chrome.runtime.lastError.message);
        return;
      }
      if (response?.error) {
        setStatus("Could not open engine host: " + response.error);
        return;
      }
      try {
        engine = chrome.runtime.connect({ name: "mateit-engine" });
        engine.onMessage.addListener(message => {
          if (!practiceEnabled || !message || message.id !== searchToken) return;
          if (message.error) {
            setStatus("Stockfish failed: " + message.error);
            return;
          }
          latestLines = Array.isArray(message.lines) ? message.lines : [];
          renderLines();
          setStatus(latestLines.length ? "Analysis ready · brilliant candidates prioritised" : "No legal engine move returned.");
        });
        engine.onDisconnect.addListener(() => {
          engine = null;
          engineReady = false;
          if (practiceEnabled) setStatus("Engine connection closed. Toggle practice analysis off and on to reconnect.");
        });
        engineReady = true;
        setStatus("Stockfish connected · analysing practice position");
        if (latestFen) analyse(latestFen);
      } catch (error) {
        engine = null;
        engineReady = false;
        setStatus("Could not connect to Stockfish: " + error.message);
      }
    });
  }
  function analyse(fen) {
    if (!practiceEnabled || !engineReady || !engine || !fen) return;
    stopSearch();
    const token = searchToken;
    latestLines = [];
    $("#mateit-lines")?.replaceChildren();
    $("#mateit-line-count").textContent = "Searching…";
    engine.postMessage({ type: "search", id: token, fen, limit: { type: "time", value: 350 } });
    setStatus("Searching practice position…");
  }
  function scoreValue(score) {
    const match=String(score||"").match(/^([+-]?)(\d+\.\d{2})$/);
    if (!match) return null;
    return (match[1]==="-"?-1:1)*Number(match[2]);
  }
  function sacrificeCandidate(line, bestScore) {
    if (!line?.pv?.length) return false;
    const move=line.pv[0];
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) return false;
    const fen=latestFen.split(/\s+/)[0];
    const ranks=fen.split("/");
    if (ranks.length!==8) return false;
    const pieces=new Map();
    ranks.forEach((row,ri)=>{
      let file=0;
      for (const char of row) {
        if (/\d/.test(char)) file+=Number(char);
        else { pieces.set("abcdefgh"[file]+String(8-ri),char); file++; }
      }
    });
    const from=move.slice(0,2),to=move.slice(2,4);
    const attacker=pieces.get(from), victim=pieces.get(to);
    if (!attacker) return false;
    // Only mark clear exchange sacrifices; quiet sacrifices need a fuller
    // attack-map test and are deliberately not guessed here.
    let captured=victim;
    if (!captured && attacker.toLowerCase()==="p" && from[0]!==to[0]) captured="p";
    if (!captured) return false;
    const values={p:1,n:3,b:3,r:5,q:9,k:99};
    if (values[attacker.toLowerCase()]<=values[captured.toLowerCase()]) return false;
    const candidateScore=scoreValue(line.score);
    return candidateScore!==null && bestScore!==null && candidateScore>=bestScore-1.50;
  }
  function confidenceFor(line,bestScore) {
    const score=scoreValue(line.score);
    if(score===null||bestScore===null)return 50;
    const loss=Math.max(0,bestScore-score);
    return Math.max(35,Math.min(99,Math.round(99-loss*4)));
  }
  function renderLines() {
    const root=$("#mateit-lines");
    if(!root)return;
    const bestScore=scoreValue(latestLines[0]?.score);
    const ranked=latestLines.map((line,index)=>({line,index,brilliant:sacrificeCandidate(line,bestScore),confidence:confidenceFor(line,bestScore)}))
      .sort((a,b)=>(Number(b.brilliant)-Number(a.brilliant))||(b.confidence-a.confidence));
    const current=ranked.slice(0,5);
    $("#mateit-line-count").textContent=String(current.length);
    root.replaceChildren();
    current.forEach((item,index)=>{
      const {line,brilliant,confidence}=item;
      const button=document.createElement("button");
      button.type="button";button.className="mateit-line"+(index===0?" active":"");
      button.textContent=(brilliant?"!! BRILLIANT · ":"")+(line.pv?.[0]||"—")+" · "+confidence+"%";
      const detail=document.createElement("small");
      detail.textContent="Engine eval "+(line.score||"pending")+" · 3-ply: "+(line.pv||[]).slice(0,3).join(" → ");
      button.appendChild(detail);
      button.addEventListener("click",()=>{
        $(".mateit-line",root).forEach(el=>el.classList.remove("active"));
        button.classList.add("active");
        drawCandidateMarkers([item]);
      });
      root.appendChild(button);
    });
    if(current.length)drawCandidateMarkers(current);
  }

  function drawCandidateMarkers(items) {
    if(!boardEl||!practiceEnabled)return;
    clearArrows();
    const overlay=document.createElement("div");
    overlay.id="mateit-move-markers";
    const colors=["#86efac","#60a5fa","#fbbf24","#c4b5fd","#fb7185"];
    items.slice(0,5).forEach((item,index)=>{
      const move=item.line?.pv?.[0];
      if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move||""))return;
      const color=colors[index],from=move.slice(0,2),to=move.slice(2,4);
      for(const [square,isTarget] of [[from,false],[to,true]]) {
        const point=squarePoint(square,flipped),mark=document.createElement("span");
        mark.className="mateit-square-mark";
        mark.style.left=(point.x*12.5)+"%";mark.style.top=(point.y*12.5)+"%";
        const box=document.createElement("i");
        box.style.color=color;box.style.borderColor=color;box.textContent=String(index+1);
        mark.appendChild(box);
        if(isTarget) {
          const label=document.createElement("b");
          label.textContent=(item.confidence??50)+"%";label.style.border="1px solid "+color;
          mark.appendChild(label);
          if(item.brilliant) {
            const icon=document.createElement("span");
            icon.className="mateit-brilliant";icon.textContent="!!";icon.title="Brilliant candidate";
            mark.appendChild(icon);
          }
        }
        overlay.appendChild(mark);
      }
    });
    if(getComputedStyle(boardEl).position==="static")boardEl.style.position="relative";
    boardEl.appendChild(overlay);
  }

  function playerColour(board) {
    if (!board) return "Waiting for board";
    const elements=[board,board.parentElement,board.parentElement?.parentElement].filter(Boolean);
    for (const el of elements) {
      for (const attr of ["data-player-color","data-color","orientation","data-orientation","player-color"]) {
        const value=(el.getAttribute(attr)||"").toLowerCase();
        if (value==="white"||value==="w") return "White (auto)";
        if (value==="black"||value==="b") return "Black (auto)";
      }
    }
    const classes=elements.flatMap(el=>[...el.classList].map(value=>value.toLowerCase()));
    const lichessWrap=board.matches("cg-board")?board.closest(".cg-wrap"):null;
    if (lichessWrap?.classList.contains("orientation-black")) return "Black (auto)";
    if (lichessWrap?.classList.contains("orientation-white")) return "White (auto)";
    if (classes.some(value=>/^(orientation-black|black-bottom|flipped-black|player-black)$/.test(value))) return "Black (auto)";
    if (classes.some(value=>/^(orientation-white|white-bottom|flipped-white|player-white)$/.test(value))) return "White (auto)";
    return classes.includes("flipped") ? "Black (auto)" : "White (auto)";
  }

  function squarePoint(square, isFlipped) {
    const file=square.charCodeAt(0)-97, rank=Number(square[1])-1;
    return isFlipped?{x:7-file,y:rank}:{x:file,y:7-rank};
  }
  function clearArrows() { $("#mateit-engine-arrows")?.remove(); $("#mateit-move-markers")?.remove(); }
  function drawArrows(pv) {
    if (!boardEl || !practiceEnabled) return;
    clearArrows();
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.id="mateit-engine-arrows"; svg.setAttribute("viewBox","0 0 8 8"); svg.setAttribute("preserveAspectRatio","none");
    const defs=document.createElementNS("http://www.w3.org/2000/svg","defs");
    const colors=["#86efac","#60a5fa","#fbbf24","#c4b5fd","#fb7185"];
    colors.forEach((color,i)=>{
      const marker=document.createElementNS("http://www.w3.org/2000/svg","marker");
      marker.setAttribute("id","mateit-arrow-head-"+i);marker.setAttribute("markerWidth","3");marker.setAttribute("markerHeight","3");marker.setAttribute("refX","1.5");marker.setAttribute("refY","1.5");marker.setAttribute("orient","auto");
      const head=document.createElementNS("http://www.w3.org/2000/svg","path");head.setAttribute("d","M0,0 L0,3 L3,1.5 z");head.setAttribute("fill",color);marker.appendChild(head);defs.appendChild(marker);
    });
    svg.appendChild(defs);
    (pv||[]).forEach((move,i)=>{
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) return;
      const from=squarePoint(move.slice(0,2),flipped),to=squarePoint(move.slice(2,4),flipped);
      const line=document.createElementNS("http://www.w3.org/2000/svg","line");
      line.setAttribute("x1",from.x+.5);line.setAttribute("y1",from.y+.5);line.setAttribute("x2",to.x+.5);line.setAttribute("y2",to.y+.5);
      line.setAttribute("stroke",colors[Math.min(i,4)]);line.setAttribute("stroke-width",i===0?".16":".11");line.setAttribute("opacity",i===0?".95":".62");line.setAttribute("stroke-linecap","round");line.setAttribute("marker-end","url(#mateit-arrow-head-"+Math.min(i,4)+")");svg.appendChild(line);
    });
    if (getComputedStyle(boardEl).position==="static") boardEl.style.position="relative";
    boardEl.appendChild(svg);
  }

  function read() {
    const board=$(BOARD), root=ensurePanel();
    if (!root) return;
    // Lichess replaces round DOM during navigation; reattach the panel if needed.
    const livePanel=document.getElementById(panelId);
    if (livePanel && !livePanel.isConnected) (document.body || document.documentElement).appendChild(livePanel);
    const listElements=board? $$(LIST).filter(el=>!el.hidden&&el.getClientRects().length):[];
    const list=listElements.find(el=>board.id&&el.getAttribute("board-id")===board.id) ||
      (listElements.length===1&&!listElements[0].hasAttribute("board-id")?listElements[0]:listElements[0]);
    const lichess=board?.matches("cg-board");
    const all=list?(lichess?$(".move",list):$("[data-node], .node, [data-ply], [data-move], [class*=move-item], [class*=MoveItem]",list)):[];
    const nodes=all.filter(node=>!node.closest(".variation-line"));
    if (!board?.matches("cg-board")) nodes.forEach(markMove);
    const boardChanged = board !== boardEl;
    if (boardChanged) { boardEl = board; latestFen = ""; clearArrows(); }
    const colour=playerColour(board);
    flipped = colour.startsWith("Black");
    const fen=boardFen(board, nodes.length);
    const turn=fen.split(/\s+/)[1];
    const clocks=$$('[data-cy*="clock"],[class*="clock-component"],[class*="clock"]')
      .filter(node=>node.getClientRects().length)
      .map(node=>node.textContent.trim().replace(/\s+/g," "))
      .filter(value=>/^\d{1,2}:\d{2}(?:\.\d)?$/.test(value));
    const selected=nodes.find(node=>node.matches(".selected,[aria-current='true'],.active")||node.querySelector(".selected,[aria-current='true'],.active"));
    const last=selected?sanFor(selected):nodes.length?sanFor(nodes[nodes.length-1]):"—";
    const set=(id,value)=>{const el=$("#"+id,root);if(el)el.textContent=value;};
    set("mateit-colour",colour);set("mateit-count",String(nodes.length));set("mateit-last",last);
    set("mateit-turn",turn==="w"?"White":turn==="b"?"Black":"—");
    set("mateit-clocks",clocks.slice(0,2).join(" · ")||"Not detected");
    if (fen && fen!==latestFen) {
      latestFen=fen;
      clearArrows();
      latestLines=[];
      if (practiceEnabled) {
        clearTimeout(analysisTimer);
        stopSearch();
        analysisTimer=setTimeout(() => {
          const stableFen=boardFen(boardEl,nodes.length);
          if (practiceEnabled && stableFen && stableFen===latestFen) analyse(stableFen);
        },140);
      }
    }
    if (!fen && practiceEnabled) setStatus("Waiting for a readable board position…");
    if (!practiceEnabled) clearArrows();
  }

  let scheduled=false, refreshTimer=0;
  function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;clearTimeout(refreshTimer);refreshTimer=setTimeout(read,90);});}
  const observer=new MutationObserver(schedule);
  observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["class","hidden","aria-current","data-fen","fen","data-turn","style"]});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",schedule,{once:true});else schedule();
  window.addEventListener("pagehide",()=>{observer.disconnect();clearTimeout(analysisTimer);stopSearch();engine?.disconnect();clearArrows();},{once:true});
})();