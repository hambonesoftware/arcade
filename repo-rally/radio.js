// What the repo crew says over the radio. Pure: picks lines, never plays them.
const PLACE={plaza:'the docklands',beach:'the beach highway',orchard:'the orchard',cliff:'the museum loop',airport:'the runway'};
const BOSS='THE BOSS',DISPATCH='DISPATCH',UNIT='UNIT 7',AIR='COPTER';
// kind: [priority, odds of being said, lines]. A line is [speaker, text]; {place} is the zone.
const LINES={
 start:[3,1,[[DISPATCH,'All units, account holder is on the move. Bring back the kart.'],[BOSS,'Your payment is overdue, hm? Do pull over.'],[DISPATCH,'We have a runner in {place}. Repossession is approved.']]],
 spotted:[3,1,[[UNIT,'Got eyes on the fox in {place}! Lighting it up!'],[UNIT,'There! Same kart, same unpaid bill!'],[DISPATCH,'Pursuit is back on. {place}, all units.']]],
 speeding:[3,1,[[UNIT,'Fox in a red kart just blew past me! Lighting it up!'],[UNIT,'That is way over the limit. Oh, and that is our kart!'],[DISPATCH,'Speeding in {place}. Run the plate. It is the one that owes us.']]],
 camera:[3,1,[[DISPATCH,'Speed camera in {place} just got a lovely photo. Sending a car.'],[BOSS,'What a nice picture. Do send it to the repo crew.']]],
 rammed:[3,1,[[UNIT,'They hit my cruiser! They actually hit my cruiser!'],[UNIT,'I was parked! I was eating lunch!']]],
 known:[3,1,[[UNIT,'Hold on, I know that kart. After it!'],[DISPATCH,'That is the kart on the poster. Go, go.']]],
 found:[3,1,[[UNIT,'Found them in {place}! Going again!'],[UNIT,'There! Same kart, same unpaid bill!']]],
 followed:[2,1,[[UNIT,'They took the side street! Right behind them!'],[UNIT,'Following them in. It is tight in here!']]],
 missed:[2,1,[[UNIT,'They turned off! I missed it!'],[DISPATCH,'They are behind the buildings. Cut them off at the far end.'],[UNIT,'Lost sight of them. Going round!']]],
 barrels:[1,.8,[[UNIT,'Straight into the barrels!'],[UNIT,'Make your mind up, fox!']]],
 zone:[1,.8,[[UNIT,'Suspect heading into {place}!'],[DISPATCH,'Suspect now in {place}. Stay on that bumper.'],[UNIT,'We are entering {place}, still in pursuit.']]],
 tunnel:[1,.7,[[UNIT,'Into the tunnel! Copter, you will lose them!'],[UNIT,'They are in the tunnel. Lights on.']]],
 nitro:[0,.3,[[UNIT,'They hit the nitro! I am losing ground!'],[UNIT,'That kart is quick for a repossession!']]],
 takedown:[3,1,[[UNIT,'Unit down! I repeat, unit down!'],[DISPATCH,'We lost a car. Send another one. Bill it to the fox.'],[BOSS,'That car was new. It goes on your account, hm?']]],
 crash:[0,.35,[[UNIT,'Suspect just hit something! Close in!'],[UNIT,'Ooh. That will need a new bumper.']]],
 roadblockAhead:[2,1,[[DISPATCH,'Roadblock is set up ahead of the suspect.'],[UNIT,'Barriers are down. Nobody gets through.']]],
 roadblock:[2,.8,[[UNIT,'They threaded the roadblock!'],[DISPATCH,'Who parks a roadblock with a gap in it?']]],
 bruiserAhead:[2,1,[[DISPATCH,'Bruiser is inbound, head on.'],[UNIT,'Heavy unit coming through. Clear the lane!']]],
 copter:[3,1,[[AIR,'Repo copter is overhead. I see everything.'],[DISPATCH,'Copter is in the air. Smile, please.']]],
 spiked:[2,1,[[UNIT,'Spikes got them! The tires are gone!'],[DISPATCH,'Tires are out. Box them in.']]],
 boxed:[2,.9,[[UNIT,'We have got them boxed in!'],[DISPATCH,'Hold them there. Tow truck is coming.']]],
 ambush:[2,1,[[UNIT,'I am parked up ahead. Send them to me.'],[DISPATCH,'Unit waiting on the shoulder. Drive them that way.']]],
 pitTry:[2,.9,[[UNIT,'Going for the PIT!'],[UNIT,'Lined up on the rear quarter. Hold on!']]],
 pit:[2,.8,[[UNIT,'That turned them round!'],[UNIT,'Contact! They are spinning!']]],
 boxin:[2,1,[[UNIT,'Box is closed. Bring the speed down.'],[DISPATCH,'Hold that box. Slow and steady.']]],
 wall:[2,1,[[DISPATCH,'Rolling roadblock, side by side. Nobody gets past.'],[UNIT,'We are ahead of them. Closing the road.']]],
 box:[2,.8,[[DISPATCH,'Take positions. Front, sides and rear.'],[UNIT,'Moving up. Box them in!']]],
 break:[3,1,[[UNIT,'Look out! It is coming down!'],[BOSS,'Who is paying for that? Never mind. You are.']]],
 heat:[2,1,[[BOSS,'Such a fuss over one little loan.'],[DISPATCH,'Heat is going up. Send the bigger ones.'],[BOSS,'I am not angry. I am adding interest.']]],
 status:[0,.75,[[UNIT,'Still on them in {place}.'],[UNIT,'Suspect is weaving all over {place}.'],[BOSS,'We can discuss a payment plan. At the impound lot.'],[DISPATCH,'All units, that kart is company property.']]],
 evaded:[3,1,[[UNIT,'I lost them. Lights on, start looking.'],[DISPATCH,'Suspect lost near {place}. Seal the road and search it.']]],
 hideFail:[1,.7,[[UNIT,'I can see your tail in that hedge.']]],
 patrol:[1,.8,[[DISPATCH,'A patrol car is checking {place}.'],[UNIT,'Taking a slow look around {place}.']]],
 escaped:[3,1,[[DISPATCH,'Call it off. They are gone.'],[BOSS,'Enjoy the evening. Interest never sleeps.']]],
 busted:[8,1,[[UNIT,'Got them! Hook it up!'],[BOSS,'There we are. That was not so hard, hm?']]],
};
// The payment, and the last few seconds before they have you. Each step of the countdown outranks
// the one before, so it always cuts in.
Object.assign(LINES,{
 overdue:[4,1,[[BOSS,'Dear me, you missed a payment. I have added a little interest.'],[BOSS,'Time is up, hm? Send everyone round to collect.']]],
 due60:[3,1,[[BOSS,'One minute until your payment. No pressure, hm?'],[DISPATCH,'Account in {place} is due in one minute.']]],
 due30:[3,1,[[BOSS,'Thirty seconds. I do hope you are not driving in circles.'],[BOSS,'Half a minute. I have the interest form ready.']]],
 dueReady:[3,1,[[DISPATCH,'They are carrying enough to pay. Do not let them get away!'],[UNIT,'They have got the money on them. Stay close!']]],
 paid:[4,1,[[BOSS,'Payment received. The next one is on its way, hm?'],[BOSS,'On time. How unusual. Here is another bill.']]],
 count3:[4,1,[[UNIT,'Three! Hold them there!'],[UNIT,'Three! Keep it tight!']]],
 count2:[5,1,[[UNIT,'Two! Do not let go!'],[UNIT,'Two! Nearly there!']]],
 count1:[6,1,[[UNIT,'One! We have them!'],[UNIT,'One! Get the hook ready!']]],
 closeCall:[7,1,[[UNIT,'They slipped out! How did they slip out?'],[UNIT,'I had them! I had them right there!']]],
 impounded:[8,1,[[BOSS,'Third time. That kart belongs to me now, hm?'],[DISPATCH,'Three strikes. Tow it to the impound lot.']]],
});
// Waves, the search, and things that are about to shut.
Object.assign(LINES,{
 waveOver:[2,.9,[[UNIT,'Falling back. Regroup on me.'],[DISPATCH,'Give them some road. The next team is on its way.'],[UNIT,'Need a minute. That fox can drive.']]],
 tail:[4,1,[[DISPATCH,'Next team, go. Stay on that bumper.'],[UNIT,'Coming up behind them. Here we go.']]],
 waveBox:[4,1,[[DISPATCH,'Box team, you are up. All four corners.'],[BOSS,'Box them in, please. Gift wrap is optional.']]],
 waveWall:[4,1,[[DISPATCH,'Wall team, get in front and close the road.'],[UNIT,'Wall team moving up. Side by side.']]],
 heavy:[4,1,[[DISPATCH,'Heavy units are rolling. Stand clear.'],[BOSS,'Send the big ones, hm?']]],
 all:[4,1,[[BOSS,'Everyone. Yes, everyone. Go and get my kart.'],[DISPATCH,'All units, all at once. Go, go, go.']]],
 sealed:[4,1,[[UNIT,'Road is sealed, and there they are!'],[DISPATCH,'Gate is shut in {place}. They have nowhere to go.']]],
 smashed:[4,1,[[UNIT,'They went through the gate! After them!'],[UNIT,'Well, now we know where they are.']]],
 gateAhead:[4,1,[[DISPATCH,'Rolling the gate shut. They will not make it.'],[UNIT,'Close it! Close it now!']]],
 gateThrough:[3,1,[[UNIT,'They squeezed through! How?'],[UNIT,'Open it again! Open it!']]],
 bridgeUp:[5,1,[[DISPATCH,'Raise the drawbridge. They are trapped.'],[BOSS,'Bridge up, please. Let us see them pay the toll.']]],
 jump:[5,1,[[UNIT,'They jumped it! They actually jumped it!'],[UNIT,'I am not paid enough to jump that.']]],
 bridgeCut:[4,1,[[UNIT,'We are stuck on the wrong side! Get it down!'],[DISPATCH,'Units held at the bridge. Lower it. Lower it!']]],
 bridgeShut:[3,1,[[UNIT,'Nowhere to go, fox!'],[UNIT,'The bridge has them! Move in!']]],
});
export const RADIO_KINDS=Object.keys(LINES);
const GAP=3.6;                       // quiet time after a line, unless something more urgent happens
export function makeRadio(random=Math.random){
 let until=-1,held=0;const used={};
 return function say(kind,place,time){
  const set=LINES[kind];if(!set)return null;
  const [priority,odds,lines]=set;
  // while someone is talking only more urgent news cuts in; in the pause after, real news may
  if(time<until-GAP?priority<=held:time<until&&priority<2&&priority<=held)return null;
  if(random()>odds)return null;
  // walk each list in a shuffled order so a line only repeats once the others are used up
  if(!used[kind]?.length)used[kind]=lines.map((_,i)=>[random(),i]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
  const [who,text]=lines[used[kind].pop()];
  const line=text.replace('{place}',PLACE[place]||'the island').replace(/(^|[.!?] )([a-z])/g,(m,a,b)=>a+b.toUpperCase());
  const secs=1.2+line.length*.055;
  until=time+secs+GAP;held=priority;
  return {who,text:line,secs,priority};
 };
}
