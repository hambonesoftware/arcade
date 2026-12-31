import {hash,living,genomeFor} from './engine.js';
// A dependency-free software 3D renderer. All models use local XYZ meshes,
// orthographic camera projection, depth-sorted shaded faces and ground shadows.
const TAU=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const sin=Math.sin,cos=Math.cos;
const rand=(h,n)=>hash(h+':'+n)/4294967295;
function shade(hex,f){const n=parseInt(hex.slice(1),16);return 'rgb('+[n>>16,(n>>8)&255,n&255].map(v=>clamp(Math.round(v*f),0,255)).join(',')+')'}
const sphere=[];
for(let j=0;j<5;j++)for(let i=0;i<10;i++){const p=(a,b)=>[sin(a)*cos(b),cos(a),sin(a)*sin(b)];const a=j*Math.PI/5,b=i*TAU/10; sphere.push([p(a,b),p(a+Math.PI/5,b),p(a+Math.PI/5,b+TAU/10),p(a,b+TAU/10)])}
const cube=[[[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]],[[-1,-1,1],[-1,1,1],[-1,1,-1],[-1,-1,-1]],[[-1,1,-1],[-1,1,1],[1,1,1],[1,1,-1]],[[-1,-1,1],[-1,-1,-1],[1,-1,-1],[1,-1,1]],[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],[[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]]];
function model(g,t,phase){const p=[],c=g.color,a=g.accent,d='#2a0f1f',white='#f7f1d8',w=sin(t*g.speed*5+phase)*.13;
 const ell=(x,y,z,sx,sy,sz,color=c,rot=0)=>p.push({x,y,z,sx,sy,sz,color,rot,mesh:sphere});
 const box=(x,y,z,sx,sy,sz,color,rot=0)=>p.push({x,y,z,sx,sy,sz,color,rot,mesh:cube});
 const eyes=(x,y,z=.22)=>{for(const k of [-1,1]){ell(x,y,k*z,.12,.13,.09,white);ell(x+.06,y,k*(z+.055),.05,.07,.04,d)}};
 const legs=(x,z=.28)=>{for(const k of [-1,1])ell(x,.25+w*k,k*z,.12,.29,.12,c)};
 switch(g.form){
 case 'microbe':ell(0,.3,0,.42,.25,.32);ell(.03,.46,0,.16,.12,.17,a);break;
 case 'algae':case 'plant':case 'flower':case 'tree':{
 const tree=g.form==='tree',height=tree?1.9:.8;ell(0,height*.45,0,.09,height*.45,.09,'#806d49');for(let i=0;i<4;i++){const k=i*TAU/4;ell(cos(k)*.27,height*.64,sin(k)*.27,.35,.16,.28,c,k)}ell(0,height,0,tree?.73:.32,tree?.62:.23,tree?.65:.32,g.form==='flower'?a:c);if(g.form==='flower')ell(0,height+.18,0,.13,.1,.13,'#e3bb57');break}
 case 'mushroom':ell(0,.39,0,.15,.38,.15,white);ell(0,.75,0,.52,.23,.49,c);for(const k of [-1,1])ell(k*.23,.91,.1,.09,.04,.09,a);break;
 case 'coral':for(let i=0;i<5;i++){const k=i*TAU/5;ell(cos(k)*.24,.42+(i%2)*.18,sin(k)*.24,.13,.43,.13,i%2?a:c)}break;
 case 'fish':ell(0,.55,0,.65,.31,.22);ell(-.62,.55,sin(t*6+phase)*.12,.14,.3,.09,a);ell(0,.8,0,.25,.13,.07,a);eyes(.37,.61,.16);break;
 case 'crab':ell(0,.42,0,.48,.24,.53);for(const k of [-1,1]){for(let i=0;i<3;i++){ell(-.28+i*.25,.22+w*k,k*.5,.10,.17,.23);ell(-.28+i*.25,.09,k*.68,.1,.09,.15)}ell(.43,.44,k*.48,.27,.12,.13);ell(.65,.53+w,k*.49,.23,.17,.15,a);ell(.78,.60+w,k*.49,.14,.09,.09,a)}eyes(.24,.67,.28);break;
 case 'octopus':ell(0,.65,0,.39,.46,.39);for(let i=0;i<8;i++){const k=i*TAU/8;ell(cos(k)*.42,.16+w*sin(k),sin(k)*.42,.34,.12,.13,a,k)}eyes(.28,.73,.24);break;
 case 'frog':ell(0,.42,0,.42,.36,.35);ell(.28,.62,0,.32,.27,.32);for(const k of [-1,1]){ell(-.2,.22,k*.34,.3,.19,.15);ell(.38,.17,k*.22,.21,.11,.12)}eyes(.43,.84,.22);break;
 case 'lizard':case 'dinosaur':case 'dragon':{const tall=g.form!=='lizard';ell(0,tall?.65:.35,0,.57,tall?.4:.23,.27);ell(-.55,.34,0,.48,.14,.12);ell(.43,tall?1.0:.45,0,.29,.27,.23);legs(-.2);legs(.25);eyes(.59,tall?1.08:.55,.17);if(g.form==='dragon')for(const k of [-1,1])ell(-.1,1.03,k*.43,.37,.12,.48,a,k*.6);if(tall)for(let i=0;i<3;i++)ell(-.36+i*.22,1.01,0,.08,.16,.10,a);break}
 case 'bird':case 'penguin':{const peng=g.form==='penguin';ell(0,.56,0,peng?.32:.43,peng?.55:.34,.29);ell(.13,.61,0,.25,.38,.27,white);ell(.20,1.04,0,.25,.24,.24);ell(.48,1.0,0,.18,.09,.11,'#e4a454');for(const k of [-1,1]){ell(-.1,.58+w,k*.34,.25,.13,.15,a);ell(.1,.08,k*.18,.18,.07,.11,'#da9b51')}eyes(.35,1.1,.17);break}
 case 'insect':case 'bee':{for(let i=0;i<3;i++)ell(-.36+i*.34,.38,0,.25,.22,.23,i===1?d:c);for(const k of [-1,1]){for(let i=0;i<3;i++)ell(-.28+i*.24,.18,k*.25,.08,.2,.12);if(g.form==='bee')ell(-.05,.64+w,k*.27,.28,.065,.19,white)}eyes(.43,.47,.16);break}
 case 'snail':ell(.15,.16,0,.52,.16,.23);ell(-.2,.48,0,.35,.39,.34,a);ell(.48,.32,0,.18,.24,.17);eyes(.52,.57,.14);break;
 case 'worm':for(let i=0;i<5;i++)ell(-.48+i*.24,.15+w*sin(i),0,.19,.15,.16,i%2?c:a);eyes(.52,.2,.11);break;
 default:ell(0,.58,0,.63,.35,.33);ell(.52,.74,0,.29,.28,.25);legs(-.34);legs(.29);eyes(.69,.8,.19);ell(-.66,.62,0,.19,.07,.07,a);if(g.form==='cow'){for(const k of [-1,1]){ell(-.12,.65,k*.26,.23,.23,.10,d);ell(.49,1.02,k*.18,.07,.16,.07,white)}ell(.78,.66,0,.19,.13,.21,'#d9a29d')}break;
 }
 const top=Math.max(...p.map(x=>x.y+x.sy));
 if(g.ornament==='disco'){ell(.12,top+.13,0,.20,.17,.20,'#e694e2');for(const k of [-1,1])box(.26,top-.05,k*.13,.07,.065,.11,'#35284d')}
 if(g.ornament==='electric'||g.ornament==='lava'||g.ornament==='glow')for(let i=0;i<3;i++)ell(-.3+i*.27,top+.04,0,.09,.09,.09,a);
 if(g.ornament==='solar')box(-.15,top+.035,0,.39,.035,.29,'#367f8b');
 if(g.ornament==='helmet'){ell(.27,top-.04,0,.33,.28,.32,'#a9d7e1');ell(.42,top-.02,0,.18,.17,.23,'#658da5')}
 if(g.ornament==='book')box(.46,.42,0,.15,.13,.24,'#d6a56c');
 if(g.ornament==='crown'){box(.10,top+.06,0,.19,.07,.19,'#e5b64a');for(let i=0;i<3;i++)ell(-.06+i*.16,top+.16,0,.045,.10,.06,'#e5b64a')}
 return p}
