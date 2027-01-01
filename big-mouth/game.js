import {NOTES,Voice,SealRun,Holes,Copycat,PingPong,Sprint,Chant,bands,Words,WIN,NET,TRACK,loudness,pitch,vowel,midi,hertz,median} from './engine.js';
const $=id=>document.getElementById(id),video=$('face'),stage=$('stage'),g=stage.getContext('2d');
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const INK='#24112b',CREAM='#fff3da',BUTTER='#ffd447',ORANGE='#ff6533',LIP='#d81e4f';
const games={seal:SealRun,holes:Holes,copycat:Copycat,pong:PingPong,sprint:Sprint},names={seal:'Ort! Ort!',holes:'Do Re Mi',copycat:'Copycat',pong:'Ping Pong',sprint:'Sprint'};
const WHO=['One','Two'],TEAM=[ORANGE,'#a06be0'],words=new Words(),faces=[0,1].map(()=>Object.assign(document.createElement('canvas'),{width:480,height:480}));
const voice=new Voice(),chant=new Chant(),duo=()=>kind==='pong'||kind==='sprint',clock=n=>((20000-n)/100).toFixed(2)+' s';
let audio=null,ear=null,source=null,buffer=null,stream=null,muteUntil=0;
let game=null,kind='',state='menu',run=0,last=0,touch=null,hand=false,W=0,H=0,bits=[],shake=0,peak=0,peakAt=0,sung=null,sungFor=0,spoken=false,scolded=0,taps=[],chants=[],zoom=1,loudest=[0,0],view=null,told={};

const store={get(k){try{return Number(localStorage.getItem('bigmouth-'+k))||0;}catch{return 0;}},set(k,v){try{localStorage.setItem('bigmouth-'+k,v);}catch{}}};
function show(id){for(const s of ['menu','tune','paused','ending'])$(s).hidden=s!==id;$('hud').hidden=state!=='play'&&state!=='paused';document.body.classList.toggle('playing',state==='play');document.body.classList.toggle('setup',state==='tune');}
function bests(){for(const el of document.querySelectorAll('[data-best]')){const n=store.get(el.dataset.best);if(el.dataset.best==='sprint'&&n<9000){el.textContent='';continue;}el.textContent=n?el.dataset.best==='sprint'?'Fastest '+clock(n):(el.dataset.best==='pong'?'Longest rally ':'Best ')+n:'';}}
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
function hearBark(){const {db}=hear(false),hz=ear&&db>voice.floor+6?pitch(buffer,audio.sampleRate,.55):null;return {db,shape:hz&&hz<760?vowel(buffer,audio.sampleRate,hz):null};}
// Catch the same word a few times over, each time as its own list of moments.
async function threeTimes(ms){const takes=[];let now=[],gap=0;const done=()=>{if(now.length>=5)takes.push(now);now=[];};
  const ok=await sample(ms,()=>{const h=hearBark();if(h.db>voice.floor+9){gap=0;now.push(h);}else if(++gap===5)done();meter(takes.length/3);return takes.length>=3;});done();return ok&&takes;}
function tone(freq,length=.5,type='triangle',volume=.22,listenAgain=true){if(!audio)return;const t=audio.currentTime,o=audio.createOscillator(),v=audio.createGain();o.type=type;o.frequency.value=freq;v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(volume,t+.02);v.gain.exponentialRampToValueAtTime(.001,t+length);o.connect(v).connect(audio.destination);o.start(t);o.stop(t+length);
  // Do not mistake the game's own notes for singing.
  if(listenAgain)muteUntil=Math.max(muteUntil,performance.now()+length*1000+120);}
const sing=note=>tone(hertz((voice.home??55)+note.semi+((voice.home??55)<53?12:0)));

const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function sample(ms,each){const id=run,end=performance.now()+ms;while(performance.now()<end){await new Promise(requestAnimationFrame);if(id!==run)return false;if(each(hear(true),performance.now())===true)break;}return true;}
const meter=v=>{$('tune-meter').firstElementChild.style.transform='scaleX('+Math.min(1,Math.max(0,v))+')';};
function ask(title,text,{bar=true,quiet=false}={}){$('tune-title').textContent=title;$('tune-text').textContent=text;$('tune-meter').hidden=!bar;$('tune-quiet').hidden=!quiet;}

