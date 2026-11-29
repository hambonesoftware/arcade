import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const html=readFileSync(new URL('../critter-rescue/market/index.html',import.meta.url),'utf8');
const source=html.match(/<script>'use strict';([\s\S]*?)<\/script>/)[1];
function boot(){
 const script=source.slice(0,source.indexOf("try{bootMarket();}"))+"bootMarket(true);";
 const instrumented=script.replace("// Expose read-only diagnostic state for browser regression tests.", "window.test={examine:id=>examine(stalls.find(s=>s.id===id)),tick,operateStudy,choosePart,coachAction,beginDirect,moveDirect,endDirect,handleInfo,getDirect:()=>directGesture,openBuild,chooseBuilder:id=>{chosenBuilder=id},setBuildSelection:()=>{for(const slot of slots)buildSelection[slot.id]=slot.answer},studyExpected:()=>studyExpected(job),getJob:()=>job,updateCamera,stalls,heavyParts,crew};");
 const nodes=new Map(),noop=()=>{},make=()=>({hidden:false,style:{},dataset:{},classList:{toggle:noop},setAttribute:noop,append:noop,querySelector:()=>make(),querySelectorAll:()=>[],getBoundingClientRect:()=>({width:390,height:844}),getContext:()=>({}),addEventListener:noop,replaceChildren:noop,offsetHeight:200});
 const document={getElementById:id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)},createElement:make,body:make(),querySelectorAll:()=>[]};
 document.getElementById("modal").hidden=true;const window={},localStorage={getItem:()=>null,setItem:noop};
 new Function("document","window","localStorage","ResizeObserver","requestAnimationFrame","devicePixelRatio","MODEL_DATA",instrumented)(document,window,localStorage,class{observe(){}},noop,1,[]);
 document.getElementById("begin").onclick();
 const t=window.test,state=window.marketState,advance=n=>{for(let i=0;i<n;i++){t.tick(.05);t.updateCamera(.05);}};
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
   t.coachAction();assert.equal(t.getJob().motion.worker,st.parts.indexOf(n));advance(58);
   assert.equal(state().camera.shot,'FOLLOWING THE LOAD');assert.ok(state().camera.target.every(Number.isFinite));
   if(t.heavyParts.has(n)){assert.equal(state().crew[state().study.worker].clip,'Carry');assert.equal(state().crew[state().study.helper].clip,'Carry');assert.ok(state().study.worker!==state().study.helper);}
   advance(38);assert.ok(state().study.removed.includes(n));
  }
  for(const n of st.parts){t.choosePart(n);t.coachAction();advance(60);}
  assert.equal(state().study.step,'install');
  while(state().study.step==='install'){const n=t.studyExpected();t.choosePart(n);t.coachAction();advance(95);}
  assert.equal(state().study.step,'verify');assert.ok(!state().studied.includes(st.id));
  for(let i=0;i<2;i++){t.operateStudy();advance(70);}advance(35);assert.ok(state().studied.includes(st.id));
 }
 assert.equal(state().known.length,16);
 t.openBuild();assert.ok(document.getElementById('modalBody').innerHTML.includes('data-builder'));
 t.setBuildSelection();document.getElementById('assemble').onclick();assert.equal(state().job,null);
 t.chooseBuilder(3);document.getElementById('assemble').onclick();assert.equal(state().job.builder,3);advance(350);assert.equal(state().built,true);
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
