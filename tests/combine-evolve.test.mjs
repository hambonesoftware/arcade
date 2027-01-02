import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fresh,combine,key,recipes,catalog,starter,tick,pack,unpack,migrate,hint,living,genomeFor,traits,reachable,promising,chapters,total,slug} from '../combine-evolve/engine.js';
import {things} from '../combine-evolve/recipes.js';
test('the recipe book is big, and every thing in it can be reached from the four starters',()=>{
  assert.ok(total>=1300,'things: '+total);assert.ok(recipes.size>=8500,'recipes: '+recipes.size);assert.equal(new Set(things.map(t=>slug(t[1]))).size,total);
  const s=fresh();for(let r;(r=reachable(s)).length;)for(const [,a,b] of r)combine(s,a,b);
  assert.deepEqual(Object.keys(catalog).filter(id=>!s.items[id]),[]);assert.equal(hint(s),null);assert.equal(promising(s).size,0);
});
test('recipes.js matches the readable book',()=>{const file=new URL('../combine-evolve/recipes.js',import.meta.url),before=readFileSync(file,'utf8');execFileSync(process.execPath,[new URL('../combine-evolve/build-book.mjs',import.meta.url).pathname]);assert.equal(readFileSync(file,'utf8'),before)});
test('every pair of starters makes something, in either order',()=>{for(const a of starter)for(const b of starter){const s=fresh(),t=fresh(),x=combine(s,a,b);assert.ok(x.item,a+b);assert.equal(x.item.id,combine(t,b,a).item.id);assert.equal(combine(s,b,a).fresh,false)}assert.equal(key('a','b'),key('b','a'))});
test('no match gives nothing, never a filler name',()=>{const s=fresh();s.items.pizza={...catalog.pizza};s.items.anthill={...catalog.anthill};const n=Object.keys(s.items).length,r=combine(s,'pizza','anthill');assert.equal(r.item,null);assert.equal(Object.keys(s.items).length,n);assert.equal(combine(s,'pizza','dragon'),null)});
test('a curious player keeps finding real things',()=>{let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;let found=0,early=0;const runs=60;for(let r=0;r<runs;r++){const s=fresh(),seen=new Set();for(let t=0,g=0;t<200&&g<9000;g++){const have=Object.keys(s.items),a=have[Math.floor(rnd()*have.length)],b=have[Math.floor(rnd()*have.length)];if(seen.has(key(a,b)))continue;seen.add(key(a,b));t++;if(combine(s,a,b).item&&t<=10)early++}found+=Object.keys(s.items).length-4}assert.ok(found/runs>30,'found '+found/runs);assert.ok(early/runs>6,'early hits '+early/runs)});
test('hints always work and lead to the end of the book',()=>{const s=fresh();for(let i=0;i<300;i++){const h=hint(s);assert.ok(h);const r=combine(s,h[1],h[2]);assert.equal(r.item.id,h[0]);assert.equal(r.fresh,true)}});
test('a save comes back the same, and a damaged one is safe',()=>{const s=fresh();while(!s.items.animal){const [,a,b]=hint(s);combine(s,a,b)}s.board=[{id:'water',x:.2,y:.4}];tick(s);assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(s)))),s);
  for(const bad of [null,{},{version:2},{version:2,found:[null,['nope'],['mud','x','y']],pop:{mud:9},climate:'hot',board:[{id:'zzz'},null]}]){const t=unpack(bad);assert.ok(t.items.water);assert.equal(t.climate,22);assert.deepEqual(t.board,[])}});
test('the first version’s real discoveries come along, its hybrids do not',()=>{const s=migrate({version:1,items:{water:{id:'water'},mud:{id:'mud',parents:['earth','water']},boogie:{id:'boogie',parents:['disco-crab','electricity']},reptile:{id:'reptile'},'solar-cow':{id:'solar-cow'},'fungal-empire':{id:'fungal-empire'},'hybrid-x1':{id:'hybrid-x1',name:'Turbo Mud Club'}},pop:{boogie:31},climate:30,moisture:40});
  assert.deepEqual(Object.keys(s.items).sort(),['air','earth','electro-boogie-crab','fire','fungal-empire','lizard','mud','solar-cow','water']);assert.deepEqual(s.items.mud.parents,['earth','water']);assert.equal(s.pop['electro-boogie-crab'],31);assert.equal(s.climate,30);assert.equal(Object.keys(migrate(null).items).length,4)});
