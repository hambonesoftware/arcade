// Best times, kept in this browser. Lower is better. Pure apart from the storage handed in.
// Keep records from the shorter course intact under the old key.
import {LAP} from './route.js';
const KEY='repo-rally-best-v1-'+LAP;
const good=n=>Number.isFinite(n)&&n>0;
export function loadBest(store){
 let saved=null;
 try{saved=JSON.parse(store.getItem(KEY));}catch{}
 const best={};
 for(const kind of ['rally','free'])for(const name of ['run','loop'])
  if(good(saved?.[kind]?.[name]))(best[kind]??={})[name]=saved[kind][name];
 return best;
}
// Keeps `time` if it beats the best so far. Returns whether it did and what it had to beat.
export function record(store,best,kind,name,time){
 const before=best[kind]?.[name]??null;
 if(!good(time)||before!==null&&time>=before)return {isBest:false,before};
 (best[kind]??={})[name]=time;
 try{store.setItem(KEY,JSON.stringify(best));}catch{}      // private windows may refuse; the run still counts
 return {isBest:true,before};
}
export function timeText(seconds){
 const tenths=Math.round(seconds*10),s=Math.floor(tenths/10);
 return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+'.'+tenths%10;
}
