import { Chess } from "../vendor/chess.js";
import { classifyMove } from "./move-classifier.js";

const OPENING_LINES = [
  ["e4","e5","Nf3","Nc6","Bb5"], ["e4","e5","Nf3","Nc6","Bc4"],
  ["e4","c5","Nf3","d6"], ["e4","c6","d4","d5"], ["e4","e6","d4","d5"],
  ["d4","d5","c4","e6"], ["d4","Nf6","c4","g6"], ["Nf3","d5","g3","c5"],
  ["e4","e5","Nf3","Nf6"], ["e4","e5","Nc3","Nf6"]
];

export function buildReplay(pgn) {
  const game = new Chess();
  const ok = game.load_pgn(String(pgn || ""), { sloppy: true });
  if (!ok) throw new Error("PGN could not be parsed. Check the move notation and try again.");
  const headers = game.header();
  const verbose = game.history({ verbose: true });
  for (let i=0;i<verbose.length;i++) game.undo();
  const startFen = game.fen();
  const positions = [{fen:startFen, move:null, ply:0, san:"Start"}];
  const history = [];
  verbose.forEach((move,index) => {
    const beforeFen = game.fen();
    const mover = game.turn();
    const beforeBoard = game.board();
    const made = game.move({from:move.from,to:move.to,promotion:move.promotion});
    if (!made) throw new Error("Illegal move at ply "+(index+1)+": "+move.san);
    const afterFen = game.fen();
    const afterBoard = game.board();
    history.push({ply:index+1, san:made.san, uci:made.from+made.to+(made.promotion||""), color:mover, beforeFen, afterFen, beforeBoard, afterBoard, move:made});
    positions.push({fen:afterFen, move:made, ply:index+1, san:made.san});
  });
  const sans=history.map(x=>x.san);
  const opening=OPENING_LINES.find(line=>sans.length>=4 && sans.slice(0,Math.min(sans.length,line.length)).every((san,i)=>line[i]===san));
  const bookPlies=opening ? Math.min(sans.length,opening.length) : 0;
  return {headers,history,positions,startFen,opening:opening ? opening.join(" ") : (headers.Opening || ""),bookPlies};
}
function material(board,color) {
  const values={p:1,n:3,b:3.25,r:5,q:9,k:0};
  let own=0,opp=0;
  board.flat().forEach(piece=>{if(!piece)return;const v=values[piece.type]||0;if(piece.color===color)own+=v;else opp+=v;});
  return own-opp;
}
function toCp(score) {
  if(!score)return null;
  if(score.type==="mate")return Math.sign(score.value||1)*(100000-Math.abs(score.value)*100);
  return score.value;
}
export function classifyReviewedMove(move,beforeScore,afterScore) {
  if(!beforeScore || !afterScore)return {...classifyMove({}),centipawnLoss:null};
  const best=toCp(beforeScore), after=toCp(afterScore);
  const loss=Math.max(0,best+after);
  const sacrifice=material(move.afterBoard,move.color)-material(move.beforeBoard,move.color);
  const brilliantEvidence=sacrifice<=-2 && loss<=25 && (move.move.captured || move.move.promotion===undefined);
  const classification=classifyMove({centipawnLoss:loss,isForced:false,brilliantEvidence});
  return {...classification,centipawnLoss:loss,sacrifice};
}
export async function analyseReplay(replay,engine,{depth=10,onProgress=()=>{},onMove=()=>{},shouldCancel=()=>false}={}) {
  const results=[];
  for(let i=0;i<replay.history.length;i++){
    if(shouldCancel())throw new Error("Review cancelled.");
    const move=replay.history[i];
    onProgress({current:i+1,total:replay.history.length,phase:"Best move"});
    const before=await analysePosition(engine,move.beforeFen,depth);
    onProgress({current:i+1,total:replay.history.length,phase:"Played move"});
    const after=await analysePosition(engine,move.afterFen,depth);
    if(shouldCancel())throw new Error("Review cancelled.");
    const classified=classifyReviewedMove(move,before,after);
    const bookMove=move.ply<=replay.bookPlies;
    const row={...move,bestScore:before.score,playedScore:after.score,bestLine:before.pv,bestMove:before.pv?.[0]||null,opponentReply:after.pv?.[0]||null,classification:bookMove?{label:"book",symbol:"📖",title:"Recognised opening-book move",centipawnLoss:classified.centipawnLoss}:classified};
    results.push(row);onMove(row,i);
  }
  return results;
}
const POSITION_CACHE=new Map();
function analysePosition(engine,fen,depth){
  const cacheKey=depth+"|"+fen;
  if(POSITION_CACHE.has(cacheKey))return Promise.resolve(POSITION_CACHE.get(cacheKey));
  return new Promise((resolve,reject)=>{
    let done=false;
    const off=engine.onUpdate(event=>{
      if(event.type==="complete"&&!done){done=true;off();const line=(event.lines||[])[0];if(!line){reject(new Error("Engine returned no analysis line."));return;}const result={score:line.score,pv:line.pv||[]};POSITION_CACHE.set(cacheKey,result);if(POSITION_CACHE.size>512)POSITION_CACHE.delete(POSITION_CACHE.keys().next().value);resolve(result);}
    });
    try{engine.analyseFen(fen,{depth,multiPV:1});}catch(error){off();reject(error);}
  });
}
