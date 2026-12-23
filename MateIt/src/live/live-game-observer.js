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
    #sf-panel .mateit-line.brilliant{border-color:#10b99a;background:linear-gradient(110deg,#063b38,#111827 72%);box-shadow:inset 3px 0 #10b99a,0 0 12px #10b99a22}
    #sf-panel .mateit-line.brilliant small{color:#99f6e4}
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

  let turnTrackerBoard=null, turnTrackerPlacement="", trackedTurn="w", turnTrackerMoveCount=-1;
  function placementMap(placement) {
    const map=new Map(), rows=placement.split("/");
    rows.forEach((row,rowIndex)=>{
      let file=0;
      for(const ch of row) {
        if(/[1-8]/.test(ch)) file+=Number(ch);
        else { map.set("abcdefgh"[file]+(8-rowIndex),ch); file++; }
      }
    });
    return map;
  }
  function inferTurnFromPlacement(placement,moveCount) {
    if(moveCount>0)return moveCount%2===0?"w":"b";
    const pieces=placementMap(placement);
    const home={w:new Set(["a1","b1","c1","d1","e1","f1","g1","h1","a2","b2","c2","d2","e2","f2","g2","h2"]),b:new Set(["a8","b8","c8","d8","e8","f8","g8","h8","a7","b7","c7","d7","e7","f7","g7","h7"])};
    let whiteMoved=0,blackMoved=0;
    for(const [square,piece] of pieces) {
      if(piece===piece.toUpperCase()&&!home.w.has(square))whiteMoved++;
      if(piece===piece.toLowerCase()&&!home.b.has(square))blackMoved++;
    }
    if(whiteMoved>blackMoved)return "b";
    if(blackMoved>whiteMoved)return "w";
    return "w";
  }
  function detectedTurn(board,moveCount=0,placement="") {
    const nodes=[];
    let node=board;
    for(let i=0;node&&i<4;i++,node=node.parentElement)nodes.push(node);
    const readValue=value=>{
      const v=String(value||"").toLowerCase().trim();
      if(["black","b","black-to-move","black_to_move"].includes(v))return "b";
      if(["white","w","white-to-move","white_to_move"].includes(v))return "w";
      return null;
    };
    let metadataTurn=null;
    for(const el of nodes) {
      for(const attr of ["data-turn","data-side-to-move","data-player-to-move","data-active-color","data-current-player","turn","side-to-move"]) {
        metadataTurn=readValue(el.getAttribute(attr));
        if(metadataTurn)break;
      }
      if(metadataTurn)break;
      const classes=[...el.classList].map(v=>v.toLowerCase());
      if(classes.some(v=>/(^|[-_])(black|dark)([-_]|$)/.test(v)&&/(turn|move|active)/.test(v)))metadataTurn="b";
      else if(classes.some(v=>/(^|[-_])(white|light)([-_]|$)/.test(v)&&/(turn|move|active)/.test(v)))metadataTurn="w";
      if(metadataTurn)break;
    }
    if(!placement)return metadataTurn||(moveCount>0?(moveCount%2===0?"w":"b"):null);
    // Initialise from metadata once, but after the first observed position
    // change trust the actual pieces moved. Chess.com can keep player-colour
    // metadata on a board wrapper; treating that as side-to-move makes the
    // engine analyse only the opening position correctly.
    if(turnTrackerBoard!==board||!turnTrackerPlacement) {
      turnTrackerBoard=board;
      turnTrackerPlacement=placement;
      turnTrackerMoveCount=moveCount;
      trackedTurn=metadataTurn||inferTurnFromPlacement(placement,moveCount);
      return trackedTurn;
    }
    if(placement!==turnTrackerPlacement) {
      const before=placementMap(turnTrackerPlacement), after=placementMap(placement);
      const removed=[];
      for(const [square,piece] of before)if(!after.has(square))removed.push({square,piece});
      const mover=removed.find(x=>x.piece.toLowerCase()==="k")||removed[0];
      if(mover)trackedTurn=mover.piece===mover.piece.toUpperCase()?"b":"w";
      else if(moveCount>turnTrackerMoveCount&&turnTrackerMoveCount>=0)
        trackedTurn=moveCount%2===0?"w":"b";
      else trackedTurn=trackedTurn==="w"?"b":"w";
      turnTrackerPlacement=placement;
      turnTrackerMoveCount=moveCount;
    } else if(moveCount>turnTrackerMoveCount&&turnTrackerMoveCount>=0) {
      trackedTurn=moveCount%2===0?"w":"b";
      turnTrackerMoveCount=moveCount;
    }
    return trackedTurn;
  }

  function boardPieces(board) {
    if (!board) return [];
    // Chess.com renders its board through a custom element; depending on the
    // client build, the piece nodes live in its open shadow root rather than
    // the light DOM. Query both so FEN changes are visible after every move.
    const roots=[board,board.shadowRoot].filter(Boolean);
    return roots.flatMap(root=>[...root.querySelectorAll("piece, .piece")]);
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
      for (const piece of boardPieces(board)) {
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
    for (const piece of boardPieces(board)) {
      const classes = [...piece.classList];
      const squareClass = classes.find(c => /^square-[1-8]{2}$/.test(c));
      const pieceClass = classes.find(c => /^[wb][pnbrqkPNBRQK]$/.test(c));
      if (!squareClass || !pieceClass) continue;
      const square = squareClass.slice(-2);
      if (pieces.has(square)) return "";
      const [file, rank] = square.split("").map(Number);
      const kind = pieceClass[1].toLowerCase();
      pieces.set(square, pieceClass[0] === "w" ? kind.toUpperCase() : kind);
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
          setStatus(latestLines.length ? (latestFen.split(/\\s+/)[1] !== (playerColour(boardEl).startsWith("Black")?"b":"w") ? "Opponent thinking · blue arrow previews your reply" : "Quick analysis ready · brilliant candidates prioritised") : "No legal engine move returned.");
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
    engine.postMessage({ type: "search", id: token, fen, limit: { type: "time", value: 200 } });
    setStatus("Quick scan · checking tactical and sacrifice candidates…");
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
    const fields=latestFen.split(/\s+/), ranks=(fields[0]||"").split("/");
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
    const values={p:1,n:3,b:3,r:5,q:9,k:99};
    const moverWhite=fields[1]!=="b", enemyWhite=!moverWhite;
    const moved=attacker.toLowerCase();
    const captured=victim||(moved==="p"&&from[0]!==to[0]?"p":null);
    // A brilliant candidate must actually offer material: the moved piece
    // must be worth more than anything it captures, and be left en prise.
    if (captured&&values[moved]<=values[captured.toLowerCase()]) return false;
    const after=new Map(pieces);
    after.delete(from);
    if(moved==="p"&&from[0]!==to[0]&&!victim)after.delete(to[0]+from[1]); // en passant
    after.delete(to);
    after.set(to,move[4]?(moverWhite?move[4].toUpperCase():move[4]):attacker);

    const fileOf=s=>s.charCodeAt(0)-97, rankOf=s=>Number(s[1]);
    const tf=fileOf(to),tr=rankOf(to);
    const isColor=(p,white)=>p&&((p===p.toUpperCase())===white);
    const attackedBy=(byWhite)=>{
      for(const [square,p] of after) {
        if(!isColor(p,byWhite)||square===to)continue;
        const df=tf-fileOf(square),dr=tr-rankOf(square),kind=p.toLowerCase();
        if(kind==="p"&&Math.abs(df)===1&&dr===(byWhite?1:-1))return true;
        if(kind==="n"&&((Math.abs(df)===1&&Math.abs(dr)===2)||(Math.abs(df)===2&&Math.abs(dr)===1)))return true;
        if(kind==="k"&&Math.max(Math.abs(df),Math.abs(dr))===1)return true;
        const diagonal=Math.abs(df)===Math.abs(dr)&&df!==0;
        const straight=(df===0)!==(dr===0);
        if((kind==="b"&&!diagonal)||(kind==="r"&&!straight)||(kind==="q"&&!diagonal&&!straight))continue;
        if(!["b","r","q"].includes(kind))continue;
        const steps=Math.max(Math.abs(df),Math.abs(dr)),sx=Math.sign(df),sy=Math.sign(dr);
        let clear=true;
        for(let n=1;n<steps;n++){
          const squareOnRay="abcdefgh"[fileOf(square)+sx*n]+(rankOf(square)+sy*n);
          if(after.has(squareOnRay)){clear=false;break;}
        }
        if(clear)return true;
      }
      return false;
    };
    // Only flag an undefended hanging piece. This deliberately favours
    // precision over recall; positional/quiet moves are never "brilliant".
    if(!attackedBy(enemyWhite)||attackedBy(moverWhite))return false;
    const candidateScore=scoreValue(line.score);
    return candidateScore!==null&&bestScore!==null&&candidateScore>=bestScore-1.00;
  }
  function confidenceFor(line,bestScore) {
    const score=scoreValue(line.score);
    if(score===null||bestScore===null)return 50;
    const loss=Math.max(0,bestScore-score);
    return Math.max(35,Math.min(99,Math.round(99-loss*4)));
  }
  // Pick a slightly sub-optimal but still sound candidate for a more human-like
  // practice experience. This changes only the default arrow, never the engine lines.
  function practiceRecommendation(ranked, bestScore) {
    if (!ranked.length) return null;
    const best=ranked.find(item=>scoreValue(item.line.score)===bestScore)||ranked[0];
    if (bestScore===null || Math.random()>0.68) return best;
    const softer=ranked.filter(item=>{
      const score=scoreValue(item.line.score);
      if(score===null)return false;
      const loss=bestScore-score;
      return loss>=0.18 && loss<=0.55 && !item.brilliant;
    });
    if(!softer.length)return best;
    // Prefer the smallest evaluation concession, with a little variation.
    softer.sort((a,b)=>(bestScore-scoreValue(a.line.score))-(bestScore-scoreValue(b.line.score)));
    const pool=softer.slice(0,Math.min(3,softer.length));
    return pool[Math.floor(Math.random()*pool.length)];
  }
  function renderLines() {
    const root=$("#mateit-lines");
    if(!root)return;
    const bestScore=scoreValue(latestLines[0]?.score);
    const ranked=latestLines.map((line,index)=>({line,index,brilliant:sacrificeCandidate(line,bestScore),confidence:confidenceFor(line,bestScore)}))
      .sort((a,b)=>(Number(b.brilliant)-Number(a.brilliant))||(b.confidence-a.confidence));
    const current=ranked.slice(0,5);
    const recommended=practiceRecommendation(ranked,bestScore);
    $("#mateit-line-count").textContent=current.length+" · "+current.filter(item=>item.brilliant).length+" brilliant";
    root.replaceChildren();
    current.forEach((item)=>{
      const {line,brilliant,confidence}=item;
      const isRecommended=item===recommended;
      const button=document.createElement("button");
      button.type="button";button.className="mateit-line"+(isRecommended?" active":"")+(brilliant?" brilliant":"");
      button.textContent=(isRecommended?"MATEIT PICK · ":brilliant?"!! BRILLIANT · ":"")+(line.pv?.[0]||"—")+" · "+confidence+"%";
      const detail=document.createElement("small");
      detail.textContent="Engine eval "+(line.score||"pending")+" · 3-ply: "+(line.pv||[]).slice(0,3).join(" → ");
      button.appendChild(detail);
      button.addEventListener("click",()=>{
        $(".mateit-line",root).forEach(el=>el.classList.remove("active"));
        button.classList.add("active");
        drawArrows([item, ...ranked.filter(candidate=>candidate!==item)].slice(0,2));
      });
      root.appendChild(button);
    });
    if(recommended)drawArrows([recommended, ...ranked.filter(candidate=>candidate!==recommended)].slice(0,2));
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
  function drawArrows(items) {
    if (!boardEl || !practiceEnabled) return;
    clearArrows();
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.id="mateit-engine-arrows";svg.setAttribute("viewBox","0 0 8 8");svg.setAttribute("preserveAspectRatio","none");
    const colors=["#22c55e","#3b82f6"];
    const turn=(latestFen.split(/\s+/)[1]||"w");
    const own=playerColour(boardEl).startsWith("Black")?"b":"w";
    const opponentToMove=turn!==own;
    // While the opponent is thinking, show the best predicted reply from
    // the principal variation as the blue premove arrow for the user's side.
    const bestPv=items?.[0]?.line?.pv||[];
    const arrows=opponentToMove&&bestPv.length>1
      ? [{move:bestPv[0],brilliant:!!items?.[0]?.brilliant}, {move:bestPv[1],brilliant:false}]
      : (items||[]).slice(0,2).map(item=>({move:item.line?.pv?.[0],brilliant:!!item.brilliant}));
    const defs=document.createElementNS("http://www.w3.org/2000/svg","defs");
    colors.forEach((color,i)=>{
      const marker=document.createElementNS("http://www.w3.org/2000/svg","marker");
      marker.setAttribute("id","mateit-arrow-head-"+i);marker.setAttribute("markerWidth","3");marker.setAttribute("markerHeight","3");
      marker.setAttribute("refX","1.5");marker.setAttribute("refY","1.5");marker.setAttribute("orient","auto");
      const head=document.createElementNS("http://www.w3.org/2000/svg","path");
      head.setAttribute("d","M0,0 L0,3 L3,1.5 z");head.setAttribute("fill",color);marker.appendChild(head);defs.appendChild(marker);
    });
    svg.appendChild(defs);
    arrows.slice(0,2).forEach((item,i)=>{
      const move=item.move;
      if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move||""))return;
      const color=colors[i],from=squarePoint(move.slice(0,2),flipped),to=squarePoint(move.slice(2,4),flipped);
      const line=document.createElementNS("http://www.w3.org/2000/svg","line");
      line.setAttribute("x1",from.x+.5);line.setAttribute("y1",from.y+.5);line.setAttribute("x2",to.x+.5);line.setAttribute("y2",to.y+.5);
      line.setAttribute("stroke",color);line.setAttribute("stroke-width",i===0?".17":".14");line.setAttribute("opacity",".96");
      line.setAttribute("stroke-linecap","round");line.setAttribute("marker-end","url(#mateit-arrow-head-"+i+")");svg.appendChild(line);
      if(item.brilliant) {
        const badge=document.createElementNS("http://www.w3.org/2000/svg","text");
        badge.setAttribute("x",to.x+.62);badge.setAttribute("y",to.y+.28);badge.setAttribute("fill","#10b99a");
        badge.setAttribute("stroke","#052e2b");badge.setAttribute("stroke-width",".07");badge.setAttribute("paint-order","stroke");
        badge.setAttribute("font-size",".62");badge.setAttribute("font-weight","900");badge.setAttribute("text-anchor","middle");
        badge.textContent="!!";svg.appendChild(badge);
      }
    });
    if(getComputedStyle(boardEl).position==="static")boardEl.style.position="relative";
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
    const all=list?(lichess?$$(".move",list):$$("[data-node], .node, [data-ply], [data-move], [class*=move-item], [class*=MoveItem]",list)):[];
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
  // Chess.com can update custom-element board internals without producing a
  // mutation visible to the document-level observer. Poll the board as a
  // fallback so each completed move is picked up and re-analysed.
  const boardPoll=setInterval(()=>{if(document.visibilityState!=="hidden")schedule();},300);
  window.addEventListener("pagehide",()=>{observer.disconnect();clearInterval(boardPoll);clearTimeout(analysisTimer);stopSearch();engine?.disconnect();clearArrows();},{once:true});
})();