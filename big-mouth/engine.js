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
// With the pitch known, print is the outline of the sound: how strong it is at each of these heights, whatever note it is on.
const OUTLINE=[300,400,520,660,820,1000,1220,1500,1900,2400,3000];
export function vowel(input,rate,hz=0){
  const step=Math.max(1,Math.round(rate/12000)),n=Math.min(512,Math.floor(input.length/step)),r=rate/step,x=new Float32Array(n);
  for(let i=0;i<n;i++){let v=0;for(let j=0;j<step;j++)v+=input[i*step+j];x[i]=v*(.5-.5*Math.cos(2*Math.PI*i/(n-1)));}
  let low=1e-9,high=1e-9,moment=0;
  for(let k=Math.ceil(200*n/r);k*r/n<3600;k++){const hz=k*r/n,c=2*Math.cos(2*Math.PI*k/n);let a=0,b=0;for(let i=0;i<n;i++){const s=x[i]+c*a-b;b=a;a=s;}const power=a*a+b*b-c*a*b;if(hz<1400){low+=power;moment+=power*Math.log2(hz);}else if(hz>1500)high+=power;}
  const shape={bright:10*Math.log10(high/low),centre:2**(moment/low)};if(!hz)return shape;
  const at=f=>{const c=2*Math.cos(2*Math.PI*f/r);let a=0,b=0;for(let i=0;i<n;i++){const s=x[i]+c*a-b;b=a;a=s;}return a*a+b*b-c*a*b;},peaks=[];
  for(let k=1;k*hz<3600;k++)peaks.push([Math.log2(k*hz),10*Math.log10(Math.max(at(k*hz-18),at(k*hz),at(k*hz+18))+1e-9)]);
  const top=Math.max(...peaks.map(p=>p[1]));let k=0;
  const print=OUTLINE.map(f=>{const l=Math.log2(f);while(k<peaks.length-2&&peaks[k+1][0]<l)k++;const [a,b]=[peaks[k],peaks[k+1]??peaks[k]],u=b===a?0:clamp((l-a[0])/(b[0]-a[0]));return Math.max(-42,a[1]+(b[1]-a[1])*u-top);});
  const mean=print.reduce((a,b)=>a+b)/print.length;shape.print=print.map(v=>v-mean);shape.hz=hz;return shape;
}
export const roundEnough=v=>v.bright<-9&&v.centre>250&&v.centre<1050;
export const midi=hz=>69+12*Math.log2(hz/440);
export const hertz=m=>440*2**((m-69)/12);
// Everyone sings in their own octave, so any octave of a note counts.
export function fold(semi){while(semi<-2.5)semi+=12;while(semi>14.5)semi-=12;return semi;}
export const median=list=>{const s=[...list].sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:null;};