async function begin(next,again=false){
  const id=++run;kind=next;state='tune';game=null;g.clearRect(0,0,W,H);hand=false;show('tune');ask('Say cheese','Allow the camera and microphone to play with your face and voice.',{bar:false});
  try{await listen();}catch(e){if(id!==run)return;hush();ask('No microphone',e.message==='unsupported'?'This browser cannot use a microphone here. '+byTouch():'Big Mouth could not use your microphone. Allow it in your browser settings. '+byTouch(),{bar:false,quiet:true});return;}
  if(id!==run){hush();return;}
  if(!spoken||again){
    // The microphone settles for a moment after it opens.
    ask('Shhh','Stay quiet for a second.');await wait(500);if(id!==run)return;
    const quiet=[],hello=[];if(!await sample(1300,({db})=>{quiet.push(db);meter((db+90)/90);}))return;
    const floor=median(quiet);let loud=-100,heard=0;ask('Now say “hello”','In your normal voice.');
    const ok=await sample(9000,({db,hz},now)=>{meter((db-floor)/45);if(db>floor+12){hello.push({db,shape:hz?vowel(buffer,audio.sampleRate,hz):null});loud=Math.max(loud,db);heard=heard||now;}return heard&&now-heard>900;});if(!ok)return;
    if(!heard){ask('I can’t hear you','Check that your microphone is on and nothing covers it.',{bar:false,quiet:true});return;}
    voice.tune(quiet,loud);voice.ears.ignore(hello);words.ignore(hello);spoken=true;
  }
  if(next==='seal'&&(!voice.ort||again)){
    for(let tries=0;;tries++){
      ask(tries?'More like “ort!”':'Bark “ort!”',tries?'Round your lips, like a seal: ort, ort, ort!':'Like a seal, three times, louder each time: ort, ort, ORT!');const takes=await threeTimes(9000);if(!takes)return;
      if(takes.length>1&&voice.learn(takes))break;
      if(tries>=3){ask('That’s a tough bark','Say “ort” with a round mouth, a little closer to the microphone.',{bar:false,quiet:true});return;}
    }
    say('Good seal!');await wait(900);if(id!==run)return;
  }
  if(next==='pong'){if(!words.ready||again){if(!await learnWords(id))return;}}
  else if(next==='sprint'){if(!chant.ready||again){if(!await learnChants(id))return;}}
  else if(next!=='seal'&&(voice.home===null||again)){
    ask('Sing a low “dooo”','Pick a comfortable low note and hold it. That is your Do.');const got=[];
    const ok=await sample(14000,({hz})=>{if(hz){const m=midi(hz);if(got.length&&Math.abs(m-median(got))>1.5)got.length=0;got.push(m);}else if(got.length)got.splice(0,2);meter(got.length/40);return got.length>=40;});if(!ok)return;
    if(got.length<40){ask('I didn’t catch a note','Hold one steady note, like “dooo”, a little longer.',{bar:false,quiet:true});return;}
    voice.home=median(got);
  }
  await countdown(id);
}
const byTouch=()=>duo()?'You can play by tapping: One on the left half, Two on the right.':'You can play by dragging up and down.';
async function learnChants(id){
  for(let round=0;;round++){
    const chanted=[];
    for(const p of [0,1]){
      const word=WHO[p].toLowerCase();
      for(let tries=0;;tries++){
        ask(`Player ${WHO[p]}, on your own`,`Sit on the ${p?'right':'left'} and chant “${word} ${word} ${word}” as fast as you can until the bar is full.`);
        // Keep the quiet moments too, so the gaps between words are there when it is checked.
        const sounds=[];let heard=0,before=performance.now();if(!await sample(12000,()=>{const now=performance.now(),dt=Math.min(.05,(now-before)/1000);before=now;const {db}=hear(false),loud=db>voice.floor+8;if(loud||heard)sounds.push(loud?bands(buffer,audio.sampleRate):null);if(loud)heard+=dt;meter(heard/2.2);return heard>=2.2;}))return false;
        if(heard>=1.3){chant.teach(p,sounds.filter(Boolean));chanted.push(sounds);break;}
        if(tries>=2){ask('I didn’t catch that',`Chant “${word}” a little louder, close to the microphone.`,{bar:false,quiet:true});return false;}
      }
      // Nobody stops dead, so wait for quiet before it is the next player's turn.
      say('Got it! Shh!');let calmSince=performance.now();if(!await sample(5000,()=>{const now=performance.now();if(hear(false).db>voice.floor+8)calmSince=now;return now-calmSince>600;}))return false;
    }
    if(chant.check(chanted))return true;
    // Good enough to race with after a second go: the words still move the runners, just less cleanly.
    if(round)return true;
    ask('I mixed you two up','Once more, one at a time. Make “one” and “two” nice and clear.',{bar:false});await wait(2600);if(id!==run)return false;
  }
}
async function learnWords(id){
  for(let round=0;round<2;round++){
    for(const p of [0,1]){
      const word=WHO[p].toLowerCase();
      for(let tries=0;;tries++){
        ask(`Player ${WHO[p]}: “${word}!”`,`Sit on the ${p?'right':'left'}. Say “${word}!” three times, louder each time.`);const takes=await threeTimes(9000);if(!takes)return false;
        if(takes.length>1&&words.teach(p,takes))break;
        if(tries>=2){ask('I didn’t catch that',`Say “${word}!” a little louder, close to the microphone.`,{bar:false,quiet:true});return false;}
      }
      say('Got it!');await wait(700);if(id!==run)return false;
    }
    if(words.compare())return true;
    if(!round){ask('Those sound alike','Try again, and make “one” and “two” as different as you can.',{bar:false});await wait(2600);if(id!==run)return false;}
  }
  return true;
}
async function countdown(id){show(null);for(const n of ['3','2','1']){say(n);tone(440,.12,'square',.05);await wait(620);if(id!==run)return;}start();say(kind==='copycat'?'Listen':kind==='seal'?game.name:kind==='sprint'?'Get set':'Go!');}
function start(){game=new games[kind](Math.random,store.get('level'));taps=[];chants=[];zoom=1;chant.rest();words.rest();voice.ears.rest();loudest=[0,0];if(hand)game.lag=0;view=null;told={};voice.level=0;voice.note=null;bits=[];peak=0;sung=null;sungFor=0;touch=null;state='play';show(null);last=performance.now();lives();$('score').textContent='0';}
function say(text){const el=$('shout');el.textContent=text;el.classList.remove('on');void el.offsetWidth;el.classList.add('on');}
function lives(){if(duo()){$('score-label').textContent='One';$('lives').setAttribute('aria-label','Player Two has '+game.points[1]);$('lives').innerHTML='<div class="two"><small>Two</small><strong>'+game.points[1]+'</strong></div>';return;}$('score-label').textContent='Score';const n=game.lives;$('lives').setAttribute('aria-label',n+(n===1?' life left':' lives left'));$('lives').innerHTML=[0,1,2].map(i=>`<svg viewBox="0 0 34 21" class="${i<n?'':'gone'}"><path d="M1 9C6 5 10 1 13 1c2 0 3 2 4 2s2-2 4-2c3 0 7 4 12 8-3 7-9 11-16 11S4 16 1 9Z" fill="${LIP}" stroke="${CREAM}" stroke-width="1.6"/></svg>`).join('');}
function pause(){if(state!=='play')return;state='paused';show('paused');$('resume').focus();}
async function resume(){const id=++run;if(!hand)try{await listen();}catch{hand=true;}if(id!==run)return;state='tune';await countdownResume(id);}
async function countdownResume(id){show(null);say('Ready?');await wait(900);if(id!==run)return;state='play';show(null);last=performance.now();}
function finish(){
  state='over';const best=store.get(kind),record=game.score>best;if(record)store.set(kind,game.score);
  $('ending-title').textContent=record&&game.score?'New best!':game.score>=100?'What a voice!':'Ort again?';if(kind!=='seal'&&!(record&&game.score))$('ending-title').textContent=game.score>=100?'What a voice!':'One more time?';
  if(game.won)$('ending-title').textContent='Top seal!';$('ending-score').textContent=(game.won?'All five levels finished: ':kind==='seal'?'Level '+(game.level+1)+': ':names[kind]+': ')+game.score+' points'+(record||!best?'':'. Your best is '+best+'.');
  if(kind==='pong'){const w=game.winner;$('ending-title').textContent='Player '+WHO[w]+' wins!';$('ending-score').textContent=game.points.join('–')+'. Longest rally: '+game.longest+(game.longest===1?' hit':' hits')+(record&&best?', a new record!':'.');peak=winningFace(w);}
  if(kind==='sprint'){const w=game.winner;$('ending-title').textContent='Player '+WHO[w]+' wins!';$('ending-score').textContent=game.points.join('–')+'. Fastest race: '+game.best.toFixed(2)+' seconds'+(record&&best?', a new record!':'.');peak=winningFace(w);}
  $('photo').hidden=!peak;$('save-photo').hidden=!peak;$('photo-caption').textContent=duo()?'The winning face':kind==='seal'?'Your loudest moment':'Your finest note';bests();
  setTimeout(()=>{if(state==='over'){show('ending');$('again').focus();}},900);
}
function home(){run++;state='menu';game=null;hush();bests();show('menu');g.clearRect(0,0,W,H);}

