import {NOTES,Voice,SealRun,Holes,Copycat,loudness,pitch,vowel,midi,hertz,median} from './engine.js';
const $=id=>document.getElementById(id),video=$('face'),stage=$('stage'),g=stage.getContext('2d');
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const INK='#24112b',CREAM='#fff3da',BUTTER='#ffd447',ORANGE='#ff6533',LIP='#d81e4f';
const games={seal:SealRun,holes:Holes,copycat:Copycat},names={seal:'Ort! Ort!',holes:'Do Re Mi',copycat:'Copycat'};
const voice=new Voice();
let audio=null,ear=null,source=null,buffer=null,stream=null,muteUntil=0;
let game=null,kind='',state='menu',run=0,last=0,touch=null,hand=false,W=0,H=0,bits=[],shake=0,peak=0,peakAt=0,sung=null,sungFor=0,spoken=false,scolded=0,view=null,told={};

const store={get(k){try{return Number(localStorage.getItem('bigmouth-'+k))||0;}catch{return 0;}},set(k,v){try{localStorage.setItem('bigmouth-'+k,v);}catch{}}};
function show(id){for(const s of ['menu','tune','paused','ending'])$(s).hidden=s!==id;$('hud').hidden=state!=='play'&&state!=='paused';document.body.classList.toggle('playing',state==='play');document.body.classList.toggle('setup',state==='tune');}
function bests(){for(const el of document.querySelectorAll('[data-best]')){const n=store.get(el.dataset.best);el.textContent=n?'Best '+n:'';}}
function size(){const d=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;stage.width=W*d;stage.height=H*d;g.setTransform(d,0,0,d,0,0);}
addEventListener('resize',size);size();

// Camera and microphone. The picture is only shown, and the sound is only measured.
async function listen(){
  audio=audio||new (window.AudioContext||window.webkitAudioContext)();audio.resume?.();
  if(stream?.getAudioTracks().some(t=>t.readyState==='live'))return;
  if(!navigator.mediaDevices?.getUserMedia)throw Error('unsupported');
  const sound={echoCancellation:false,noiseSuppression:false,autoGainControl:false},picture={facingMode:'user',width:{ideal:1280},height:{ideal:720}};
  try{stream=await navigator.mediaDevices.getUserMedia({audio:sound,video:picture});}
  catch{stream=await navigator.mediaDevices.getUserMedia({audio:sound});}
  const live=stream.getVideoTracks().length>0;document.body.classList.toggle('live',live);
  if(live){video.srcObject=stream;video.play().catch(()=>{});}
  source?.disconnect();source=audio.createMediaStreamSource(stream);ear=audio.createAnalyser();ear.fftSize=2048;ear.smoothingTimeConstant=0;source.connect(ear);buffer=new Float32Array(ear.fftSize);
}
function hush(){stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;document.body.classList.remove('live');}
function hear(wantPitch){if(!ear)return {db:-100,hz:null};ear.getFloatTimeDomainData(buffer);const db=loudness(buffer);return {db,hz:wantPitch&&db>voice.floor+6?pitch(buffer,audio.sampleRate):null};}
// Barks are rough and slide in pitch, so they need less of a clear note than singing does.
function hearBark(){const {db}=hear(false);return {db,shape:ear&&db>voice.floor+6&&pitch(buffer,audio.sampleRate,.55)?vowel(buffer,audio.sampleRate):null};}
function tone(freq,length=.5,type='triangle',volume=.22,listenAgain=true){if(!audio)return;const t=audio.currentTime,o=audio.createOscillator(),v=audio.createGain();o.type=type;o.frequency.value=freq;v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(volume,t+.02);v.gain.exponentialRampToValueAtTime(.001,t+length);o.connect(v).connect(audio.destination);o.start(t);o.stop(t+length);
  // Do not mistake the game's own notes for singing.
  if(listenAgain)muteUntil=Math.max(muteUntil,performance.now()+length*1000+120);}
const sing=note=>tone(hertz((voice.home??55)+note.semi+((voice.home??55)<53?12:0)));

const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function sample(ms,each){const id=run,end=performance.now()+ms;while(performance.now()<end){await new Promise(requestAnimationFrame);if(id!==run)return false;if(each(hear(true),performance.now())===true)break;}return true;}
const meter=v=>{$('tune-meter').firstElementChild.style.transform='scaleX('+Math.min(1,Math.max(0,v))+')';};
function ask(title,text,{bar=true,quiet=false}={}){$('tune-title').textContent=title;$('tune-text').textContent=text;$('tune-meter').hidden=!bar;$('tune-quiet').hidden=!quiet;}