test('every old discovery still exists',()=>{const old='sun ocean mud steam lava dust cloud rain energy minerals organic life microbe algae plant forest fungus colony animal fish coral crab octopus frog reptile dinosaur bird mammal cow penguin insect flower bee ice cold intelligence civilization music disco electricity space technology library photosynthesis dragon disco-crab boogie crabopolis solar-cow lava-penguin astrotoad librarian fungal-empire aquatic-civ bioluminescence snail immortality eternal-snail capitalism trex-bucks pond oxygen reef symbiosis seed evolution mutation fossil'.split(' ');
  const s=migrate({version:1,items:Object.fromEntries(old.map(id=>[id,{id}])),pop:{}});assert.equal(Object.keys(s.items).length,old.length+4)});
test('everything alive has a body, and the climate keeps it honest',()=>{const forms='microbe plant flower tree mushroom coral fish crab octopus frog lizard dinosaur bird penguin insect bee snail worm mammal cow'.split(' ');for(const x of Object.values(catalog))if(living(x))assert.ok(forms.includes(genomeFor(x).form),x.name);assert.equal(genomeFor(catalog['solar-cow']).form,'cow');assert.equal(traits(catalog['solar-cow']).producer,true);assert.equal(genomeFor(catalog['disco-crab']).ornament,'disco');
  const s=fresh();for(const id of ['fish','plant','lava-penguin']){s.items[id]={...catalog[id]};s.pop[id]=8}s.climate=48;s.moisture=0;for(let i=0;i<200;i++)tick(s);for(const n of Object.values(s.pop))assert.ok(n>=0&&n<=120);assert.ok(s.pop.fish<8)});
test('every thing belongs to a chapter of the book',()=>{const t=new Set(chapters.map(c=>c[0]));for(const x of Object.values(catalog))assert.ok(t.has(x.type),x.name+' '+x.type)});

test('a link code holds any collection, adds without removing, and every word has its own mark',async()=>{
  const {fresh,catalog,combine,reachable,toCode,fromCode,merge,pack,unpack,total}=await import('../combine-evolve/engine.js');
  const s=fresh();for(let i=0;i<40;i++){const [,a,b]=reachable(s)[0];combine(s,a,b)}
  const t=fresh();combine(t,'fire','air');const before=Object.keys(t.items);merge(t,fromCode('https://x.test/#words='+toCode(s)));for(const id of [...before,...Object.keys(s.items)])assert.ok(t.items[id],id);
  const all=fresh();merge(all,{version:2,found:Object.keys(catalog).map(id=>[id])});assert.equal(Object.keys(all.items).length,total);
  const code=toCode(all),back=fresh();merge(back,fromCode(code));assert.deepEqual(Object.keys(back.items).sort(),Object.keys(catalog).sort());assert.ok(code.length<6000);
  for(const bad of ['','hello','1!!!!!','#words=','1AAAA',null])assert.equal(fromCode(bad),null);
  assert.equal(merge(s,null),0);assert.equal(unpack(pack({...s,era:3})).era,3);
});

test('every word has a numbered card, a rank and a true step count',async()=>{
  const {catalog,total,starter,ways}=await import('../combine-evolve/engine.js'),{order,steps,rarity,ranks}=await import('../combine-evolve/cards.js');
  assert.equal(new Set(order).size,total);const count=[0,0,0,0];
  for(const id of order){assert.ok(catalog[id]);count[rarity(id)]++;if(starter.includes(id))assert.equal(steps[id],0);else assert.equal(steps[id],1+Math.min(...ways[id].map(([a,b])=>Math.max(steps[a],steps[b]))),id)}
  assert.equal(ranks.length,4);assert.ok(count[0]>count[1]&&count[1]>count[2]&&count[2]>count[3]&&count[3]>20,count.join());
});