export function makeWorld(canvas){
 const ctx=canvas.getContext('2d');let angle=.65,zoom=1,focus='',last=0,hit=[],drawCount=0;
 const setAngle=v=>{angle=v;last=0},setZoom=v=>{zoom=v;last=0},setFocus=v=>{focus=v;last=0};
 function render(s,time,frameTime=time){if(!ctx||frameTime-last<65&&last)return;last=frameTime;const W=canvas.width,H=canvas.height,ca=cos(angle),sa=sin(angle),scale=35*zoom,t=time/1000;
 const project=(x,y,z)=>{const a=x*ca-z*sa,b=x*sa+z*ca;return [W/2+a*scale,H*.56+(b*.46-y*.89)*scale,b*.89+y*.46]};
 const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#ff8f8a');sky.addColorStop(.65,'#ffc08f');sky.addColorStop(1,'#ffe6b8');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
 ctx.fillStyle='#fff3d655';ctx.beginPath();ctx.arc(W*.82,H*.14,52,0,TAU);ctx.fill();ctx.fillStyle='#fff6dc';ctx.beginPath();ctx.arc(W*.82,H*.14,28,0,TAU);ctx.fill();
 const faces=[];const paint=f=>{ctx.beginPath();f.a.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fillStyle=f.color;ctx.fill();ctx.strokeStyle=f.color;ctx.lineWidth=.5;ctx.stroke()};const flush=()=>{faces.sort((a,b)=>a.depth-b.depth);faces.forEach(paint);faces.length=0};const add=(pts,color)=>{const a=pts.map(p=>project(...p));faces.push({a,color,depth:a.reduce((n,p)=>n+p[2],0)/a.length})};
 const ring=(r,y)=>Array.from({length:48},(_,i)=>[r*cos(i*TAU/48),y,r*sin(i*TAU/48)]);
 const ground=ring(6.2,0),bottom=ring(6.5,-.7),water=ring(9,-.13);
 add(water,'#c93d68');flush();
 for(let i=0;i<48;i++){let j=(i+1)%48;add([bottom[i],bottom[j],ground[j],ground[i]],i%3?'#6d2a3a':'#7f3445')}flush();
 for(let i=0;i<48;i++){let j=(i+1)%48;add([[0,0,0],ground[i],ground[j]],s.moisture<30?'#f3cf86':i%2?'#b9bd4c':'#c2c553')}flush();
 // Rings and decorative rocks are real world coordinates, not screen overlays.
 const part=(m,x,y,z,rot,sz)=>{const cr=cos(rot),sr=sin(rot),cp=cos(m.rot),sp=sin(m.rot);for(const face of m.mesh){const pts=face.map(([a,b,c])=>{const lx=a*m.sx,ly=b*m.sy,lz=c*m.sz;const X=(m.x+lx*cp-lz*sp)*sz,Z=(m.z+lx*sp+lz*cp)*sz;return [x+X*cr-Z*sr,y+(m.y+ly)*sz,z+X*sr+Z*cr]});const u=pts[1].map((a,i)=>a-pts[0][i]),v=pts[2].map((a,i)=>a-pts[0][i]);const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);if(len<1e-8)continue;const light=.70+.35*Math.abs((n[0]*-.45+n[1]*.85+n[2]*.25)/len);add(pts,shade(m.color,light))}};
 const rock=(x,z,sy,col)=>part({x:0,y:sy*.65,z:0,sx:sy*.8,sy,sz:sy*.8,color:col,rot:0,mesh:sphere},x,0,z,0,1);
 for(let i=0;i<12;i++){const a=i*TAU/12,r=5.5+rand('rock',i)*.4;rock(cos(a)*r,sin(a)*r,.18+rand('s',i)*.23,'#b6b2a0')}
 if(s.items.lava){rock(3,-2,1.5,'#615959');rock(3,-2,.9,'#b36b45');part({x:0,y:2,z:0,sx:.46,sy:.12,sz:.46,color:'#e78343',rot:0,mesh:sphere},3,0,-2,0,1)}
 if(s.items.ice)for(let i=0;i<4;i++)rock(-3+i*.4,-3,.35+i*.09,'#fffafa');
 let list=Object.values(s.items).filter(x=>living(x)&&(s.pop[x.id]||0)>.4);
 if(focus)list=list.sort((a,b)=>Number(b.id===focus)-Number(a.id===focus));
 // Fair first pass: every active species receives one model until the cap.
 const entities=[];for(let round=0;round<4&&entities.length<36;round++)for(const item of list){if(entities.length>=36)break;if(round<Math.max(1,Math.min(4,Math.ceil(s.pop[item.id]/25))))entities.push([item,round])}
 hit=[];
 for(const [item,j] of entities){const g=item.genome||genomeFor(item),a=rand(item.id,j)*TAU, aquatic=item.type==='aquatic',mobile=['animal','aquatic'].includes(item.type),r=aquatic?7.2+rand(item.id,j+17)*.9:1.0+rand(item.id,j+17)*4.3;
 const move=mobile?t*.11*g.speed:0,rot=a+move+Math.PI/2,x=cos(a+move)*r,z=sin(a+move)*r,y=aquatic?-.02:0,sz=g.size*(item.type==='microbe'?.50:.83);
 const shadow=ring(.36*sz,y+.015).map(p=>[p[0]+x,p[1],p[2]+z]);add(shadow,aquatic?'#a42c54':'#969a37');
 for(const m of model(g,t,a))part(m,x,y,z,rot,sz);
 const p=project(x,y+1.1*sz,z);hit.push({id:item.id,x:p[0],y:p[1]});
 }
 flush();
 if(focus){const p=hit.find(x=>x.id===focus);if(p){ctx.strokeStyle='#2a0f1f';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y+12,25*zoom,0,TAU);ctx.stroke();ctx.font='700 27px Gabarito,system-ui';ctx.textAlign='center';ctx.fillStyle='#2a0f1f';ctx.fillRect(p.x-165,p.y-62,330,38);ctx.fillStyle='#fff2ce';ctx.fillText(s.items[focus].name.slice(0,22),p.x,p.y-34)}}
 if(!entities.length){ctx.font='600 24px Gabarito,system-ui';ctx.textAlign='center';ctx.fillStyle='#2a0f1f';ctx.fillText('A quiet world awaiting its first life…',W/2,H-24)}
 canvas.dataset.models=String(entities.length);canvas.dataset.frames=String(++drawCount);
 }
 function pick(px,py){let best=null,dist=45;for(const h of hit){const d=Math.hypot(h.x-px,h.y-py);if(d<dist){best=h.id;dist=d}}return best}
 return {render,setAngle,setZoom,setFocus,pick}
}