async function begin(next,again=false){
  const id=++run;kind=next;state='tune';hand=false;show('tune');ask('Say cheese','Allow the camera and microphone to play with your face and voice.',{bar:false});
  try{await listen();}catch(e){if(id!==run)return;hush();ask('No microphone',e.message==='unsupported'?'This browser cannot use a microphone here. You can play by dragging up and down instead.':'Big Mouth could not use your microphone. Allow it in your browser settings, or play by dragging up and down.',{bar:false,quiet:true});return;}
  if(id!==run){hush();return;}
  if(!spoken||again){
    // The microphone settles for a moment after it opens.
    ask('Shhh','Stay quiet for a second.');await wait(500);if(id!==run)return;
    const quiet=[];if(!await sample(1300,({db})=>{quiet.push(db);meter((db+90)/90);}))return;
    const floor=median(quiet);let loud=-100,heard=0;ask('Now say “hello”','In your normal voice.');
    const ok=await sample(9000,({db},now)=>{meter((db-floor)/45);if(db>floor+12){loud=Math.max(loud,db);heard=heard||now;}return heard&&now-heard>900;});if(!ok)return;
    if(!heard){ask('I can’t hear you','Check that your microphone is on and nothing covers it.',{bar:false,quiet:true});return;}
    voice.tune(quiet,loud);spoken=true;
  }
  if(next==='seal'&&(!voice.ort||again)){
    for(let tries=0;;tries++){
      ask(tries?'More like “ort!”':'Bark “ort!”',tries?'Round your lips, like a seal: ort, ort, ort!':'Like a seal, three times: ort, ort, ort!');const shapes=[];
      const ok=await sample(8000,()=>{const {shape}=hearBark();if(shape)shapes.push(shape);meter(shapes.length/22);return shapes.length>=22;});if(!ok)return;
      if(voice.learn(shapes))break;
      if(tries>=3){ask('That’s a tough bark','Say “ort” with a round mouth, a little closer to the microphone.',{bar:false,quiet:true});return;}
    }
    say('Good seal!');await wait(900);if(id!==run)return;
  }
  if(next!=='seal'&&(voice.home===null||again)){
    ask('Sing a low “dooo”','Pick a comfortable low note and hold it. That is your Do.');const got=[];
    const ok=await sample(14000,({hz})=>{if(hz){const m=midi(hz);if(got.length&&Math.abs(m-median(got))>1.5)got.length=0;got.push(m);}else if(got.length)got.splice(0,2);meter(got.length/40);return got.length>=40;});if(!ok)return;
    if(got.length<40){ask('I didn’t catch a note','Hold one steady note, like “dooo”, a little longer.',{bar:false,quiet:true});return;}
    voice.home=median(got);
  }
  await countdown(id);
}
async function countdown(id){show(null);for(const n of ['3','2','1']){say(n);tone(440,.12,'square',.05);await wait(620);if(id!==run)return;}start();say(kind==='copycat'?'Listen':kind==='seal'?game.name:'Go!');}
function start(){game=new games[kind](Math.random,store.get('level'));view=null;told={};voice.level=0;voice.note=null;bits=[];peak=0;sung=null;sungFor=0;touch=null;state='play';show(null);last=performance.now();lives();$('score').textContent='0';}
function say(text){const el=$('shout');el.textContent=text;el.classList.remove('on');void el.offsetWidth;el.classList.add('on');}
function lives(){const n=game.lives;$('lives').setAttribute('aria-label',n+(n===1?' life left':' lives left'));$('lives').innerHTML=[0,1,2].map(i=>`<svg viewBox="0 0 34 21" class="${i<n?'':'gone'}"><path d="M1 9C6 5 10 1 13 1c2 0 3 2 4 2s2-2 4-2c3 0 7 4 12 8-3 7-9 11-16 11S4 16 1 9Z" fill="${LIP}" stroke="${CREAM}" stroke-width="1.6"/></svg>`).join('');}
function pause(){if(state!=='play')return;state='paused';show('paused');$('resume').focus();}
async function resume(){const id=++run;if(!hand)try{await listen();}catch{hand=true;}if(id!==run)return;state='tune';await countdownResume(id);}
async function countdownResume(id){show(null);say('Ready?');await wait(900);if(id!==run)return;state='play';show(null);last=performance.now();}
function finish(){
  state='over';const best=store.get(kind),record=game.score>best;if(record)store.set(kind,game.score);
  $('ending-title').textContent=record&&game.score?'New best!':game.score>=100?'What a voice!':'Ort again?';if(kind!=='seal'&&!(record&&game.score))$('ending-title').textContent=game.score>=100?'What a voice!':'One more time?';
  if(game.won)$('ending-title').textContent='Top seal!';$('ending-score').textContent=(game.won?'All five levels finished: ':kind==='seal'?'Level '+(game.level+1)+': ':names[kind]+': ')+game.score+' points'+(record||!best?'':'. Your best is '+best+'.');
  $('photo').hidden=!peak;$('save-photo').hidden=!peak;$('photo-caption').textContent=kind==='seal'?'Your loudest moment':'Your finest note';bests();
  setTimeout(()=>{if(state==='over'){show('ending');$('again').focus();}},900);
}
function home(){run++;state='menu';game=null;hush();bests();show('menu');g.clearRect(0,0,W,H);}

