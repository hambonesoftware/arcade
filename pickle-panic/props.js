import * as T from 'three';
// Things to hit that have no scanned model, built here from simple solids. One unit is a metre.
const mat=(color,roughness=.7,metalness=0,more={})=>new T.MeshStandardMaterial({color,roughness,metalness,...more});
function paint(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;
}
const noise=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
// Weathered boards: base colour, darker gaps, long grain.
const boards=(r,g,b,count=6)=>paint(256,256,(c,w,h)=>{for(let i=0;i<count;i++){const k=.82+noise(i+r)*.34,x=i*w/count;c.fillStyle=`rgb(${r*k|0},${g*k|0},${b*k|0})`;c.fillRect(x,0,w/count,h);for(let j=0;j<26;j++){c.fillStyle=`rgba(40,22,10,${.05+noise(i*40+j)*.14})`;c.fillRect(x+noise(i*71+j)*w/count,0,1+noise(j)*1.5,h);}c.fillStyle='rgba(25,14,8,.75)';c.fillRect(x,0,2.5,h);}});
const add=(g,geometry,material,x=0,y=0,z=0,rx=0,ry=0,rz=0)=>{const m=new T.Mesh(geometry,material);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);g.add(m);return m;};
const box=(x,y,z)=>new T.BoxGeometry(x,y,z),tube=(a,b,h,n=24,open=false)=>new T.CylinderGeometry(a,b,h,n,1,open),ball=(r,w=24,h=16)=>new T.SphereGeometry(r,w,h);
const turned=(points,n=28)=>new T.LatheGeometry(points.map(([x,y])=>new T.Vector2(x,y)),n);

