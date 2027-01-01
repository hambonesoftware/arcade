import {readFileSync} from 'node:fs';import {Chant,bands} from './old-engine.js';import {Listener} from './listener.js';
const on=Number(process.argv[2]||.5),meta=JSON.parse(readFileSync('ev/meta.json')),raw=n=>{const b=readFileSync('ev/'+n+'.raw');return Float32Array.from(new Int16Array(b.buffer,b.byteOffset,b.length/2),v=>v/32768);};
const up=x=>{const y=new Float32Array(x.length*3);for(let i=0;i<y.length;i++){const k=i/3|0,u=i/3-k;y[i]=x[k]*(1-u)+(x[k+1]??x[k])*u;}return y;};
// the old way, exactly as the game does it: 2048 samples, 60 times a second
const old=x=>{const y=up(x),f=[];for(let i=0;i+2048<=y.length;i+=800){const s=y.subarray(i,i+2048);let e=0;for(const v of s)e+=v*v;f.push({db:10*Math.log10(e/2048+1e-12),x:bands(s,48000),t:(i+2048)/48000});}return f;};
// match words to the truth within a quarter of a second
const match=(got,truth)=>{const left=[...got];let hit=0;for(const t of truth){const k=left.findIndex(g=>g>t-.14&&g<t+.26);if(k>=0){hit++;left.splice(k,1);}}return [hit,left.length];};
const T={};const add=(m,k,hit,n,extra)=>{const q=(T[k]??={})[m]??=[0,0,0];q[0]+=hit;q[1]+=n;q[2]+=extra;};const late=[];
for(const r of meta){
  const names=['solo1','solo2','both','quiet2','other'],runs={};
  if(process.argv[3]!=='new'){const c=new Chant(),teach=['one','two'].map(w=>old(raw(`${r.i}_teach_${w}`)));const floor=Math.min(...teach.flat().map(f=>f.db))+2;teach.forEach((f,p)=>c.teach(p,f.filter(q=>q.db>floor+8).map(q=>q.x)));
    runs.old=n=>{c.rest();const g=[[],[]];for(const f of old(raw(`${r.i}_${n}`)))for(const p of c.hear(f.db>floor+8?f.x:null,1/60))g[p].push(f.t);return g;};}
  runs.new=n=>{const l=new Listener(16000),x=raw(`${r.i}_${n}`),g=[[],[]],spot=l.spot.bind(l);l.spot=p=>spot(p,on);for(let i=0;i<x.length;i+=267)for(const p of l.hear(x.subarray(i,i+267)))g[p].push((i+267)/16000);return g;};
  for(const m in runs)for(const n of names){const g=runs[m](n),one=n==='solo2'||n==='other'?[]:r.one,two=n==='solo1'||n==='other'?[]:r.two;
    if(n==='other'){add(m,'other words that moved a runner',g[0].length+g[1].length,r.others,0);continue;}
    const A=match(g[0],one),B=match(g[1],two);if(one.length)add(m,n+' one',A[0],one.length,A[1]);if(two.length)add(m,n+' two',B[0],two.length,B[1]);if(n==='solo1')add(m,'leak to other runner',B[1],one.length,0);if(n==='solo2')add(m,'leak to other runner',A[1],two.length,0);
    add(m,'both: noise '+r.noise,n==='both'?A[0]+B[0]:0,n==='both'?one.length+two.length:0,n==='both'?A[1]+B[1]:0);add(m,'both: pace '+r.rate,n==='both'?A[0]+B[0]:0,n==='both'?one.length+two.length:0,n==='both'?A[1]+B[1]:0);}
}
for(const k in T)console.log(k.padEnd(34),Object.entries(T[k]).map(([m,[h,n,e]])=>`${m} ${(100*h/n).toFixed(0)}%${e?` +${(100*e/n).toFixed(0)}% extra`:''}`.padEnd(24)).join(''));