// Keep the picture from the loudest shout, or the longest held note. It stays in this page.
function snap(worth,now){if(!document.body.classList.contains('live')||!video.videoWidth||worth<=peak+.02||now-peakAt<250)return;peak=worth;peakAt=now;const c=$('best-face').getContext('2d'),s=Math.min(video.videoWidth,video.videoHeight);c.save();c.translate(480,0);c.scale(-1,1);c.drawImage(video,(video.videoWidth-s)/2,(video.videoHeight-s)/2,s,s,0,0,480,480);c.restore();}
$('save-photo').onclick=()=>$('best-face').toBlob(async blob=>{const file=new File([blob],'big-mouth.png',{type:'image/png'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});}catch{}return;}const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);});

function handVoice(dt){const want=touch??0;voice.level+=(want-voice.level)*Math.min(1,dt*12);voice.note=touch===null?null:touch*14-1;}
function frame(now){
  requestAnimationFrame(frame);const dt=Math.min(.05,(now-last)/1000);last=now;
  if(state==='play'){
    if(hand)handVoice(dt);else{const muted=now<muteUntil;if(kind==='seal'){const h=muted?{db:-120,shape:null}:hearBark();if(voice.bark(h.db,h.shape,dt)&&now-scolded>2500){scolded=now;say('Say ort!');}}else{const h=hear(true);voice.update(muted?-120:h.db,muted?null:h.hz,dt);}}
    for(const e of game.step(dt,voice))react(e);
    if(kind==='seal')snap(voice.level,now);else if(voice.note!==null){sungFor=sung!==null&&Math.abs(sung-voice.note)<.8?sungFor+dt:0;sung=voice.note;snap(Math.min(1,sungFor/4+.01),now);}
    $('score').textContent=game.score;
  }
  if(game&&state!=='menu')draw(now,dt);
}
function react(e){
  if(e.type==='tone')sing(e.note);
  if(kind==='seal'){
    const {u,sx,sy}=world(),x=sx(game.x),y=sy(game.y-.4),at=e.x===undefined?[x,y]:[sx(e.x),sy(e.y-.5)];
    if(e.type==='jump'&&e.power>.8)say(['Ort ort!','Big seal!','Whoa!'][Math.floor(Math.random()*3)]);
    if(e.type==='splash')burst(x,y,14,'#dff8f6',u*7);
    if(e.type==='swim')burst(x-u*.6,y,3,'#dff8f6',u*2);
    if(e.type==='fish'){chirp(1320);burst(...at,7,BUTTER,u*4);}
    if(e.type==='stomp'){chirp(880);burst(...at,10,LIP,u*5);say('Boing!');}
    if(e.type==='flag'){chirp(990);say('Safe!');}
    if(e.type==='goal'){chirp(1320);burst(...at,24,BUTTER,u*8);say('Fish feast!');}
    if(e.type==='level'){store.set('level',game.level);view=null;say(game.name);}
    if(e.type==='won')store.set('level',0);
  }
  if(e.type==='through'){tone(hertz(84),.12,'sine',.1);const {ball}=lane();burst(...ball(game.ball),e.perfect?16:7,BUTTER,240);if(e.perfect)say('Perfect '+e.note.name.toLowerCase()+'!');}
  if(e.type==='got')burst(W/2,H*.45,10,BUTTER,260);
  if(e.type==='round')say('Got it!');
  if(e.type==='hit'){shake=calm.matches?0:.35;tone(120,.25,'sawtooth',.12);lives();say('Ouch!');}
  if(e.type==='over')finish();
}
// Quiet, high and brief, so it is never taken for a bark.
const chirp=freq=>tone(freq,.14,'sine',.1,false);
function burst(x,y,n,color,speed){if(calm.matches)n=Math.min(n,4);for(let i=0;i<n;i++){const a=-Math.PI*(.15+Math.random()*.7),v=speed*(.4+Math.random()*.7);bits.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,r:4+Math.random()*7,color,life:1});}}

