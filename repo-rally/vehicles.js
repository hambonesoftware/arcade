// Vehicle data shared by the rules and the cop brains. w and l are half extents in metres,
// hp is how much punishment a cop takes before it's wrecked, turn is its top sideways speed.
export const KART={w:.72,l:1.43,mass:1};
export const COPS={
 nephew:{w:.74,l:1.42,mass:1.6,top:41,turn:6.6,hp:120,bounty:300,label:'Repo van'},
 truck:{w:.86,l:2.3,mass:2.6,top:39,turn:4.4,hp:190,bounty:450,label:'Tow truck'},
 bruiser:{w:.92,l:1.86,mass:3.4,top:30,turn:2.4,hp:240,bounty:600,label:'Bruiser'},
 copter:{flies:true,top:60,hp:1,bounty:0,label:'Copter'},
};
export const TRAFFIC={hatch:{w:.74,l:1.22,mass:1.2},pickup:{w:.8,l:1.92,mass:1.8}};
// Lane centres, left to right.
export const LANES=[-4.2,-1.4,1.4,4.2];
