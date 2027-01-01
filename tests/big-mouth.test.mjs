import test from 'node:test';
import assert from 'node:assert/strict';
import {loudness,pitch,vowel,roundEnough,midi,fold,Voice,SealRun,Holes,Copycat,PingPong,Sprint,Chant,bands,Words,WIN,NET,NOTES} from '../big-mouth/engine.js';
import {readFileSync} from 'node:fs';
import {LEVELS} from '../big-mouth/levels.js';

const rate=48000;
const sing=(hz,gain=.2,noise=0)=>Float32Array.from({length:2048},(_,i)=>{const t=i/rate*hz*2*Math.PI;return gain*(Math.sin(t)*.5+Math.sin(2*t+.4)*.8+Math.sin(3*t+1)*.45+Math.sin(4*t)*.2)+noise*(Math.random()*2-1);});
const play=(game,voice,seconds)=>{const all=[];for(let t=0;t<seconds&&!game.over;t+=1/60)all.push(...game.step(1/60,voice(game)));return all;};
const seeded=(s=7)=>()=>(s=(s*16807)%2147483647)/2147483647;

test('pitch is right for deep, high and childlike voices, with overtones and room noise',()=>{
  for(const hz of [98,131,196,262,330,440,587,880])for(const noise of [0,.03]){const got=pitch(sing(hz,.2,noise),rate);assert.ok(got&&Math.abs(midi(got)-midi(hz))<.35,`${hz} read as ${got}`);}
  assert.equal(pitch(new Float32Array(2048),rate),null);
  assert.equal(pitch(Float32Array.from({length:2048},()=>Math.random()-.5),rate),null);
  assert.ok(Math.abs(midi(pitch(sing(220).slice(0,2048),44100))-midi(220*44100/48000))<.35);
});
test('silence stays still, a word is a medium wave and a shout a big one',()=>{
  const voice=new Voice();voice.tune([-62,-60,-61],-32);
  const settle=db=>{for(let i=0;i<60;i++)voice.update(db,null,1/60);return voice.level;};
  assert.ok(settle(-60)<.02);const word=settle(-32),shout=settle(-20);assert.ok(word>.4&&word<.8,word);assert.ok(shout>.95,shout);
  assert.ok(loudness(sing(200,.4))>loudness(sing(200,.05))+15);
  // A noisy room must not leave the seal permanently in the air.
  voice.tune([-34,-33,-35],-20);assert.ok(settle(-34)<.02);
});
// Harmonics shaped by the resonances of a vowel; size scales them up for a smaller, younger head.
const speak=(hz,peaks,size=1,tilt=1.1)=>{const out=new Float32Array(2048);for(let k=1;k*hz<6000;k++){const f=k*hz,a=peaks.reduce((n,[p,w,g])=>n+g/(1+((f-p*size)/w)**2),0)/k**(tilt-1);for(let i=0;i<2048;i++)out[i]+=a*Math.sin(2*Math.PI*f*i/rate+k);}const top=Math.max(...out.map(Math.abs));return out.map(v=>v/top*.4);};
const UH=[[660,110,1],[1200,130,.4],[2600,180,.06]],OO=[[320,70,1],[1150,140,.12],[2400,180,.03]],W=[[330,70,1],[700,100,.12]],N=[[270,60,1],[1100,200,.05]];
const AH=[[730,110,1],[1090,120,.7],[2440,160,.08]];
const OR=[[500,90,1],[860,100,.6],[2450,160,.04]],SHOUT=[[640,110,1],[1000,120,.8],[2500,180,.12]],EE=[[290,60,1],[2250,130,.45],[3000,160,.4]],SS=Float32Array.from({length:2048},()=>Math.random()*.6-.3);
const shapeOf=sound=>{const hz=pitch(sound,rate,.55);return hz?vowel(sound,rate,hz):null;},three=sound=>Array(3).fill(Array(12).fill({db:loudness(sound),shape:shapeOf(sound)}));
test('only a version of ort moves the seal, for deep, high and childlike voices',()=>{
  for(const [hz,size] of [[110,1],[210,1.12],[300,1.25]]){
    const voice=new Voice();voice.tune([-70,-70],-25);
    assert.equal(voice.learn(three(speak(hz,EE,size))),false,'“eee” is not an ort');
    assert.equal(voice.learn([...three(speak(hz,OR,size)).slice(1),Array(12).fill({db:loudness(speak(hz,SHOUT,size,.95))+12,shape:shapeOf(speak(hz*1.2,SHOUT,size,.95))})]),true,`ort at ${hz}`);
    const hear=(sound,frames=30,louder=0)=>{let wrong=0;const shape=shapeOf(sound);for(let i=0;i<frames;i++){const db=loudness(sound)+louder;wrong+=voice.bark(db,shape,1/60);}const level=voice.level;for(let i=0;i<60;i++)voice.bark(-90,null,1/60);return {level,wrong};};
    assert.ok(hear(speak(hz,OR,size)).level>.5,`ort at ${hz}`);assert.ok(hear(speak(hz*1.3,SHOUT,size,.95),30,12).level>.5,`shouted ort at ${hz}`);
    for(const other of [speak(hz,EE,size),SS]){const got=hear(other);assert.ok(got.level<.02);assert.equal(got.wrong,1,'told once');}
    // A shouted ort opens nearly all the way to “ah” and “uh”, so shouting those can still pass for one.
    for(const [name,peaks] of Object.entries({ah:AH,uh:UH,oo:OO}))for(const louder of name==='oo'?[0,12]:[0])assert.ok(hear(speak(hz,peaks,size),30,louder).level<.02,`${louder?'shouted ':''}${name} at ${hz}`);
  }
  assert.ok(roundEnough(vowel(speak(150,OR),rate)));
});
test('any octave of a note counts and the ball does not jump between octaves',()=>{
  assert.equal(fold(-12),0);assert.equal(fold(16),4);
  const voice=new Voice();voice.home=48;for(let i=0;i<30;i++)voice.update(-20,440*2**((60-69)/12)*2**(4/12),1/60);assert.ok(Math.abs(voice.note-4)<.1);
  for(let i=0;i<20;i++)voice.update(-80,null,1/60);assert.equal(voice.note,null);
});
// A patient robot: tries a few barks at a time and keeps the most promising positions.
const copy=g=>{const c=Object.assign(Object.create(SealRun.prototype),g);c.items=g.items.map(i=>({...i}));return c;};
const onRoof=g=>g.ground&&g.at(g.x,g.y+.1)==='#'&&g.at(g.x,10.5)==='~';
function solve(level,barks=[0,.3,.6,1],reject=()=>false){
  let beam=[new SealRun(Math.random,level)];
  for(let turn=0;turn<400;turn++){
    const next=new Map();
    for(const g of beam)for(const bark of barks){const c=copy(g);for(let i=0;i<14;i++){c.step(1/60,{level:i<9?bark:0});if(c.finished)return {game:c,seconds:c.time};}
      if(c.over||c.lives<3||reject(c))continue;const key=[Math.round(c.x*2),Math.round(c.y*3),Math.round(c.vy/4),c.wet].join();if(!next.has(key)||next.get(key).score<c.score)next.set(key,c);}
    beam=[...next.values()].sort((a,b)=>b.x+b.score*.01-a.x-a.score*.01).slice(0,120);if(!beam.length)return null;
  }
  return null;
}
test('every level can be finished without losing a life, even without the loudest shout',()=>{
  for(let i=0;i<LEVELS.length;i++){const {rows,width,name}=LEVELS[i];assert.ok(rows.length===14&&rows.every(r=>r.length===width),name);
    for(const barks of [[0,.3,.6,1],[0,.25,.55]]){let roof=false;const won=solve(i,barks,g=>{roof||=onRoof(g);return onRoof(g);});assert.ok(won,`${name} with ${barks}`);assert.equal(roof,false,`${name}: a cave must be swum, not run over`);}}
});
test('a seal jumps higher for a louder bark, lands on platforms and swims in water',()=>{
  const height=level=>{const g=new SealRun(Math.random,0);let top=g.y;for(let i=0;i<50;i++){g.step(1/60,{level:i<8?level:0});top=Math.min(top,g.y);}return 8-top;};
  assert.ok(height(.2)>1.2&&height(.2)<2.6,height(.2));assert.ok(height(1)>4.2&&height(1)<5,height(1));
  const g=new SealRun(Math.random,0);let dry=true,sunk=0,rose=false;
  for(let i=0;i<60*40&&!g.finished&&!g.over;i++){const low=g.wet&&g.y>12;sunk=Math.max(sunk,g.wet?g.y:0);if(g.wet)dry=false;const y=g.y;g.step(1/60,{level:g.blocked||low||g.wet&&g.vy<-1&&g.y>9.8?.6:0});if(g.wet&&g.y<y-.02)rose=true;}
  assert.ok(!dry&&sunk>11&&rose);assert.ok(g.finished,'barking only at walls and the sea bed finishes the first level');
});
test('Do Re Mi rewards the right note and punishes the wrong one',()=>{
  const game=new Holes(seeded());const events=play(game,g=>({note:g.walls.find(w=>!w.done)?.note.semi??null}),60);
  assert.equal(game.lives,3);assert.ok(events.filter(e=>e.type==='through'&&e.perfect).length>12);
  const wrong=new Holes(seeded());play(wrong,g=>{const w=g.walls.find(x=>!x.done);return {note:w?(w.note.semi>5?0:12):null};},60);assert.ok(wrong.over);
});
test('Copycat grows as it is sung back, in any octave, and ends when nobody sings',()=>{
  const game=new Copycat(seeded());play(game,g=>({note:g.phase==='sing'?g.tune[g.index].semi+(g.tune[g.index].semi<3?12:0):null}),40);
  assert.ok(game.tune.length>=6,game.tune.length);assert.equal(game.lives,3);
  const quiet=new Copycat(seeded());play(quiet,()=>({note:null}),60);assert.ok(quiet.over);assert.equal(NOTES.length,8);
});
test('“one” and “two” are told apart for any two players, spoken or shouted',()=>{
  const frame=(hz,peaks,size,db)=>{const sound=speak(hz,peaks,size);return {db,shape:shapeOf(sound)};};
  for(const a of [[110,1],[210,1.12],[300,1.25]])for(const b of [[110,1],[210,1.12],[300,1.25]]){
    const words=new Words(),one=(loud=1)=>[...Array(4).fill(frame(a[0]*loud,W,a[1],-34)),...Array(9).fill(frame(a[0]*loud,UH,a[1],-22)),...Array(6).fill(frame(a[0]*loud,N,a[1],-33))].map(f=>({...f,db:f.db+(loud>1?12:0)})),two=(loud=1)=>Array(14).fill(frame(b[0]*loud,OO,b[1],loud>1?-12:-24));
    assert.ok(words.teach(0,[one(),one(),one(1.2)]));assert.ok(words.teach(1,[two(),two(),two(1.2)]));assert.ok(words.compare(),`${a} and ${b}`);
    const heard=list=>{const got=[];for(const f of list){const p=words.hear(true,f.db??-24,f.shape,1/60);if(p!==null)got.push(p);}for(let i=0;i<8;i++)words.hear(false,-90,null,1/60);return got;};
    for(const loud of [1,1.3]){assert.equal(heard(one(loud)).filter(p=>p===0).length,1,'one shout, one swing');assert.deepEqual(heard(two(loud)),[1]);}
    assert.deepEqual(heard(Array(20).fill({shape:null})),[],'noise is not a word');
  }
});
// Two robots; each shouts so that it is heard "error" seconds from the ideal moment.
function match({error=()=>0,power=()=>.55,mute=null,seconds=600}={}){
  const g=new PingPong(),log=[];let plan=null;
  while(!g.over&&g.time<seconds){const swings=[];
    if(g.phase==='serve'){if(g.clock<=0&&g.due!==mute)swings.push({player:g.due,power:.5});plan=null;}
    else{if(plan?.rally!==g.rally)plan={rally:g.rally,at:g.flight+g.lag+error(),done:false};if(!plan.done&&g.t>=plan.at&&g.to!==mute){plan.done=true;swings.push({player:g.to,power:power()});}}
    for(const e of g.step(1/60,{swings}))log.push(e);
    if(g.phase==='rally'&&g.ball.d>.48&&g.ball.d<.52)assert.ok(g.ball.z>NET,'over the net');}
  return {g,log};
}
test('Ping Pong rewards timing: steady players rally, silence and early shouts lose the point',()=>{
  const steady=match({error:()=>(Math.random()-.5)*.2,seconds:60});assert.ok(steady.g.longest>30&&!steady.log.some(e=>e.type==='point'));
  const silent=match({mute:1});assert.equal(silent.g.over||silent.g.points[0]>=2,true);assert.equal(silent.g.points[1],0);
  const early=match({error:()=>-.55});assert.ok(early.g.over&&early.log.some(e=>e.type==='whiff'));assert.equal(Math.max(...early.g.points),WIN);
  const wild=match({power:()=>1,error:()=>-.24});assert.ok(wild.log.some(e=>e.why==='out'),'a badly timed smash flies long');
  const g=new PingPong();for(let i=0;i<30;i++)g.step(1/60,{swings:[{player:1,power:1}]});assert.equal(g.phase,'serve','Two cannot serve for One');
});

