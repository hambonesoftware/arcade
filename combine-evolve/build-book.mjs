// Turns the readable recipe book (book/*.txt) into recipes.js. Run: node combine-evolve/build-book.mjs
// A line is "emoji Name = A+B | C+D". "+0" marks a weaker idea that gives way when a pair is claimed twice.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
const dir=new URL('./book/',import.meta.url),things=new Map(),picked=new Set(),still=new Set(),claims=[],problems=[];let kind='',form='';
for(const file of readdirSync(dir).filter(f=>f.endsWith('.txt')).sort())for(const raw of readFileSync(new URL(file,dir),'utf8').split('\n')){
  const line=raw.trim();if(!line||line.startsWith('//'))continue;
  if(line[0]==='['){[kind,form='']=line.slice(1,-1).split(' ');continue;}
  if(kind==='still'){for(const n of line.split(',')){still.add(n.trim());}continue;}
  if(kind==='pick'){const [pair,to]=line.split(' = '),[a,b]=pair.split('+');claims.push({a,b,to,weak:-1});if(picked.has([a,b].sort().join('+')))problems.push('picked twice: '+pair);picked.add([a,b].sort().join('+'));continue;}
  const cut=line.indexOf(' = ')>0?line.indexOf(' = '):line.lastIndexOf(' ='),head=line.slice(0,cut),space=head.indexOf(' '),name=head.slice(space+1),icon=head.slice(0,space);
  if(things.has(name))problems.push('twice: '+name);else things.set(name,{name,icon,kind,form});
  for(const pair of line.slice(cut+3).split('|')){const parts=pair.trim().split('+');if(!parts[0])continue;let weak=0;while(parts.at(-1)==='0'){parts.pop();weak++;}if(parts.length===2)claims.push({a:parts[0],b:parts[1],to:name,weak});}
}
for(const n of still){if(things.has(n))Object.assign(things.get(n),{kind:'thing',form:''});else problems.push('still but unknown: '+n);}
const unknown=new Map(),book=new Map(),clashes=[];
for(const c of claims.sort((x,y)=>x.weak-y.weak)){
  const lost=[c.a,c.b,c.to].filter(n=>!things.has(n));if(lost.length){for(const n of lost)unknown.set(n,(unknown.get(n)||0)+1);continue;}
  const k=[c.a,c.b].sort().join('+');if(book.has(k)){if(book.get(k)!==c.to&&!c.weak&&!picked.has(k))clashes.push(`${k}: ${book.get(k)} / ${c.to}`);}else book.set(k,c.to);
}
const found=new Set(['Water','Fire','Air','Earth']);for(let grew=true;grew;){grew=false;for(const [k,to] of book){const [a,b]=k.split('+');if(!found.has(to)&&found.has(a)&&found.has(b)){found.add(to);grew=true;}}}
const missing=[...things.keys()].filter(n=>!found.has(n));
const names=[...things.keys()],at=new Map(names.map((n,i)=>[n,i])),kinds=[...new Set([...things.values()].map(t=>t.kind+(t.form?' '+t.form:'')))];
const list=[...things.values()].map(t=>[t.icon,t.name,kinds.indexOf(t.kind+(t.form?' '+t.form:''))]);
const by=new Map();for(const [k,to] of book){const [a,b]=k.split('+').map(n=>at.get(n));(by.get(at.get(to))||by.set(at.get(to),[]).get(at.get(to))).push([a,b]);}
writeFileSync(new URL('./recipes.js',import.meta.url),`// Made by build-book.mjs from book/*.txt. Edit those, not this.\nexport const kinds=${JSON.stringify(kinds)};\n// [emoji, name, kind]\nexport const things=${JSON.stringify(list)};\n// for each thing, in order: the pairs that make it\nexport const makes=${JSON.stringify(names.map((_,i)=>(by.get(i)||[]).flat()))};\n`);
console.log(`${things.size} things, ${book.size} recipes, ${missing.length} unreachable`);
if(process.argv.includes('--check')){console.log('problems',problems);console.log('unreachable',missing.join(', '));console.log('unknown',[...unknown].sort((a,b)=>b[1]-a[1]).map(([n,c])=>n+' '+c).join(', '));console.log('clashes',clashes.length,'\n'+clashes.join('\n'));}
if(problems.length||missing.length)process.exitCode=1;
