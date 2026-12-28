(() => {
  "use strict";
  // Minimal live practice overlay: evaluation bar plus one clearly visible engine arrow.
  const BOARD = "wc-chess-board, chess-board, cg-board";
  const LIST = "wc-move-list, wc-simple-move-list, wc-vertical-move-list, .moves, .analyse__moves, [class*=move-list], [class*=MoveList], [data-testid*=move-list], [data-cy*=move-list]";
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => [...r.querySelectorAll(s)];
  let boardEl=null, latestFen="", engine=null, engineReady=false;
  let searchToken=0, analysisTimer=0, latestScore=null, flipped=false;
  let barRoot=null, lastBoardRect="", enabled=true, toggleRoot=null, emptyRetryFen="", emptyRetries=0;

  const style=document.createElement("style");
  style.id="mateit-eval-bar-style";
  style.textContent=`
    #sf-panel,#sf-svg-layer,#mateit-move-markers,.mateit-move-mark{display:none!important}
    #mateit-enable-panel{position:fixed;top:12px;right:12px;z-index:2147483647;display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid #ffffff30;border-radius:8px;background:#17191fee;color:#f8fafc;font:600 12px/1 system-ui,sans-serif;box-shadow:0 3px 12px #0005;backdrop-filter:blur(8px);pointer-events:auto}
    #mateit-enable-panel input{width:14px;height:14px;margin:0;accent-color:#22c55e}
    #mateit-enable-panel[hidden]{display:none!important}\n    #mateit-eval-bar{position:fixed;z-index:2147483646;display:flex;flex-direction:column;align-items:center;gap:4px;pointer-events:none;font:700 11px/1.1 system-ui,sans-serif;color:#f8fafc;text-shadow:0 1px 2px #000}
    #mateit-eval-meter{position:relative;width:14px;min-height:80px;overflow:hidden;border:1px solid #777;border-radius:2px;background:#171717;box-shadow:0 1px 5px #0008}
    #mateit-eval-black{position:absolute;top:0;left:0;right:0;background:#292929;transition:height .28s ease-out}
    #mateit-eval-white{position:absolute;bottom:0;left:0;right:0;background:#f7f7f7;transition:height .28s ease-out}\n    #mateit-engine-arrows{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;z-index:20!important;pointer-events:none!important;overflow:visible}\n    #mateit-engine-arrows line{opacity:0;transition:opacity .16s ease-out}\n    #mateit-engine-arrows line.mateit-arrow-visible{opacity:.94}
    #mateit-eval-score{min-width:34px;text-align:center;white-space:nowrap;color:#fff;font-variant-numeric:tabular-nums}
  `;
  (document.head||document.documentElement).appendChild(style);

  function ensureToggle(){
    if(toggleRoot?.isConnected)return toggleRoot;
    toggleRoot=document.createElement("label");
    toggleRoot.id="mateit-enable-panel";
    toggleRoot.innerHTML='<span>Enable</span><input id="mateit-enable-checkbox" type="checkbox" checked aria-label="Enable practice analysis">';
    toggleRoot.querySelector("input").addEventListener("change",event=>{
      enabled=event.target.checked;
      if(!enabled){clearTimeout(analysisTimer);stopSearch();clearArrow();if(barRoot)barRoot.style.display="none";}
      else {emptyRetries=0;emptyRetryFen="";schedule();}
    });
    (document.body||document.documentElement).appendChild(toggleRoot);
    return toggleRoot;
  }
  function ensureBar(){
    if(barRoot?.isConnected)return barRoot;
    barRoot=document.createElement("div");
    barRoot.id="mateit-eval-bar";
    barRoot.innerHTML='<div id="mateit-eval-meter"><div id="mateit-eval-black"></div><div id="mateit-eval-white"></div></div><div id="mateit-eval-score">0.00</div>';
    (document.body||document.documentElement).appendChild(barRoot);
    return barRoot;
  }
  function positionBar(){
    if(!boardEl?.isConnected){if(barRoot)barRoot.style.display="none";return;}
    const rect=boardEl.getBoundingClientRect();
    if(!rect.width||!rect.height){if(barRoot)barRoot.style.display="none";return;}
    const root=ensureBar();
    root.style.display="flex";
    root.style.left=Math.max(2,Math.min(window.innerWidth-42,rect.right+7))+"px";
    root.style.top=Math.max(2,rect.top)+"px";
    const meter=$("#mateit-eval-meter",root);
    meter.style.height=Math.max(80,Math.min(rect.height,window.innerHeight-8))+"px";
    root.style.maxHeight=Math.max(80,Math.min(rect.height,window.innerHeight-8))+"px";
    lastBoardRect=[rect.left,rect.top,rect.width,rect.height,window.innerWidth,window.innerHeight].join(":");
  }
  function showEvaluation(score, fen){
    latestScore=score;
    const fields=(fen||latestFen).split(/\s+/);
    const side=fields[1]||"w";
    let whiteScore=score;
    if(typeof whiteScore!=="number"){whiteScore=0;}
    if(side==="b")whiteScore=-whiteScore;
    const whiteShare=Math.max(3,Math.min(97,50+50*Math.tanh(whiteScore/3.5)));
    const root=ensureBar();
    const black=$("#mateit-eval-black",root), white=$("#mateit-eval-white",root);
    black.style.height=(100-whiteShare)+"%";
    white.style.height=whiteShare+"%";
    $("#mateit-eval-score",root).textContent=(whiteScore>0?"+":"")+whiteScore.toFixed(2);
    positionBar();
  }
  function clearArrow(){ $("#mateit-engine-arrows")?.remove(); }
  function drawArrow(move){
    if(!boardEl||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move||"")){clearArrow();return;}
    clearArrow();
    const wrap=boardEl.closest(".board-layout")||boardEl.parentElement;
    flipped=!!(boardEl.classList.contains("flipped")||boardEl.classList.contains("orientation-black")||wrap?.classList.contains("flipped")||wrap?.classList.contains("orientation-black"));
    const point=square=>{const file=square.charCodeAt(0)-97,rank=Number(square[1])-1;return flipped?{x:7-file,y:rank}:{x:file,y:7-rank};};
    const from=point(move.slice(0,2)),to=point(move.slice(2,4));
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.id="mateit-engine-arrows";svg.setAttribute("viewBox","0 0 8 8");svg.setAttribute("preserveAspectRatio","none");
    const defs=document.createElementNS("http://www.w3.org/2000/svg","defs");
    const marker=document.createElementNS("http://www.w3.org/2000/svg","marker");
    marker.id="mateit-arrow-head";marker.setAttribute("markerWidth","3");marker.setAttribute("markerHeight","3");marker.setAttribute("refX","1.5");marker.setAttribute("refY","1.5");marker.setAttribute("orient","auto");
    const head=document.createElementNS("http://www.w3.org/2000/svg","path");head.setAttribute("d","M0,0 L0,3 L3,1.5 z");head.setAttribute("fill","#22c55e");marker.appendChild(head);defs.appendChild(marker);svg.appendChild(defs);
    const line=document.createElementNS("http://www.w3.org/2000/svg","line");
    line.setAttribute("x1",from.x+.5);line.setAttribute("y1",from.y+.5);line.setAttribute("x2",to.x+.5);line.setAttribute("y2",to.y+.5);
    line.setAttribute("stroke","#22c55e");line.setAttribute("stroke-width",".17");line.setAttribute("stroke-linecap","round");line.setAttribute("marker-end","url(#mateit-arrow-head)");
    svg.appendChild(line);
    if(getComputedStyle(boardEl).position==="static")boardEl.style.position="relative";
    boardEl.appendChild(svg);
    requestAnimationFrame(()=>line.classList.add("mateit-arrow-visible"));
  }
  function scoreValue(score){const n=Number(score);return Number.isFinite(n)?n:null;}
  function practiceLine(lines){
    if(!Array.isArray(lines)||!lines.length)return null;
    const best=scoreValue(lines[0].score);
    if(best===null)return lines[0];
    const softer=lines.slice(1).filter(line=>{const score=scoreValue(line.score);const loss=best-score;return score!==null&&loss>=.15&&loss<=.65;});
    if(!softer.length)return lines[0];
    return softer[Math.floor(Math.random()*Math.min(2,softer.length))];
  }
  function parseScore(value){
    const raw=String(value||"");
    const mate=raw.match(/^([+-]?)M(\d+)$/i);
    if(mate){const sign=mate[1]==="-"?-1:1;return sign*(10-Math.min(9,Number(mate[2])));}
    const n=Number(raw);
    return Number.isFinite(n)?n:null;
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


  function stopSearch(){
    const previous=searchToken++;
    if(engine&&engineReady){try{engine.postMessage({type:"cancel",id:previous});}catch(_){}}
  }
  function startEngine(){
    if(engine||!boardEl)return;
    chrome.runtime.sendMessage({type:"mateit-open-engine"},response=>{
      if(chrome.runtime.lastError||response?.error)return;
      try{
        engine=chrome.runtime.connect({name:"mateit-engine"});
        engine.onMessage.addListener(message=>{
          if(!message||message.id!==searchToken)return;
          const lines=Array.isArray(message.lines)?message.lines:[];
          const best=lines[0];
          if(!enabled)return;
          if(!best||!best.pv?.[0]){
            if(enabled&&latestFen&&emptyRetryFen===latestFen&&emptyRetries<4){
              emptyRetries++;
              clearTimeout(analysisTimer);
              analysisTimer=setTimeout(()=>{if(enabled&&latestFen)analyse(latestFen);},350+emptyRetries*250);
            }
            return;
          }
          emptyRetryFen="";emptyRetries=0;
          const score=parseScore(best.score);
          if(score!==null)showEvaluation(score,latestFen);
          const pick=practiceLine(lines);
          drawArrow(pick?.pv?.[0]);
        });
        engine.onDisconnect.addListener(()=>{engine=null;engineReady=false;});
        engineReady=true;
        if(latestFen)analyse(latestFen);
      }catch(_){engine=null;engineReady=false;}
    });
  }
  function analyse(fen){
    if(!enabled||!engineReady||!engine||!fen)return;
    stopSearch();
    const id=searchToken;
    engine.postMessage({type:"search",id,fen,limit:{type:"time",value:450}});
  }
  function read(){
    ensureToggle();
    if(!enabled)return;
    const board=$(BOARD);
    if(board!==boardEl){boardEl=board;latestFen="";lastBoardRect="";clearArrow();if(!board)barRoot?.remove();}
    if(!board){if(barRoot)barRoot.style.display="none";return;}
    const list=$$(LIST).find(el=>!el.hidden&&el.getClientRects().length);
    const moveCount=list?(board.matches("cg-board") ? $$(".move",list).length : $$("[data-node], .node, [data-ply], [data-move], [class*=move-item], [class*=MoveItem]",list).length):0;
    const fen=boardFen(board,moveCount);
    if(fen&&fen!==latestFen){
      latestFen=fen;
      emptyRetryFen=fen;emptyRetries=0;
      showEvaluation(0,fen);
      clearArrow();
      clearTimeout(analysisTimer);
      stopSearch();
      analysisTimer=setTimeout(()=>{const current=boardFen(boardEl,moveCount);if(current&&current===latestFen){if(!engine)startEngine();else analyse(current);}},fen.split(/\s+/)[5]==="1"?650:180);
    }
    const rect=board.getBoundingClientRect();
    const signature=[rect.left,rect.top,rect.width,rect.height,window.innerWidth,window.innerHeight].join(":");
    if(signature!==lastBoardRect)positionBar();
  }
  let scheduled=false;
  function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;read();});}
  window.addEventListener("keydown",event=>{
    if(event.key?.toLowerCase()!=="j"||event.repeat||event.ctrlKey||event.metaKey||event.altKey)return;
    const target=event.target;
    if(target?.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName||""))return;
    if(!enabled)return;
    event.preventDefault();
    emptyRetryFen=latestFen;emptyRetries=0;
    clearArrow();
    if(latestFen){if(!engine)startEngine();else analyse(latestFen);}
    else schedule();
  },true);
  const observer=new MutationObserver(schedule);
  observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["class","style","data-fen","fen","data-turn"]});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",schedule,{once:true});else schedule();
  const poll=setInterval(()=>{if(document.visibilityState!=="hidden")schedule();},250);
  window.addEventListener("resize",schedule,{passive:true});
  window.addEventListener("scroll",schedule,{passive:true,capture:true});
  window.addEventListener("pagehide",()=>{observer.disconnect();clearInterval(poll);clearTimeout(analysisTimer);stopSearch();engine?.disconnect();clearArrow();barRoot?.remove();toggleRoot?.remove();},{once:true});
})();