// Keep the picture from the loudest shout, or the longest held note. It stays in this page.
function snap(worth,now){if(!document.body.classList.contains('live')||!video.videoWidth||worth<=peak+.02||now-peakAt<250)return;peak=worth;peakAt=now;const c=$('best-face').getContext('2d'),s=Math.min(video.videoWidth,video.videoHeight);c.save();c.translate(480,0);c.scale(-1,1);c.drawImage(video,(video.videoWidth-s)/2,(video.videoHeight-s)/2,s,s,0,0,480,480);c.restore();}
$('save-photo').onclick=()=>$('best-face').toBlob(async blob=>{const file=new File([blob],'big-mouth.png',{type:'image/png'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});}catch{}return;}const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);});

// Each player's part of the picture: the left or right half of what is on screen. The picture is mirrored.
function part(p){const vw=video.videoWidth,vh=video.videoHeight,scale=Math.max(W/vw,H/vh),w=W/scale,h=H/scale,s=Math.min(w/2,h*.5),cx=vw/2+(p?-1:1)*w/4,cy=(vh-h)/2+Math.max(s/2,h*.34);return {x:cx-s/2,y:cy-s/2,s,sx:W/2-(cx-vw/2)*scale,sy:H/2+(cy-vh/2)*scale,r:s*scale/2};}
const seen=()=>document.body.classList.contains('live')&&video.videoWidth>0;
function snapFace(p,worth){if(!seen()||worth<=loudest[p])return;loudest[p]=worth;const f=part(p),c=faces[p].getContext('2d');c.save();c.translate(480,0);c.scale(-1,1);c.drawImage(video,f.x,f.y,f.s,f.s,0,0,480,480);c.restore();}
function winningFace(p){if(!loudest[p])return 0;$('best-face').getContext('2d').drawImage(faces[p],0,0);return loudest[p];}
function hearChant(dt,now){
  if(hand){const s=taps.map(w=>w.player);taps=[];return s;}
  const {db}=now<muteUntil?{db:-120}:hear(false);voice.update(db,null,dt);return chant.hear(db>voice.floor+8?bands(buffer,audio.sampleRate):null,dt);
}
function hearWords(dt,now){
  if(hand){const s=taps;taps=[];voice.level*=.9;for(const w of s)voice.level=w.power;return s;}
  const h=now<muteUntil?{db:-120,shape:null}:hearBark();voice.update(h.db,null,dt);const player=words.listen(h.db>voice.floor+8,h.db,h.shape,dt,game.due);return player===null?[]:[{player,power:voice.level}];
}
function handVoice(dt){const want=touch??0;voice.level+=(want-voice.level)*Math.min(1,dt*12);voice.note=touch===null?null:touch*14-1;}
function frame(now){
  requestAnimationFrame(frame);const dt=Math.min(.05,(now-last)/1000);last=now;
  if(state==='play'){
    let input=voice;if(duo()){input=kind==='sprint'?{said:hearChant(dt,now)}:{swings:hearWords(dt,now)};}else if(hand)handVoice(dt);else{const muted=now<muteUntil;if(kind==='seal'){const h=muted?{db:-120,shape:null}:hearBark();if(voice.bark(h.db,h.shape,dt)&&now-scolded>2500){scolded=now;say('Say ort!');}}else{const h=hear(true);voice.update(muted?-120:h.db,muted?null:h.hz,dt);}}
    for(const e of game.step(dt,input))react(e);
    if(duo()){}else if(kind==='seal')snap(voice.level,now);else if(voice.note!==null){sungFor=sung!==null&&Math.abs(sung-voice.note)<.8?sungFor+dt:0;sung=voice.note;snap(Math.min(1,sungFor/4+.01),now);}
    $('score').textContent=duo()?game.points[0]:game.score;
  }else if(state==='tune'&&duo()&&!game)drawSeats();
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
  if(kind==='pong'){
    const {at,r}=court(),spot=at(game.ball.d,game.ball.s,game.ball.z);
    if(e.type==='hit'){tick(e.smash?1900:2300,.09);snapFace(e.player,e.power);burst(...spot,e.smash?16:5,e.smash?LIP:CREAM,r*(e.smash?7:4));if(e.smash){say('Smash!');shake=calm.matches?0:.16;}else if(e.perfect)say('Perfect!');}
    if(e.type==='bounce')tick(2700,.05);
    if(e.type==='whiff')say('Too soon!');
    if(e.type==='point'){lives();say(e.why==='out'?'Out!':'Point '+WHO[e.player]+'!');}
  }
  if(kind==='sprint'){
    const p=e.player,spot=p===undefined?null:lanes().body(p);
    if(e.type==='gun'){say('Go!');tone(180,.18,'square',.12);}
    if(e.type==='word'){chants.push({player:p,t:0,side:game.runners[p].words%2?1:-1,big:game.runners[p].words%3/2});snapFace(p,.1+voice.level);}
    if(e.type==='finish'){lives();snapFace(p,.05);burst(...spot.slice(0,2),26,BUTTER,420);say(e.close?'Photo finish!':WHO[p]+' wins!');}
    if(e.type==='line'){view=null;chants=[];say('Race '+game.race);}
  }
  if(e.type==='through'){tone(hertz(84),.12,'sine',.1);const {ball}=lane();burst(...ball(game.ball),e.perfect?16:7,BUTTER,240);if(e.perfect)say('Perfect '+e.note.name.toLowerCase()+'!');}
  if(e.type==='got')burst(W/2,H*.45,10,BUTTER,260);
  if(e.type==='round')say('Got it!');
  if(e.type==='hit'){shake=calm.matches?0:.35;tone(120,.25,'sawtooth',.12);lives();say('Ouch!');}
  if(e.type==='over')finish();
}
// Quiet, high and brief, so it is never taken for a bark.
const tick=(freq,volume)=>tone(freq,.06,'sine',volume,false);
const chirp=freq=>tone(freq,.14,'sine',.1,false);
function burst(x,y,n,color,speed){if(calm.matches)n=Math.min(n,4);for(let i=0;i<n;i++){const a=-Math.PI*(.15+Math.random()*.7),v=speed*(.4+Math.random()*.7);bits.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,r:4+Math.random()*7,color,life:1});}}

