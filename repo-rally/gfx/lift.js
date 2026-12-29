import * as THREE from 'three';
import {M,mk,rbox,cyl,bakeStatic} from './models.js';

// Two low-profile scissor tables share the turntable with the car. The arms
// have fixed lengths: their rollers slide along the rails as the deck rises.
export function makeLift(parent){
 const lift=new THREE.Group(),deck=new THREE.Group(),links=[];
 lift.name='Service lift';lift.visible=false;
 parent.add(lift);lift.add(deck);
 const steel=M('#404d57',{metalness:.6}),yellow=M('#ffb31d'),pad=M('#161c22');
 for(const side of [-1,1]){
  const x=side*.67;
  lift.add(mk(rbox(.34,.042,1.37,.009,1),steel,x,.021,0));
  deck.add(mk(rbox(.32,.05,1.34,.01,1),yellow,x,-.044,0));
  for(const z of [-.5,.5])deck.add(mk(rbox(.24,.03,.24,.007,1),pad,x,-.015,z));
  for(const sign of [-1,1]){
   const arm=mk(rbox(.064,.054,1.14,.008,1),yellow,x+sign*.04,0,0);
   links.push({arm,sign});lift.add(arm);
  }
  const pin=mk(cyl(.043,.043,.22),steel,x,0,0,{r:[0,0,Math.PI/2]});
  links.push({arm:pin,sign:0});lift.add(pin);
 }
 bakeStatic(deck);
 return (height,yaw,lower)=>{
  lift.visible=height>.001;
  if(!lift.visible)return;
  lift.rotation.y=yaw;
  deck.position.y=height+.112-lower;
  const angle=Math.asin((deck.position.y-.085)/1.14);
  for(const {arm,sign} of links){
   arm.position.y=(deck.position.y-.005)/2;
   if(sign)arm.rotation.x=sign*angle;
  }
 };
}
