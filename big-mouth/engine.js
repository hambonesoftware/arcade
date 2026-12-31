import {LEVELS} from './levels.js';
// Big Mouth: voice measurement and game rules. No DOM, so everything here can be tested in Node.
export const NOTES=[['Do',0],['Re',2],['Mi',4],['Fa',5],['So',7],['La',9],['Ti',11],['Do',12]].map(([name,semi])=>({name,semi}));
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const ease=(from,to,dt,tau)=>to+(from-to)*Math.exp(-dt/tau);

export function loudness(samples){let sum=0;for(const s of samples)sum+=s*s;return 10*Math.log10(sum/samples.length+1e-10);}
// Normalised autocorrelation. Returns the sung pitch in Hz, or null for noise, speech hiss and silence.
export function pitch(input,rate,clear=.82){
  const step=rate>=32000?2:1,n=Math.floor(input.length/step),x=new Float32Array(n);
  for(let i=0;i<n;i++)x[i]=step===2?(input[2*i]+input[2*i+1])/2:input[i];
  const r=rate/step,min=Math.floor(r/1050),max=Math.min(Math.ceil(r/70),Math.floor(n/2)),scores=new Float32Array(max+2);
  let best=0;
  for(let lag=min;lag<=max+1;lag++){let cross=0,power=0;for(let i=0;i<n-lag;i++){cross+=x[i]*x[i+lag];power+=x[i]*x[i]+x[i+lag]*x[i+lag];}scores[lag]=power>1e-6?2*cross/power:0;}
  // Skip the slope that starts at lag zero, then take the first peak nearly as good as the best one.
  let start=min;while(start<max&&scores[start]>scores[start+1])start++;
  for(let lag=start+1;lag<=max;lag++)if(scores[lag]>=scores[lag-1]&&scores[lag]>=scores[lag+1])best=Math.max(best,scores[lag]);
  if(best<clear)return null;
  for(let lag=start+1;lag<=max;lag++){
    const [a,b,c]=[scores[lag-1],scores[lag],scores[lag+1]];
    if(b>=a&&b>=c&&b>=best*.9){const bend=a-2*b+c;return r/(lag+(bend?(a-c)/(2*bend):0));}
  }
  return null;
}
// The shape of a vowel. "Ort" is dark and round: nearly all of it sits below 1200 Hz.
// bright is how strong the 1500-3600 Hz part is (dB), centre is where the low part is balanced (Hz).
export function vowel(input,rate){
  const step=Math.max(1,Math.round(rate/12000)),n=Math.min(512,Math.floor(input.length/step)),r=rate/step,x=new Float32Array(n);
  for(let i=0;i<n;i++){let v=0;for(let j=0;j<step;j++)v+=input[i*step+j];x[i]=v*(.5-.5*Math.cos(2*Math.PI*i/(n-1)));}
  let low=1e-9,high=1e-9,moment=0;
  for(let k=Math.ceil(200*n/r);k*r/n<3600;k++){const hz=k*r/n,c=2*Math.cos(2*Math.PI*k/n);let a=0,b=0;for(let i=0;i<n;i++){const s=x[i]+c*a-b;b=a;a=s;}const power=a*a+b*b-c*a*b;if(hz<1400){low+=power;moment+=power*Math.log2(hz);}else if(hz>1500)high+=power;}
  return {bright:10*Math.log10(high/low),centre:2**(moment/low)};
}
export const roundEnough=v=>v.bright<-9&&v.centre>250&&v.centre<1050;
export const midi=hz=>69+12*Math.log2(hz/440);
export const hertz=m=>440*2**((m-69)/12);
// Everyone sings in their own octave, so any octave of a note counts.
export function fold(semi){while(semi<-2.5)semi+=12;while(semi>14.5)semi-=12;return semi;}
export const median=list=>{const s=[...list].sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:null;};

