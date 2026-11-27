// Server-only puzzle generator ported from Arrow Escape V9.9.
import { randomBytes } from 'node:crypto';
const dirs=[[1,0],[0,1],[-1,0],[0,-1]];
const key=(x,y)=>`${x},${y}`;
// Board silhouettes for early levels. Coordinates are normalized to [-1,1], y grows downward.
export const SHAPES=['diamond','heart','star','triangle','hexagon','circle','cross'];
function starPoly(){const pts=[];for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?.56:1.1;pts.push([r*Math.cos(a),r*Math.sin(a)+.1]);}return pts;}
const STAR=starPoly();
function inPoly(pts,x,y){let c=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const [xi,yi]=pts[i],[xj,yj]=pts[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;}return c;}
export function inShape(name,X,Y){
 const ax=Math.abs(X),ay=Math.abs(Y);
 switch(name){
  case 'diamond':return ax+ay<=1.02;
  case 'circle':return X*X+Y*Y<=1.02;
  case 'triangle':return Y<=.92&&ax<=(Y+1.02)/1.94;
  case 'hexagon':return ay<=.9&&ax+ay*.55<=1.02;
  case 'cross':return ax<=.4||ay<=.4;
  case 'heart':return (X+.48)**2+(Y+.4)**2<=.27||(X-.48)**2+(Y+.4)**2<=.27||(Y>=-.4&&Y<=.98&&ax<=(.98-Y)*.74);
  case 'star':return inPoly(STAR,X,Y);
  default:return true;
 }
}
// Levels 1-99 always use a silhouette; 100-199 every third level; 200+ full grid.
export function shapeFor(level){if(level<100)return SHAPES[(level-1)%SHAPES.length];if(level<200&&level%3===0)return SHAPES[(level/3)%SHAPES.length];return null;}
function random(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function generate(level, aspect=1.8, mode="hard", seed=level*937+5489){
 const rng=random(seed);let h= mode==="easy"?Math.min(22,12+2*Math.floor((level-1)/60)):mode==="medium"?Math.min(30,16+2*Math.floor((level-1)/35)):Math.min(38,20+2*Math.floor((level-1)/20)), w=Math.max(mode==="easy"?6:12,2*Math.round(h*aspect/2)), pairs=new Map(), remaining=new Set(), pieces=[];
 const shape=shapeFor(level);
 if(shape){w=h={easy:Math.min(20,12+2*Math.floor(level/25)),medium:Math.min(26,14+2*Math.floor(level/20)),hard:Math.min(32,16+2*Math.floor(level/12))}[mode]??14;}
 const inside=(x,y)=>x>=0&&y>=0&&x<w&&y<h;
 const pair=(a,b)=>{const ka=key(...a),kb=key(...b);pairs.set(ka,b);pairs.set(kb,a);remaining.add(ka);remaining.add(kb);};
 // Random domino tiling: every cell is paired, so no isolated holes can remain.
 if(shape){
  // Cell-level silhouette: maximum random domino matching (Kuhn) inside the shape; only unmatched cells are dropped.
  const N=w,inM=(x,y)=>x>=0&&y>=0&&x<N&&y<N&&inShape(shape,(x+.5-N/2)/(N/2),(y+.5-N/2)/(N/2));
  const mate=new Map(),nb=(x,y)=>{const o=dirs.map(([u,v])=>[x+u,y+v]).filter(([a,b])=>inM(a,b));for(let i=o.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[o[i],o[j]]=[o[j],o[i]];}return o;};
  const tryCell=(x,y,seen)=>{for(const c of nb(x,y)){const k=key(...c);if(seen.has(k))continue;seen.add(k);const m=mate.get(k);if(!m||tryCell(...m,seen)){mate.set(k,[x,y]);return true;}}return false;};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if((x+y)%2===0&&inM(x,y))tryCell(x,y,new Set());
  for(const [k,[x,y]] of mate)pair([x,y],k.split(",").map(Number));
 }else for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){if(rng()<.5){pair([x,y],[x+1,y]);pair([x,y+1],[x+1,y+1]);}else{pair([x,y],[x,y+1]);pair([x+1,y],[x+1,y+1]);}}
 const cells=remaining.size;
 const mask=shape?Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>remaining.has(key(x,y))?'1':'0').join('')):null;
 const clear=(x,y,dx,dy)=>{for(let a=x+dx,b=y+dy;inside(a,b);a+=dx,b+=dy)if(remaining.has(key(a,b)))return false;return true;};
 const take=(p)=>remaining.delete(key(...p));
 while(remaining.size){
  const candidates=[];
  for(const k of remaining){const [x,y]=k.split(',').map(Number), b=pairs.get(k), dx=x-b[0],dy=y-b[1];if(clear(x,y,dx,dy))candidates.push({head:[x,y],b,dx,dy});}
  if(!candidates.length)throw Error('No exposed domino');
  const {head,b,dx,dy}=candidates[Math.floor(rng()*candidates.length)];
  const path=[head,b];take(head);take(b);let tail=b;
  const max=6+2*Math.floor(rng()*(7+Math.min(8,Math.floor(level/5))));
  while(path.length<max){const choices=[];for(const [u,v] of dirs){const a=[tail[0]+u,tail[1]+v],k=key(...a);if(remaining.has(k))choices.push([a,pairs.get(k)]);}if(!choices.length)break;
   const [a,c]=choices[Math.floor(rng()*choices.length)];path.push(a,c);take(a);take(c);tail=c;
  }
  path.reverse();pieces.push({id:pieces.length,path,dx,dy});
 }
 const gates=[];
 // Some silhouette levels (every 4th, from level 8) also get a few light locks.
 const lockShape=!!shape&&level>=8&&level%4===0;
 if(level>=200||lockShape){
  // Every gate has a unique edge, and all prerequisite arrows precede its first user in the witness solution.
  const edge=(x,y,u,v)=>[key(x,y),key(u,v)].sort().join('|');
  const options=new Map();
  for(const p of pieces){let [x,y]=p.path.at(-1);while(inside(x,y)){let u=x+p.dx,v=y+p.dy,k=edge(x,y,u,v);if(!options.has(k))options.set(k,{edge:k,x,y,u,v,first:p.id});x=u;y=v;}}
  const used=new Set();for(const p of pieces)for(let i=1;i<p.path.length;i++)used.add(edge(...p.path[i-1],...p.path[i]));
  const pool=[...options.values()].filter(g=>g.first>=2&&!used.has(g.edge));
  const factor=level<200?.12:level<300?.08+.17*(level-200)/99:.925+.275*(level-300)/100;
  const count=Math.min(pool.length,Math.max(1,Math.round(pieces.length*factor*({easy:.25,medium:.55,hard:1}[mode]))));
  const initial=new Set(); const occupied=new Map();for(const p of pieces)for(const c of p.path)occupied.set(key(...c),p.id);
  for(const p of pieces){let [x,y]=p.path.at(-1),clear=true;while(inside(x+=p.dx,y+=p.dy)){const o=occupied.get(key(x,y));if(o!==undefined&&o!==p.id){clear=false;break;}}if(clear)initial.add(p.id);}
  const add=(g)=>{g.id=gates.length+1;const depth=level<250?1:level<300?2:mode==="easy"?2:mode==="medium"?3:level>=350?4:3;const owners=new Set([g.first-1]);while(owners.size<Math.min(depth,g.first)){owners.add(Math.floor(rng()*g.first));}g.owners=[...owners];g.pending=new Set(g.owners);gates.push(g);for(const o of owners)(pieces[o].keys??=[]).push(g.id);};
  // Prioritize blocking initially exposed arrows, leaving at most the first two witness moves unblocked.
  for(const id of initial){if(level<300||mode!=="hard"||id<2||gates.length>=count)continue;const i=pool.findIndex(g=>g.first===id);if(i>=0)add(pool.splice(i,1)[0]);}
  while(gates.length<count&&pool.length){add(pool.splice(Math.floor(rng()*pool.length),1)[0]);}
 }

 return {w,h,pieces,gates,cells,shape,mask};
}
export const edgeKey=(x,y,u,v)=>[key(x,y),key(u,v)].sort().join("|");

