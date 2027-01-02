import {fresh,pack,unpack,merge,toCode,fromCode,migrate,combine,tick,hint,promising,living,traits,catalog,ways,chapters,total} from './engine.js';
import {makeWorld} from './world.js';
import {small,large,flip,facedown,order,looks,currentLook,wear} from './cards.js';
const $=id=>document.getElementById(id),KEY='combine-evolve-v2',OLD='combine-evolve-v1',still=matchMedia('(prefers-reduced-motion: reduce)');
const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
// Never write over a save that cannot be read: put it aside first.
try{const raw=localStorage.getItem(KEY);if(raw&&!read(KEY))localStorage.setItem(KEY+'-unreadable',raw)}catch{}
const saved=read(KEY),old=saved?null:read(OLD);let s=saved?unpack(saved):migrate(old),muted=read('combine-evolve-muted')===true;
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const face=(el,id)=>{el.append(node('span',catalog[id].icon),catalog[id].name);el.dataset.item=id;return el};
// The game may be open in two places at once, so take in what the other one found before writing.
function catchUp(there){if(!there)return;if((there.era||0)>s.era){for(const t of [...stickers])drop(t);s=unpack(there);s.board=[];renderTray();return}if((there.era||0)===s.era&&merge(s,there))renderTray()}
let stored=true;function save(){catchUp(read(KEY));s.board=stickers.map(t=>({id:t.id,x:t.x/Math.max(1,board.clientWidth),y:t.y/Math.max(1,board.clientHeight)}));try{localStorage.setItem(KEY,JSON.stringify(pack(s)));stored=true}catch{if(stored)say('This browser is not saving your words.');stored=false}}

// ---- sounds: little pops, higher for new things
let audio;function pop(freqs,type='sine',len=.13){if(muted)return;try{audio??=new AudioContext();audio.resume();freqs.forEach((f,i)=>{const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.075;o.type=type;o.frequency.setValueAtTime(f*.7,t);o.frequency.exponentialRampToValueAtTime(f,t+.05);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.16,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+len+.02)})}catch{}}

let sayTimer;function say(...parts){clearTimeout(sayTimer);$('say').replaceChildren(...parts);if(parts.length)sayTimer=setTimeout(()=>$('say').replaceChildren(),6500)}
const bold=t=>node('b',t);

