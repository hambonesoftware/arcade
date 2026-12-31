import test from 'node:test';
import assert from 'node:assert/strict';
import {loudness,pitch,midi,fold,Voice,Splash,Holes,Copycat,NOTES} from '../big-mouth/engine.js';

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
  // A noisy room must not leave the duck permanently in the air.
  voice.tune([-34,-33,-35],-20);assert.ok(settle(-34)<.02);
});
test('any octave of a note counts and the ball does not jump between octaves',()=>{
  assert.equal(fold(-12),0);assert.equal(fold(16),4);
  const voice=new Voice();voice.home=48;for(let i=0;i<30;i++)voice.update(-20,440*2**((60-69)/12)*2**(4/12),1/60);assert.ok(Math.abs(voice.note-4)<.1);
  for(let i=0;i<20;i++)voice.update(-80,null,1/60);assert.equal(voice.note,null);
});
test('Splash can be cleared with well-timed shouts and lost by staying silent',()=>{
  const silent=new Splash(seeded());play(silent,()=>({level:0}),60);assert.ok(silent.over&&silent.score===0);
  const game=new Splash(seeded());play(game,g=>{const next=g.things.find(t=>t.type!=='star'&&t.x>g.x-.11);return {level:next?.type==='rock'&&next.x-g.x<.16?Math.min(1,(next.height+.12)/.86):0};},60);
  assert.equal(game.lives,3);assert.ok(game.score>250,game.score);
  const loud=new Splash(seeded());play(loud,()=>({level:1}),90);assert.ok(loud.over,'constant shouting must meet the clouds');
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