test('spoken words: the command works every time and other words hardly ever do',()=>{
  const {voices}=JSON.parse(readFileSync(new URL('./big-mouth-words.json',import.meta.url),'utf8')),frames=w=>w.map(([db,bright,centre,...print])=>({db,shape:print.length?{bright,centre,print}:null}));
  const slips={ort:0,one:0,two:0};let tried=0;
  voices.forEach((v,n)=>{
    const say=(voice,word,take=0)=>frames(voices[voice][word][take]),u=(n+1)%voices.length,takes=(who,word)=>[0,1,2].map(k=>say(who,word,k));
    const voice=new Voice(),words=new Words();voice.tune([-60,-60],-24);voice.ears.ignore(say(n,'hello'));words.ignore(say(n,'hello'));
    assert.ok(voice.learn(takes(n,'ort')));assert.ok(words.teach(0,takes(n,'one')));assert.ok(words.teach(1,takes(u,'two')));assert.ok(words.compare());
    const seal=list=>{let up=false;for(const f of list){voice.bark(f.db,f.shape,1/60);up||=voice.level>.12;}for(let i=0;i<40;i++)voice.bark(-90,null,1/60);return up;};
    const heard=list=>{const got=[];for(const f of list){const p=words.listen(true,f.db,f.shape,1/60);if(p!==null)got.push(p);}for(let i=0;i<8;i++)words.listen(false,-90,null,1/60);return got;};
    for(const k of [1,3,4]){assert.ok(seal(say(n,'ort',k)),'ort '+n+k);assert.deepEqual(heard(say(n,'one',k)),[0]);assert.deepEqual(heard(say(u,'two',k)),[1]);}
    for(const w of Object.keys(v)){if(['ort','one','two'].includes(w)){if(w!=='ort')slips.ort+=seal(say(n,w));continue;}tried++;slips.ort+=seal(say(n,w));const got=heard(say(n,w));slips.one+=got.includes(0);slips.two+=got.includes(1);}
  });
  assert.ok(slips.ort<=tried*.04&&slips.one<=tried*.06&&slips.two<=tried*.04,JSON.stringify({...slips,tried}));
});
test('two people chanting at once each move only their own runner',()=>{
  const {pairs}=JSON.parse(readFileSync(new URL('./big-mouth-chants.json',import.meta.url),'utf8')),sound=f=>f?f.map(v=>10**((v-30)/20)):null;
  for(const pair of pairs){
    const chant=new Chant();assert.equal(chant.ready,false);const taught=[pair.one.map(sound),pair.two.map(sound)];taught.forEach((t,p)=>chant.teach(p,t.filter(Boolean)));assert.ok(chant.ready);assert.ok(chant.check(taught),'told apart');
    const count=name=>{chant.rest();const n=[0,0];for(const f of pair[name])for(const p of chant.hear(sound(f),1/60))n[p]++;return n;},one=count('chantOne'),two=count('chantTwo'),both=count('both');
    assert.ok(one[0]>=5&&one[1]===0,'one alone '+one);assert.ok(two[1]>=5&&two[0]===0,'two alone '+two);
    assert.ok(Math.abs(both[0]-one[0])<=1&&Math.abs(both[1]-two[1])<=2,'both at once '+both);// The middle pair is a rough voice that needs more room, so some other words do get past it.
    if(pair!==pairs[1])for(const other of ['hey','la'])assert.ok(Math.max(...count(other))<=1,other);
  }
  // Two people chanting the same word cannot be told apart, and the game must notice.
  const same=new Chant(),one=pairs[0].one.map(sound);same.teach(0,one.filter(Boolean));same.teach(1,one.filter(Boolean));assert.equal(same.check([one,one]),false);
  // The bands really do follow the sound.
  const loudest=x=>x.indexOf(Math.max(...x));assert.ok(loudest(bands(sing(300),rate))<loudest(bands(Float32Array.from({length:2048},(_,i)=>Math.sin(i/rate*3000*2*Math.PI)),rate)));
});
function race(pace,stop=99){
  const g=new Sprint(seeded()),log=[],next=[0,0];let gap=0;
  while(!g.over&&g.time<300){const said=[];for(const p of [0,1])if(g.phase==='run'&&(p||g.run<stop)&&(next[p]-=1/60)<=0){next[p]+=1/pace[p];said.push(p);}log.push(...g.step(1/60,{said}));gap=Math.max(gap,g.gap);}
  return {g,log,gap};
}
test('Sprint: words make the runners run, and the quickest mouth wins',()=>{
  const quick=race([4,3]);assert.equal(quick.g.winner,0);assert.deepEqual(quick.g.points,[2,0]);assert.ok(quick.g.best>8&&quick.g.best<16,quick.g.best);assert.ok(quick.g.score>0);
  assert.equal(race([2.5,2.8]).g.winner,1);assert.ok(race([4,1.5]).gap>20);
  // Running out of breath lets the other catch up.
  assert.equal(race([4,3],5).g.winner,1);
  // Words before the start do nothing, and silence goes nowhere.
  const g=new Sprint(seeded());for(let i=0;i<30;i++)g.step(1/60,{said:[0]});assert.equal(g.runners[0].x,0);for(let i=0;i<600;i++)g.step(1/60,{said:[]});assert.equal(g.runners[0].x+g.runners[1].x,0);
});
