import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const html=readFileSync(new URL('../critter-rescue/market/index.html',import.meta.url),'utf8');
const source=html.match(/<script>'use strict';([\s\S]*?)<\/script>/)[1];
function boot(storage=new Map()){
 const script=source.slice(0,source.indexOf("try{bootMarket();}"))+"bootMarket(true);";
 const instrumented=script.replace("// Expose read-only diagnostic state for browser regression tests.", "window.test={examine:id=>examine(stalls.find(s=>s.id===id)),tick,operateStudy,choosePart,coachAction,beginDirect,moveDirect,endDirect,handleInfo,getDirect:()=>directGesture,setAssistHeld,visitHome,homeKeepsakes,openJournal,startCross,mara,twoBone,localPoint,trs,qbetween,machineParts,studyPose,openBuild,chooseBuilder:id=>{chosenBuilder=id},setBuildSelection:()=>{for(const slot of slots)buildSelection[slot.id]=slot.answer},studyExpected:()=>studyExpected(job),getJob:()=>job,updateCamera,stalls,heavyParts,crew};");
 const nodes=new Map(),noop=()=>{},make=()=>({hidden:false,style:{},dataset:{},classList:{toggle:noop},setAttribute:noop,append:noop,querySelector:()=>make(),querySelectorAll:()=>[],getBoundingClientRect:()=>({width:390,height:844}),getContext:()=>({}),addEventListener:noop,replaceChildren:noop,offsetHeight:200});
 const document={getElementById:id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)},createElement:make,body:make(),querySelectorAll:()=>[]};
 document.getElementById("modal").hidden=true;const window={},localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 new Function("document","window","localStorage","ResizeObserver","requestAnimationFrame","devicePixelRatio","MODEL_DATA",instrumented)(document,window,localStorage,class{observe(){}},noop,1,[]);
 document.getElementById("begin").onclick();
 const t=window.test,state=window.marketState,advance=(n,help=false)=>{for(let i=0;i<n;i++){if(help&&state().team.waiting)t.setAssistHeld(true);t.tick(.05);t.updateCamera(.05);}};
 return {t,state,advance,document};
}
test('all four machines require real coach decisions and complete mechanical discovery',()=>{
 const {t,state,advance,document}=boot();
 for(const st of t.stalls){
  t.examine(st.id);advance(300);assert.equal(state().study.step,'observe');assert.ok(!document.getElementById('studyPanel').innerHTML.includes('data-crew'));
  for(let i=0;i<2;i++){t.operateStudy();assert.equal(t.getJob().motion.worker,i);advance(70);}
  assert.equal(state().study.step,'remove');
  t.choosePart(st.parts.find(n=>n!==t.studyExpected()));t.coachAction();assert.equal(state().study.busy,false);
  while(state().study.step==='remove'){
   const n=t.studyExpected();t.choosePart(n);assert.equal(state().study.busy,false);
   t.coachAction();assert.equal(t.getJob().motion.type,'inspect');advance(60);assert.ok(state().study.inspected.includes(n));
   assert.equal(state().study.participants.length,4);
   t.coachAction();assert.equal(t.getJob().motion.worker,st.parts.indexOf(n));advance(t.heavyParts.has(n)?83:58,true);
   assert.equal(state().camera.shot,'FOLLOWING THE LOAD');assert.ok(state().camera.target.every(Number.isFinite));
   if(t.heavyParts.has(n)){assert.equal(state().crew[state().study.worker].clip,'Carry');assert.equal(state().crew[state().study.helper].clip,'Carry');assert.ok(state().study.worker!==state().study.helper);}
   advance(38);assert.ok(state().study.removed.includes(n));
  }
  for(const n of st.parts){t.choosePart(n);t.coachAction();advance(60);}
  assert.equal(state().study.step,'install');
  while(state().study.step==='install'){const n=t.studyExpected();t.choosePart(n);t.coachAction();advance(t.heavyParts.has(n)?125:95,true);}
  assert.equal(state().study.step,'verify');assert.ok(!state().studied.includes(st.id));
  for(let i=0;i<2;i++){t.operateStudy();advance(70);}advance(35);assert.ok(state().studied.includes(st.id));
 }
 assert.equal(state().known.length,16);assert.equal(state().team.memories.filter(e=>e.kind==='machine').length,4);assert.ok(state().team.assists>=8);t.visitHome();assert.ok(state().team.home);assert.ok(t.homeKeepsakes().length>0);
 t.openBuild();assert.ok(document.getElementById('modalBody').innerHTML.includes('data-builder'));
 t.setBuildSelection();document.getElementById('assemble').onclick();assert.equal(state().job,null);
 t.chooseBuilder(3);document.getElementById('assemble').onclick();assert.equal(state().job.builder,3);advance(350);assert.equal(state().built,true);advance(40);t.startCross();advance(500);assert.equal(state().won,true);assert.ok(state().team.memories.some(e=>e.kind==='victory'));assert.ok(t.mara.p[2]>-7);assert.ok(document.getElementById('modalBody').innerHTML.includes('Mara the baker'));
});