export class Voice{
  constructor(){this.floor=-60;this.top=-20;this.home=null;this.level=0;this.note=null;this.gap=0;this.ort=null;this.barking=false;this.other=0;this.quiet=0;}
  // Room noise, then an ordinary spoken word: a word lands near the middle and a shout near the top.
  tune(quiet,spoken){this.floor=clamp(median(quiet)??-60,-90,-25);this.top=clamp(Math.max(spoken+12,this.floor+22),this.floor+15,-3);}
  // Learn this player's own "ort" from the voiced moments of a few barks. False if it was some other sound.
  learn(shapes){if(shapes.length<4)return false;const v={bright:median(shapes.map(s=>s.bright)),centre:median(shapes.map(s=>s.centre))};if(!roundEnough(v))return false;this.ort=v;return true;}
  isOrt(v){
    // Shouting opens the mouth and brightens the sound, so allow more room above than below.
    const drift=Math.log2(v.centre/this.ort.centre);return v.bright<Math.max(-7,Math.min(-3,this.ort.bright+9))&&drift>-.75&&drift<.8;
  }
  // Loudness that counts only while the player barks. Once a bark is recognised it may trail off into the "t".
  bark(db,shape,dt){
    const loud=db>this.floor+7;let wrong=false;
    if(!loud){this.quiet+=dt;if(this.quiet>.09){this.barking=false;this.other=0;}}
    else{this.quiet=0;if(shape&&this.isOrt(shape)){this.barking=true;this.other=0;}else{const before=this.other;this.other+=dt;if(this.barking&&shape&&this.other>.12)this.barking=false;wrong=!this.barking&&before<.3&&this.other>=.3;}}
    this.update(this.barking?db:-120,null,dt);return wrong;
  }
  update(db,hz,dt){
    const start=this.floor+7,raw=clamp((db-start)/(this.top-start));this.level=ease(this.level,raw,dt,raw>this.level?.03:.12);
    if(hz&&raw>.03&&this.home!==null){const semi=fold(midi(hz)-this.home);
      // Near the edges of the range, stay in the octave already being sung.
      const near=this.note===null?semi:[semi-12,semi,semi+12].filter(s=>s>=-2.5&&s<=14.5).sort((a,b)=>Math.abs(a-this.note)-Math.abs(b-this.note))[0];
      this.note=this.note===null?near:ease(this.note,near,dt,.045);this.gap=0;
    }else if((this.gap+=dt)>.14)this.note=null;
    return this;
  }
}

// Every game: step(dt,voice) advances it and returns what happened, for sound and drawing.
class Game{constructor(random=Math.random){this.random=random;this.score=0;this.lives=3;this.time=0;this.over=false;this.safe=0;}
  hurt(events){this.lives--;this.safe=1.4;events.push({type:'hit'});if(this.lives<=0){this.over=true;events.push({type:'over'});}}}

