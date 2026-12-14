import { UciAnalysis } from "./analysis/uci-analysis.js";
import { renderFenBoard, renderVariationLines } from "./analysis/variation-explorer.js";
import { buildReplay, analyseReplay } from "./analysis/game-review.js";
import { Chess } from "./vendor/chess.js";

const $ = id => document.getElementById(id);
const status=$("engineStatus");
let engine=null, ready=false, active=false, latestLines=[];
let replay=null, reviewed=[], selectedPly=0, reviewEngine=null, reviewReady=false, reviewRunning=false, reviewCancelRequested=false;
function setMessage(message){$("message").textContent=message;}
function startEngine(){
  if(engine)return;
  try{
    const worker=new Worker(chrome.runtime.getURL("engine/stockfish.js"));
    engine=new UciAnalysis(worker);
    engine.onUpdate(event=>{
      if(event.type==="ready"){ready=true;status.textContent="ENGINE · READY";status.style.color="#b5ef54";$("analyse").disabled=false;setMessage("Stockfish is ready. Paste a FEN and analyse.");}
      if(event.type==="line")renderLines(event.lines);
      if(event.type==="complete"){active=false;$("stop").disabled=true;$("analyse").disabled=false;setMessage("Analysis complete. Select a candidate line to explore it on the board.");}
    });
    status.textContent="ENGINE · LOADING";$("analyse").disabled=true;
    worker.addEventListener("error",e=>{status.textContent="ENGINE · ERROR";setMessage("Stockfish worker failed to load: "+(e.message||"unknown worker error"));});
  }catch(error){status.textContent="ENGINE · ERROR";setMessage("Could not start Stockfish: "+error.message);}
}
function formatScore(score){if(!score)return"—";if(score.type==="mate")return"M"+score.value;const n=score.value/100;return(n>0?"+":"")+n.toFixed(2);}
function renderLines(lines){
  latestLines=lines||[];if(!latestLines.length)return;
  const top=latestLines[0];$("eval").textContent=formatScore(top.score);$("depthOut").textContent=String(top.depth||"—");
  if(top.pv?.length)$("best").textContent=top.pv[0];$("reply").textContent=top.pv?.[1]||"—";
  renderVariationLines(latestLines,$("lines"),selection=>{
    const fen=$("fen").value.trim();const board=new Chess(fen);
    for(let i=0;i<=selection.ply;i++){const u=selection.pv[i];if(!u)break;const move=board.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]});if(!move)break;}
    $("fen").value=board.fen();renderFenBoard(board.fen(),$("boardPreview"));
    $("selectedVariation").textContent="Showing "+selection.move+" from line "+(selection.line+1)+". Move sequence copied if clipboard permission is available.";
    navigator.clipboard?.writeText(selection.pv.slice(0,selection.ply+1).join(" "));
  });
}
$("analyse").addEventListener("click",()=>{
  if(!engine||!ready){startEngine();setMessage("Waiting for Stockfish to initialise…");return;}
  const fen=$("fen").value.trim();if(fen.split(/\s+/).length!==6){setMessage("Enter a complete six-field FEN.");return;}
  try{renderFenBoard(fen,$("boardPreview"));$("reply").textContent="…";active=true;$("best").textContent="…";$("eval").textContent="…";$("depthOut").textContent="…";$("analyse").disabled=true;$("stop").disabled=false;setMessage("Searching position…");engine.analyseFen(fen,{depth:Number($("depth").value),multiPV:Number($("multipv").value)});}
  catch(error){active=false;$("analyse").disabled=false;$("stop").disabled=true;setMessage("Analysis failed: "+error.message);}
});
$("stop").addEventListener("click",()=>{if(engine&&active){engine.stop();active=false;$("stop").disabled=true;$("analyse").disabled=false;setMessage("Search stopped.");}});
function renderMoveList(){
  $("moves").replaceChildren();
  replay.history.forEach((move,index)=>{
    const b=document.createElement("button");b.className="move";b.textContent=(move.color==="w"?(Math.floor(index/2)+1)+". ":"")+move.san;b.addEventListener("click",()=>selectPly(index+1));$("moves").append(b);
  });
  $("moveCount").textContent=String(replay.history.length);$("whiteName").textContent=replay.headers.White||"—";$("blackName").textContent=replay.headers.Black||"—";
  $("prevMove").disabled=true;$("nextMove").disabled=!replay.history.length;
  $("reviewStatus").textContent="Legal PGN loaded · "+replay.history.length+" plies · "+(replay.opening?"Recognised line: "+replay.opening:"Opening not in the small local reference list.");
  $("reviewMoves").innerHTML='<div class="empty">Click Analyse every move to run Stockfish against each position.</div>';
  selectedPly=0;$("fen").value=replay.startFen;renderFenBoard(replay.startFen,$("boardPreview"));
}
function selectPly(ply){
  if(!replay)return;selectedPly=Math.max(0,Math.min(replay.history.length,ply));
  const position=replay.positions[selectedPly];$("fen").value=position.fen;renderFenBoard(position.fen,$("boardPreview"));
  $("prevMove").disabled=selectedPly===0;$("nextMove").disabled=selectedPly===replay.history.length;
  [...$("reviewMoves").querySelectorAll(".review-move")].forEach((el,i)=>el.classList.toggle("active",i===selectedPly-1));
}
$("loadPgn").addEventListener("click",()=>{
  try{replay=buildReplay($("pgn").value);reviewed=[];renderMoveList();setMessage("PGN replayed legally. Analyse moves when ready.");}
  catch(error){$("reviewStatus").textContent=error.message;setMessage("PGN import failed: "+error.message);}
});
$("clearPgn").addEventListener("click",()=>{
  $("pgn").value="";$("moves").innerHTML='<div class="empty">Your imported moves will appear here.</div>';$("moveCount").textContent="0";$("whiteName").textContent="—";$("blackName").textContent="—";$("reviewMoves").innerHTML='<div class="empty">No analysed moves yet.</div>';$("reviewStatus").textContent="Import a PGN to begin.";replay=null;reviewed=[];
});
$("prevMove").addEventListener("click",()=>selectPly(selectedPly-1));
$("nextMove").addEventListener("click",()=>selectPly(selectedPly+1));
function getReviewEngine(){
  if(reviewEngine)return Promise.resolve(reviewEngine);
  return new Promise((resolve,reject)=>{
    try{
      const worker=new Worker(chrome.runtime.getURL("engine/stockfish.js"));
      reviewEngine=new UciAnalysis(worker);
      const off=reviewEngine.onUpdate(event=>{if(event.type==="ready"){reviewReady=true;off();resolve(reviewEngine);}});
      worker.addEventListener("error",e=>reject(new Error("Review engine worker failed: "+(e.message||"unknown error"))));
    }catch(error){reject(error);}
  });
}
function renderReviewRows(rows){
  $("reviewMoves").replaceChildren();
  rows.forEach((row,index)=>{
    const b=document.createElement("button");b.className="review-move"+(index===selectedPly-1?" active":"");
    const grade=document.createElement("span");grade.className="grade";grade.textContent=row.classification.symbol;
    const move=document.createElement("span");move.textContent=(row.color==="w"?(Math.floor(index/2)+1)+". ":"")+row.san;
    const detail=document.createElement("small");detail.textContent=row.classification.label.toUpperCase()+" · "+(row.classification.centipawnLoss==null?"unrated":Math.round(row.classification.centipawnLoss)+" cp")+" · reply "+(row.opponentReply||"—");
    b.append(grade,move,detail);b.title=row.classification.title;b.addEventListener("click",()=>selectPly(index+1));$("reviewMoves").append(b);
  });
}
$("reviewGame").addEventListener("click",async()=>{
  if(!replay||!replay.history.length){$("reviewStatus").textContent="Import a legal PGN first.";return;}
  if(reviewRunning)return;
  reviewRunning=true;reviewCancelRequested=false;$("reviewGame").disabled=true;$("stopReview").disabled=false;$("reviewStatus").textContent="Starting dedicated review engine…";
  try{
    const worker=await getReviewEngine();
    const partialRows=[];
    reviewed=await analyseReplay(replay,worker,{depth:Number($("reviewDepth").value),shouldCancel:()=>reviewCancelRequested,
      onProgress:p=>{$("reviewStatus").textContent="Analysing ply "+p.current+" / "+p.total+" · "+p.phase+" (depth "+$("reviewDepth").value+")";$("reviewProgress").style.width=(((p.current-1+(p.phase==="Played move"?0.5:0))/p.total)*100)+"%";},
      onMove:(row,index)=>{partialRows.push(row);renderReviewRows(partialRows);}
    });
    renderReviewRows(reviewed);$("reviewProgress").style.width="100%";$("reviewStatus").textContent="Review complete · "+reviewed.length+" moves scored. Select any move to inspect its resulting position.";
  }catch(error){$("reviewStatus").textContent=reviewCancelRequested?"Review cancelled.":("Review stopped: "+error.message);}
  finally{reviewRunning=false;$("reviewGame").disabled=false;$("stopReview").disabled=true;}
});
startEngine();
$("stopReview").addEventListener("click",()=>{if(reviewRunning){reviewCancelRequested=true;$("reviewStatus").textContent="Stopping after the current engine search…";reviewEngine?.stop();}});
