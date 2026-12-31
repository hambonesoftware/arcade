import {NOTES,Voice,Splash,Holes,Copycat,loudness,pitch,vowel,midi,hertz,median} from './engine.js';
const $=id=>document.getElementById(id),video=$('face'),stage=$('stage'),g=stage.getContext('2d');
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const INK='#24112b',CREAM='#fff3da',BUTTER='#ffd447',ORANGE='#ff6533',LIP='#d81e4f';
const games={splash:Splash,holes:Holes,copycat:Copycat},names={splash:'Splash',holes:'Do Re Mi',copycat:'Copycat'};
const voice=new Voice();
let audio=null,ear=null,source=null,buffer=null,stream=null,muteUntil=0;
let game=null,kind='',state='menu',run=0,last=0,touch=null,hand=false,W=0,H=0,bits=[],shake=0,peak=0,peakAt=0,sung=null,sungFor=0,spoken=false,scolded=0;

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
  if(next==='splash'&&(!voice.ort||again)){
    for(let tries=0;;tries++){
      ask(tries?'More like “ort!”':'Bark “ort!”',tries?'Round your lips, like a seal: ort, ort, ort!':'Like a seal, three times: ort, ort, ort!');const shapes=[];
      const ok=await sample(8000,()=>{const {shape}=hearBark();if(shape)shapes.push(shape);meter(shapes.length/22);return shapes.length>=22;});if(!ok)return;
      if(voice.learn(shapes))break;
      if(tries>=3){ask('That’s a tough bark','Say “ort” with a round mouth, a little closer to the microphone.',{bar:false,quiet:true});return;}
    }
    say('Good seal!');await wait(900);if(id!==run)return;
  }
  if(next!=='splash'&&(voice.home===null||again)){
    ask('Sing a low “dooo”','Pick a comfortable low note and hold it. That is your Do.');const got=[];
    const ok=await sample(14000,({hz})=>{if(hz){const m=midi(hz);if(got.length&&Math.abs(m-median(got))>1.5)got.length=0;got.push(m);}else if(got.length)got.splice(0,2);meter(got.length/40);return got.length>=40;});if(!ok)return;
    if(got.length<40){ask('I didn’t catch a note','Hold one steady note, like “dooo”, a little longer.',{bar:false,quiet:true});return;}
    voice.home=median(got);
  }
  await countdown(id);
}
async function countdown(id){show(null);for(const n of ['3','2','1']){say(n);tone(440,.12,'square',.05);await wait(620);if(id!==run)return;}say(kind==='copycat'?'Listen':'Go!');start();}
function start(){game=new games[kind]();voice.level=0;voice.note=null;bits=[];peak=0;sung=null;sungFor=0;touch=null;state='play';show(null);last=performance.now();lives();$('score').textContent='0';}
function say(text){const el=$('shout');el.textContent=text;el.classList.remove('on');void el.offsetWidth;el.classList.add('on');}
function lives(){const n=game.lives;$('lives').setAttribute('aria-label',n+(n===1?' life left':' lives left'));$('lives').innerHTML=[0,1,2].map(i=>`<svg viewBox="0 0 34 21" class="${i<n?'':'gone'}"><path d="M1 9C6 5 10 1 13 1c2 0 3 2 4 2s2-2 4-2c3 0 7 4 12 8-3 7-9 11-16 11S4 16 1 9Z" fill="${LIP}" stroke="${CREAM}" stroke-width="1.6"/></svg>`).join('');}
function pause(){if(state!=='play')return;state='paused';show('paused');$('resume').focus();}
async function resume(){const id=++run;if(!hand)try{await listen();}catch{hand=true;}if(id!==run)return;state='tune';await countdownResume(id);}
async function countdownResume(id){show(null);say('Ready?');await wait(900);if(id!==run)return;state='play';show(null);last=performance.now();}
function finish(){
  state='over';const best=store.get(kind),record=game.score>best;if(record)store.set(kind,game.score);
  $('ending-title').textContent=record&&game.score?'New best!':game.score>=100?'What a voice!':'Louder next time!';if(kind!=='splash'&&!(record&&game.score))$('ending-title').textContent=game.score>=100?'What a voice!':'One more time?';
  $('ending-score').textContent=names[kind]+': '+game.score+' points'+(record||!best?'':'. Your best is '+best+'.');
  $('photo').hidden=!peak;$('save-photo').hidden=!peak;$('photo-caption').textContent=kind==='splash'?'Your loudest moment':'Your finest note';bests();
  setTimeout(()=>{if(state==='over'){show('ending');$('again').focus();}},900);
}
function home(){run++;state='menu';game=null;hush();bests();show('menu');g.clearRect(0,0,W,H);}