// A side-view platformer. The seal always heads right; a bark jumps on land and swims up in water.
const JUMP=26,HALF=.42,TALL=.8;
export class SealRun extends Game{
  constructor(random,level=0){super(random);this.kind='seal';this.level=Math.min(level,LEVELS.length-1);this.load();}
  load(){
    const {rows,name,width}=LEVELS[this.level];this.name=name;this.width=width;this.grid=rows.map(r=>[...r]);this.items=[];this.x=2;this.y=8;this.vy=0;this.ground=true;this.wet=false;this.airborne=0;this.finished=0;this.hold=0;this.face=0;
    this.grid.forEach((row,r)=>row.forEach((ch,x)=>{if('oxc|F'.includes(ch)){this.items.push({type:{o:'fish',x:'urchin',c:'crab','|':'flag',F:'goal'}[ch],x:x+.5,y:r+1,from:x+.5,way:-1});row[x]=r>=9?'~':'.';}}));
    this.home={x:2,y:8};
  }
  at(x,y){const c=Math.floor(x),r=Math.floor(y);return r<0?'.':r>13?'.':c<0||c>=this.width?'#':this.grid[r][c];}
  solid(x,y){return this.at(x,y)==='#';}
  // Leaping out of water is lower than jumping from land, so a cave cannot be skipped over its roof.
  jumpSpeed(level,wet=false){return Math.sqrt(2*JUMP*(wet?1.5+1.2*level:1.25+3.45*level));}
  hurtSeal(events){this.hurt(events);if(!this.over&&!this.wet)this.vy=-6;}
  step(dt,{level}){
    const events=[];if(this.over)return events;this.time+=dt;this.safe=Math.max(0,this.safe-dt);
    if(this.finished){if((this.finished-=dt)<=0){this.finished=0;if(this.level+1<LEVELS.length){this.level++;this.load();events.push({type:'level'});}else{this.over=this.won=true;events.push({type:'won'},{type:'over'});}}return events;}
    const bark=level>.12;
    // Water: sink gently, rise with each bark, and leap out from the surface.
    const wasWet=this.wet;this.wet=this.at(this.x,this.y-.3)==='~';if(this.wet!==wasWet&&Math.abs(this.vy)>3)events.push({type:'splash'});
    const atTop=this.wet&&this.at(this.x,this.y-1)!=='~'&&!this.solid(this.x,this.y-1);
    if(this.wet&&!atTop){this.vy+=((bark?-2.6-5.4*level:1.5)-this.vy)*Math.min(1,dt*7);if(bark&&!this.swam)events.push({type:'swim'});this.swam=bark;}
    else if((this.ground||atTop)&&bark){this.vy=-this.jumpSpeed(level,atTop);this.fromWater=atTop;this.launch=0;this.ground=false;this.jumping=true;events.push({type:'jump',power:level});}
    else if(atTop)this.vy+=(.9-this.vy)*Math.min(1,dt*7);
    else{
      // Loudness builds over the first moments of a bark, so the jump can still grow just after take-off.
      if(this.jumping){this.launch+=dt;if(this.launch<.2)this.vy=Math.min(this.vy,-this.jumpSpeed(level,this.fromWater)+JUMP*this.launch);else this.jumping=false;}
      this.vy=Math.min(16,this.vy+JUMP*dt);
    }
    if(this.wet)this.jumping=this.jumping&&atTop;
    // Along: rock stops the seal, but a flipper over a low edge is enough to climb it.
    const speed=this.wet?3:this.ground?3.3:4,ahead=this.x+speed*dt,edge=ahead+HALF;this.blocked=false;
    if(this.solid(edge,this.y-.05)||this.solid(edge,this.y-TALL)){const top=Math.floor(this.y-.05);
      if(this.solid(edge,this.y-.05)&&this.y-top<.4&&!this.solid(edge,top-.1)&&!this.solid(edge,top-TALL)&&!this.solid(this.x,top-TALL)){this.y=top;this.x=ahead;this.vy=Math.min(0,this.vy);}else this.blocked=true;
    }else this.x=ahead;
    // Up and down.
    const head=this.wet?1.25:TALL,before=this.y;let y=this.y+this.vy*dt;this.ground=false;const feet=[this.x-HALF*.8,this.x+HALF*.8];
    if(this.vy>=0){const row=Math.floor(y);if(feet.some(x=>this.solid(x,y)||this.at(x,y)==='='&&before<=row+.001)){y=row;this.ground=!this.wet;this.vy=0;this.jumping=false;}}
    else if(feet.some(x=>this.solid(x,y-head))){y=Math.floor(y-head)+1+head+.001;this.vy=0;this.jumping=false;}
    this.y=y;
    for(const i of this.items){
      if(i.type==='crab'){i.x+=i.way*1.1*dt;if(Math.abs(i.x-i.from)>1.5||this.solid(i.x+i.way*.5,i.y-.4)||!this.solid(i.x+i.way*.4,i.y+.1)&&this.at(i.x+i.way*.4,i.y+.1)!=='=')i.way=i.x>i.from?-1:1;}
      const dx=Math.abs(i.x-this.x),dy=Math.abs(i.y-.5-(this.y-.4));if(dx>1.1&&i.type!=='goal')continue;
      if(i.type==='fish'&&dx<.75&&dy<.8){i.gone=true;this.score+=10;events.push({type:'fish',x:i.x,y:i.y});}
      if(i.type==='flag'&&!i.lit&&this.x>i.x){i.lit=true;this.home={x:i.x,y:i.y};events.push({type:'flag'});}
      if(i.type==='goal'&&this.x>i.x-.6&&this.ground){this.score+=100;this.finished=1.6;events.push({type:'goal',x:i.x,y:i.y});}
      if((i.type==='urchin'||i.type==='crab')&&dx<.68&&dy<.68){
        if(i.type==='crab'&&this.vy>2&&this.y<i.y-.2){i.gone=true;this.vy=-9;this.score+=20;events.push({type:'stomp',x:i.x,y:i.y});}
        else if(!this.safe){this.hurtSeal(events);if(this.over)return events;}}
    }
    this.items=this.items.filter(i=>!i.gone);
    if(this.y>15){this.hurtSeal(events);if(!this.over){this.x=this.home.x;this.y=this.home.y;this.vy=0;}}
    return events;
  }
}

