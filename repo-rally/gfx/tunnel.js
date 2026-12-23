// Short panels follow the banked road without opening gaps at the joints.
// The world batches each bay into the same material groups as other roadside props.
import * as THREE from 'three';
import { M, glow, geo, mk } from './models.js';
import { CHUNK, HALF } from '../route.js';
import { LANES } from '../vehicles.js';
const OUT = HALF - 3.5;            // laid out against a 3.5 m half-width, moved out to today's

export function tunnelBay(group,zone,entry,exit) {
  const dock=zone==='plaza', accent=M(dock?'#e08926':'#319fa6');
  const wall=M('#808184'), concrete=M('#585e61'), steel=M('#273039'), pale=M('#cdc7b4');
  const strip=glow(dock?'#ffc069':'#8feeff',2.8), lamps=glow('#fff1c8',3.6);
  const cube=geo('tunnel-unit',()=>new THREE.BoxGeometry());
  function panel(mat,x,y,z,w,h,l,angle=0){
    group.add(mk(cube,mat,x,y,z,{s:[w,h,l],r:[0,0,angle],cast:mat.emissive.getHex()===0}));
  }
  for(let i=0;i<CHUNK;i+=3){
    const z=-i-1.5;
    panel(steel,0,5.34,z,6.5+OUT*2,.36,3.02);
    for(const side of [-1,1]){
      const x=side*(4.38+OUT), lamp=side*(2.34+OUT*.55);
      panel(wall,x,1.84,z,.5,3.87,3.02);
      panel(concrete,side*(3.64+OUT),4.46,z,.46,2.24,3.02,side*.76);
      panel(steel,side*(3.96+OUT),.37,z,.48,.74,3.02);
      panel(accent,side*(4.09+OUT),1.52,z,.13,.49,3.02);
      panel(pale,side*(4.08+OUT),1.92,z,.14,.1,3.02);
      panel(strip,side*(3.7+OUT),.54,z,.065,.093,2.72);
      panel(steel,lamp,5.02,z,.47,.25,3.02);
      if(i%6===0){
        panel(lamps,lamp,4.86,z,.33,.1,2.26);
        panel(steel,side*(4+OUT),2.25,z,.22,3.02,.17);
        panel(steel,side*(3.39+OUT),4.34,z,.26,2.08,.17,side*.76);
        panel(steel,side*(1.31+OUT/2),5.04,z,2.58+OUT,.24,.17);
        panel(strip,side*(3.85+OUT),2.24,z,.11,1.4,.12);
      }
    }
  }
  for(const end of [0,1]){
    if(end ? !exit : !entry)continue;
    const z=-CHUNK*end, face=z+(end?-1:1)*.53;
    panel(concrete,0,6.69,z,19+OUT*2,2.92,1);
    panel(steel,0,5.48,face,9.24+OUT*2,.74,.18);
    panel(accent,0,6.09,face,11.4+OUT*2,.22,.14);
    for(const side of [-1,1]){
      panel(concrete,side*(6.84+OUT),2.65,z,5.32,5.35,1);
      panel(steel,side*(4.27+OUT),2.13,face,.55,4.32,.24);
      panel(steel,side*(3.57+OUT),4.52,face,.54,2.17,.24,side*.76);
      for(let k=0;k<6;k++)panel(accent,side*(4.25+OUT),.42+.64*k,face+(end?-.14:.14),.57,.26,.08,side*.48);
      panel(lamps,side*(4.24+OUT),3.94,face+(end?-.14:.14),.39,.18,.09);
    }
    for(const x of LANES){
      for(const side of [-1,1])panel(glow('#4bffab',2),x+side*.14,5.5,face+(end?-.14:.14),.43,.123,.1,side*.72);
    }
  }
}