// Keep the picture from the loudest shout, or the longest held note. It stays in this page.
function snap(worth,now){if(!document.body.classList.contains('live')||!video.videoWidth||worth<=peak+.02||now-peakAt<250)return;peak=worth;peakAt=now;const c=$('best-face').getContext('2d'),s=Math.min(video.videoWidth,video.videoHeight);c.save();c.translate(480,0);c.scale(-1,1);c.drawImage(video,(video.videoWidth-s)/2,(video.videoHeight-s)/2,s,s,0,0,480,480);c.restore();}
$('save-photo').onclick=()=>$('best-face').toBlob(async blob=>{const file=new File([blob],'big-mouth.png',{type:'image/png'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});}catch{}return;}const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);});

const box=()=>({floor:H*.86,rise:Math.min(H*.62,640)}); // where height 0 sits, and how far height 1 reaches
const lineY=semi=>H*.84-(semi+1)/14*H*.62;
function handVoice(dt){const want=touch??0;voice.level+=(want-voice.level)*Math.min(1,dt*12);voice.note=touch===null?null:touch*14-1;}
function frame(now){
  requestAnimationFrame(frame);const dt=Math.min(.05,(now-last)/1000);last=now;
  if(state==='play'){
    if(hand)handVoice(dt);else{const muted=now<muteUntil;if(kind==='splash'){const h=muted?{db:-120,shape:null}:hearBark();if(voice.bark(h.db,h.shape,dt)&&now-scolded>2500){scolded=now;say('Say ort!');}}else{const h=hear(true);voice.update(muted?-120:h.db,muted?null:h.hz,dt);}}
    for(const e of game.step(dt,voice))react(e);
    if(kind==='splash')snap(voice.level,now);else if(voice.note!==null){sungFor=sung!==null&&Math.abs(sung-voice.note)<.8?sungFor+dt:0;sung=voice.note;snap(Math.min(1,sungFor/4+.01),now);}
    $('score').textContent=game.score;
  }
  if(game&&state!=='menu')draw(now,dt);
}
function react(e){
  const {floor,rise}=box(),x=game.x*W;
  if(e.type==='tone')sing(e.note);
  if(e.type==='splash')burst(x,floor-game.wave*rise,4+e.power*14,'#dff8f6',e.power*420);
  if(e.type==='star'){tone(1320,.14,'sine',.12,false);burst(x,floor-game.seal*rise,8,BUTTER,200);}
  if(e.type==='clear'&&voice.level>.8)say(['Ort ort!','Big seal!','Whoa!'][Math.floor(Math.random()*3)]);
  if(e.type==='through'){tone(hertz(84),.12,'sine',.1);burst(x,lineY(e.note.semi),e.perfect?16:7,BUTTER,240);if(e.perfect)say('Perfect '+e.note.name.toLowerCase()+'!');}
  if(e.type==='got'){burst(W/2,H*.45,10,BUTTER,260);}
  if(e.type==='round')say('Got it!');
  if(e.type==='hit'){shake=calm.matches?0:.35;tone(120,.25,'sawtooth',.12);lives();say('Ouch!');}
  if(e.type==='over')finish();
}
function burst(x,y,n,color,speed){if(calm.matches)n=Math.min(n,4);for(let i=0;i<n;i++){const a=-Math.PI*(.15+Math.random()*.7),v=speed*(.4+Math.random()*.7);bits.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,r:4+Math.random()*7,color,life:1});}}