// Drawing: bold cut-paper shapes over the live picture.
const path=(fill,fn,line=5)=>{g.beginPath();fn();g.fillStyle=fill;g.fill();if(line){g.lineWidth=line;g.strokeStyle=INK;g.lineJoin='round';g.stroke();}};
function label(text,x,y,px,fill=CREAM){g.font=`400 ${px}px Bowlby, "Arial Black", sans-serif`;g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';g.lineWidth=px*.28;g.strokeStyle=INK;g.strokeText(text,x,y);g.fillStyle=fill;g.fillText(text,x,y);}
function draw(now,dt){
  const t=now/1000;g.clearRect(0,0,W,H);
  if(!document.body.classList.contains('live')){g.fillStyle='#ff8a4c';g.fillRect(0,0,W,H);if(!duo())mouth(W/2,H*.36,Math.min(W*.5,H*.36),voice.level||(voice.note!==null&&game?.kind!=='seal'?.5:0));}
  video.style.transform=`scaleX(-1) scale(${1+(state==='play'&&!calm.matches?voice.level*.05:0)})`;
  g.save();if(shake>0){shake-=dt;g.translate(Math.sin(t*70)*shake*26,Math.cos(t*61)*shake*18);}
  if(game.kind==='seal')drawSeal(t,dt);else if(game.kind==='pong')drawPong(t);else if(game.kind==='sprint')drawSprint(t,dt);else if(game.kind==='holes')drawHoles(t);else drawCopycat(t);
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
// Ping pong. One plays at the near left end of the table and Two at the far right end.
function court(){
  const tall=H>W,reach=tall?W*.51:Math.min(W*.5,H*.86),slope=tall?.72:.42,su=tall?W*.17:Math.min(W*.13,H*.2),zu=reach*.8,cx=W/2,cy=H*(tall?.63:.68);
  return {su,zu,r:Math.max(30,Math.min(tall?W*.125:H*.115,80)),at:(d,s,z=0)=>[cx+(d-.5)*reach+s*su*.87,cy-(d-.5)*reach*slope+s*su*.5-z*zu]};
}
function drawSeats(){g.clearRect(0,0,W,H);if(!seen())return;for(const p of [0,1]){const f=part(p);g.beginPath();g.arc(f.sx,f.sy,f.r*.94,0,7);g.lineWidth=12;g.strokeStyle=INK;g.stroke();g.lineWidth=6;g.strokeStyle=TEAM[p];g.stroke();label(WHO[p],f.sx,f.sy-f.r*.94,Math.min(30,W*.07),CREAM);}}
function paddle(p,t){
  const {at,r}=court(),[x,y]=at(p?1.13:-.13,game.paddles[p],.2),s=game.swung[p],kick=s<.28?Math.sin(s/.28*Math.PI):0,dir=p?-1:1;
  g.save();g.translate(x+dir*kick*r*.5,y-kick*r*.25);g.rotate(dir*(kick*.55-.12));
  path('#e2a868',()=>g.roundRect(-r*.17,r*.8,r*.34,r*.85,r*.12),4);path(TEAM[p],()=>g.arc(0,0,r*1.12,0,7),5);
  g.save();g.beginPath();g.arc(0,0,r*.93,0,7);g.clip();
  if(seen()){const f=part(p);g.scale(-1,1);g.drawImage(video,f.x,f.y,f.s,f.s,-r,-r,r*2,r*2);}else{g.fillStyle=CREAM;g.fillRect(-r,-r,r*2,r*2);for(const k of [-1,1]){g.fillStyle=INK;g.beginPath();g.arc(k*r*.32,-r*.25,r*.1,0,7);g.fill();}mouth(0,r*.3,r*1.1,kick);}
  g.restore();g.restore();return [x,y];
}
function drawPong(t){
  const {at,r,zu}=court(),b=game.ball,poly=(color,p,line=4)=>path(color,()=>{p.forEach((q,i)=>g[i?'lineTo':'moveTo'](...q));g.closePath();},line),thick=.09,stroke=(p,w,c)=>{g.beginPath();g.moveTo(...p[0]);g.lineTo(...p[1]);g.lineWidth=w;g.strokeStyle=c;g.stroke();};
  const far=paddle(1,t);
  for(const [d,s] of [[.93,.8],[.07,.8],[.07,-.8]])stroke([at(d,s,-thick),at(d,s,-.42)],9,INK);
  poly('#0f6a78',[at(0,-1),at(0,1),at(0,1,-thick),at(0,-1,-thick)]);poly('#0b515d',[at(0,1),at(1,1),at(1,1,-thick),at(0,1,-thick)]);poly('#17a6b8',[at(0,-1),at(1,-1),at(1,1),at(0,1)],5);
  for(const s of [-.93,0,.93])stroke([at(.02,s),at(.98,s)],s?4:2,CREAM);for(const d of [.02,.98])stroke([at(d,-.93),at(d,.93)],4,CREAM);
  const net=()=>{const p=[at(.5,-1.12),at(.5,1.12),at(.5,1.12,NET),at(.5,-1.12,NET)];poly('#fff3da66',p,3);g.beginPath();for(let s=-1;s<1.1;s+=.2){g.moveTo(...at(.5,s));g.lineTo(...at(.5,s,NET));}g.lineWidth=1.5;g.strokeStyle='#24112b88';g.stroke();stroke([p[3],p[2]],7,CREAM);};
  const show=game.phase==='rally'||game.clock<=0,near=b.d<=.5;
  const ball=()=>{if(!show)return;const over=b.d>-.02&&b.d<1.02,[gx,gy]=at(b.d,b.s,over?0:-.42),[x,y]=at(b.d,b.s,b.z),q=r*.27;g.fillStyle='#24112b77';g.beginPath();g.ellipse(gx,gy,q*1.25,q*.62,0,0,7);g.fill();
    if(game.phase==='rally'&&game.smash&&!calm.matches){g.beginPath();g.moveTo(x,y);const back=Math.max(0,game.t-.12)/game.flight;g.lineTo(...at(game.from.d+((game.to?1.1:-.1)-game.from.d)*back,game.from.s+(game.aim-game.from.s)*back,b.z+.02));g.lineCap='round';g.lineWidth=q*1.5;g.strokeStyle='#d81e4faa';g.stroke();}
    path('#fff',()=>g.arc(x,y,q,0,7),4);};
  if(near)net();if(near){}else{ball();net();}
  const close=paddle(0,t);if(near)ball();
  // A ring closes in on the paddle that is due: shout as it touches.
  const due=game.due,[x,y]=due?far:close,word='“'+WHO[due].toLowerCase()+'!”',px=Math.min(34,Math.max(22,W*.055));
  if(game.phase==='serve'&&game.clock<=0&&!game.over)label((hand?'Tap to serve':word+' to serve'),W/2,H*.2,px,BUTTER);
  if(game.phase==='rally'&&b.d>.5===!!due&&!game.whiffed&&!game.out){const left=Math.max(0,game.until),hot=left<.3;g.beginPath();g.arc(x,y,r*1.2+left*r*2.4,0,7);g.lineWidth=10;g.strokeStyle=INK;g.stroke();g.lineWidth=5.5;g.strokeStyle=hot?BUTTER:CREAM;g.stroke();label(hand?'Tap!':word,x+(due?-1:1)*r*.3,y-r*1.75,px*(hot?1.15:1),hot?BUTTER:CREAM);}
}
// Sprint: two lanes seen from the side and a little above. The camera pulls back as the runners draw apart.
function lanes(){
  // People shrink more slowly than the track does, so the faces can still be seen from far away.
  const z=zoom,c=Math.max(.45,z**.55),u=Math.min(W/9,H*.065)*z,wide=Math.min(H*.2,W*.46)*c,near=H*.84,r=Math.min(H*.078,W*.135,74)*c,lead=view??0;
  const sx=(x,lane=0)=>W*.5+(x-lead)*u+(lane-.5)*wide*.34,ground=lane=>near-(.58-lane*.5)*wide;
  return {u,c,wide,near,r,sx,ground,body:p=>[sx(game.runners[p].x,1-p),ground(p)-r*2.5,r]};
}
function drawSprint(t,dt){
  const [a,b]=game.runners,plain=Math.min(W/9,H*.065),pull=Math.min(1,W*.46/(plain*Math.max(.1,game.gap))),soon=calm.matches?1:Math.min(1,dt*5);
  zoom+=(pull-zoom)*soon;const goal=(a.x+b.x)/2+W*.05/(plain*zoom);view=view===null?goal:view+(goal-view)*(calm.matches?1:Math.min(1,dt*8));
  const {u,c,wide,near,r,sx,body}=lanes(),span=W/u,from=Math.floor(view-span*.75),to=Math.ceil(view+span*.75),edge=l=>near-(1-l)*wide;
  // Lane 0 is the far one. The track leans back, like the table in Ping Pong.
  const X=(x,l)=>sx(x,1-l),slab=(x0,x1,l0,l1,colour,line=0)=>path(colour,()=>{g.moveTo(X(x0,l0),edge(l0));g.lineTo(X(x1,l0),edge(l0));g.lineTo(X(x1,l1),edge(l1));g.lineTo(X(x0,l1),edge(l1));g.closePath();},line),thin=3/u;
  slab(from,to,-.06,1.06,'#c8452f');const every=[5,10,25].find(n=>n*u>45)??50;for(let x=Math.max(0,Math.floor(from/every)*every);x<=TRACK;x+=every)slab(x,x+thin,0,1,'#fff3da66');
  const tile=Math.max(.5,6/u);slab(TRACK-tile,TRACK+tile,0,1,CREAM);for(let i=0;i<8;i++)slab(TRACK-(i%2?tile:0),TRACK+(i%2?0:tile),i/8,(i+1)/8,INK);slab(-.1-thin*2,-.1,0,1,CREAM);
  for(const l of [0,.5,1]){g.beginPath();g.moveTo(X(from,l),edge(l));g.lineTo(X(to,l),edge(l));g.lineWidth=5*c;g.strokeStyle=CREAM;g.stroke();}
  const marks=[10,20,50].find(n=>n*u>80)??50;for(let x=Math.max(marks,Math.ceil(from/marks)*marks);x<TRACK;x+=marks)label(x+' m',X(x,1.06),edge(1.06)+18,15);
  if(TRACK<to){const px=X(TRACK,0),py=edge(0),qx=X(TRACK,1),qy=edge(1),tall=r*4.6;for(const [x,y] of [[px,py],[qx,qy]])path(LIP,()=>g.roundRect(x-5*c,y-tall,10*c,tall,4),3);path(BUTTER,()=>{g.moveTo(px,py-tall);g.lineTo(qx,qy-tall);g.lineTo(qx,qy-tall+r*.8);g.lineTo(px,py-tall+r*.8);g.closePath();},4);}
  // Every word heard floats up off its runner, so quick chanting piles up on screen.
  for(const w of chants){w.t+=dt;const [x,y]=body(w.player),k=w.t/.95;if(k>=1)continue;g.globalAlpha=Math.min(1,(1-k)*2.2);label(WHO[w.player].toLowerCase(),x+(w.side*r*1.1+w.side*k*r*.9)-k*r*.8,y-r*(1.15+k*3.1),Math.max(17,r*(.5+w.big*.28))*Math.min(1,.55+w.t*7),w.player?'#cdb2ff':'#ffb08a');g.globalAlpha=1;}
  chants=chants.filter(w=>w.t<.95);
  for(const p of [0,1])runner(p,t);
  const waiting=game.phase==='set'&&game.race===1||game.phase==='run'&&game.run>1.5;
  for(const p of [0,1])if(waiting&&(game.phase==='set'||game.runners[p].since>1.8)){const [x,y]=body(p),word=WHO[p].toLowerCase();label(hand?'Tap your side!':word+' '+word+' '+word+'!',Math.min(W-W*.2,Math.max(W*.2,x+(p?-1:1)*W*.06)),p?near+44:y-r*1.5,Math.min(28,W*.062),BUTTER);}
  // How far each has come.
  const bx=Math.max(24,W*.08),bw=W-bx*2,by=Math.max(92,H*.115);path(INK,()=>g.roundRect(bx,by-5,bw,10,5),0);path(CREAM,()=>g.roundRect(bx+bw-5,by-15,7,30,3),3);
  for(const p of [0,1])path(TEAM[p],()=>g.arc(bx+bw*Math.min(1,game.runners[p].x/TRACK),by+(p?9:-9),10,0,7),4);
  if(game.phase==='won')label(game.finish.toFixed(2)+' s',W/2,H*.2,Math.min(44,W*.1),BUTTER);
}
function runner(p,t){
  const {body}=lanes(),q=game.runners[p],[x,y,r]=body(p),going=q.v>.4,k=q.stride*1.9,lean=Math.min(.36,q.v*.026),hop=going?Math.abs(Math.sin(k))*r*.14:0,dark=p?'#6f3fae':'#c93f16';
  g.fillStyle='#24112b66';g.beginPath();g.ellipse(x,y+r*2.5,r*1.05,r*.26,0,0,7);g.fill();
  if(q.v>9&&!calm.matches)for(let i=0;i<4;i++){g.beginPath();const yy=y-r*.5+i*r*.72,l=r*(q.v-9)*(.35+(i*7%3)*.15);g.moveTo(x-r*1.5,yy);g.lineTo(x-r*1.5-l,yy);g.lineWidth=5;g.lineCap='round';g.strokeStyle=BUTTER;g.stroke();}
  g.save();g.translate(x,y-hop+r*1.55);
  const limb=(x0,y0,a,b,l,c,w)=>{const mx=x0+Math.sin(a)*l,my=y0+Math.cos(a)*l,ex=mx+Math.sin(b)*l,ey=my+Math.cos(b)*l;for(const [ww,cc] of [[w+7,INK],[w,c]]){g.beginPath();g.moveTo(x0,y0);g.lineTo(mx,my);g.lineTo(ex,ey);g.lineWidth=ww;g.lineCap=g.lineJoin='round';g.strokeStyle=cc;g.stroke();}return [ex,ey];};
  const leg=(phase,c)=>{const s=going?Math.sin(k+phase):phase?.25:-.25,c2=going?Math.cos(k+phase):0,[fx,fy]=limb(0,0,s*.95,s*.95-Math.max(0,.35+c2*.85),r*.5,c,r*.22);path(CREAM,()=>g.ellipse(fx+r*.1,fy+r*.03,r*.24,r*.12,-Math.max(0,-s)*.5,0,7),3.5);};
  const top=[Math.sin(lean)*r*.85,-Math.cos(lean)*r*.85],arm=(phase,c)=>{const s=going?Math.sin(k+phase):.15;limb(top[0]*.8,top[1]*.75,s*1.1,s*1.1+1.35,r*.36,c,r*.17);};
  arm(0,dark);leg(Math.PI,dark);
  path(TEAM[p],()=>{g.moveTo(-r*.3,r*.08);g.lineTo(top[0]-r*.4,top[1]);g.lineTo(top[0]+r*.4,top[1]);g.lineTo(r*.3,r*.08);g.closePath();},5);label(String(p+1),top[0]*.5,top[1]*.42,r*.42);
  leg(0,TEAM[p]);arm(Math.PI,TEAM[p]);
  g.translate(top[0]*1.35,top[1]-r*.72);path(TEAM[p],()=>g.arc(0,0,r*.98,0,7),5);g.save();g.beginPath();g.arc(0,0,r*.85,0,7);g.clip();
  if(seen()){const f=part(p);g.scale(-1,1);g.drawImage(video,f.x,f.y,f.s,f.s,-r*.9,-r*.9,r*1.8,r*1.8);}else{g.fillStyle=CREAM;g.fillRect(-r,-r,r*2,r*2);for(const e of [-1,1]){g.fillStyle=INK;g.beginPath();g.arc(e*r*.32,-r*.22,r*.1,0,7);g.fill();}mouth(0,r*.3,r,q.since<.14?1:.1);}
  g.restore();g.restore();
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
stage.onpointerdown=stage.onpointermove=e=>{if(hand&&duo()){if(e.type==='pointerdown')taps.push({player:e.clientX<W/2?0:1,power:Math.min(1,Math.max(.1,1.15-e.clientY/H))});return;}if(!hand||e.type==='pointermove'&&!e.buttons)return;touch=Math.min(1,Math.max(0,(H*.86-e.clientY)/(H*.62)));};
stage.onpointerup=stage.onpointercancel=()=>{touch=null;};
addEventListener('keydown',e=>{if(e.key==='Escape')return state==='play'?pause():state==='paused'?void resume():undefined;if(!hand||state!=='play')return;if(duo()){if((e.key==='1'||e.key==='2')&&!e.repeat)taps.push({player:Number(e.key)-1,power:.55});return;}if(e.key==='ArrowUp')touch=Math.min(1,(touch??.1)+.071);else if(e.key==='ArrowDown')touch=Math.max(0,(touch??.5)-.071);else if(e.key===' ')touch=1;else return;e.preventDefault();});
addEventListener('keyup',e=>{if(e.key===' ')touch=null;});
document.addEventListener('visibilitychange',()=>{if(!document.hidden||state==='menu')return;pause();if(state==='tune')home();else hush();});
for(const b of document.querySelectorAll('[data-game]'))b.onclick=()=>void begin(b.dataset.game);
$('tune-back').onclick=$('home').onclick=$('quit').onclick=home;$('again').onclick=()=>void(hand?byHand():begin(kind));$('pause').onclick=pause;$('resume').onclick=()=>void resume();$('retune').onclick=()=>void begin(kind,true);
function byHand(){const id=++run;hand=true;state='tune';void countdown(id);}
$('tune-quiet').onclick=byHand;
bests();show('menu');requestAnimationFrame(frame);