// Drawing: bold cut-paper shapes over the live picture.
const path=(fill,fn,line=5)=>{g.beginPath();fn();g.fillStyle=fill;g.fill();if(line){g.lineWidth=line;g.strokeStyle=INK;g.lineJoin='round';g.stroke();}};
function label(text,x,y,px,fill=CREAM){g.font=`400 ${px}px Bowlby, "Arial Black", sans-serif`;g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';g.lineWidth=px*.28;g.strokeStyle=INK;g.strokeText(text,x,y);g.fillStyle=fill;g.fillText(text,x,y);}
function draw(now,dt){
  const t=now/1000;g.clearRect(0,0,W,H);
  if(!document.body.classList.contains('live')){g.fillStyle='#ff8a4c';g.fillRect(0,0,W,H);mouth(W/2,H*.36,Math.min(W*.5,H*.36),voice.level||(voice.note!==null&&game?.kind!=='seal'?.5:0));}
  video.style.transform=`scaleX(-1) scale(${1+(state==='play'&&!calm.matches?voice.level*.05:0)})`;
  g.save();if(shake>0){shake-=dt;g.translate(Math.sin(t*70)*shake*26,Math.cos(t*61)*shake*18);}
  if(game.kind==='seal')drawSeal(t,dt);else if(game.kind==='holes')drawHoles(t);else drawCopycat(t);
  for(const b of bits){b.life-=dt*1.4;b.vy+=900*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;path(b.color,()=>g.arc(b.x,b.y,Math.max(0,b.r*b.life),0,7),2.5);}bits=bits.filter(b=>b.life>0);
  g.restore();
}
function mouth(x,y,w,open){g.save();g.translate(x,y);g.scale(w/400,w/400*(.45+open*.9));path(LIP,()=>{g.moveTo(-188,0);g.bezierCurveTo(-138,-40,-88,-92,-48,-84);g.bezierCurveTo(-26,-80,-14,-64,0,-64);g.bezierCurveTo(14,-64,26,-80,48,-84);g.bezierCurveTo(88,-92,138,-40,188,0);g.bezierCurveTo(156,70,84,122,0,122);g.bezierCurveTo(-84,122,-156,70,-188,0);},0);path(INK,()=>g.ellipse(0,18,140,54,0,0,7),0);path('#ff8c9b',()=>g.ellipse(0,52,72,22,0,0,7),0);g.restore();}
function star(x,y,r){for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,q=i%2?r*.48:r;g[i?'lineTo':'moveTo'](x+Math.cos(a)*q,y+Math.sin(a)*q);}g.closePath();}
function seal(x,y,s,tilt){g.save();g.translate(x,y);g.rotate(tilt);g.scale(s,s);const skin='#7f97ad',pale='#cfdde6',open=voice.level*15;
  // Tail, body, belly, head, then the face.
  path('#647c93',()=>{g.moveTo(-50,8);g.quadraticCurveTo(-76,-22,-86,-10);g.quadraticCurveTo(-82,2,-72,6);g.quadraticCurveTo(-88,14,-80,24);g.quadraticCurveTo(-62,26,-44,18);g.closePath();});
  path(skin,()=>{g.moveTo(-58,12);g.quadraticCurveTo(-34,-16,-4,-26);g.quadraticCurveTo(4,-66,32,-66);g.quadraticCurveTo(58,-64,57,-40);g.quadraticCurveTo(52,-14,42,6);g.quadraticCurveTo(30,30,-8,30);g.quadraticCurveTo(-44,30,-58,12);});
  path(pale,()=>{g.moveTo(36,-14);g.quadraticCurveTo(40,20,2,25);g.quadraticCurveTo(22,8,24,-12);g.closePath();},0);
  path('#647c93',()=>{g.moveTo(2,4);g.quadraticCurveTo(-4,30,-22,40);g.quadraticCurveTo(2,44,18,14);g.closePath();},4);
  path(LIP,()=>{g.moveTo(44,-36);g.quadraticCurveTo(66,-34,70,-32);g.quadraticCurveTo(66,-22+open,48,-24+open*.8);g.closePath();},3.5);
  path(pale,()=>g.ellipse(58,-42,15,9.5,.06,0,7),4);path(INK,()=>g.ellipse(68,-47,5.5,4,0,0,7),0);
  path(INK,()=>g.arc(37,-50,5.5,0,7),0);path(CREAM,()=>g.arc(39,-52,1.9,0,7),0);
  g.lineWidth=2;g.strokeStyle=INK;for(const d of [-3,1,5]){g.beginPath();g.moveTo(54,-40+d*.6);g.lineTo(34,-37+d*2.2);g.stroke();}
  g.restore();}