export class Holes extends Game{
  constructor(random){super(random);this.kind='holes';this.x=.26;this.ball=0;this.speed=.17;this.walls=[];this.next=.6;this.made=0;this.last=null;}
  spawn(events){
    const pool=this.made<4?[0,2,4]:this.made<8?[0,1,2,3,4]:this.made<13?[0,1,2,3,4,5]:[0,1,2,3,4,5,6,7];
    let pick;do pick=pool[Math.min(pool.length-1,Math.floor(this.random()*pool.length))];while(pick===this.last&&this.random()<.9);
    this.last=pick;const note=NOTES[pick];this.walls.push({x:1.12,note,half:Math.max(1.15,1.7-this.made*.03)});this.made++;
    this.next=Math.max(2.9,4.3-this.made*.07);events.push({type:'tone',note});
  }
  step(dt,{note}){
    const events=[];if(this.over)return events;this.time+=dt;this.safe=Math.max(0,this.safe-dt);this.speed=Math.min(.27,.17+this.time*.0008);
    this.ball=note===null?Math.max(-2,this.ball-2.6*dt):ease(this.ball,note,dt,.08);
    if((this.next-=dt)<=0)this.spawn(events);
    for(const w of this.walls){w.x-=this.speed*dt;
      if(!w.done&&w.x<=this.x){w.done=true;w.ok=Math.abs(this.ball-w.note.semi)<=w.half;
        if(w.ok){const off=Math.abs(this.ball-w.note.semi);this.score+=off<.45?20:10;events.push({type:'through',perfect:off<.45,note:w.note});}else this.hurt(events);if(this.over)return events;}}
    this.walls=this.walls.filter(w=>w.x>-.2);return events;
  }
}

export class Copycat extends Game{
  constructor(random){super(random);this.kind='copycat';this.tune=[];this.grow();this.phase='wait';this.clock=.8;this.index=0;this.hold=0;this.wrong=0;}
  grow(){const pool=this.tune.length<3?[0,2,4]:this.tune.length<6?[0,1,2,3,4]:[0,1,2,3,4,5];let pick;do pick=pool[Math.min(pool.length-1,Math.floor(this.random()*pool.length))];while(NOTES[pick]===this.tune.at(-1)&&this.random()<.95);this.tune.push(NOTES[pick]);if(this.tune.length<2)this.grow();}
  step(dt,{note}){
    const events=[];if(this.over)return events;this.time+=dt;this.clock-=dt;
    if(this.phase==='wait'){if(this.clock<=0){this.phase='listen';this.index=-1;this.clock=0;}return events;}
    if(this.phase==='listen'){if(this.clock<=0){this.index++;if(this.index>=this.tune.length){this.phase='sing';this.index=0;this.hold=0;this.clock=7;}else{this.clock=.62;events.push({type:'tone',note:this.tune[this.index]});}}return events;}
    const want=this.tune[this.index],off=note===null?null:Math.abs(((note-want.semi+6)%12+12)%12-6);
    if(off!==null&&off<=1.2)this.hold+=dt;else this.hold=Math.max(0,this.hold-dt*.8);
    if(this.hold>=.32){this.score+=10;events.push({type:'got',note:want});this.index++;this.hold=0;this.clock=7;
      if(this.index>=this.tune.length){events.push({type:'round'});this.score+=5*this.tune.length;this.grow();this.phase='wait';this.clock=1.1;}}
    else if(this.clock<=0){this.hurt(events);this.phase='wait';this.clock=1.2;}
    return events;
  }
}

// Two players, one microphone: One shouts "one!" to hit and Two shouts "two!".
// Each word is learned from its loud middle, because the edges of "one" (w, n) sound much like "oo".
export class Words{
  constructor(){this.known=[null,null];this.streak=[0,0];this.held=null;this.quiet=0;this.apart=true;}
  learn(player,frames){const top=Math.max(...frames.map(f=>f.db)),v=frames.filter(f=>f.shape&&f.db>top-9).map(f=>f.shape);if(v.length<6)return false;this.known[player]={bright:median(v.map(s=>s.bright)),centre:median(v.map(s=>s.centre))};return true;}
  static gap(a,b){return Math.hypot(Math.log2(a.centre/b.centre)*2,(a.bright-b.bright)/16);}
  // If the two words came out alike, any shout counts for whoever is due to hit.
  compare(){this.apart=Words.gap(...this.known)>.55;return this.apart;}
  which(shape){if(shape.bright>Math.max(...this.known.map(k=>k.bright))+16)return null;const [a,b]=this.known.map(k=>Words.gap(k,shape));return a<b?0:1;}
  // Returns the player whose word has just been heard, once per shout.
  hear(loud,shape,dt,due=0){
    if(!loud){this.quiet+=dt;if(this.quiet>.06){this.held=null;this.streak=[0,0];}return null;}
    this.quiet=0;if(!shape)return null;const p=this.apart?this.which(shape):this.held??due;if(p===null)return null;
    this.streak[1-p]=0;this.streak[p]+=dt;if(this.streak[p]<.05||this.held===p)return null;this.held=p;return p;
  }
}