// ---- the board
const board=$('board');let stickers=[],picked=null,newest=new Set();
const ceiling=()=>$('tools').offsetTop+$('tools').offsetHeight+8; // keep words clear of the buttons
const place=t=>{t.x=Math.max(4,Math.min(board.clientWidth-t.w-4,t.x));t.y=Math.max(ceiling(),Math.min(board.clientHeight-t.h-8,t.y));t.el.style.transform=`translate(${t.x}px,${t.y}px)`};
function put(id,x,y,centre=true){
  const el=face(node('button',undefined,'word'),id);el.type='button';board.append(el);
  const t={id,el,w:el.offsetWidth,h:el.offsetHeight,x,y};if(centre){t.x-=t.w/2;t.y-=t.h/2}place(t);stickers.push(t);
  if(stickers.length>60)drop(stickers[0]);
  el.addEventListener('pointerdown',e=>grab(e,t));
  el.addEventListener('click',e=>{if(e.detail===0)tap(t)}); // keyboard
  el.addEventListener('dblclick',()=>{if(stickers.includes(t)){pick(null);put(t.id,t.x+18,t.y+t.h+10,false);save()}});
  $('empty').hidden=true;return t;
}
function drop(t){if(!t)return;t.el.remove();stickers=stickers.filter(x=>x!==t);if(picked===t)picked=null;$('empty').hidden=stickers.length>0}
function pick(t){picked?.el.classList.remove('picked');picked=t;t?.el.classList.add('picked')}
const shake=el=>{if(!still.matches)el.animate([{translate:'0'},{translate:'-9px'},{translate:'8px'},{translate:'-5px'},{translate:'0'}],{duration:260})};
function clearSpot(w=130,h=50){ // somewhere free to land
  const W=board.clientWidth,H=board.clientHeight,top=ceiling();let best=null,room=-1;
  for(let i=0;i<40;i++){const x=20+Math.random()*Math.max(1,W-w-40),y=top+Math.random()*Math.max(1,H-top-h-26);const d=stickers.length?Math.min(...stickers.map(t=>Math.hypot((t.x-x)*.6,t.y-y))):1e3-Math.hypot(x+w/2-W/2,y-H/2);if(d>room){room=d;best=[x,y]}}
  return best||[20,top];
}
function burst(x,y){if(still.matches)return;for(let i=0;i<14;i++){const p=node('i',undefined,'burst'),a=i/14*Math.PI*2,r=70+Math.random()*50;p.style.left=x-7+'px';p.style.top=y-7+'px';board.append(p);p.animate([{transform:'translate(0,0) scale(1)'},{transform:`translate(${Math.cos(a)*r}px,${Math.sin(a)*r}px) scale(0)`}],{duration:560,easing:'cubic-bezier(.1,.7,.3,1)'}).finished.then(()=>p.remove(),()=>p.remove())}}
// Try a on b. a or b may come straight from the tray (no sticker yet).
function join(aId,bId,a,b){
  const r=combine(s,aId,bId);
  if(!r?.item){pop([150,110],'triangle');say(catalog[aId].name+' and '+catalog[bId].name+' just bounce off each other.');for(const t of [a,b])if(t)shake(t.el);return null}
  const at=b||a,x=at?at.x+at.w/2:board.clientWidth/2,y=at?at.y+at.h/2:board.clientHeight/2;drop(a);drop(b);pick(null);
  const t=put(r.item.id,x,y);if(!still.matches)t.el.animate(['.4','1.18','1'].map(k=>({transform:`translate(${t.x}px,${t.y}px) scale(${k})`})),{duration:260,easing:'ease-out'});
  if(r.fresh){keep();t.el.classList.add('fresh');newest.add(r.item.id);burst(t.x+t.w/2,t.y+t.h/2);pop([523,659,880]);clue=null;const see=node('button',r.item.icon+' '+r.item.name);see.type='button';see.onclick=()=>showCard(r.item.id);say('New! ',see,living(r.item)?' It moved into your world.':'');renderTray(true)}
  else{pop([420,520]);say(r.item.icon+' '+r.item.name+' again.')}
  save();return t;
}
function apart(a,b){const dx=a.x+a.w/2-b.x-b.w/2||1,dy=a.y+a.h/2-b.y-b.h/2||1,d=Math.hypot(dx,dy);a.x+=dx/d*(b.w*.5+40);a.y+=(dy<0?-1:1)*(b.h+14-Math.abs(dy));a.el.style.transition=still.matches?'':'transform .2s cubic-bezier(.2,1.6,.4,1)';place(a);setTimeout(()=>{a.el.style.transition=''},220)}
function tap(t){if(!picked){pick(t);say('Now tap what to mix with ',bold(catalog[t.id].name),'.');pop([330])}else if(picked===t){pick(null);say()}else join(picked.id,t.id,picked,t)}

const over=(m)=>{const cx=m.x+m.w/2,cy=m.y+m.h/2;return stickers.filter(t=>t!==m&&Math.abs(t.x+t.w/2-cx)<(t.w+m.w)*.42&&Math.abs(t.y+t.h/2-cy)<(t.h+m.h)*.42).sort((p,q)=>Math.hypot(p.x-m.x,p.y-m.y)-Math.hypot(q.x-m.x,q.y-m.y))[0]};
let target=null;function aim(t){if(t===target)return;target?.el.classList.remove('yes');target=t||null;target?.el.classList.add('yes')}
function grab(e,t){
  if(e.button)return;e.preventDefault();for(const m of t.el.getAnimations())m.finish();board.append(t.el);t.el.focus({preventScroll:true});t.el.setPointerCapture(e.pointerId);
  const sx=e.clientX,sy=e.clientY,ox=t.x,oy=t.y,box=board.getBoundingClientRect();let moved=false;stickers=[...stickers.filter(x=>x!==t),t];
  const move=e=>{const dx=e.clientX-sx,dy=e.clientY-sy;if(!moved&&Math.hypot(dx,dy)<6)return;moved=true;t.el.classList.add('held');t.x=ox+dx;t.y=oy+dy;t.el.style.transform=`translate(${t.x}px,${t.y}px)`;aim(over(t))};
  const end=e=>{t.el.removeEventListener('pointermove',move);t.el.removeEventListener('pointerup',end);t.el.removeEventListener('pointercancel',end);t.el.classList.remove('held');const hit=target;aim(null);
    if(!moved){if(e.type==='pointerup')tap(t);return}
    if(e.clientX<box.left||e.clientX>box.right||e.clientY>box.bottom+4){drop(t);save();return} // thrown back in the tray
    if(hit){pick(null);if(!join(t.id,hit.id,t,hit)){apart(t,hit)}}else place(t);save()};
  t.el.addEventListener('pointermove',move);t.el.addEventListener('pointerup',end);t.el.addEventListener('pointercancel',end);
}

