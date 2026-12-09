import {fresh,hydrate,combine,tick,hint,living,traits,hash} from './engine.js';
const $=id=>document.getElementById(id), KEY='combine-evolve-v1';
let s;try{s=hydrate(JSON.parse(localStorage.getItem(KEY)))}catch{s=fresh()}
let picks=[],paused=false,tab='lab',lastSave=0;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
function save(){try{localStorage.setItem(KEY,JSON.stringify(s));$('saveStatus').textContent='✓'}catch{$('saveStatus').textContent=' · storage unavailable'}}
function node(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n}
function choose(id){if(picks.length===2)picks=[];picks.push(id);renderBench();renderInventory()}
function renderBench(){['slotA','slotB'].forEach((id,i)=>{const slot=$(id),item=s.items[picks[i]];slot.replaceChildren();if(item)slot.append(node('b',item.icon),node('span',item.name));else slot.textContent=i?'Select second':'Select first'});$('mix').disabled=picks.length!==2}
function renderInventory(){const q=$('search').value.toLowerCase();const list=Object.values(s.items).reverse().filter(x=>x.name.toLowerCase().includes(q));$('inventory').replaceChildren(...list.map(x=>{const b=node('button',undefined,'item');b.dataset.kind=x.category;b.dataset.item=x.id;b.classList.toggle('selected',picks.includes(x.id));b.append(node('span',x.icon),node('b',x.name));b.addEventListener('click',()=>choose(x.id));return b}))}
function stats(){const items=Object.values(s.items);$('count').textContent=items.length;$('species').textContent=items.filter(living).length;$('wild').textContent=items.filter(x=>x.category==='Ridiculous').length}
function renderGuide(){const items=Object.values(s.items).reverse();$('guideList').replaceChildren(...items.map(x=>{const r=node('div',undefined,'guide-row'),d=node('div');d.append(node('b',x.name),node('small',x.description));if(x.parents)d.append(node('small','From: '+x.parents.map(id=>s.items[id]?.name||id).join(' + ')));r.append(node('span',x.icon),d,node('span',x.category,'tag'));return r}));$('history').replaceChildren(...s.history.slice(0,40).map(h=>node('div',s.items[h.a]?.name+' + '+s.items[h.b]?.name+' → '+s.items[h.id]?.name,'history-row')))}
function renderWorld(){const items=Object.values(s.items).filter(living);$('worldNote').textContent=items.length?'Your discoveries are living here. Adjust climate and watch populations respond.':'Discover living organisms in the laboratory to populate your world.';$('tempVal').textContent=s.climate+'°C';$('wetVal').textContent=s.moisture+'%';$('generation').textContent='Generation '+s.generation;$('populations').replaceChildren(...items.map(x=>{const n=s.pop[x.id]||0,r=node('div',undefined,'pop-row'),bar=node('div',undefined,'bar'),i=node('i');i.style.width=Math.min(100,n/1.2)+'%';bar.append(i);r.append(node('span',x.icon),node('span',x.name),bar,node('b',Math.round(n).toString()));return r}))}
function all(){stats();renderBench();renderInventory();renderGuide();renderWorld();$('chaos').value=s.chaos;$('chaosValue').textContent=s.chaos+'%';$('temp').value=s.climate;$('wet').value=s.moisture}
$('slotA').onclick=()=>{picks.splice(0,1);renderBench();renderInventory()};$('slotB').onclick=()=>{picks.splice(1,1);renderBench();renderInventory()};
$('mix').onclick=()=>{const r=combine(s,...picks);if(!r)return;const box=$('result'),d=node('div');d.append(node('strong',(r.fresh?'New discovery: ':'Rediscovered: ')+r.item.name),node('small',r.item.category+' · '+r.item.description));box.replaceChildren(node('span',r.item.icon,'big'),d);box.classList.toggle('new',r.fresh);picks=[];all();save()};
$('search').oninput=renderInventory;$('hint').onclick=()=>{const h=hint(s);$('result').classList.remove('new');$('result').textContent=h?'Try combining '+h.map(id=>s.items[id].name).join(' + ')+'.':'Try any pair to discover something entirely new!';if(h){picks=h;renderBench();renderInventory()}};
$('chaos').oninput=e=>{s.chaos=+e.target.value;$('chaosValue').textContent=s.chaos+'%';save()};
$('temp').oninput=e=>{s.climate=+e.target.value;renderWorld();save()};$('wet').oninput=e=>{s.moisture=+e.target.value;renderWorld();save()};
$('pause').onclick=()=>{paused=!paused;$('pause').textContent=paused?'Resume':'Pause'};
$('seed').onclick=()=>{for(const x of Object.values(s.items).filter(living))if(!s.pop[x.id])s.pop[x.id]=8;renderWorld();save()};
$('reset').onclick=()=>{if(confirm('Start over? All discoveries on this device will be erased.')){s=fresh();picks=[];$('result').textContent='Choose two discoveries below.';all();save()}};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;document.querySelectorAll('[data-tab]').forEach(x=>x.setAttribute('aria-selected',String(x===b)));for(const id of ['lab','world','guide'])$(id).hidden=id!==tab;if(tab==='guide')renderGuide();if(tab==='world')renderWorld()});
const canvas=$('planet'),ctx=canvas.getContext('2d');
const ellipse=(x,y,rx,ry,color)=>{ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()};
function draw(time){if(tab==='world'&&ctx){const W=900,H=500,t=reduced?0:time/1000;const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,s.climate>34?'#946343':'#4e9098');sky.addColorStop(1,'#d0dbad');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);ellipse(715,85,47,47,'#f8e6a2');
for(let j=0;j<4;j++){const x=(j*271+80+t*5)%1000-50;ellipse(x,58+j%2*48,57,15,'#edf4d66e');ellipse(x+32,63+j%2*48,47,13,'#edf4d66e')}
ellipse(450,360,420,116,'#214c56');ellipse(450,347,420,114,'#58a5ac');ellipse(450,333,332,103,'#c6ad73');ellipse(450,322,311,91,s.moisture<30?'#9a9b60':'#729e60');ellipse(460,302,239,62,s.moisture<30?'#b0a46f':'#8cba72');ellipse(285,344,98,27,'#4c939a');ellipse(285,338,94,24,'#68b7bc');
if(s.items.lava){ctx.fillStyle='#665855';ctx.beginPath();ctx.moveTo(630,300);ctx.lineTo(694,188);ctx.lineTo(748,300);ctx.closePath();ctx.fill();ellipse(694,194,18,6,'#ef9960')}
if(s.items.ice)ellipse(530,292,68,22,'#d8f1eb');
const animals=Object.values(s.items).filter(x=>living(x)&&(s.pop[x.id]||0)>.4);
for(const x of animals){const h=hash(x.id),count=Math.min(10,Math.max(1,Math.ceil(s.pop[x.id]/10)));for(let j=0;j<count;j++){const a=h*.00001+j*2.399,rr=.25+.65*((h+j*73)%101)/100;let px=450+Math.cos(a)*270*rr,py=320+Math.sin(a)*65*rr;
if(x.type==='aquatic'){px=450+Math.cos(a+t*.08)*360;py=347+Math.sin(a+t*.08)*92}
else if(x.type==='animal'){px+=Math.sin(t*.55+a)*15;py+=Math.cos(t*.6+a)*5}
ellipse(px,py+5,11,4,'#183f3966');ctx.font=(x.type==='microbe'?15:27)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(x.icon,px,py-9)}}
if(!animals.length){ctx.fillStyle='#e8f0db';ctx.textAlign='center';ctx.font='20px system-ui';ctx.fillText('A quiet world awaiting its first life…',450,450)}
}requestAnimationFrame(draw)}
setInterval(()=>{if(!paused&&!document.hidden){tick(s);if(tab==='world')renderWorld();if(s.generation-lastSave>=5){lastSave=s.generation;save()}}},2200);
window.addEventListener('pagehide',save);all();requestAnimationFrame(draw);