test('direct operation is interactive and cancellation never commits a discovery',()=>{
 const {t,state,advance}=boot();t.examine('water');advance(300);
 assert.equal(t.handleInfo().kind,'turn');assert.ok(t.beginDirect(120,160,1));t.moveDirect(190,160);assert.equal(state().study.direct.progress,1);t.endDirect(true);
 assert.equal(state().study.busy,false);assert.equal(state().study.turns,0);
 assert.ok(t.beginDirect(120,160,2));t.moveDirect(200,160);t.endDirect();
 assert.equal(state().study.motion,'operate');advance(70);
 assert.equal(state().study.turns,1);t.operateStudy();advance(70);
 t.choosePart('Gear');t.coachAction();advance(60);assert.equal(t.handleInfo().kind,'remove');
 assert.ok(t.beginDirect(120,160,3));t.endDirect(true);assert.equal(state().study.removed.length,0);
 assert.ok(t.beginDirect(120,160,4));let d=t.getDirect();if(Math.hypot(d.dx,d.dy)<30)t.moveDirect(200,160);else t.moveDirect(120+d.dx,160+d.dy);t.endDirect();assert.equal(state().study.motion,'remove');advance(95);assert.ok(state().study.removed.includes('Gear'));
});

test('two-bone arm solver preserves segment lengths and clamps unreachable targets',()=>{
 const {t}=boot(),dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 for(let i=0;i<120;i++){const angle=i*.37,target=[.45*Math.cos(angle),.45*Math.sin(angle),i%2?.1:-.2],shoulder=[0,0,0],solution=t.twoBone(shoulder,target,.23,.24,[.5,.2,-.4]);
 assert.ok(Math.abs(dist(shoulder,solution.elbow)-.23)<1e-6);
 assert.ok(Math.abs(dist(solution.elbow,solution.hand)-.24)<1e-6);
 assert.ok(solution.hand.every(Number.isFinite));assert.ok(solution.error>=0);}
 const near=t.twoBone([0,0,0],[.16,.21,.12],.23,.24,[.4,.2,-.4]);assert.ok(dist(near.hand,[.16,.21,.12])<1e-6);
 const far=t.twoBone([0,0,0],[5,0,0],.23,.24,[0,1,0]);assert.ok(far.error>4.5);assert.ok(dist([0,0,0],far.hand)<.47);
});
test('heavy component keeps stable material grips during a coordinated carry',()=>{
 const {t,state,advance}=boot();t.examine('water');advance(300);t.operateStudy();advance(70);t.operateStudy();advance(70);
 t.choosePart('Gear');t.coachAction();advance(60);t.coachAction();advance(95);t.choosePart('Paddle wheel');t.coachAction();advance(60);t.coachAction();advance(42);
 const m=t.getJob().motion,lead=m.worker,helper=m.helper;assert.ok(m.grips[lead]&&m.grips[helper]);const anchors=JSON.stringify(m.grips);advance(41,true);
 const a=state();assert.equal(a.crew[lead].clip,'Carry');assert.equal(a.crew[helper].clip,'Carry');assert.equal(JSON.stringify(m.grips),anchors);
 for(const id of [lead,helper]){assert.ok(a.crew[id].contact.hands.flat().every(Number.isFinite));assert.ok(a.crew[id].contact.weight>.9);}
 assert.ok(t.machineParts.water.filter(p=>p.part==='Gear'&&p.pivot).some(p=>p.ratio<0));assert.ok(t.machineParts.water.filter(p=>p.part==='Paddle wheel').length>35);
});
test('all four original GLB models expose actual rig joints for the IK solver',()=>{
 for(let i=0;i<4;i++){const source=readFileSync(new URL('../critter-rescue/market/model-'+i+'.js',import.meta.url),'utf8'),encoded=source.match(/"([A-Za-z0-9+/=]{100,})"/)[1],bytes=Buffer.from(encoded,'base64'),len=bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,20+len).toString('utf8')),nodes=new Map(g.nodes.map((n,i)=>[n.name,i]));for(const side of ['L','R']){for(const joint of ['Upper_','Fore_','Paw_'])assert.ok(nodes.has(joint+side),'model '+i+' '+joint+side);assert.ok(g.skins.some(s=>s.joints.includes(nodes.get('Upper_'+side))&&s.joints.includes(nodes.get('Fore_'+side))));}assert.ok(nodes.has('MotionRoot'));}
});

test('a heavy lift stalls until our teammate actually holds it steady; memories persist',()=>{
 const storage=new Map(),{t,state,advance,document}=boot(storage);
 t.examine('water');advance(300);t.operateStudy();advance(70);t.operateStudy();advance(70);
 t.choosePart('Gear');t.coachAction();advance(60);t.coachAction();advance(95);
 t.choosePart('Paddle wheel');t.coachAction();advance(60);t.coachAction();advance(60);
 assert.ok(state().team.waiting);assert.equal(state().team.progress,0);const elapsed=t.getJob().motion.elapsed;
 advance(100);assert.equal(t.getJob().motion.elapsed,elapsed);assert.ok(!state().study.removed.includes('Paddle wheel'));
 t.setAssistHeld(true);advance(8);assert.ok(state().team.progress>0);t.setAssistHeld(false);advance(25);assert.equal(state().team.progress,0);
 t.setAssistHeld(true);advance(25);assert.equal(state().team.waiting,false);assert.equal(state().team.assists,1);advance(65);
 assert.ok(state().study.removed.includes('Paddle wheel'));
 const reopened=boot(storage);assert.equal(reopened.state().team.assists,1);reopened.t.visitHome();assert.equal(reopened.state().team.home,true);
 reopened.t.openJournal();assert.ok(reopened.document.getElementById('modalBody').innerHTML.includes('A helping hand'));
});