// ---- the tray
const words=$('words');
function fromTray(id){ // tapped, or pressed with a key
  if(picked){join(id,picked.id,null,picked);return}
  const [x,y]=clearSpot();put(id,x,y,false);pop([330]);save();
}
words.addEventListener('pointerdown',e=>{
  const b=e.target.closest('[data-item]');if(!b||e.button)return;const id=b.dataset.item,sx=e.clientX,sy=e.clientY,side=matchMedia('(min-width:820px)').matches,mouse=e.pointerType==='mouse';let ghost=null,w=0,h=0;
  const box=board.getBoundingClientRect();
  const move=e=>{const dx=e.clientX-sx,dy=e.clientY-sy;
    if(!ghost){const out=mouse?Math.hypot(dx,dy)>6:side?Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy):dy<-8&&-dy>Math.abs(dx)*.8;if(!out)return;ghost=face(node('div',undefined,'word ghost held'),id);document.body.append(ghost);w=ghost.offsetWidth;h=ghost.offsetHeight;try{b.setPointerCapture(e.pointerId)}catch{}}
    ghost.style.transform=`translate(${e.clientX-w/2}px,${e.clientY-h/2-(mouse?0:16)}px)`;aim(over({x:e.clientX-box.left-w/2,y:e.clientY-box.top-h/2-(mouse?0:16),w,h}))};
  const end=e=>{removeEventListener('pointermove',move);removeEventListener('pointerup',end);removeEventListener('pointercancel',end);const hit=target;aim(null);
    if(!ghost)return;ghost.remove();b.dataset.dragged='1';setTimeout(()=>delete b.dataset.dragged,60);if(e.type!=='pointerup')return;
    const x=e.clientX-box.left,y=e.clientY-box.top-(mouse?0:16);if(e.clientX>box.right||e.clientY>box.bottom)return;
    pick(null);const t=put(id,x,y);if(hit){if(!join(id,hit.id,t,hit))apart(t,hit)}else pop([330]);save()};
  addEventListener('pointermove',move);addEventListener('pointerup',end);addEventListener('pointercancel',end);
});
words.addEventListener('click',e=>{const b=e.target.closest('[data-item]');if(b&&!b.dataset.dragged)fromTray(b.dataset.item)});
words.addEventListener('dragstart',e=>e.preventDefault());
words.addEventListener('wheel',e=>{if(!matchMedia('(min-width:820px)').matches&&!e.deltaX){words.scrollLeft+=e.deltaY;e.preventDefault()}},{passive:false});
function renderTray(home){
  const q=$('search').value.trim().toLowerCase(),live=promising(s),how=$('sort').value;let list=Object.values(s.items).reverse();$('found').textContent=list.length;
  if(q)list=list.filter(x=>x.name.toLowerCase().includes(q)).sort((a,b)=>b.name.toLowerCase().startsWith(q)-a.name.toLowerCase().startsWith(q));
  if(how==='az')list.sort((a,b)=>a.name.localeCompare(b.name));if(how==='todo')list=list.filter(x=>live.has(x.id));
  words.replaceChildren(...list.map(x=>{const b=face(node('button',undefined,'word'+(newest.has(x.id)?' new':'')+(live.has(x.id)?'':' done')),x.id);b.type='button';if(!live.has(x.id))b.title='Nothing new to make with this yet';return b}));
  if(!list.length)words.append(node('p',q?'You haven’t found that yet.':'You have found everything!','none'));
  if(home&&!q)words.scrollTo(0,0);
  $('play').style.setProperty('--tray',$('tray').offsetHeight+'px');
}
$('total').textContent=total.toLocaleString('en');$('search').oninput=()=>renderTray(true);$('sort').onchange=()=>renderTray(true);
$('clear').onclick=()=>{pick(null);for(const t of [...stickers])drop(t);say();save()};
const soundLabel=()=>{$('sound').textContent=muted?'Sound off':'Sound on';$('sound').setAttribute('aria-pressed',String(!muted))};
$('sound').onclick=()=>{muted=!muted;soundLabel();try{localStorage.setItem('combine-evolve-muted',JSON.stringify(muted))}catch{}pop([523])};soundLabel();
// First press: half the answer. Second press: the rest.
let clue=null;$('hint').onclick=()=>{
  if(clue&&!s.items[clue.id]){const [a,b]=clue.pair;say(bold(catalog[a].name+' + '+catalog[b].name));clue=null;return}
  const h=hint(s);if(!h){say('You have found everything. Every last thing!');return}
  clue={id:h[0],pair:[h[1],h[2]]};say(bold(catalog[h[1]].name+' + ?'),' = '+catalog[h[0]].icon,'  Press Hint again for the rest.');
};

