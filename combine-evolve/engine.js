// Combine & Evolve: a fixed, offline recipe book and a miniature ecology.
import {kinds,things,makes} from './recipes.js';
export const key=(a,b)=>a<b?a+'|'+b:b+'|'+a;
export const hash=s=>{let h=2166136261;for(const c of s){h=Math.imul(h^c.charCodeAt(0),16777619)}return h>>>0};
export const slug=n=>n.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/['.’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const chapters=[['element','Elements'],['sky','Sky & space'],['place','Places'],['life','Body & time'],['plant','Plants'],['fungus','Fungi'],['microbe','Tiny life'],['animal','Animals'],['aquatic','Sea life'],['person','People'],['food','Food'],['thing','Stuff'],['tech','Inventions'],['culture','Culture'],['myth','Myths & legends'],['concept','Ideas']];
export const catalog={},recipes=new Map(),ways={};
const ids=things.map(([icon,name,k])=>{const [type,form='']=kinds[k].split(' '),id=slug(name);catalog[id]={id,name,icon,type,form};return id});
makes.forEach((m,i)=>{ways[ids[i]]=[];for(let j=0;j<m.length;j+=2){const a=ids[m[j]],b=ids[m[j+1]];recipes.set(key(a,b),ids[i]);ways[ids[i]].push([a,b])}});
export const starter=['water','fire','air','earth'];
export const living=x=>['plant','microbe','fungus','animal','aquatic'].includes(x.type);
export const total=ids.length;

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const colors={microbe:'#e58fb0',plant:'#8fb23c',tree:'#6f9a35',flower:'#e4708f',mushroom:'#e0683f',worm:'#d99a7c',fish:'#f0913a',coral:'#ef7f6d',crab:'#d9482f',octopus:'#a95aa0',frog:'#94b83a',lizard:'#8a9e3c',dinosaur:'#b08a4a',dragon:'#c93f2b',bird:'#e9a94f',penguin:'#3a2c3c',mammal:'#b07a4e',cow:'#f1e4d0',insect:'#8a5a3a',bee:'#edb52e',snail:'#c09a68'};
// Animals whose colour everyone knows
const known={sheep:'#f5efe4','black-sheep':'#3b3036','polar-bear':'#f7f4ec','arctic-fox':'#f7f4ec',fox:'#e2702b',tiger:'#ef8b2c',lion:'#dba445',pig:'#f2a0a8','flying-pig':'#f2a0a8','pigs-in-space':'#f2a0a8',elephant:'#9c9196',mammoth:'#7a4c33',rhino:'#938a8c',hippo:'#a07f8a',gorilla:'#3f353a','king-kong':'#3f353a',panda:'#f3efe8',raven:'#2f262e',crow:'#2f262e',flamingo:'#f58aa5',swan:'#fbf7ef',dove:'#fbf7ef',goose:'#f3ede2',yeti:'#f3f0ea','black-cat':'#2f262e','black-widow':'#2b2026',lobster:'#c2321f',shark:'#8d8890',dolphin:'#9a97a6',whale:'#6f6a80',orca:'#2f2a36','moby-dick':'#f4f0ea',unicorn:'#fdf6fb',llamacorn:'#fdf6fb',pegasus:'#fdf6fb',zebra:'#efeae4',reindeer:'#8b5a3a',skunk:'#2f262e',badger:'#5b4a4c',orangutan:'#c9612a',crocodile:'#6f7f3a',chick:'#f6cf3d','rubber-duck':'#f6cf3d',peacock:'#7d4aa0',cthulhu:'#6f8a4a',seal:'#a7989a',walrus:'#9b6a55',beaver:'#7d4f33',koala:'#a89ea0'};
const hot=/lava|fire|dragon|desert|camel|cactus|scorpion|phoenix|cerberus|scarab|solar/,cold=/polar|arctic|snow|penguin|husky|yeti|reindeer|walrus|mammoth|moose|rudolph|christmas|pine/;
export function genomeFor(item){
  const h=hash(item.id),form=item.id==='solar-cow'?'cow':/(^|-)cow$|^bull$/.test(item.id)?'cow':item.form||'microbe',palette=['#cc5f45','#d8a03a','#f2c9d4','#8f4a86','#fff1d6'];
  const ideal=hot.test(item.id)?42:cold.test(item.id)?5:15+h%14,wet=item.type==='aquatic'?90:item.type==='fungus'?78:item.type==='plant'?55:45;
  const ornament=/disco/.test(item.id)?'disco':/electro|electric|firefly|glowing|angler|jellyfish/.test(item.id)?'electric':/solar/.test(item.id)?'solar':/astro|space|moon|abducted/.test(item.id)?'helmet':/lava|fire-|cerberus/.test(item.id)?'lava':/librarian|shakespeare/.test(item.id)?'book':/king|queen|emperor|crab?opolis|bucks|empire|prince|godzilla/.test(item.id)?'crown':/unicorn|llamacorn|holy|nyan/.test(item.id)?'glow':'none';
  return {form,color:known[item.id]||colors[form]||'#b07a4e',accent:/disco/.test(item.id)?'#ff5fb0':palette[h%palette.length],size:clamp(.8+(h%40)/100+(/giant|megalodon|whale|elephant|king-kong|godzilla|brontosaurus|mammoth/.test(item.id)?.45:0)-(/mouse|^ant$|chick$|kitten|puppy|ladybug|^fly$/.test(item.id)?.25:0),.5,1.7),ideal,wet,speed:.65+(h%70)/100,solar:item.id==='solar-cow',ornament};
}
export function traits(item){const g=genomeFor(item);return {...g,producer:['plant','microbe'].includes(item.type)||g.solar,decomposer:item.type==='fungus',consumer:['animal','aquatic'].includes(item.type)&&!g.solar}}

// ---- a player's collection
export function fresh(){return {version:2,items:Object.fromEntries(starter.map(id=>[id,{...catalog[id]}])),pop:{},climate:22,moisture:60,generation:0,era:0,board:[]}}
function add(s,id,parents){if(s.items[id]||!catalog[id])return false;s.items[id]={...catalog[id],...(parents?{parents}:{})};if(living(catalog[id]))s.pop[id]=8;return true}
export const pack=s=>({version:2,era:s.era,found:Object.values(s.items).filter(x=>!starter.includes(x.id)).map(x=>x.parents?[x.id,...x.parents]:[x.id]),pop:s.pop,climate:s.climate,moisture:s.moisture,generation:s.generation,board:s.board});
const num=(v,a,b,d)=>Number.isFinite(v)?clamp(v,a,b):d;
export function unpack(raw){
  const s=fresh();if(!raw||raw.version!==2||!Array.isArray(raw.found))return s;
  for(const f of raw.found)if(Array.isArray(f))add(s,f[0],catalog[f[1]]&&catalog[f[2]]?[f[1],f[2]]:undefined);
  for(const id in s.pop)s.pop[id]=num(raw.pop?.[id],0,120,8);
  s.climate=num(raw.climate,0,48,22);s.moisture=num(raw.moisture,0,100,60);s.generation=num(raw.generation,0,1e9,0);s.era=num(raw.era,0,1e9,0);
  if(Array.isArray(raw.board))s.board=raw.board.filter(b=>b&&s.items[b.id]&&Number.isFinite(b.x)&&Number.isFinite(b.y)).slice(0,60).map(b=>({id:b.id,x:clamp(b.x,0,1),y:clamp(b.y,0,1)}));
  return s;
}
// Bring in whatever another save has that this one lacks. Nothing is ever taken away. Returns how many words were new.
export function merge(s,raw){if(raw?.version!==2||!Array.isArray(raw.found))return 0;let n=0;for(const f of raw.found)if(Array.isArray(f)&&add(s,f[0],catalog[f[1]]&&catalog[f[2]]?[f[1],f[2]]:undefined))n++;return n}
// A collection as a short code for a link: three bytes for each word, taken from its name, so new recipes never break old links.
const mark=id=>hash(id)&0xffffff;let marks;
export function toCode(s){const bytes=Object.keys(s.items).filter(id=>!starter.includes(id)).flatMap(id=>{const m=mark(id);return [m>>16,m>>8&255,m&255]});return '1'+btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
// Returns a save to merge, or null if the code is not one of ours. Accepts a whole link too.
export function fromCode(text){
  const code=String(text).trim().replace(/^.*#words=/s,'');if(!/^1[\w-]{4,9000}$/.test(code))return null;
  let raw;try{raw=atob(code.slice(1).replace(/-/g,'+').replace(/_/g,'/'))}catch{return null}
  marks??=new Map(Object.keys(catalog).map(id=>[mark(id),id]));const have=new Set(starter),found=[];
  for(let i=0;i+2<raw.length;i+=3){const id=marks.get(raw.charCodeAt(i)<<16|raw.charCodeAt(i+1)<<8|raw.charCodeAt(i+2));if(id&&!have.has(id)){have.add(id);found.push(id)}}
  return found.length?{version:2,found:found.map(id=>[id,...(ways[id].find(([a,b])=>have.has(a)&&have.has(b))||[])])}:null;
}
// Real discoveries from the first version come along; its made-up hybrids stay behind.
const renamed={sun:'sun',minerals:'mineral',organic:'molecule',colony:'cell',reptile:'lizard',boogie:'electro-boogie-crab',librarian:'eight-handed-librarian','aquatic-civ':'aquatic-civilization',bioluminescence:'glowing-mushroom','trex-bucks':'tyrannosaurus-bucks'};
export function migrate(old){
  const s=fresh();if(!old||old.version!==1||!old.items)return s;const to=id=>renamed[id]||id;
  for(const x of Object.values(old.items)){const id=to(x?.id||'');if(!catalog[id])continue;const p=(x.parents||[]).map(to);add(s,id,p.length===2&&recipes.get(key(...p))===id?p:undefined);if(living(catalog[id]))s.pop[id]=num(old.pop?.[x.id],0,120,8)}
  s.climate=num(old.climate,0,48,22);s.moisture=num(old.moisture,0,100,60);return s;
}
export const result=(a,b)=>recipes.get(key(a,b))||null;
export function combine(s,a,b){
  if(!s.items[a]||!s.items[b])return null;
  const id=result(a,b);if(!id)return {item:null,fresh:false};
  return {fresh:add(s,id,[a,b]),item:s.items[id]};
}
// Everything one step away: [[id, a, b], ...]
export function reachable(s){const out=[];for(const id in ways){if(s.items[id])continue;const w=ways[id].find(([a,b])=>s.items[a]&&s.items[b]);if(w)out.push([id,...w])}return out}
let uses;export function usefulness(id){if(!uses){uses={};for(const k of recipes.keys())for(const p of new Set(k.split('|')))uses[p]=(uses[p]||0)+1}return uses[id]||0}
// Suggest something that opens up the most of the book.
export function hint(s,skip){const all=reachable(s).filter(r=>r[0]!==skip);return all.sort((a,b)=>usefulness(b[0])-usefulness(a[0])||(a[0]<b[0]?-1:1))[0]||null}
// Words that still lead somewhere new with what the player has
export function promising(s){const out=new Set();for(const [k,id] of recipes){if(s.items[id])continue;const [a,b]=k.split('|');if(s.items[a]&&s.items[b]){out.add(a);out.add(b)}}return out}

export function tick(s){
  const items=Object.values(s.items).filter(living),info=items.map(x=>[x.id,traits(x),s.pop[x.id]||0]);let food=0,consumers=0;
  for(const [,t,n] of info){if(t.producer)food+=n;if(t.consumer)consumers+=n}
  for(const [id,t,n] of info){if(n<=0){s.pop[id]=0;continue}
    const climate=Math.max(0,1-Math.abs(s.climate-t.ideal)/30-Math.abs(s.moisture-t.wet)/120);
    const supply=t.consumer?Math.min(1,(food+8)/(consumers*.55+12)):t.decomposer?Math.min(1,(food+consumers+10)/30):1;
    const capacity=10+85*climate*supply,next=Math.max(0,Math.min(120,n+n*(.12*climate*supply*(1-n/capacity)-.06*(1-climate)-.08*(1-supply))));
    s.pop[id]=next<.4?0:next;
  }s.generation++;return s
}
