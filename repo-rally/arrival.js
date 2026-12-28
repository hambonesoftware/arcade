// The opening borrows the renderer, never the simulation or the pursuit AI.
export const duration=20;
const beats=[
 [0,'harbor','Fox','My first cottage! I even packed a little flag for the mailbox.'],
 [4.6,'bill','Fox','Oh, look. My first letter!'],
 [9,'pocket','Fox','I have 127 acorns. And a button.'],
 [12.3,'collector','Island Recovery','Welcome, neighbor! We’ll take the car. You can keep the button.'],
 [17,'escape','Fox','Hang on, little button.'],
];

// Nothing plays until begin(): the menu comes first, and whoever starts a run asks for it.
export function arrival(){
 const root=document.querySelector('#arrival'),hud=document.querySelector('#hud');
 const key='repo-rally-arrival-v1';
 const option=new URLSearchParams(location.search).get('intro');
 let seen=false;
 try{seen=sessionStorage.getItem(key)==='yes';}catch{}
 let active=false,time=0,shown=false;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const car={type:'pursuer',kind:'nephew',role:'parked',closeup:true,x:-2.75,z:-12,
   hp:1,maxHp:1,speed:0,vx:0,l:2.3,route:0};
 function finish(){
  if(!active)return;
  active=false;seen=true;
  root.hidden=true;
  hud.inert=false;
  hud.style.visibility='';
  try{sessionStorage.setItem(key,'yes');}catch{}
 }
 function update(dt){
  if(!active||document.hidden)return;
  time+=dt;
  if(time>=duration){finish();return;}
  const [,shot,who,line]=beats.filter(([start])=>time>=start).at(-1);
  if(root.dataset.shot!==shot){
   root.dataset.shot=shot;
   root.querySelector('strong').textContent=who;
   root.querySelector('p').textContent=line;
  }
  const u=Math.min(1,Math.max(0,(time-10.5)/2.8));
  car.z=-.35-11.65*(1-u)**2;
  car.speed=2*11.65*(1-u)/2.8;
  root.style.setProperty('--progress',time/duration);
  root.style.setProperty('--sail',reduced?'0px':(time-2)*28+'px');
 }
 function begin(debt){
  // once per tab, unless the address asks for it (?intro=1) or for none of it (?intro=0)
  active=option==='1'?!shown:!seen&&option!=='0';
  if(!active)return;
  shown=true;time=0;
  root.querySelector('.invoice b').textContent=debt.toLocaleString('en-US')+' acorns';
  hud.inert=true;
  hud.style.visibility='hidden';
  root.hidden=false;
  root.querySelector('button').onclick=finish;
  update(0);
 }
 return {get active(){return active;},get time(){return time;},car,begin,update,finish};
}

// Camera coordinates in metres, relative to the parked convertible.
export function frameArrival(camera,head,time,portrait,reduced){
 const smooth=t=>{const u=Math.min(1,Math.max(0,t));return u*u*(3-2*u);};
 const look=smooth((time-11)/1.3)*(1-smooth((time-16.4)/.8));
 head.rotation.y=.18+look*.86;
 head.rotation.x=.23*smooth((time-5)/.6)*(1-smooth((time-8.8)/.5));
 head.rotation.z+=.16*Math.sin(Math.PI*smooth((time-9)/1.6));
 if(time<12.3){
  const push=reduced?0:smooth((time-4.4)/7);
  camera.position.set(-.92+push*.49,1.32,-2.75+push*.93);
  camera.lookAt(-.3,1.01,-.48);
  camera.fov=portrait?60:38;
 }else if(time<17){
  const pan=reduced?0:smooth((time-12.3)/3);
  camera.position.set(-1.55-pan*.42,1.9,portrait?-7.5:-4.6);
  camera.lookAt(-1.48,.72,0);
  camera.fov=portrait?76:48;
 }else{
  const pull=reduced?1:smooth((time-17)/3);
  camera.position.set((portrait?-.55:-1.6)*(1-pull),1.05+pull,(portrait?4.9:3.7)+pull*(portrait?1:1.3));
  camera.lookAt(0,.82,-10*pull);
  camera.fov=portrait?62:55;
 }
}