// The seal's world: tiles of size u, with the camera a little ahead of the seal.
function world(){const u=Math.min(H*.69/14,Math.max(W/9.4,30)),ahead=Math.min(W*.27,u*7),left=(view??game.x)-ahead/u,base=H+u*.15;return {u,left,sx:x=>(x-left)*u,sy:y=>base-(14-y)*u};}
function drawSeal(t,dt){
  const goalView=Math.min(game.x,game.width-Math.max(3,W/world().u*.7));view=view===null||calm.matches?goalView:view+(goalView-view)*Math.min(1,dt*8);
  const {u,left,sx,sy}=world(),from=Math.floor(left)-1,to=Math.ceil(left+W/u)+1,at=(x,r)=>r>13?'#':game.at(x+.5,r+.5),wide=(x,r,ch)=>{let n=1;while(at(x+n,r)===ch&&x+n<=to)n++;return n;};
  // Platforms float on bobbing-free slabs of ice; rock wears a cap of snow.
  for(let r=0;r<14;r++)for(let x=from;x<=to;x++){if(at(x,r)!=='='||x>from&&at(x-1,r)==='=')continue;const n=wide(x,r,'='),X=sx(x),Y=sy(r);path('#9fd3e6',()=>g.roundRect(X+2,Y,n*u-4,u*.46,[6,6,u*.3,u*.3]),4);path(CREAM,()=>g.roundRect(X+2,Y,n*u-4,u*.17,6),0);g.lineWidth=4;g.beginPath();g.roundRect(X+2,Y,n*u-4,u*.46,[6,6,u*.3,u*.3]);g.stroke();}
  // Deep colour behind whatever swims and a light wash in front, so fish and urchins stay easy to see.
  const sea=tint=>{
  for(let x=from;x<=to;x++){if(at(x,9)!=='~'||x>from&&at(x-1,9)==='~')continue;const n=wide(x,9,'~');water(sx(x),sx(x+n),sy(9)+u*.12,sy(13)+2,t,true,tint);}
  for(let x=from;x<=to;x++){if(at(x,10)==='~'&&at(x,9)==='#'&&(x===from||!(at(x-1,10)==='~'&&at(x-1,9)==='#'))){let n=1;while(at(x+n,10)==='~'&&at(x+n,9)==='#')n++;water(sx(x),sx(x+n),sy(10),sy(13)+2,t,false,tint);}}
  };
  sea('#17a6b880');
  for(const i of game.items)thing(i,sx(i.x),sy(i.y),u,t);
  if(!(game.safe>0&&Math.floor(t*12)%2)){
    const lean=game.wet?Math.max(-.6,Math.min(.5,game.vy*.09)):game.ground?Math.sin(t*13)*.07:Math.max(-.5,Math.min(.6,game.vy*.045)),hop=game.ground&&!game.blocked?Math.abs(Math.sin(t*13))*u*.07:0;
    game.lean=(game.lean??0)+(lean-(game.lean??0))*Math.min(1,dt*12);seal(sx(game.x),sy(game.y)-u*.38-hop,u/72,game.lean+(game.wet?Math.sin(t*9)*.06:0));}
  sea('#17a6b82e');
  for(let x=from;x<=to;x++)for(let r=0;r<14;r++){if(at(x,r)!=='#')continue;g.fillStyle=(x*7+r*3)%5?'#6d4a8c':'#7a569a';g.fillRect(sx(x)-.5,sy(r)-.5,u+1,u+(r===13?H:1));}
  g.fillStyle=CREAM;for(let x=from;x<=to;x++)for(let r=0;r<14;r++)if(at(x,r)==='#'&&r&&at(x,r-1)!=='#'&&at(x,r-1)!=='~')g.fillRect(sx(x)-.5,sy(r),u+1,u*.2);
  g.beginPath();for(let x=from;x<=to;x++)for(let r=0;r<14;r++){if(at(x,r)!=='#')continue;const X=sx(x),Y=sy(r);if(r&&at(x,r-1)!=='#'){g.moveTo(X,Y);g.lineTo(X+u,Y);}if(at(x,r+1)!=='#'){g.moveTo(X,Y+u);g.lineTo(X+u,Y+u);}if(at(x-1,r)!=='#'){g.moveTo(X,Y);g.lineTo(X,Y+u);}if(at(x+1,r)!=='#'){g.moveTo(X+u,Y);g.lineTo(X+u,Y+u);}}g.lineWidth=4.5;g.lineCap='round';g.strokeStyle=INK;g.stroke();
  if(game.wet)told.wet=told.wet||t;const first=!game.level&&game.time<6,wetHint=told.wet&&t-told.wet<4;
  if(first||wetHint)label(hand?wetHint?'Drag up to swim':'Drag up to jump':wetHint?'“Ort!” to swim up':'“Ort!” to jump',W/2,H*.2,Math.min(30,W*.07),BUTTER);
}
function water(x0,x1,y,bottom,t,top,tint){const wave=x=>top?Math.sin(x*.05+(view??0)*2+t*3)*2.5:0;g.beginPath();g.moveTo(x0,bottom);for(let x=x0;x<x1;x+=8)g.lineTo(x,y+wave(x));g.lineTo(x1,y+wave(x1));g.lineTo(x1,bottom);g.closePath();g.fillStyle=tint;g.fill();if(top){g.beginPath();for(let x=x0;x<x1;x+=8)g[x===x0?'moveTo':'lineTo'](x,y+wave(x));g.lineTo(x1,y+wave(x1));g.lineWidth=5;g.strokeStyle='#e6fbf8';g.stroke();}}
function thing(i,x,y,u,t){
  if(i.type==='fish'){const b=Math.sin(t*4+i.x)*u*.06,c=y-u*.5+b;path(ORANGE,()=>{g.moveTo(x-u*.16,c);g.lineTo(x-u*.4,c-u*.18);g.lineTo(x-u*.4,c+u*.18);g.closePath();},3);path(BUTTER,()=>g.ellipse(x+u*.04,c,u*.28,u*.18,0,0,7),3);path(INK,()=>g.arc(x+u*.17,c-u*.03,u*.035,0,7),0);}
  if(i.type==='urchin'){const c=y-u*.42;path('#3b1d5e',()=>{for(let k=0;k<22;k++){const a=k*Math.PI/11+t*.3,q=k%2?u*.27:u*.48;g[k?'lineTo':'moveTo'](x+Math.cos(a)*q,c+Math.sin(a)*q);}g.closePath();},3);path('#ff7fa0',()=>g.arc(x,c,u*.13,0,7),0);}
  if(i.type==='crab'){const c=y-u*.34,step=Math.sin(t*14)*u*.05;g.lineWidth=4;g.strokeStyle=INK;for(const s of [-1,1])for(const k of [.16,.3]){g.beginPath();g.moveTo(x+s*u*k,c);g.lineTo(x+s*u*(k+.16),y+step*s*(k>.2?1:-1)*.5);g.stroke();}
    for(const s of [-1,1])path(LIP,()=>g.arc(x+s*u*.42,c-u*.24+step*s,u*.13,s>0?-1:-2.6,s>0?4:2.7),3);path(LIP,()=>g.ellipse(x,c,u*.36,u*.25,0,0,7),3.5);for(const s of [-1,1]){path(CREAM,()=>g.arc(x+s*u*.12,c-u*.2,u*.09,0,7),2.5);path(INK,()=>g.arc(x+s*u*.12+i.way*2,c-u*.2,u*.035,0,7),0);}}
  if(i.type==='flag'||i.type==='goal'){const tall=i.type==='goal'?2.3:1.5,wave=Math.sin(t*5)*u*.07;path(CREAM,()=>g.roundRect(x-u*.05,y-u*tall,u*.12,u*tall,3),3);path(i.type==='goal'?LIP:i.lit?'#63c08a':'#c9bfd2',()=>{g.moveTo(x+u*.07,y-u*tall);g.quadraticCurveTo(x+u*.5,y-u*(tall-.05)+wave,x+u*.95,y-u*(tall-.33)+wave);g.lineTo(x+u*.07,y-u*(tall-.62));g.closePath();},3.5);
    if(i.type==='goal'){path('#9fd3e6',()=>{g.moveTo(x+u*.3,y-u*.72);g.lineTo(x+u*1.35,y-u*.72);g.lineTo(x+u*1.2,y);g.lineTo(x+u*.45,y);g.closePath();});for(const k of [.52,.82,1.1])path(BUTTER,()=>g.ellipse(x+u*k,y-u*.8,u*.11,u*.2,k-.8,0,7),3);}}
}