// Listens for command words in the players' own voices. Each word is kept as it was said at the start: the outlines of
// its sounds, in order. A new sound is followed along every one of them, and only counts if it keeps close from its
// beginning until enough of the word has gone by.
const apartBy=(a,b)=>{let n=0;for(let i=0;i<a.length;i++)n+=(a[i]-b[i])**2;return Math.sqrt(n/a.length);};
// Shouting opens the mouth, which lifts and brightens the whole outline.
const shouted=print=>{const v=OUTLINE.map((f,i)=>{const l=Math.log2(f/1.2);let k=0;while(k<OUTLINE.length-2&&Math.log2(OUTLINE[k+1])<l)k++;const a=Math.log2(OUTLINE[k]),b=Math.log2(OUTLINE[k+1]);return print[k]+(print[k+1]-print[k])*clamp((l-a)/(b-a))+i*.7;}),m=v.reduce((a,b)=>a+b)/v.length;return v.map(x=>x-m);};
export class Ears{
  // strict is how close it must keep (dB), enough how much of the word must have gone by, and soon the most frames that can take.
  constructor(count,{strict=4.6,enough=.5,soon=9}={}){this.count=count;this.strict=strict;this.enough=enough;this.soon=soon;this.limits=Array(count).fill(strict);this.words=Array.from({length:count},()=>[]);this.usual=[];this.others=[];this.rest();}
  rest(){this.paths=null;this.peak=-120;this.frames=0;this.said=null;this.active=null;this.held=0;this.off=0;this.quiet=0;this.voiced=0;this.told=false;this.lead=0;}
  // Trim a spoken word, given as {db, shape} frames, to its clear and loud part.
  static clip(frames){const top=Math.max(...frames.map(f=>f.db));return frames.filter(f=>f.shape?.print&&f.db>top-14);}
  // takes is a list of the same word said a few times.
  teach(i,takes){const good=takes.map(Ears.clip).filter(t=>t.length>=5);if(good.length<Math.min(2,takes.length))return false;
    const size=t=>median(t.map(f=>f.db)),least=Math.min(...good.map(size)),loud=good.map(t=>size(t)>least+7),known=loud.some(Boolean);
    // A shout that was really heard is far better than a guess at one, and only counts when it is loud again.
    this.words[i]=good.map((t,n)=>Object.assign(t.slice(0,70).map(f=>({a:f.shape.print,b:known?null:shouted(f.shape.print)})),{loud:loud[n]}));
    this.usual[i]=median(good.filter((t,n)=>!loud[n]).flat().map(f=>f.db));this.limits[i]=this.strict;this.measure(i);return true;}
  // Nobody says a word the same way twice. Allow a little more room if these takes differ, but never much.
  measure(i){const all=this.words[i].filter(t=>!t.loud),words=this.words,rest=this.others;let worst=0;this.others=[];if(all.length>1)for(const take of all){this.words=words.map((w,k)=>k===i?all.filter(t=>t!==take):[]);this.rest();let least=99;for(const t of take)least=Math.min(least,this.follow(t.a,-99).fits[i]);if(least<99)worst=Math.max(worst,least);}this.words=words;this.others=rest;this.limits[i]=clamp(worst+1.2,this.strict,this.strict+1.4);this.rest();}
  // Something else said in the same voice, such as the "hello" at the start.
  ignore(frames){const t=Ears.clip(frames);if(t.length>=5)this.others=[t.map(f=>({a:f.shape.print,b:f.shape.print}))];}
  // High voices, such as a child's shout, leave wide gaps in the outline, so they get a little more room.
  follow(print,db,hz=0){
    const room=clamp((hz-300)/60,0,1.5);
    const all=[...this.words.flatMap((takes,i)=>takes.map(take=>({take,i}))),...this.others.map(take=>({take,i:-1}))];
    this.peak=Math.max(this.peak,db);this.paths??=all.map(({take})=>take.map(()=>null));const fits=Array(this.count).fill(99);let rival=99;
    all.forEach(({take,i},n)=>{const loud=i>=0&&db>this.usual[i]+5;const old=this.paths[n],now=take.map((t,j)=>{
      let from=this.frames<6&&j<3?{sum:0,n:0}:null;for(const p of [old[j],old[j-1],old[j-2]])if(p&&(!from||!from.n||p.sum/p.n<from.sum/from.n))from=p;if(!from)return null;
      const d=Math.max(0,apartBy(t.a,print)-room);return {sum:from.sum+Math.min(12,loud&&t.b?Math.min(d,apartBy(t.b,print)):d),n:from.n+1};});
      this.paths[n]=now;if(take.loud&&this.peak<=this.usual[i]+5)return;now.forEach((p,j)=>{if(p&&p.n>=4&&j>=Math.min(this.soon,(take.length-1)*this.enough)){if(i<0)rival=Math.min(rival,p.sum/p.n);else fits[i]=Math.min(fits[i],p.sum/p.n*(take.loud?1.2:1));}});});
    this.frames++;return {fits,rival};
  }
  // The word, if the sound so far fits one and only one of them.
  pick({fits,rival}){const best=fits.indexOf(Math.min(...fits));return fits[best]<this.limits[best]&&fits[best]<rival&&!fits.some((v,i)=>i!==best&&v<fits[best]+.5)?best:null;}
  // Call for every frame. Returns the word once, as soon as it is sure; active is the word still being said.
  hear(loud,db,shape,dt){
    if(!loud){this.quiet+=dt;if(this.quiet>.055)this.rest();return null;}
    this.quiet=0;if(this.active!==null&&(this.held+=dt)>.75)this.active=null;
    // A long hiss before the voice starts belongs to some other word.
    if(!shape?.print){if(!this.voiced)this.lead+=dt;return null;}
    this.voiced+=dt;if(this.said!==null){
      const near=Math.min(...this.words[this.said].flat().map(t=>Math.min(apartBy(t.a,shape.print),t.b?apartBy(t.b,shape.print):99)));this.off=near>this.limits[this.said]+3?this.off+dt:0;if(this.off>.1)this.active=null;return null;}
    if(this.lead>.16||this.voiced>.6)return null;
    const w=this.pick(this.follow(shape.print,db,shape.hz));if(w===null)return null;this.said=this.active=w;this.held=0;return w;
  }
  // True once for each sound that was not a command.
  get wrong(){if(this.told||this.said!==null||this.voiced+this.lead<.35)return false;return this.told=true;}
}
export class Voice{
  constructor(){this.floor=-60;this.top=-20;this.home=null;this.level=0;this.note=null;this.gap=0;this.ort=false;this.ears=new Ears(1);}
  // Room noise, then an ordinary spoken word: a word lands near the middle and a shout near the top.
  tune(quiet,spoken){this.floor=clamp(median(quiet)??-60,-90,-25);this.top=clamp(Math.max(spoken+12,this.floor+22),this.floor+15,-3);}
  // Learn this player's own "ort" from a few barks. False if it was some other sound.
  learn(takes){const v=takes.flatMap(Ears.clip).map(f=>f.shape);if(v.length<4||!roundEnough({bright:median(v.map(s=>s.bright)),centre:median(v.map(s=>s.centre))}))return false;return this.ort=this.ears.teach(0,takes);}
  // Loudness that counts only while the player says "ort". Returns true once for each sound that was something else.
  bark(db,shape,dt){this.ears.hear(db>this.floor+7,db,shape,dt);const wrong=this.ears.wrong;this.update(this.ears.active===0?db:-120,null,dt);return wrong;}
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
// The two players' words in Ping Pong.
export class Words extends Ears{
  constructor(){super(2,{strict:4,enough:.7,soon:16});this.apart=true;}
  get ready(){return this.words.every(w=>w.length);}
  // Can the two be told apart? If not, either word counts for whoever is due, but still nothing else does.
  compare(){this.apart=[0,1].every(i=>this.words[i].every(take=>{this.rest();const own=this.words[i];this.words[i]=[];let least=99;for(const t of take)least=Math.min(least,this.follow(t.a,-99).fits[1-i]);this.words[i]=own;this.rest();return least>2.2;}));return this.apart;}
  pick(f){if(this.apart)return super.pick(f);const d=Math.min(...f.fits);return d<Math.min(...this.limits)&&d<f.rival?0:null;}
  listen(loud,db,shape,dt,due=0){const w=this.hear(loud,db,shape,dt);return w===null||this.apart?w:due;}
}

// d runs along the table from One (0) to Two (1), s across it (-1 to 1), z is height.
export const WIN=7,NET=.16;
export class PingPong{
  constructor(random=Math.random){this.random=random;this.kind='pong';this.points=[0,0];this.phase='serve';this.server=0;this.clock=0;this.time=0;this.rally=0;this.longest=0;this.over=false;this.lag=.19;this.paddles=[0,0];this.swung=[9,9];this.place();}
  get score(){return this.longest;}
  // Whose word counts now.
  get due(){return this.phase==='serve'?this.server:this.to;}
  place(){this.ball={d:this.server?1.04:-.04,s:0,z:.24};this.paddles[this.server]=0;}
  hit(player,power,off,events){
    const smash=power>.8,soft=power<.3,pace=Math.max(1,1.66-this.rally*.05);
    this.out=smash&&Math.abs(off)>.17;this.smash=smash;this.flight=Math.max(.8,pace*(smash?.74:soft?1.15:1));this.lift=smash?.17:soft?.42:.3;this.bounce=this.out?.97:.72;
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

// How strong a moment of sound is in each of 30 bands from low to high.
const SIZE=2048,BANDS=30,HANN=Float32Array.from({length:SIZE},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/SIZE)),RE=new Float32Array(SIZE),IM=new Float32Array(SIZE);
export function bands(input,rate){
  IM.fill(0);for(let i=0,j=0;i<SIZE;i++){RE[j]=input[i]*HANN[i];let b=SIZE>>1;while(j&b){j^=b;b>>=1;}j|=b;}
  for(let len=2;len<=SIZE;len*=2){const h=len/2;for(let k=0;k<h;k++){const c=Math.cos(2*Math.PI*k/len),s=-Math.sin(2*Math.PI*k/len);for(let i=k;i<SIZE;i+=len){const q=i+h,x=RE[q]*c-IM[q]*s,y=RE[q]*s+IM[q]*c;RE[q]=RE[i]-x;IM[q]=IM[i]-y;RE[i]+=x;IM[i]+=y;}}}
  const mel=f=>2595*Math.log10(1+f/700),lo=mel(90),hi=mel(7000),edge=i=>700*(10**((lo+(hi-lo)*i/(BANDS+1))/2595)-1)*SIZE/rate;
  return Array.from({length:BANDS},(_,b)=>{const from=edge(b),top=edge(b+1),to=edge(b+2);let sum=0,w=0;for(let k=Math.floor(from);k<=Math.ceil(to)&&k<SIZE/2;k++){const t=k<top?(k-from)/(top-from):(to-k)/(to-top);if(t>0){sum+=(RE[k]**2+IM[k]**2)*t;w+=t;}}return Math.sqrt(sum/Math.max(w,1e-6));});
}
// Two people chanting over each other into one microphone. Each voice is kept as a handful of its own sounds, and every
// moment is rebuilt as a blend of both sets. A player gets a word only for sound that the other player's voice can't explain.
const total=x=>x.reduce((a,b)=>a+b,0);
export class Chant{
  constructor(){this.sets=[null,null];this.limits=[.05,.05];this.rest();}
  rest(){this.ears=[0,1].map(()=>({low:-99,high:-99,up:false,proof:0,since:9}));}
  get ready(){return this.sets.every(Boolean);}
  // frames are the bands of this player chanting their word alone.
  teach(p,frames){
    const top=Math.max(...frames.map(total)),clear=frames.filter(f=>total(f)>top*.12).map(f=>{const s=total(f);return f.map(v=>v/s);}),apart=(a,b)=>a.reduce((t,v,i)=>t+Math.abs(Math.sqrt(v)-Math.sqrt(b[i])),0),kinds=[clear[clear.length>>1]];
    while(kinds.length<Math.min(10,clear.length)){let best=clear[0],far=-1;for(const f of clear){const d=Math.min(...kinds.map(k=>apart(k,f)));if(d>far){far=d;best=f;}}kinds.push(best);}
    const sums=kinds.map(()=>Array(BANDS).fill(1e-5));for(const f of clear){let k=0;kinds.forEach((o,i)=>{if(apart(o,f)<apart(kinds[k],f))k=i;});f.forEach((v,b)=>sums[k][b]+=v);}
    this.sets[p]=sums.map(f=>{const s=total(f);return f.map(v=>v/s);});
    // Rougher voices are harder to rebuild, so let each one be as far off as it was while it was being learned.
    const off=clear.map(f=>this.blend(this.sets[p],f,1).off).sort((a,b)=>a-b);this.limits[p]=clamp(off[Math.floor(off.length*.8)]*2.5,.05,.1);this.rest();
  }
  // Play back what each player chanted. It must move that player and not the other one.
  check(chanted){return chanted.every((frames,p)=>{this.rest();const n=[0,0];for(const f of frames)for(const q of this.hear(f,1/60))n[q]++;this.rest();return n[p]>=3&&n[1-p]<=n[p]*.25;});}
  // The blend of these sounds that comes closest to x, and how far off it still is.
  blend(set,x,all){
    const y=Array(BANDS),K=set.length,h=Array(K).fill(all/K),mix=()=>{y.fill(1e-9);for(let k=0;k<K;k++)for(let b=0;b<BANDS;b++)y[b]+=set[k][b]*h[k];};
    for(let t=0;t<25;t++){mix();for(let b=0;b<BANDS;b++)y[b]=x[b]/y[b];for(let k=0;k<K;k++){let s=0;for(let b=0;b<BANDS;b++)s+=set[k][b]*y[b];h[k]*=s;}}
    mix();let off=0;for(let b=0;b<BANDS;b++)off+=(Math.sqrt(x[b])-Math.sqrt(y[b]))**2;return {h,off:off/all};
  }
  // Call for every frame with its bands, or null when it is quiet. Returns the players who just said their word.
  hear(x,dt){
    const said=[];let share=[0,0],own=[0,0],off=1,all=1;
    if(x){const [a,b]=this.sets;all=total(x)+1e-9;const both=this.blend([...a,...b],x,all);off=both.off;share=[total(both.h.slice(0,a.length)),total(both.h.slice(a.length))];own=[this.blend(b,x,all).off-off,this.blend(a,x,all).off-off];}
    const room=(this.limits[0]*share[0]+this.limits[1]*share[1])/((share[0]+share[1])||1);
    this.ears.forEach((e,p)=>{
      const v=20*Math.log10(share[p]+1e-3);e.since+=dt;
      if(e.up){e.high=Math.max(e.high,v);if(v<e.high-4){e.up=false;e.low=v;e.proof=0;}return;}
      e.low=Math.min(e.low,v);if(v<=e.low+4)return;
      e.proof=off<room&&own[p]>.05&&share[p]>all*.1?e.proof+1:Math.max(0,e.proof-.5);
      if(e.proof>=2&&e.since>.1){e.up=true;e.high=v;e.since=0;e.proof=0;said.push(p);}
    });
    return said;
  }
}

// Two sprinters over 100 metres. Every time a player says their own word their runner drives forward, so the quickest tongue wins.
export const TRACK=100,RACES=2;
export class Sprint{
  constructor(random=Math.random){this.random=random;this.kind='sprint';this.points=[0,0];this.best=0;this.time=0;this.over=false;this.race=0;this.line();}
  get score(){return this.best?Math.max(1,20000-Math.round(this.best*100)):0;}
  line(){this.race++;this.phase='set';this.clock=1.1+this.random()*.7;this.run=0;this.runners=[0,1].map(()=>({x:0,v:0,words:0,since:9,stride:0}));}
  get gap(){return Math.abs(this.runners[0].x-this.runners[1].x);}
  step(dt,{said=[]}={}){
    const events=[];if(this.over)return events;this.time+=dt;
    if(this.phase==='set'){if((this.clock-=dt)<=0){this.phase='run';events.push({type:'gun'});}return events;}
    if(this.phase==='won'){for(const r of this.runners){r.v*=Math.exp(-dt*1.6);r.x+=r.v*dt;r.stride+=r.v*dt;}
      if((this.clock-=dt)<=0){if(Math.max(...this.points)>=RACES){this.over=true;this.winner=this.points[0]>this.points[1]?0:1;events.push({type:'over'});}else{this.line();events.push({type:'line'});}}return events;}
    this.run+=dt;const before=this.runners.map(r=>r.x);
    // Each word is a push. Whoever is behind gets a slightly bigger one, so a race is never lost at the start.
    for(const p of said){const r=this.runners[p],behind=Math.max(0,this.runners[1-p].x-r.x);r.v+=3.3*(1+Math.min(.2,behind*.01))/(1+r.v*.04);r.words++;r.since=0;events.push({type:'word',player:p});}
    for(const r of this.runners){r.since+=dt;r.v*=Math.exp(-dt*1.05);r.x+=r.v*dt;r.stride+=r.v*dt;}
    const at=this.runners.map((r,i)=>r.x>=TRACK?this.run-dt*(r.x-TRACK)/Math.max(1e-6,r.x-before[i]):99);
    if(Math.min(...at)<99){const p=at[0]===at[1]?(this.random()<.5?0:1):at[0]<at[1]?0:1,time=at[p];this.points[p]++;if(!this.best||time<this.best)this.best=time;this.phase='won';this.clock=2.6;this.last=p;this.finish=time;events.push({type:'finish',player:p,time,close:this.gap<1.2});}
    return events;
  }
}