function gnome(){
 const g=new T.Group(),red=mat('#b8302a',.5),blue=mat('#2f5f96',.55),skin=mat('#e2a583',.6),white=mat('#eee8dc',.85),boot=mat('#3a271c',.6);
 add(g,turned([[0,0],[.27,0],[.33,.16],[.3,.42],[.19,.62],[0,.66]]),blue,0,.1);add(g,new T.TorusGeometry(.31,.035,8,24),boot,0,.36,0,Math.PI/2);
 for(const x of [-.13,.13])add(g,ball(.12),boot,x,.08,.14).scale.set(1,.75,1.5);
 add(g,ball(.2),skin,0,.84);add(g,ball(.055),skin,0,.85,.2);
 add(g,turned([[0,-.34],[.08,-.2],[.19,.02],[.2,.1],[0,.1]],20),white,0,.76,.06).scale.z=.85;
 for(const x of [-.07,.07])add(g,ball(.022),boot,x,.91,.18);
 add(g,turned([[.235,0],[.2,.06],[.11,.34],[.035,.58],[0,.62]]),red,0,.95);
 for(const x of [-.31,.31]){add(g,new T.CapsuleGeometry(.065,.2,6,12),blue,x,.55,.05,-.5,0,x*1.1);add(g,ball(.065),skin,x*1.1,.42,.15);}
 return g;
}
function melon(){
 const skin=paint(512,128,(c,w,h)=>{c.fillStyle='#5f9a45';c.fillRect(0,0,w,h);for(let i=0;i<11;i++){c.strokeStyle='#1f4a24';c.lineWidth=13+noise(i)*9;c.beginPath();for(let y=-4;y<=h+4;y+=4)c.lineTo((i+.5)*w/11+Math.sin(y*.16+i*2)*6+(noise(y+i*31)-.5)*9,y);c.stroke();}});
 const g=new T.Group();add(g,ball(.5,36,24),mat('#ffffff',.32,0,{map:skin}),0,.4,0,0,0,Math.PI/2).scale.set(.8,1,.8);add(g,tube(.02,.03,.12,8),mat('#6b5a34'),.54,.42,0,0,0,-1.2);return g;
}
function barrel(){
 const wood=boards(146,94,52,14),iron=mat('#4a4b4d',.45,.8),g=new T.Group(),p=[];for(let i=0;i<=10;i++){const u=i/10;p.push([.42+.1*Math.sin(u*Math.PI),u*1.25]);}
 add(g,turned(p,32),mat('#ffffff',.75,0,{map:wood}));for(const y of [.02,1.22])add(g,tube(.41,.41,.03,32),mat('#7a5230',.85),0,y);
 for(const [y,r] of [[.1,.457],[.4,.523],[.85,.523],[1.15,.457]])add(g,tube(r,r,.075,32,true),iron,0,y);return g;
}
function hay(){
 const straw=(side)=>paint(256,256,(c,w,h)=>{c.fillStyle='#c39a4a';c.fillRect(0,0,w,h);for(let i=0;i<2600;i++){const k=noise(i*3);c.strokeStyle=`rgba(${150+k*100|0},${112+k*92|0},${45+k*62|0},.75)`;c.lineWidth=1+noise(i)*1.3;c.beginPath();if(side){const a=noise(i+9)*7,r=Math.sqrt(noise(i*7))*w*.5;c.arc(w/2,h/2,r,a,a+.16+noise(i)*.3);}else{const x=noise(i+2)*w,y=noise(i*5)*h;c.moveTo(x,y);c.lineTo(x+(noise(i+4)-.5)*9,y+14);}c.stroke();}});
 const g=new T.Group(),round=mat('#ffffff',.95,0,{map:straw(false)}),end=mat('#ffffff',.95,0,{map:straw(true)}),m=add(g,tube(.95,.95,1.7,40),[round,end,end],0,.95,0,0,0,Math.PI/2);
 // One material to a mesh, so the pieces can be broken apart.
 g.remove(m);add(g,tube(.95,.95,1.7,40,true),round,0,.95,0,0,0,Math.PI/2);for(const s of [-1,1])add(g,new T.CircleGeometry(.95,40),end,s*.85,.95,0,0,s*Math.PI/2);
 for(const x of [-.5,0,.5])add(g,tube(.957,.957,.025,40,true),mat('#e8e2d0',.6),x,.95,0,0,0,Math.PI/2);return g;
}
function outhouse(){
 const wood=mat('#ffffff',.85,0,{map:boards(150,112,76,7)}),dark=mat('#2a1d14',.9),roof=mat('#ffffff',.8,0,{map:boards(92,84,78,9)}),g=new T.Group();
 add(g,box(1.3,2.2,1.3),wood,0,1.1);add(g,box(.86,1.82,.06),mat('#ffffff',.8,0,{map:boards(172,128,84,5)}),0,.98,.66);
 const moon=new T.Shape();moon.absarc(0,0,.14,Math.PI*.35,Math.PI*1.65,false);moon.absarc(.07,0,.115,Math.PI*1.55,Math.PI*.45,true);add(g,new T.ShapeGeometry(moon,20),dark,.02,1.55,.695);
 add(g,ball(.045),mat('#a98b42',.35,.8),.33,.98,.72);add(g,box(1.72,.09,1.8),roof,0,2.33,0,.17);return g;
}
function silo(){
 const sheet=paint(64,512,(c,w,h)=>{for(let y=0;y<h;y++){const k=188+Math.sin(y*.39)*26+noise(y)*8;c.fillStyle=`rgb(${k},${k+3},${k+4})`;c.fillRect(0,y,w,1);}for(let i=0;i<8;i++){c.fillStyle='rgba(70,74,76,.5)';c.fillRect(0,i*64,w,3);}}),steel=mat('#ffffff',.38,.55,{map:sheet}),g=new T.Group();
 add(g,tube(2,2,8.4,40,true),steel,0,4.2);add(g,ball(2.03,40,12),mat('#a9483a',.45,.3),0,8.35).scale.y=.62;add(g,tube(2.12,2.12,.35,40),mat('#8f8c84',.95),0,.17);
 const rung=mat('#5d6265',.5,.7);for(const x of [-.2,.2])add(g,box(.05,7.8,.05),rung,x,4.3,2.08);for(let i=0;i<14;i++)add(g,box(.42,.04,.05),rung,0,.7+i*.54,2.08);return g;
}
function windmill(){
 const g=new T.Group(),white=mat('#e9e0cb',.9),wood=mat('#ffffff',.8,0,{map:boards(112,76,48,5)}),cloth=mat('#f3ecd8',.9,0,{side:T.DoubleSide}),dark=mat('#3b2a1e',.8);
 add(g,tube(1.35,2.1,6.4,10),white,0,3.2);add(g,tube(2.16,2.24,.7,10),mat('#8c8478',.95),0,.35);add(g,turned([[1.5,0],[1.35,.5],[.7,1.25],[0,1.5]],20),mat('#7c4030',.75),0,6.35);
 add(g,box(.9,1.7,.3),dark,0,1.1,1.86,-.11);for(const y of [3.1,4.9])add(g,box(.5,.66,.2),dark,0,y,1.72-(y-3.1)*.12);
 const hub=new T.Group();hub.position.set(0,6.3,1.75);g.add(hub);add(hub,tube(.2,.2,.7,16),dark,0,0,0,Math.PI/2);
 for(let i=0;i<4;i++){const arm=new T.Group();arm.rotation.z=i*Math.PI/2+.4;hub.add(arm);add(arm,box(.13,3.7,.1),wood,0,1.95,.15);add(arm,new T.PlaneGeometry(.82,2.9),cloth,.45,2.2,.13);for(let k=0;k<6;k++)add(arm,box(.9,.05,.05),wood,.45,.8+k*.57,.18);}
 return g;
}
function van(){
 const g=new T.Group(),cream=mat('#f7edda',.35),pink=mat('#e98ba4',.35),glass=mat('#28363d',.08,.5),tyre=mat('#1d1d1e',.9),hub=mat('#c9ccce',.3,.9),lamp=mat('#fff3c8',.2);
 // Nose along +z, like the car.
 add(g,box(1.95,1.75,3.5),cream,0,1.45,-.5);add(g,box(1.97,.5,4.75),pink,0,.72,.1);add(g,box(1.8,.55,1.2),cream,0,1.15,1.85);add(g,box(1.7,.85,.9),glass,0,1.75,1.35,-.35);
 const sign=paint(512,128,(c,w,h)=>{c.fillStyle='#fff6e4';c.fillRect(0,0,w,h);c.fillStyle='#b8304f';c.font='900 76px Georgia,serif';c.textAlign='center';c.textBaseline='middle';c.fillText('DILL-ICIOUS',w/2,h/2+4,w-30);});
 for(const s of [-1,1]){add(g,box(.04,.75,1.6),glass,s*.98,1.72,-.6);add(g,new T.PlaneGeometry(2.9,.5),mat('#ffffff',.5,0,{map:sign}),s*1.005,2.18,-.5,0,s*Math.PI/2);for(let i=0;i<6;i++)add(g,box(.6,.05,.3),i%2?cream:pink,s*1.25,2,-1.35+i*.3,0,0,-s*.35);
  for(const z of [-1.5,1.5]){add(g,tube(.4,.4,.28,24),tyre,s*.9,.4,z,0,0,Math.PI/2);add(g,tube(.2,.2,.3,16),hub,s*.9,.4,z,0,0,Math.PI/2);}add(g,ball(.14),lamp,s*.68,.95,2.45);}
 const cone=mat('#c98b45',.8);add(g,new T.ConeGeometry(.34,1,20),cone,0,2.85,-.5,Math.PI);add(g,ball(.4),mat('#f6b6c6',.55),0,3.5,-.5);add(g,ball(.3),mat('#fff4df',.55),0,3.87,-.5);add(g,ball(.1),mat('#c3202f',.25),0,4.2,-.5);return g;
}
function jar(pickle){
 const g=new T.Group(),glass=mat('#dfe6a4',.06,0,{transparent:true,opacity:.34,depthWrite:false,envMapIntensity:2.6}),gold=mat('#c9992f',.3,.85);
 // Brine, seen through the glass.
 add(g,tube(.9,.9,1.72,36),mat('#7f8c2c',.35),0,.95);
 for(let i=0;i<11;i++){const a=i/11*Math.PI*2,m=new T.Mesh(pickle.geometry,pickle.material);m.position.set(Math.sin(a)*.83,.92+noise(i)*.22,Math.cos(a)*.83);m.scale.set(1,1.15+noise(i+5)*.2,1);m.rotation.set(0,a,(noise(i+3)-.5)*.22);g.add(m);}
 add(g,turned([[0,.02],[.98,.02],[1.06,.1],[1.08,.25],[1.08,1.75],[1,1.96],[.86,2.05],[.86,2.16]],48),glass);
 add(g,tube(.95,.95,.3,48),gold,0,2.28);for(let i=0;i<40;i++){const a=i/40*Math.PI*2;add(g,box(.035,.26,.035),gold,Math.sin(a)*.955,2.27,Math.cos(a)*.955,0,a);}add(g,tube(.8,.9,.05,48),mat('#b32d2a',.35,.4),0,2.45);
 const label=paint(1024,384,(c,w,h)=>{c.fillStyle='#f6e9c8';c.fillRect(0,0,w,h);c.fillStyle='#b32d2a';c.fillRect(0,0,w,34);c.fillRect(0,h-34,w,34);c.textAlign='center';c.textBaseline='middle';c.fillStyle='#2c3a16';c.font='900 150px Georgia,serif';c.fillText('BIG DILL',w/2,150,w-90);c.fillStyle='#b32d2a';c.font='900 64px Georgia,serif';c.fillText('UNCRUSHABLE',w/2,285,w-120);});
 add(g,new T.CylinderGeometry(1.1,1.1,.74,40,1,true,-.98,1.96),mat('#ffffff',.6,0,{map:label,side:T.DoubleSide}),0,.98);return g;
}
export function makeProps(){
 const skin=paint(128,256,(c,w,h)=>{c.fillStyle='#5d8430';c.fillRect(0,0,w,h);for(let i=0;i<170;i++){const x=noise(i)*w,y=noise(i*3+1)*h,r=2+noise(i+8)*4;c.fillStyle='#39591e';c.beginPath();c.arc(x+1.5,y+2,r,0,7);c.fill();c.fillStyle='#98b54a';c.beginPath();c.arc(x,y,r*.7,0,7);c.fill();}});
 return {gnome:gnome(),melon:melon(),barrel:barrel(),hay:hay(),outhouse:outhouse(),silo:silo(),windmill:windmill(),van:van(),jar:jar({geometry:new T.CapsuleGeometry(.2,.95,8,16),material:mat('#ffffff',.3,0,{map:skin})})};
}