// Do Re Mi is seen from above and to one side. d runs along the lane, s across it, z is the note's height.
function lane(){
  const reach=Math.min(W*.8,H*.6),zu=Math.min(H*.37,W*1.05)/14,su=Math.min(W*.15,H*.1),ox=W/2-reach*.46-W*.02,oy=H*.87-su*.3;
  const at=(d,s,z)=>[ox+d*reach+s*su*.87,oy-d*reach*.42+s*su*.5-(z+2)*zu];return {reach,zu,su,at,ball:semi=>at(0,0,semi)};
}
function drawHoles(t){
  const {reach,zu,su,at}=lane(),depth=w=>(w.x-game.x)/.86,line=(...p)=>{p.forEach((q,i)=>g[i?'lineTo':'moveTo'](...q));},quad=(color,p,width=4)=>path(color,()=>{line(...p);g.closePath();},width);
  const next=game.walls.find(w=>!w.done),half=1.45,topZ=14.6,thick=.075;
  // The lane, with stripes that move with the walls.
  quad('#24112bb8',[at(-.35,-half,-2),at(1.25,-half,-2),at(1.25,half,-2),at(-.35,half,-2)],0);
  g.lineWidth=2;g.strokeStyle='#fff3da55';const shift=(game.time*game.speed/.86)%.16;g.beginPath();for(let d=1.25-shift;d>-.35;d-=.16)line(at(d,-half,-2),at(d,half,-2));g.stroke();
  const wall=w=>{
    const d=depth(w),z=w.note.semi,r=w.half*zu+su*.12,rs=r/su,face=w.done?w.ok?'#63c08a':'#8d6a9f':w===next?ORANGE:'#d9532a',side=w.done?w.ok?'#3f8f63':'#63487a':'#a83a1c';
    const hole=dd=>{for(let i=0;i<=40;i++){const a=i*Math.PI/20;g[i?'lineTo':'moveTo'](...at(dd,Math.cos(a)*rs,z+Math.sin(a)*r/zu));}g.closePath();};
    quad(side,[at(d,half,-2),at(d+thick,half,-2),at(d+thick,half,topZ),at(d,half,topZ)]);quad('#ffab7a',[at(d,-half,topZ),at(d,half,topZ),at(d+thick,half,topZ),at(d+thick,-half,topZ)]);
    // Inside of the hole: the front ring minus the back one.
    g.save();g.beginPath();hole(d);g.clip();g.beginPath();g.rect(-99,-99,W+198,H+198);hole(d+thick);g.fillStyle='#7d2912';g.fill('evenodd');g.lineWidth=3;g.strokeStyle=INK;g.stroke();g.restore();
    g.beginPath();line(at(d,-half,-2),at(d,half,-2),at(d,half,topZ),at(d,-half,topZ));g.closePath();hole(d);g.fillStyle=face;g.fill('evenodd');g.lineWidth=5;g.lineJoin='round';g.strokeStyle=INK;g.stroke();
    // A ladder of notes up the edge of the wall shows how high this one is.
    if(!w.done)for(const n of NOTES){const on=n===w.note;g.beginPath();line(at(d,-half,n.semi),at(d,-half+(on?.5:.22),n.semi));g.lineWidth=on?6:3;g.strokeStyle=on?BUTTER:'#24112b88';g.stroke();}
    const [x,y]=at(d,0,z);if(!w.done)label(w.note.name,x,y-r-su*.3>0?y-r-su*.34:y,Math.max(17,Math.min(30,W*.062)),w===next?BUTTER:CREAM);
  };
  const ball=()=>{
    const [x,y]=at(0,0,game.ball),[gx,gy]=at(0,0,-2),r=Math.max(13,Math.min(20,zu*1.05));
    g.fillStyle='#24112b99';g.beginPath();g.ellipse(gx,gy,r*1.15,r*.6,0,0,7);g.fill();g.setLineDash([5,7]);g.beginPath();g.moveTo(gx,gy);g.lineTo(x,y);g.lineWidth=3;g.strokeStyle='#fff3daaa';g.stroke();g.setLineDash([]);
    if(voice.note!==null)for(let i=1;i<4;i++){g.beginPath();g.arc(x,y,r+i*9+(t*26%9),0,7);g.lineWidth=3;g.strokeStyle=`rgba(255,243,218,${.7-i*.2})`;g.stroke();}
    if(!(game.safe>0&&Math.floor(t*12)%2)){path(LIP,()=>g.arc(x,y,r,0,7));path('#ff9db4',()=>g.ellipse(x-r*.3,y-r*.4,r*.3,r*.2,-.6,0,7),0);}
    if(voice.note!==null){const near=[...NOTES].sort((a,b)=>Math.abs(a.semi-game.ball)-Math.abs(b.semi-game.ball))[0];label(near.name,x,y+r+20,19);}
  };
  const far=[...game.walls].sort((a,b)=>b.x-a.x);for(const w of far)if(depth(w)>=0)wall(w);
  // Where the ball would meet the next wall.
  if(next&&voice.note!==null&&depth(next)>.04){const hit=Math.abs(game.ball-next.note.semi)<=next.half,[x,y]=at(depth(next),0,game.ball);g.beginPath();g.ellipse(x,y,su*.2,su*.24,0,0,7);g.lineWidth=5;g.strokeStyle=INK;g.stroke();g.lineWidth=2.5;g.strokeStyle=hit?'#8ff0b5':CREAM;g.stroke();}
  ball();for(const w of far)if(depth(w)<0){g.save();g.globalAlpha=Math.max(0,1+depth(w)*3.4);wall(w);g.restore();}
  if(next&&game.time<9)label(hand?'Drag to '+next.note.name:'Sing “'+next.note.name.toLowerCase()+'”',W/2,H*.955,Math.min(28,W*.068));
}
function drawCopycat(t){
  const n=game.tune.length,cols=Math.min(n,W<560?5:8),step=Math.min(96,(W-24)/cols),rows=Math.ceil(n/cols),top=H*.8-(rows-1)*step/2;
  const singing=game.phase==='sing';
  game.tune.forEach((note,i)=>{const row=Math.floor(i/cols),inRow=Math.min(cols,n-row*cols),x=W/2+(i%cols-(inRow-1)/2)*step,y=top+row*step,on=i===game.index&&game.phase!=='wait',done=singing&&i<game.index,r=step*.41*(on&&!calm.matches?1+Math.sin(t*9)*.04:1);
    path(done?'#63c08a':on?BUTTER:CREAM,()=>g.arc(x,y,r,0,7));if(on&&singing&&game.hold>0){g.beginPath();g.arc(x,y,r+7,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,game.hold/.32));g.lineWidth=8;g.strokeStyle=LIP;g.stroke();}
    g.font=`400 ${step*.27}px Bowlby, sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=INK;g.fillText(note.name,x,y+1);});
  let text=singing?(hand?'Drag to ':'Sing ')+game.tune[game.index].name:'Listen…';
  if(singing&&voice.note!==null){const off=((voice.note-game.tune[game.index].semi+6)%12+12)%12-6;if(Math.abs(off)>1.2)text=off<0?'Higher!':'Lower!';}
  label(text,W/2,top-step*.9,Math.min(46,W*.1),singing?BUTTER:CREAM);
}

// Without a microphone: drag, or hold the arrow keys or Space.
stage.onpointerdown=stage.onpointermove=e=>{if(!hand||e.type==='pointermove'&&!e.buttons)return;touch=Math.min(1,Math.max(0,(H*.86-e.clientY)/(H*.62)));};
stage.onpointerup=stage.onpointercancel=()=>{touch=null;};
addEventListener('keydown',e=>{if(e.key==='Escape')return state==='play'?pause():state==='paused'?void resume():undefined;if(!hand||state!=='play')return;if(e.key==='ArrowUp')touch=Math.min(1,(touch??.1)+.071);else if(e.key==='ArrowDown')touch=Math.max(0,(touch??.5)-.071);else if(e.key===' ')touch=1;else return;e.preventDefault();});
addEventListener('keyup',e=>{if(e.key===' ')touch=null;});
document.addEventListener('visibilitychange',()=>{if(!document.hidden||state==='menu')return;pause();if(state==='tune')home();else hush();});
for(const b of document.querySelectorAll('[data-game]'))b.onclick=()=>void begin(b.dataset.game);
$('tune-back').onclick=$('home').onclick=$('quit').onclick=home;$('again').onclick=()=>void(hand?byHand():begin(kind));$('pause').onclick=pause;$('resume').onclick=()=>void resume();$('retune').onclick=()=>void begin(kind,true);
function byHand(){const id=++run;hand=true;state='tune';void countdown(id);}
$('tune-quiet').onclick=byHand;
bests();show('menu');requestAnimationFrame(frame);