export function createBoard(level, aspect, mode) {
 const seed=randomBytes(4).readUInt32LE();
 const b=generate(level,aspect,mode,seed);
 // Original IDs reveal the witness solution. Replace them before exposing geometry.
 const ids=new Map(b.pieces.map(p=>[p.id,randomBytes(12).toString('hex')]));
 const pieces=b.pieces.map(p=>({...p,id:ids.get(p.id)}));
 for(const g of b.gates){g.pending=new Set([...g.pending].map(id=>ids.get(id)));delete g.owners;delete g.first;}
 // Shuffle presentation order as well. No seed or solution is returned.
 for(let i=pieces.length-1;i>0;i--){const j=randomBytes(4).readUInt32LE()%(i+1);[pieces[i],pieces[j]]=[pieces[j],pieces[i]];}
 return {...b,pieces};
}
function occupancy(active){const cells=new Map();for(const q of active.values())for(const [x,y] of q.path)cells.set(key(x,y),q.id);return cells;}
export function blocker(p,active,gates,board,cells=occupancy(active)){
 let [x,y]=p.path.at(-1);while(x>=0&&x<board.w&&y>=0&&y<board.h){const u=x+p.dx,v=y+p.dy,g=gates.get(edgeKey(x,y,u,v));if(g)return {gate:g.id,x:(x+u)/2,y:(y+v)/2};if(cells.has(key(u,v))&&cells.get(key(u,v))!==p.id)return {id:cells.get(key(u,v)),x:u,y:v};x=u;y=v;}return null;
}
export function findMovable(s){const cells=occupancy(s.active);return [...s.active.values()].find(p=>!blocker(p,s.active,s.gates,s.board,cells));}
export function publicState(s,now=Date.now()){const elapsedMs=s.startedAt?Math.max(0,(s.finishedAt??now)-s.startedAt):0;return {elapsedMs,limitMs:s.limitMs??0,timedOut:!!s.timedOut,id:s.id,revision:s.revision,level:s.level,mode:s.mode,w:s.board.w,h:s.board.h,mask:s.board.mask??null,total:s.board.pieces.length,pieces:[...s.active.values()].map(({id,path,dx,dy,keys})=>({id,path,dx,dy,keys})),gates:[...s.gates.values()].map(({id,x,y,u,v,pending})=>({id,x,y,u,v,count:pending.size})),hearts:s.hearts,hints:s.hints,mistakes:s.mistakes,status:s.status};}
export function createSession(owner,level,mode,aspect){const board=createBoard(level,aspect,mode);const limit={easy:5,medium:3,hard:1}[mode];return {id:randomBytes(24).toString('hex'),owner,level,mode,board,active:new Map(board.pieces.map(p=>[p.id,p])),gates:new Map(board.gates.map(g=>[g.edge,g])),hearts:limit,hints:limit,mistakes:0,revision:0,status:'playing',lastAction:0,updatedAt:Date.now()};}
export function applyAction(s,action,arrowId){
 if(s.status!=='playing')throw new Error('Game finished');
 if(action==='hint'){
  if(!s.hints)throw new Error('No hints left');
  const p=findMovable(s);if(!p)throw new Error('No valid move');s.hints--;s.revision++;return {hintId:p.id};
 }
 if(action!=='move')throw new Error('Invalid action');
 const p=s.active.get(arrowId);if(!p)throw new Error('Unknown arrow');
 const hit=blocker(p,s.active,s.gates,s.board);
 if(hit){s.hearts--;s.mistakes++;if(!s.hearts)s.status='lost';}
 else{s.active.delete(p.id);for(const [k,g] of s.gates)if(g.pending.delete(p.id)&&!g.pending.size)s.gates.delete(k);if(!s.active.size)s.status='won';}
 s.revision++;return {hit,removed:!hit};
}