// Drawing: bold cut-paper shapes over the live picture.
const path=(fill,fn,line=5)=>{g.beginPath();fn();g.fillStyle=fill;g.fill();if(line){g.lineWidth=line;g.strokeStyle=INK;g.lineJoin='round';g.stroke();}};
function label(text,x,y,px,fill=CREAM){g.font=`400 ${px}px Bowlby, "Arial Black", sans-serif`;g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';g.lineWidth=px*.28;g.strokeStyle=INK;g.strokeText(text,x,y);g.fillStyle=fill;g.fillText(text,x,y);}
function draw(now,dt){
  const t=now/1000;g.clearRect(0,0,W,H);
  if(!document.body.classList.contains('live')){g.fillStyle='#ff8a4c';g.fillRect(0,0,W,H);mouth(W/2,H*.36,Math.min(W*.5,H*.36),voice.level||(voice.note!==null&&game?.kind!=='splash'?.5:0));}
  video.style.transform=`scaleX(-1) scale(${1+(state==='play'&&!calm.matches?voice.level*.05:0)})`;
  g.save();if(shake>0){shake-=dt;g.translate(Math.sin(t*70)*shake*26,Math.cos(t*61)*shake*18);}
  if(game.kind==='splash')drawSplash(t);else if(game.kind==='holes')drawHoles(t);else drawCopycat(t);
  for(const b of bits){b.life-=dt*1.4;b.vy+=900*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;path(b.color,()=>g.arc(b.x,b.y,Math.max(0,b.r*b.life),0,7),2.5);}bits=bits.filter(b=>b.life>0);
  g.restore();
}
function mouth(x,y,w,open){g.save();g.translate(x,y);g.scale(w/400,w/400*(.45+open*.9));path(LIP,()=>{g.moveTo(-188,0);g.bezierCurveTo(-138,-40,-88,-92,-48,-84);g.bezierCurveTo(-26,-80,-14,-64,0,-64);g.bezierCurveTo(14,-64,26,-80,48,-84);g.bezierCurveTo(88,-92,138,-40,188,0);g.bezierCurveTo(156,70,84,122,0,122);g.bezierCurveTo(-84,122,-156,70,-188,0);},0);path(INK,()=>g.ellipse(0,18,140,54,0,0,7),0);path('#ff8c9b',()=>g.ellipse(0,52,72,22,0,0,7),0);g.restore();}
function surface(x,t){const {floor,rise}=box(),spread=(x/W-game.x)/.17,swell=Math.exp(-spread*spread);return floor-game.wave*rise*swell-Math.sin(x*.018+t*3)*5-Math.sin(x*.041-t*4.3)*3;}
function drawSplash(t){
  const {floor,rise}=box();
  for(const o of game.things){const x=o.x*W;
    if(o.type==='rock'){const w=o.w*W/2+8,top=floor-o.height*rise;path(['#8d6a9f','#75508c','#5b3a76'][o.size],()=>{g.moveTo(x-w*1.25,H+20);g.lineTo(x-w*.95,top+(H-top)*.32);g.lineTo(x-w*.6,top+10);g.quadraticCurveTo(x,top-16,x+w*.55,top+6);g.lineTo(x+w,top+(H-top)*.4);g.lineTo(x+w*1.3,H+20);g.closePath();});}
    if(o.type==='star'){path(BUTTER,()=>star(x,floor-o.y*rise,17+Math.sin(t*5+o.x*9)*1.5));}
    if(o.type==='cloud'){const w=o.w*W/2,y=floor-(o.low+.1)*rise,r=Math.min(44,H*.055);path('#6b6fa8',()=>{g.moveTo(x-w,-20);g.lineTo(x-w,y-r);g.arc(x-w*.62,y-r*.4,r,Math.PI*.9,Math.PI*.2,true);g.arc(x,y-r*.1,r,Math.PI*.85,Math.PI*.15,true);g.arc(x+w*.62,y-r*.4,r,Math.PI*.8,Math.PI*.1,true);g.lineTo(x+w,y-r);g.lineTo(x+w,-20);});label('Shh!',x,y-r*1.6,Math.min(26,W*.06));}}
  const x=game.x*W,y=floor-game.seal*rise;if(!(game.safe>0&&Math.floor(t*12)%2))seal(x,Math.min(y,surface(x,t))-14,Math.min(1.15,Math.max(.8,W/520)),Math.sin(t*3)*.07-game.wave*.12);
  g.beginPath();g.moveTo(0,H+20);for(let i=0;i<=W+12;i+=12)g.lineTo(i,surface(i,t));g.lineTo(W+12,H+20);g.closePath();g.fillStyle='#17a6b8cc';g.fill();g.lineWidth=6;g.strokeStyle='#e6fbf8';g.stroke();
  if(game.time<4)label(hand?'Drag up for a wave':'Bark “ort!”',W/2,H*.93,Math.min(26,W*.062));
}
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
function drawHoles(t){
  const names=NOTES.slice(0,8),gap=semi=>Math.abs(lineY(semi)-lineY(0));g.lineWidth=2;
  for(const n of names){const y=lineY(n.semi);g.strokeStyle='#fff3da66';g.beginPath();g.moveTo(0,y);g.lineTo(W,y);g.stroke();}
  const next=game.walls.find(w=>!w.done);
  for(const w of game.walls){const x=w.x*W,thick=Math.max(38,W*.07),y=lineY(w.note.semi),r=gap(w.half)+12;const color=w.done?(w.ok?'#63c08a':'#8d6a9f'):w===next?ORANGE:'#c9502b';
    path(color,()=>{g.roundRect(x-thick/2,-20,thick,y-r+20,[0,0,16,16]);});path(color,()=>{g.roundRect(x-thick/2,y+r,thick,H-y-r+20,[16,16,0,0]);});label(w.note.name,x,y,Math.min(30,W*.07),w===next?BUTTER:CREAM);}
  const x=game.x*W,y=lineY(game.ball);if(voice.note!==null){for(let i=1;i<4;i++){g.beginPath();g.arc(x,y,20+i*11+(t*30%11),0,7);g.lineWidth=3;g.strokeStyle=`rgba(255,243,218,${.7-i*.2})`;g.stroke();}}
  if(!(game.safe>0&&Math.floor(t*12)%2)){path(LIP,()=>g.arc(x,y,20,0,7));path('#ff9db4',()=>g.ellipse(x-6,y-8,6,4,-.6,0,7),0);}
  if(voice.note!==null){const near=[...names].sort((a,b)=>Math.abs(a.semi-game.ball)-Math.abs(b.semi-game.ball))[0];label(near.name,x,y+42,20);}
  if(next&&game.time<9)label(hand?'Drag to '+next.note.name:'Sing “'+next.note.name.toLowerCase()+'”',W/2,H*.93,Math.min(28,W*.068));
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
