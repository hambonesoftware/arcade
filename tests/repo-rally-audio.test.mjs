import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {newGearbox,shiftGears,IDLE,REDLINE} from '../repo-rally/drivetrain.js';
import {makeRadio,RADIO_KINDS} from '../repo-rally/radio.js';
import {musicFor,CHASES,CRUISE} from '../repo-rally/music.js';
import {HITS} from '../repo-rally/sound.js';
import {newRun,ZONES,TOP,NITRO_TOP} from '../repo-rally/core.js';

const folder=new URL('../repo-rally/assets/audio/',import.meta.url);
const info=JSON.parse(await readFile(new URL('audio.json',folder),'utf8'));

test('the gearbox climbs through six gears once each, and back down',()=>{
 const box=newGearbox();let ups=0,downs=0;
 for(let v=0;v<=NITRO_TOP;v+=.05){const c=shiftGears(box,v,1/60,true);if(c>0)ups++;if(c<0)downs++;
  assert.ok(box.rpm>=IDLE-1&&box.rpm<=REDLINE*1.03);}
 assert.equal(box.gear,6);assert.equal(ups,5);assert.equal(downs,0,'no hunting on the way up');
 for(let v=NITRO_TOP;v>=0;v-=.1)if(shiftGears(box,v,1/60)<0)downs++;
 assert.equal(box.gear,1);assert.equal(downs,5);
});

test('it settles in one gear at cruising speed instead of hunting',()=>{
 const box=newGearbox();
 for(let i=0;i<300;i++)shiftGears(box,TOP*i/300,1/60);
 let changes=0;
 for(let i=0;i<900;i++)if(shiftGears(box,TOP+Math.sin(i/15)*1.1,1/60))changes++;
 assert.ok(changes<=1,'changes '+changes);
 assert.ok(box.rpm<REDLINE*.95,'not screaming at the limiter');
});

test('music follows the chase: heat stem in pursuit, held back in cooldown, hip hop when clear',()=>{
 const s=newRun();s.mode='pursuit';
 assert.deepEqual(musicFor(s,'play'),{song:'chase',heat:0,muffled:false});
 s.heat=3;assert.equal(musicFor(s,'play').heat,1);
 s.heat=2;const mid=musicFor(s,'play').heat;assert.ok(mid>.2&&mid<.8);
 s.mode='cooldown';assert.deepEqual(musicFor(s,'play'),{song:'chase',heat:0,muffled:true});
 s.mode='patrol';assert.equal(musicFor(s,'play').song,'cruise');
 assert.equal(musicFor(s,'busted').song,null);
 assert.equal(musicFor(s,'won').song,'cruise');
});

test('every song, stem and one-shot the game asks for exists',async()=>{
 for(const name of [...CHASES,CRUISE]){
  const song=info.songs[name];
  assert.ok(Math.abs(song.length-song.bars*4*60/song.bpm)<.001,name+' loops on the bar');
  assert.ok(song.lead>0,'audio runs past the loop start');
  for(const stem of song.stems)assert.ok((await stat(new URL(`${name}-${stem}.mp3`,folder))).size>1e5);
 }
 for(const name of CHASES)assert.deepEqual(info.songs[name].stems,['base','heat']);
 const names=[...Object.values(HITS).map(f=>f({impact:20})[0]),...Object.values(HITS).map(f=>f({impact:1})[0]),'nitro','pop','radioOn','radioOff'];
 let end=0;
 for(const [n,[at,len]] of Object.entries(info.effects)){assert.ok(at>=end,n+' overlaps the slice before it');end=at+len;}
 for(const n of names)assert.ok(info.effects[n],'missing '+n);
});

test('the radio names the place, avoids repeats and lets urgent news interrupt',()=>{
 const say=makeRadio(()=>.01);
 for(const zone of ZONES)for(const kind of RADIO_KINDS){
  const line=makeRadio(()=>0)(kind,zone.id,0);
  assert.ok(line.text.length>8&&!/[{}]|undefined/.test(line.text)&&/^[A-Z]/.test(line.text),line.text);
 }
 const first=say('status','beach',0);
 assert.ok(first);
 assert.equal(say('zone','beach',.5)?.priority,1,'more urgent cuts in');
 assert.equal(say('status','beach',1),null,'chatter waits its turn');
 assert.ok(say('takedown','beach',1.2));
 const heard=[0,1,2].map(i=>say('takedown','beach',100+i*30).text);
 assert.equal(new Set(heard).size,3,'all three lines before any repeats');
});