// d runs along the table from One (0) to Two (1), s across it (-1 to 1), z is height.
export const WIN=7,NET=.16;
export class PingPong{
  constructor(random=Math.random){this.random=random;this.kind='pong';this.points=[0,0];this.phase='serve';this.server=0;this.clock=0;this.time=0;this.rally=0;this.longest=0;this.over=false;this.lag=.13;this.paddles=[0,0];this.swung=[9,9];this.place();}
  get score(){return this.longest;}
  // Whose word counts now.
  get due(){return this.phase==='serve'?this.server:this.to;}
  place(){this.ball={d:this.server?1.04:-.04,s:0,z:.24};this.paddles[this.server]=0;}
  hit(player,power,off,events){
    const smash=power>.8,soft=power<.3,pace=Math.max(1.2,1.95-this.rally*.05);
    this.out=smash&&Math.abs(off)>.17;this.smash=smash;this.flight=Math.max(.92,pace*(smash?.74:soft?1.15:1));this.lift=smash?.17:soft?.42:.3;this.bounce=this.out?.97:.72;
    // Early sends the ball across the table, late sends it straight down the line.
    const side=this.ball.s>=0?1:-1,aim=clamp(off/.2,-1,1)*side*.55+(this.random()-.5)*.5;
    this.from={d:clamp(this.ball.d,-.14,1.14),s:this.ball.s,z:Math.max(.12,this.ball.z)};this.aim=clamp(aim,-.7,.7);this.to=1-player;this.t=0;this.bounced=false;this.whiffed=false;this.phase='rally';this.rally++;this.longest=Math.max(this.longest,this.rally);this.swung[player]=0;
    events.push({type:'hit',player,power,smash,perfect:this.rally>1&&Math.abs(off)<.06});
  }
  point(player,why,events){this.points[player]++;events.push({type:'point',player,why});this.rally=0;this.phase='serve';
    if(this.points[player]>=WIN){this.over=true;this.winner=player;events.push({type:'over'});return;}
    this.server=Math.floor((this.points[0]+this.points[1])/2)%2;this.clock=1.3;}
  // Seconds until the ball is best hit, once it is on its way.
  get until(){return this.phase==='rally'?this.flight-this.t:null;}
  step(dt,{swings=[]}={}){
    const events=[];if(this.over)return events;this.time+=dt;this.swung=this.swung.map(t=>t+dt);
    if(this.phase==='serve'){const was=this.clock;this.clock-=dt;if(this.clock>0)return events;if(was>0||!this.ready){this.ready=true;this.place();}for(const w of swings)if(w.player===this.server){this.hit(w.player,Math.min(.75,w.power),0,events);break;}return events;}
    this.t+=dt;const u=this.t/this.flight,b=this.bounce,end=this.to?1.1:-.1;
    this.ball.d=this.from.d+(end-this.from.d)*u;this.ball.s=this.from.s+(this.aim-this.from.s)*u;
    if(u<b){const v=u/b;this.ball.z=this.from.z*(1-v)+4*this.lift*v*(1-v);}
    else{if(!this.bounced){this.bounced=true;events.push({type:this.out?'long':'bounce'});}const w=(u-b)/(1-b)*.5;this.ball.z=this.out?-w*.6:Math.max(-.5,4*.27*w*(1-w));}
    this.paddles[this.to]=ease(this.paddles[this.to],this.aim,dt,.16);this.paddles[1-this.to]=ease(this.paddles[1-this.to],0,dt,.4);
    // A shout is heard a moment after it starts, so the ball is judged where it was then.
    const off=this.t-this.lag-this.flight;
    for(const w of swings){if(w.player!==this.to||u<.5||this.whiffed||this.out)continue;
      if(off<-.36){this.whiffed=true;this.swung[w.player]=0;events.push({type:'whiff',player:w.player});}
      else if(off<=.2){this.hit(w.player,w.power,off,events);return events;}}
    if(off>.24)this.point(this.out?this.to:1-this.to,this.out?'out':this.whiffed?'soon':'miss',events);
    return events;
  }
}