// ---- the book
// One card, full size. Tapping it turns it over; the words on it lead to their own cards.
let shownCard='';
const cardList=()=>order.filter(id=>s.items[id]);
function showCard(id){
  if(!s.items[id])return;shownCard=id;const card=large(s.items[id],s.items,i=>{const b=face(node('button',undefined,'word'),i);b.type='button';b.onclick=e=>{e.stopPropagation();showCard(i)};return b});
  if(s.items[id].name.length>13)card.querySelectorAll('h3.name').forEach(h=>h.classList.add('long'));
  card.onclick=turnCard;
  card.onpointermove=e=>{if(still.matches||card.classList.contains('flipped'))return;const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;card.classList.add('tilting');card.style.setProperty('--rx',(x-.5)*16+'deg');card.style.setProperty('--ry',(.5-y)*12+'deg');card.style.setProperty('--mx',100-x*100+'%');card.style.setProperty('--my',100-y*100+'%')};
  card.onpointerleave=card.onpointerup=()=>{card.classList.remove('tilting');for(const p of ['--rx','--ry','--mx','--my'])card.style.removeProperty(p)};
  $('card').replaceChildren(card);$('flip').textContent='Flip';const list=cardList(),at=list.indexOf(id);$('prevCard').disabled=at<=0;$('nextCard').disabled=at>=list.length-1;
  if(!$('cardView').open)$('cardView').showModal();if(!still.matches)card.animate([{transform:'scale(.86) rotate(-3deg)',opacity:0},{transform:'none',opacity:1}],{duration:260,easing:'cubic-bezier(.2,1.4,.4,1)'});
}
function turnCard(){const card=$('card').firstElementChild;if(card)$('flip').textContent=flip(card)?'Front':'Flip'}
const stepCard=d=>{const list=cardList(),id=list[list.indexOf(shownCard)+d];if(id)showCard(id)};
$('flip').onclick=turnCard;$('prevCard').onclick=()=>stepCard(-1);$('nextCard').onclick=()=>stepCard(1);
$('cardView').addEventListener('keydown',e=>{if(e.key==='ArrowLeft')stepCard(-1);if(e.key==='ArrowRight')stepCard(1)});
$('cardView').addEventListener('click',e=>{if(e.target===$('cardView')||e.target.className==='stand')$('cardView').close()});
$('toBoard').onclick=()=>{$('cardView').close();if($('book').open)$('book').close();pick(null);const [x,y]=clearSpot();put(shownCard,x,y,false);pop([330]);save()};
// Looks: each one changes the board, the words and the cards.
const remeasure=()=>{for(const t of stickers){t.w=t.el.offsetWidth;t.h=t.el.offsetHeight;place(t)}$('play').style.setProperty('--tray',$('tray').offsetHeight+'px')};
function renderLooks(){document.querySelector('#look .samples').replaceChildren(...looks.map(([id,name])=>{const b=node('button',undefined,'sample');b.type='button';b.dataset.look=id;b.setAttribute('aria-pressed',String(id===currentLook()));const c=small('dragon');const card=node('span',undefined,c.className);card.append(...c.childNodes);b.append(card,node('strong',name),node('em',id===currentLook()?'Wearing it':''));b.onclick=()=>{wear(id);renderLooks();remeasure();document.fonts?.ready.then(remeasure);pop([440,554])};return b}))}
$('openLook').onclick=()=>{renderLooks();$('look').showModal()};wear(currentLook());
function renderBook(){
  $('pages').replaceChildren(...chapters.flatMap(([type,title])=>{const all=Object.values(catalog).filter(x=>x.type===type),have=order.filter(id=>s.items[id]&&catalog[id].type===type);if(!all.length)return [];
    const h=node('h3',title);h.append(node('small',have.length+' of '+all.length));const shelf=node('div',undefined,'binder');shelf.append(...have.map(id=>{const b=small(id);b.onclick=()=>showCard(id);return b}));if(have.length<all.length)shelf.append(facedown(all.length-have.length));return [h,shelf]}));
}
// Ask the browser not to clear this away when it tidies up. Once is enough.
let asked=false;function keep(){if(asked)return;asked=true;navigator.storage?.persist?.().catch(()=>{})}
const link=()=>location.origin+location.pathname+'#words='+toCode(s);
function renderKeep(note){
  const n=Object.keys(s.items).length,home=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true,apple=/iPhone|iPad/.test(navigator.userAgent)||navigator.maxTouchPoints>1&&/Mac/.test(navigator.userAgent);
  $('kept').textContent=stored?'Your '+n+' words are saved on this device.':'This browser is not saving your words. Keep a link so you don’t lose them.';
  $('keepTip').textContent=apple&&!home?'Safari can clear them if you stay away for a week, so keep a link too.':'Keep a link as a spare, or to carry on somewhere else.';
  $('keepNote').textContent=note||'';$('getLink').disabled=n<=starterCount;
}
const starterCount=Object.keys(fresh().items).length;
$('getLink').onclick=async()=>{const url=link();
  if(navigator.share&&matchMedia('(pointer: coarse)').matches){try{await navigator.share({title:'My Combine & Evolve words',url});renderKeep('Open that link anywhere to get your words back.');return}catch(e){if(e.name==='AbortError')return}}
  try{await navigator.clipboard.writeText(url);renderKeep('Link copied. Save it in your notes, or send it to yourself.')}catch{$('pasted').value=url;$('pasted').select();renderKeep('Copy the link from the box below.')}};
