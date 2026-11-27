// Single-process development store. Replace with Redis + atomic transactions for horizontal scaling.
import { createSession, applyAction, publicState } from './engine.mjs';
const STORE=Symbol.for('arrow-escape.sessions.v10');
const sessions=globalThis[STORE]??=new Map();
const TTL=2*60*60*1000, MAX=500;
export class GameError extends Error {constructor(status,message){super(message);this.status=status;}}
export function transact(owner,body,now=Date.now(),opts={}){
 for(const [k,s] of sessions)if(now-s.updatedAt>TTL)sessions.delete(k);
 if(!body||typeof body!=='object'||Array.isArray(body))throw new GameError(400,'Invalid request');
 let s=sessions.get(owner);
 if(body.action==='start'){
  const {level,mode,aspect}=body;
  if(!Number.isInteger(level)||level<1||level>400||!['easy','medium','hard'].includes(mode)||typeof aspect!=='number'||!Number.isFinite(aspect))throw new GameError(400,'Invalid level or mode');
  if(s&&now-s.updatedAt<300)throw new GameError(429,'Please wait before starting again');
  if(!s&&sessions.size>=MAX)throw new GameError(503,'Server busy');
  const ratio=mode==='easy'?9/16:Math.max(.45,Math.min(4,aspect));
  const signature=b=>JSON.stringify(b.pieces.map(p=>JSON.stringify(p.path)).sort());
  const previous=s&&s.level===level&&s.mode===mode?signature(s.board):null;
  let next;do{next=createSession(owner,level,mode,ratio);}while(previous&&signature(next.board)===previous);
  s=next;s.updatedAt=now;s.startedAt=now;s.limitMs=Number.isInteger(opts.limitMs)&&opts.limitMs>0?opts.limitMs:0;s.player=opts.player??null;sessions.set(owner,s);return {state:publicState(s,now)};
 }
 if(!s||body.id!==s.id)throw new GameError(404,'Game session expired or replaced');
 let expired=false;
 if(s.status==='playing'&&s.limitMs&&now-s.startedAt>s.limitMs){s.status='lost';s.timedOut=true;s.finishedAt=now;s.updatedAt=now;expired=true;}
 if(body.action==='state')return {state:publicState(s,now)};
 if(expired)return {state:publicState(s,now),result:{timeout:true}};
 if(!['move','hint'].includes(body.action))throw new GameError(400,'Invalid action');
 if(body.revision!==s.revision)throw new GameError(409,'State changed; refresh before playing');
 if(now-s.lastAction<140)throw new GameError(429,'Too many actions');
 if(body.action==='move'&&(typeof body.arrowId!=='string'||!/^[a-f0-9]{24}$/.test(body.arrowId)))throw new GameError(400,'Invalid arrow');
 let result;try{result=applyAction(s,body.action,body.arrowId);}catch(e){throw new GameError(400,e.message);}
 s.lastAction=now;s.updatedAt=now;if(s.status!=='playing')s.finishedAt=now;return {state:publicState(s,now),result};
}
const replacer=(k,v)=>v instanceof Map?{__map:[...v]}:v instanceof Set?{__set:[...v]}:v;
const reviver=(k,v)=>v&&typeof v==='object'?(v.__map?new Map(v.__map):v.__set?new Set(v.__set):v):v;
// Serialized in-progress session for persistence (server-side only; never sent to clients).
export function snapshot(owner){const s=sessions.get(owner);return s&&s.status==='playing'?JSON.stringify(s,replacer):null;}
// Resume the live session (same player) or restore a saved one. Idle time is not counted.
export function resume(owner,player,saved,now=Date.now()){
 let s=sessions.get(owner);
 if(!(s&&s.status==='playing'&&s.player===player)){
  s=null;
  if(typeof saved==='string'&&saved.length<4e6){try{s=JSON.parse(saved,reviver);}catch{s=null;}}
  if(!s||s.status!=='playing'||s.player!==player||!(s.active instanceof Map)||!(s.gates instanceof Map)||typeof s.id!=='string'||!Number.isFinite(s.startedAt))return null;
  if(!sessions.has(owner)&&sessions.size>=MAX)throw new GameError(503,'Server busy');
  s.owner=owner;sessions.set(owner,s);
 }
 const used=Math.max(0,(s.updatedAt??now)-s.startedAt);
 s.startedAt=now-used;s.updatedAt=now;s.lastAction=0;
 return {state:publicState(s,now)};
}
