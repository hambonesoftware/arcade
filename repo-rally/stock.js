// What the five garages sell. Nine lines of parts, three stages each: every garage carries three
// of them, no two the same mix, and turbo, brakes and body kits are each sold in one place only.
// On top, each has one signature part nobody else on the island will fit.
export const parts=[
 {id:'engine',name:'Engine',gain:12,stat:'acceleration',stages:['Cold-air box','Open V8','Supercharged V8']},
 {id:'tyres',name:'Tyres',gain:8,stat:'steering grip',stages:['Street sport','Gold-mesh semi-slicks','Centre-lock slicks']},
 {id:'nitro',name:'Nitro',gain:20,stat:'boost time',stages:['Single bottle','Twin bottles','Carbon twins + purge']},
 {id:'brakes',name:'Brakes',gain:15,stat:'brake force',stages:['Drilled discs','Slotted four-pots','Carbon-ceramics']},
 {id:'suspension',name:'Suspension',gain:-15,stat:'body roll',stages:['Sport springs','Track coilovers','Race coilovers']},
 {id:'aero',name:'Body kit',gain:5,stat:'wet grip',stages:['Lip and skirts','Canards and vents','Twin-plane GT wing']},
 {id:'turbo',name:'Turbo',gain:10,stat:'boost thrust',stages:['Single turbo','Twin turbo','Big gold twins']},
 {id:'gearbox',name:'Gearbox',gain:8,stat:'launch thrust',stages:['Short shifter','Gated six-speed','Paddle sequential']},
 {id:'exhaust',name:'Exhaust',gain:6,stat:'high-rev thrust',stages:['Twin mesh tips','Titanium quads','Stacked cannons']}
];
export const signatures=[
 {id:'ram',name:'Dockside ram bar',does:'Ram 60% harder, lose less speed'},
 {id:'riptide',name:'Riptide kit',does:'Drifts refill nitro twice as fast'},
 {id:'runflat',name:'Run-flat tyres',does:'Spikes slow you for 5s, not 16s'},
 {id:'blackout',name:'Blackout kit',does:'Slip out of sight 40% faster'},
 {id:'scrambler',name:'Radar scrambler',does:'Beats speed cameras, stalls their next wave'}
];
// by street id, in the order you reach them
export const garages={
 1:{craft:'Engine builders',lines:['engine','exhaust','gearbox'],signature:'ram'},
 2:{craft:'Nitro and boost',lines:['nitro','turbo','tyres'],signature:'riptide'},
 3:{craft:'Springs and rubber',lines:['suspension','tyres','engine'],signature:'runflat'},
 4:{craft:'Brakes and stealth',lines:['brakes','suspension','gearbox'],signature:'blackout'},
 5:{craft:'Aero and airflow',lines:['aero','exhaust','nitro'],signature:'scrambler'}
};
// Pictures for the shop cards, six to a row in assets/shop.webp (tools/build_parts.py --icons).
const ICONS=[...parts.flatMap(p=>p.stages.map((_,i)=>p.id+'-'+(i+1))),...signatures.map(p=>p.id+'-1')];
const byId=new Map([...parts,...signatures].map(p=>[p.id,p]));
export const partOf=id=>byId.get(id);
export const topLevel=id=>byId.get(id)?.stages?.length||1;
export const stockAt=street=>[...garages[street].lines,garages[street].signature];
// What one more stage would fit: its product name and what it does.
export function offer(id,level=0){
 const p=byId.get(id),max=topLevel(id),next=Math.min(level+1,max);
 const pct=n=>(n>0?'+':'')+n+'%';
 return {id,line:p.stages?p.name:'Signature',name:p.stages?p.stages[next-1]:p.name,signature:!p.stages,max,next,sold:level>=max,
  effect:p.does||pct(p.gain*next)+' '+p.stat,icon:ICONS.indexOf(id+'-'+next)};
}
// The spec sheet: four bars from 0 to 1, of everything that is on sale.
const BARS={Power:['engine','gearbox','exhaust','ram'],Boost:['nitro','turbo','riptide'],Grip:['tyres','aero','runflat'],Control:['brakes','suspension','blackout','scrambler']};
export function spec(fitted={}){
 return Object.entries(BARS).map(([name,ids])=>[name,.22+.78*ids.reduce((n,id)=>n+(fitted[id]||0),0)/ids.reduce((n,id)=>n+topLevel(id),0)]);
}
