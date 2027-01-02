// Hand-built miniature diorama art. All assets are generated locally and cached.
export const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453123;return x-Math.floor(x)};
export const mix=(a,b,t)=>a+(b-a)*t;
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const THEMES=[
 {name:'Garden',sky:['#63b9d8','#fff2c2'],hills:['#8db8ae','#70a78c','#59945d'],grass:['#84af50','#a3ca64','#6d9f4a'],path:['#ddc88c','#b99d60'],accent:'#f9cf70'},
 {name:'Suburban',sky:['#65a7ce','#ffe3bc'],hills:['#9bb8bb','#8eaf9c','#65946f'],grass:['#79a65a','#a4c875','#668f50'],path:['#b9b8a3','#90998b'],accent:'#ffe1a4'},
 {name:'Farm',sky:['#81b9ce','#ffdfa0'],hills:['#b7bb99','#a3ad68','#829247'],grass:['#a8ab4a','#c5bb66','#888c39'],path:['#d9b580','#b39359'],accent:'#ffd488'},
 {name:'Dill Valley',sky:['#6d84b1','#ffd4a0'],hills:['#a8a5b1','#8d9a8b','#627d6a'],grass:['#8b9a56','#a7b16a','#667b46'],path:['#c3ad8c','#a28d6b'],accent:'#ffce86'}
];
export function themeIndex(d){return d<160?0:d<380?1:d<680?2:3}
export function rgba(hex,a){const h=hex.replace('#','');return 'rgba('+parseInt(h.slice(0,2),16)+','+parseInt(h.slice(2,4),16)+','+parseInt(h.slice(4,6),16)+','+a+')'}
export function shade(hex,k){const h=hex.replace('#','');return '#'+[0,2,4].map(i=>clamp(Math.round(parseInt(h.slice(i,i+2),16)*k),0,255).toString(16).padStart(2,'0')).join('')}
export function ellipse(c,x,y,rx,ry,fill){c.beginPath();c.ellipse(x,y,Math.max(.001,rx),Math.max(.001,ry),0,0,Math.PI*2);c.fillStyle=fill;c.fill()}
export function poly(c,p,fill){c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=fill;c.fill()}
export function line(c,p,color,w=.025){c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=w;c.lineCap='round';c.lineJoin='round';c.stroke()}
export function rr(c,x,y,w,h,r,fill){c.beginPath();c.roundRect(x,y,w,h,Math.min(r,w/2,h/2));c.fillStyle=fill;c.fill()}
export function grad(c,x,y,x2,y2,stops){const g=c.createLinearGradient(x,y,x2,y2);for(const [p,col] of stops)g.addColorStop(p,col);return g}
function orb(c,x,y,rx,ry,col){const g=c.createRadialGradient(x-rx*.3,y-ry*.4,0,x,y,Math.max(rx,ry));g.addColorStop(0,shade(col,1.32));g.addColorStop(.55,col);g.addColorStop(1,shade(col,.64));ellipse(c,x,y,rx,ry,g)}
function block(c,x,y,w,h,d,col){
 poly(c,[[x+w,y],[x+w+d,y-d*.52],[x+w+d,y-h-d*.52],[x+w,y-h]],shade(col,.64));
 poly(c,[[x,y-h],[x+w,y-h],[x+w+d,y-h-d*.52],[x+d,y-h-d*.52]],shade(col,1.21));
 rr(c,x,y-h,w,h,.025,grad(c,x,y-h,x+w,y,[[0,shade(col,1.15)],[1,shade(col,.82)]]));
 line(c,[[x+.025,y-h+.025],[x+w-.025,y-h+.025]],rgba('#ffffff',.28),.018);
}
function plank(c,x,y,w,h,col,seed){
 rr(c,x,y,w,h,.022,grad(c,x,y,x+w,y+h,[[0,shade(col,1.15)],[1,shade(col,.76)]]));
 for(let k=0;k<3;k++){const px=x+w*(.12+.7*hash(seed+k));line(c,[[px,y+h*.1],[px+w*.07,y+h*.44],[px-w*.03,y+h*.82]],rgba(shade(col,.62),.45),.012)}
 ellipse(c,x+w*.18,y+h*.15,.025,.025,'#655646');ellipse(c,x+w*.82,y+h*.84,.025,.025,'#655646');
}
function leaves(c,x,y,s,seed,col='#578b42'){
 for(let i=0;i<7;i++){const a=i*2.399+seed;const dx=Math.cos(a)*s*.52,dy=Math.sin(a)*s*.38;orb(c,x+dx,y+dy,s*(.35+hash(seed+i)*.18),s*.39,shade(col,.85+hash(seed+i+10)*.3))}
}
function flower(c,x,y,col,s=1){line(c,[[x,y],[x-.04*s,y-.38*s],[x+.05*s,y-.64*s]],'#4e833d',.045*s);for(let i=0;i<5;i++){const a=i*Math.PI*2/5;orb(c,x+.05*s+Math.cos(a)*.12*s,y-.65*s+Math.sin(a)*.12*s,.09*s,.095*s,col)}orb(c,x+.05*s,y-.65*s,.08*s,.08*s,'#ffdc65')}
function roof(c,x,y,w,h,d,col){
 poly(c,[[x-.12,y],[x+w/2,y-h],[x+w/2+d,y-h-d*.5],[x+w+d+.12,y-d*.5],[x+w+.12,y]],shade(col,.73));
 poly(c,[[x-.12,y],[x+w/2,y-h],[x+w+.12,y]],col);
 for(let k=1;k<5;k++){const t=k/5;line(c,[[x-.12+(w/2+.12)*t,y-h*t],[x+w+.12-(w/2+.12)*t,y-h*t]],rgba('#2a2622',.22),.022)}
 line(c,[[x-.13,y],[x+w/2,y-h],[x+w+.13,y]],shade(col,1.3),.055);
}
function windowArt(c,x,y,w,h){rr(c,x-.045,y-.045,w+.09,h+.09,.03,'#f4e0ad');rr(c,x,y,w,h,.025,grad(c,x,y,x+w,y+h,[[0,'#bce9e2'],[.45,'#6b9da8'],[1,'#37596a']]));poly(c,[[x+.03,y+.03],[x+w*.58,y+.03],[x+.03,y+h*.72]],'#d9f5e2a0');line(c,[[x+w/2,y],[x+w/2,y+h]],'#e7d9b3',.025);line(c,[[x,y+h/2],[x+w,y+h/2]],'#e7d9b3',.025)}
export function paintProp(c,kind,col,seed=1,name=''){
 switch(kind){
 case 'pot': {
  const body=grad(c,-.82,0,.82,-1,[[0,'#8e3f2c'],[.26,'#f3a36e'],[.57,'#cc6e42'],[1,'#843b2d']]);
  poly(c,[[-.75,-1.02],[.75,-1.02],[.49,-.06],[.33,0],[-.34,0],[-.49,-.06]],body);
  ellipse(c,0,-.06,.49,.08,'#99432c');ellipse(c,0,-1.03,.8,.22,'#a95237');ellipse(c,0,-1.06,.65,.15,'#503a26');
  for(let i=0;i<5;i++){const x=(i-2)*.22;line(c,[[x*.3,-1.07],[x,-1.42]],'#4e873e',.05);flower(c,x,-1.12,['#f4a1a8','#ffe681','#c2b5f4'][i%3],.65+hash(seed+i)*.32)}
  rr(c,-.8,-1.06,1.6,.15,.055,grad(c,0,-1.1,0,-.88,[[0,'#ffd0a0'],[1,'#ad502e']]));break;
 }
 case 'crate':{
  block(c,-.86,0,1.63,1.35,.25,'#bd8c50');
  for(let i=0;i<5;i++)plank(c,-.76+i*.29,-1.25,.27,1.13,'#ba884e',seed+i);
  for(const y of [-1.31,-.25])rr(c,-.86,y,1.63,.22,.03,'#8d613c');
  c.save();c.translate(-.65,-.22);c.rotate(-.66);rr(c,-.08,-.13,.23,1.55,.025,'#d8a66a');c.restore();
  rr(c,-.24,-.94,.5,.31,.02,'#f0e3bc');c.fillStyle='#71583d';c.font='bold .12px sans-serif';c.textAlign='center';c.fillText('DILL CO.',.01,-.74);break;
 }
 case 'fence':{
  for(const y of [-1.05,-.47])block(c,-1.12,y+.12,2.14,.18,.13,'#b28d63');
  for(let i=0;i<5;i++){const x=-.94+i*.44;poly(c,[[x,0],[x+.28,0],[x+.28,-1.43],[x+.14,-1.65],[x,-1.43]],grad(c,x,0,x+.28,0,[[0,'#fff2d1'],[.55,'#eadbc0'],[1,'#bba98d']]));line(c,[[x+.08,-1.35],[x+.07,-.22]],'#c6af8d',.017);for(const y of [-.91,-.36])ellipse(c,x+.14,y,.027,.027,'#7b7968')}break;
 }
 case 'bin':{
  const g=grad(c,-.7,0,.7,0,[[0,'#3b5b5c'],[.24,'#b8d1c8'],[.48,'#91aaa7'],[.76,'#668381'],[1,'#365657']]);
  poly(c,[[-.75,-1.45],[.75,-1.45],[.58,-.1],[.38,0],[-.38,0],[-.58,-.1]],g);
  for(let i=0;i<7;i++){const x=-.51+i*.17;line(c,[[x,-1.27],[x*.8,-.13]],'#ffffff38',.035);line(c,[[x+.04,-1.27],[x*.8+.04,-.13]],'#304b4b44',.024)}
  ellipse(c,0,-1.46,.84,.19,'#3c5d60');ellipse(c,0,-1.53,.84,.15,grad(c,0,-1.7,0,-1.38,[[0,'#d2e1d7'],[1,'#668785']]));
  rr(c,-.26,-1.74,.52,.18,.06,'#3d5b58');rr(c,-.15,-1.69,.3,.08,.03,'#a2b9b1');break;
 }
 case 'rock':{
  const p=[[-1.06,-.17],[-.82,-.95],[-.29,-1.47],[.44,-1.39],[.96,-.79],[1.08,-.19],[.6,0],[-.65,0]];
  poly(c,p,grad(c,-1,-1.3,1,0,[[0,'#d1d0bd'],[.4,'#a3aba0'],[1,'#596b63']]));
  poly(c,[p[1],p[2],p[3],[.12,-.72],[-.55,-.57]],'#c7caba');poly(c,[p[3],p[4],p[5],[.42,-.3],[.12,-.72]],'#7c8d83');poly(c,[p[0],[-.55,-.57],[.12,-.72],[.42,-.3],p[6],p[7]],'#8e9b8c');
  for(let i=0;i<13;i++){const x=-.69+hash(seed+i)*1.4,y=-.17-hash(seed+i+20)*.9;ellipse(c,x,y,.03+hash(i)*.04,.025,'#e4dfc455')}
  leaves(c,-.43,-.17,.26,seed,'#688d43');break;
 }
 case 'tree':{
  poly(c,[[-.3,0],[.3,0],[.13,-1.9],[-.12,-2.02]],grad(c,-.3,0,.3,0,[[0,'#a67a4d'],[.5,'#795538'],[1,'#4b3829']]));
  for(let i=0;i<5;i++)line(c,[[-.17+i*.08,-.14],[-.11+i*.05,-.9],[-.09+i*.04,-1.7]],'#4b392b88',.022);
  for(const [x,y,s] of [[-.54,-1.9,.65],[.48,-1.94,.66],[0,-2.54,.76],[-.42,-2.47,.49],[.42,-2.48,.55],[0,-1.98,.74]])leaves(c,x,y,s,seed+x,'#588c43');
  for(let i=0;i<4;i++)orb(c,-.58+hash(seed+i)*1.2,-1.83-hash(seed+i+20)*.6,.09,.085,'#e4974b');break;
 }
 case 'car':{
  for(const x of [-.77,.77]){orb(c,x,-.14,.31,.33,'#303e3b');orb(c,x,-.14,.17,.17,'#aebabb');ellipse(c,x,-.14,.065,.065,'#5d7475')}
  rr(c,-1.13,-.77,2.26,.61,.22,grad(c,0,-.79,0,-.17,[[0,shade(col,1.45)],[.45,col],[1,shade(col,.58)]]));
  poly(c,[[-.72,-.73],[-.42,-1.32],[.49,-1.32],[.94,-.73]],shade(col,.91));poly(c,[[-.59,-.78],[-.34,-1.21],[.42,-1.21],[.78,-.78]],grad(c,0,-1.2,0,-.78,[[0,'#c2e9e7'],[1,'#426b7e']]));
  line(c,[[.05,-1.23],[.15,-.77]],shade(col,.8),.07);line(c,[[-.95,-.65],[.99,-.65]],'#ffffff65',.035);
  for(const x of [-.99,.75]){rr(c,x,-.54,.27,.16,.05,'#fff1b3');rr(c,x,-.32,.27,.06,.025,'#4d5550')}
  rr(c,-.29,-.49,.27,.055,.02,'#f1d5b1');break;
 }
 case 'shed':{
  const barn=name==='Barn';const w=1.85,h=1.5;block(c,-.93,0,w,h,.34,col);
  for(let i=0;i<7;i++){const x=-.87+i*.26;line(c,[[x,-1.43],[x,-.04]],shade(col,.66),.024);line(c,[[x+.035,-1.42],[x+.035,-.05]],rgba('#ffffff',.2),.018)}
  roof(c,-.93,-1.5,w,barn?.87:.64,.34,barn?'#60524b':'#965449');
  const dw=barn?.86:.64;rr(c,-dw/2,-1.04,dw,1.04,.025,'#ead6ad');rr(c,-dw/2+.06,-.98,dw-.12,.98,.02,shade(col,.58));line(c,[[-dw/2+.08,-.9],[dw/2-.08,-.08]],'#d7b58d',.065);
  windowArt(c,-.78,-1.17,.29,.33);windowArt(c,.49,-1.17,.29,.33);if(barn)windowArt(c,-.16,-1.85,.32,.28);
  rr(c,-1.02,-.05,2.02,.09,.025,'#aaa68b');break;
 }
 case 'tower':{
  block(c,-.68,0,1.36,2.23,.38,'#a4ada4');
  for(let i=0;i<9;i++){const y=-.25*i;line(c,[[-.67,y],[.66,y]],'#64766e',.026);for(let k=0;k<3;k++){const x=-.62+k*.44+(i%2)*.14;if(x<.64)line(c,[[x,y],[x,y-.25]],'#6d7e76',.024)}}
  for(let i=0;i<4;i++)block(c,-.77+i*.43,-2.12,.29,.4,.15,'#b8beb2');
  rr(c,-.24,-.69,.48,.69,.17,'#43564e');rr(c,-.17,-1.63,.34,.51,.11,'#445e58');line(c,[[0,-1.6],[0,-1.16]],'#b6bfaf',.035);
  for(let i=0;i<6;i++)leaves(c,-.65+.1*Math.sin(i),-.2-i*.26,.13,seed+i,'#6d8d48');break;
 }
 case 'house':{
  block(c,-.95,0,1.9,1.55,.42,col);roof(c,-.95,-1.55,1.9,.79,.42,'#a45e4c');windowArt(c,-.7,-1.18,.42,.43);windowArt(c,.29,-1.18,.42,.43);rr(c,-.19,-.85,.4,.85,.04,'#8a7655');block(c,.44,-1.83,.23,.55,.13,'#b28365');break;
 }
 case 'silo':{
  rr(c,-.55,-2.05,1.1,2.05,.1,grad(c,-.55,0,.55,0,[[0,'#758985'],[.34,'#e0d8b6'],[1,'#70867f']]));ellipse(c,0,-2.05,.58,.35,'#8c7a61');for(let i=0;i<6;i++)line(c,[[-.52,-i*.31],[.52,-i*.31]],'#596f6666',.025);break;
 }
 case 'windmill':{
  poly(c,[[-.42,0],[.42,0],[.18,-2.12],[-.18,-2.12]],'#d1c39e');orb(c,0,-2.1,.24,.24,'#805c43');
  for(let i=0;i<4;i++){c.save();c.translate(0,-2.1);c.rotate(i*Math.PI/2+.48);rr(c,-.10,-1.02,.22,.97,.02,'#9f7950');for(let k=0;k<5;k++)rr(c,-.1,-.96+k*.18,.34,.09,.015,'#e9d7af');c.restore()}break;
 }
 case 'sign':{
  block(c,-.065,0,.13,1.48,.07,'#8b6741');rr(c,-.9,-1.58,1.8,.65,.08,'#5c6e3c');rr(c,-.85,-1.53,1.7,.55,.06,'#f2dba0');c.textAlign='center';c.fillStyle='#3e5631';c.font='900 .19px sans-serif';c.fillText(name||'DILL WITH IT',0,-1.2);break;
 }
 case 'plant':leaves(c,0,-1.05,.62,seed,'#5c9448');paintProp(c,'pot',col,seed);break;
 case 'gnome':{
  poly(c,[[-.62,0],[-.5,-1.05],[.5,-1.05],[.62,0]],grad(c,-.6,0,.6,0,[[0,'#4f86c4'],[1,'#274c78']]));rr(c,-.58,-.5,1.16,.14,.04,'#3a271c');orb(c,0,-1.25,.4,.38,'#e8ae8c');
  poly(c,[[-.42,-1.2],[.42,-1.2],[.2,-.7],[0,-.5],[-.2,-.7]],'#f2ece0');orb(c,0,-1.22,.11,.1,'#d98d72');for(const x of [-.15,.15])ellipse(c,x,-1.37,.04,.05,'#2b2019');poly(c,[[-.5,-1.42],[.5,-1.42],[.06,-2.5]],grad(c,-.5,0,.5,0,[[0,'#de4a3f'],[1,'#8f211c']]));break;
 }
 case 'melon':{
  orb(c,0,-.72,1,.72,'#5f9a45');for(let i=-3;i<=3;i++){c.beginPath();c.ellipse(0,-.72,Math.abs(i)*.3+.03,.7,0,i<0?Math.PI/2:-Math.PI/2,i<0?Math.PI*1.5:Math.PI/2);c.strokeStyle='#23502a';c.lineWidth=.1;c.stroke();}break;
 }
 case 'barrel':{
  poly(c,[[-.62,0],[-.82,-.5],[-.82,-1.1],[-.62,-1.6],[.62,-1.6],[.82,-1.1],[.82,-.5],[.62,0]],grad(c,-.8,0,.8,0,[[0,'#6f4626'],[.35,'#bd8450'],[1,'#56351c']]));for(let i=-2;i<=2;i++)line(c,[[i*.27,-1.58],[i*.34,-.8],[i*.27,-.02]],'#4a2d18',.03);for(const y of [-1.4,-1.05,-.5,-.15])rr(c,-.78,y-.05,1.56,.11,.03,'#55585a');ellipse(c,0,-1.6,.62,.14,'#8f6238');break;
 }
 case 'outhouse':{
  block(c,-.75,0,1.35,2.1,.3,'#9a7350');for(let i=0;i<5;i++)line(c,[[-.62+i*.27,-2.05],[-.62+i*.27,-.04]],'#5d4029',.025);rr(c,-.45,-1.7,.78,1.7,.03,'#b3875c');orb(c,-.06,-1.35,.15,.15,'#3a2718');ellipse(c,0,-1.39,.12,.13,'#b3875c');ellipse(c,.22,-.8,.05,.05,'#e0bd62');poly(c,[[-.95,-2.02],[.95,-2.2],[1.05,-2.34],[-.8,-2.2]],'#6c625a');break;
 }
 case 'tractor':{
  rr(c,-.2,-1.05,1.15,.55,.08,grad(c,0,-1.05,0,-.5,[[0,'#e5705b'],[1,'#98301f']]));rr(c,-.75,-1.75,.75,.1,.03,'#8f2d1f');for(const x of [-.7,-.1])line(c,[[x,-1.7],[x,-.8]],'#33373a',.06);rr(c,-.78,-1,.62,.45,.05,'#b53f2c');line(c,[[.62,-1.05],[.62,-1.5]],'#3b3f3c',.07);
  for(const [x,r] of [[-.55,.55],[.68,.34]]){orb(c,x,-r,r,r,'#2c2f2e');orb(c,x,-r,r*.5,r*.5,'#e0b548');}break;
 }
 case 'van':{
  rr(c,-1.05,-1.45,1.6,1.2,.1,'#fbeed6');rr(c,.4,-1.05,.68,.8,.14,'#fbeed6');rr(c,.52,-1,.4,.34,.05,'#47636f');rr(c,-1.07,-.55,2.17,.32,.08,'#e98ba4');rr(c,-.75,-1.18,.85,.42,.03,'#47636f');for(let i=0;i<6;i++)rr(c,-.8+i*.16,-1.3,.16,.2,.03,i%2?'#fff6e4':'#e0627f');for(const x of [-.62,.66]){orb(c,x,-.2,.23,.23,'#25282a');orb(c,x,-.2,.1,.1,'#c9ccce');}poly(c,[[-.48,-1.95],[-.02,-1.95],[-.25,-1.42]],'#c98b45');orb(c,-.25,-2.05,.27,.25,'#f6b6c6');orb(c,-.25,-2.32,.08,.08,'#c3202f');break;
 }
 case 'jar':{
  rr(c,-.95,-2.45,1.9,2.45,.2,grad(c,-.95,0,.95,0,[[0,'#87973a'],[.3,'#cbd67e'],[1,'#66762a']]));for(let i=0;i<6;i++){c.save();c.translate(-.7+i*.28,-1.2);c.rotate((i%3-1)*.07);rr(c,-.13,-1,.26,2.05,.13,i%2?'#567c2b':'#6d9636');c.restore();}rr(c,-.84,-2.35,.13,2.1,.06,'#ffffff70');
  rr(c,-.95,-1.7,1.9,.95,.02,'#f6e9c8');rr(c,-.95,-1.7,1.9,.1,.01,'#b32d2a');rr(c,-.95,-.85,1.9,.1,.01,'#b32d2a');c.textAlign='center';c.fillStyle='#2c3a16';c.font='900 .4px Georgia,serif';c.fillText('BIG DILL',0,-1.17,1.75);c.fillStyle='#b32d2a';c.font='900 .19px Georgia,serif';c.fillText('UNCRUSHABLE',0,-.93,1.75);rr(c,-.88,-2.8,1.76,.4,.07,grad(c,-.9,0,.9,0,[[0,'#8a6a1f'],[.35,'#ecc968'],[1,'#8a6a1f']]));break;
 }
 case 'hay':{
  rr(c,-.9,-.78,1.8,.78,.12,grad(c,0,-.78,0,0,[[0,'#f0cf76'],[1,'#aa803b']]));for(let i=0;i<18;i++){const y=-hash(seed+i)*.69;line(c,[[-.83,y],[.82,y+.03*Math.sin(i)]],'#a57e4355',.02)}for(const x of [-.46,.46])rr(c,x,-.77,.045,.77,.01,'#8c6938');break;
 }
 case 'flowers':for(let i=0;i<6;i++)flower(c,-.65+i*.25,0,['#ffdf7b','#e79e9f','#fff6cf'][i%3],.6+hash(seed+i)*.4);break;
 case 'mail':block(c,-.07,0,.14,1.09,.09,'#87664a');rr(c,-.54,-1.47,1.08,.48,.18,'#7b9ba6');rr(c,-.51,-1.42,.14,.36,.04,'#a8c0c4');rr(c,.18,-1.7,.07,.45,.02,'#c9684f');rr(c,.18,-1.7,.28,.12,.02,'#c9684f');break;
 }
}
const REAL_HEIGHTS={crate:1.5,bin:1.74,rock:1.6,pot:1.5};
function paintReal(c,img,kind){
 const h=REAL_HEIGHTS[kind],w=h*(img.naturalWidth/img.naturalHeight);
 c.drawImage(img,-w/2,-h,w,h);
}
export function spriteFactory(realImages={}){
 const cache=new Map(),resolution=96;
 return (kind,col,seed=1,name='')=>{
  const real=realImages[kind],ready=real&&real.complete&&real.naturalWidth>0;
  const key=[kind,col,Math.floor(seed*4),name,ready].join('|');if(cache.has(key))return cache.get(key);
  const el=document.createElement('canvas');el.width=4*resolution;el.height=4*resolution;const c=el.getContext('2d');c.translate(2*resolution,3.35*resolution);c.scale(resolution,resolution);
  if(ready)paintReal(c,real,kind);else paintProp(c,kind,col,Math.floor(seed*4),name);
  cache.set(key,el);if(cache.size>160)cache.delete(cache.keys().next().value);return el;
 };
}