// Words from a link are added to the ones already here.
function bringIn(text){const got=fromCode(text);if(!got)return 'That doesn’t look like a Combine & Evolve link.';const n=merge(s,got);save();renderTray(true);return n?n+(n===1?' word':' words')+' added.':'You already have all of those.'}
$('paste').onsubmit=e=>{e.preventDefault();const note=bringIn($('pasted').value);$('pasted').value='';renderBook();renderKeep(note)};
$('openBook').onclick=()=>{renderBook();renderKeep();$('book').showModal();$('book').scrollTop=0};
$('reset').onclick=()=>{if(confirm('Start over? Every word you have found will be erased.')){for(const t of [...stickers])drop(t);const era=s.era+1;s=fresh();s.era=era;newest.clear();clue=null;inspect('');renderTray(true);save();$('book').close()}};

// ---- the living world
const canvas=$('planet'),world=makeWorld(canvas);let focus='',paused=false,clock=0,last=0,turn=null;
function inspect(id){focus=s.items[id]&&living(s.items[id])?id:'';world.setFocus(focus);const x=s.items[focus],out=$('inspect');
  if(!x){out.textContent=Object.values(s.items).some(living)?'Tap a creature to meet it. Drag to turn the world.':'Nobody lives here yet. Mix something alive and it will move in.';return}
  const g=traits(x),n=Math.round(s.pop[focus]||0),mood=!n?'died out here.':Math.abs(s.climate-g.ideal)>12?(s.climate>g.ideal?'is too hot.':'is too cold.'):Math.abs(s.moisture-g.wet)>40?(s.moisture>g.wet?'is too wet.':'is too dry.'):'is happy here.';
  out.replaceChildren(bold(x.icon+' '+x.name),' '+mood+' Likes '+g.ideal+'°C. '+(g.solar?'Runs on sunshine.':g.consumer?'Needs plenty of plants around.':g.decomposer?'Eats what others leave behind.':'Feeds everybody else.'))}
function renderWorld(){
  $('tempVal').textContent=s.climate+'°C';$('wetVal').textContent=s.moisture+'%';$('temp').value=s.climate;$('wet').value=s.moisture;
  const list=Object.values(s.items).filter(living).reverse(),box=$('populations');
  if(box.children.length!==list.length||list[0]&&box.firstChild.dataset.item!==list[0].id)box.replaceChildren(...list.map(x=>{const b=face(node('button'),x.id);b.type='button';b.append(node('i'));b.onclick=()=>{inspect(x.id);$('world').scrollTo({top:0,behavior:still.matches?'auto':'smooth'})};return b}));
  list.forEach((x,i)=>{const n=s.pop[x.id]||0,b=box.children[i];b.classList.toggle('gone',!n);b.lastChild.style.width=Math.min(100,n/1.2)+'%'});inspect(focus);
}
$('openWorld').onclick=()=>{renderWorld();$('world').showModal();$('world').scrollTop=0};
$('temp').oninput=e=>{s.climate=+e.target.value;renderWorld()};$('wet').oninput=e=>{s.moisture=+e.target.value;renderWorld()};$('temp').onchange=$('wet').onchange=save;
$('orbit').oninput=e=>world.setAngle(+e.target.value*Math.PI/180);$('zoom').oninput=e=>world.setZoom(+e.target.value/100);
$('pause').onclick=()=>{paused=!paused;$('pause').textContent=paused?'Carry on':'Pause'};
$('seed').onclick=()=>{for(const x of Object.values(s.items).filter(living))if(!s.pop[x.id])s.pop[x.id]=8;renderWorld();save()};
canvas.onpointerdown=e=>{turn={x:e.clientX,y:e.clientY,angle:+$('orbit').value};canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{if(!turn)return;const a=((turn.angle+(e.clientX-turn.x)*.5)%360+360)%360;$('orbit').value=a;world.setAngle(a*Math.PI/180)};
canvas.onpointerup=e=>{if(turn&&Math.hypot(e.clientX-turn.x,e.clientY-turn.y)<8){const r=canvas.getBoundingClientRect(),id=world.pick((e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height);if(id)inspect(id)}turn=null};canvas.onpointercancel=()=>{turn=null};
function draw(time){const open=$('world').open;if(open){if(last&&!paused&&!still.matches)clock+=Math.min(100,time-last);world.render(s,clock||1,time)}last=time;requestAnimationFrame(draw)}
setInterval(()=>{if(!paused&&!document.hidden){tick(s);if($('world').open)renderWorld();if(s.generation%5===0)save()}},2200);
for(const d of document.querySelectorAll('dialog'))d.querySelector('.close').onclick=()=>d.close();

addEventListener('resize',()=>{stickers.forEach(place);$('play').style.setProperty('--tray',$('tray').offsetHeight+'px')});
document.addEventListener('keydown',e=>{const t=stickers.find(t=>t.el===document.activeElement);if(t&&(e.key==='Delete'||e.key==='Backspace')){drop(t);save()}if(e.key==='Escape'&&picked){pick(null);say()}});
for(const b of s.board)put(b.id,b.x*board.clientWidth,b.y*board.clientHeight,false);
renderTray();addEventListener('pagehide',save);
document.addEventListener('visibilitychange',()=>{if(document.hidden)save();else catchUp(read(KEY))}); // phones often close a page without another word
addEventListener('storage',e=>{if(e.key===KEY)catchUp(read(KEY))});
function fromLink(){if(!location.hash.startsWith('#words='))return;const text=location.hash,got=fromCode(text);history.replaceState(null,'',location.pathname+location.search);
  if(!got){say('That link is damaged, so nothing was added.');return}
  const extra=got.found.filter(([id])=>!s.items[id]).length;if(!extra){say('You already have every word from that link.');return}
  if(confirm('Add '+extra+(extra===1?' word':' words')+' from this link? You keep everything you already have.'))say(bringIn(text))}
addEventListener('hashchange',fromLink);setTimeout(fromLink,0);
document.fonts?.ready.then(remeasure);
if(old&&Object.keys(s.items).length>4)say('Welcome back! ',bold(Object.keys(s.items).length+' words'),' came with you from the old game.');
requestAnimationFrame(draw);
