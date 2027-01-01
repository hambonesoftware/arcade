// Records "ort", "one" and "two" into a single WAV file. Every word has its own slot of SLOT seconds, in the order of
// PLAN, so whoever receives the file knows which word is where. Nothing is uploaded.
const $=id=>document.getElementById(id),SLOT=1.6,RATE=24000;
const ways=['Just say it','Again','A bit louder','Quietly','LOUD!','Short and sharp','High voice','Low voice','Fast','Shout it!'];
export const PLAN=['ort','one','two'].flatMap(word=>[...ways,...ways].map(how=>({word,how})));
let audio,stream,tap,run=0,heard=[],blocks=[],file=null;
const show=id=>{for(const s of ['hello','take','done'])$(s).hidden=s!==id;};
function close(){stream?.getTracks().forEach(t=>t.stop());stream=null;tap?.disconnect();tap=null;}
async function start(){
  const id=++run;$('trouble').hidden=true;
  try{
    audio=audio||new (window.AudioContext||window.webkitAudioContext)();audio.resume?.();
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    await audio.audioWorklet.addModule('./tap.js');tap=new AudioWorkletNode(audio,'tap',{numberOfOutputs:0});audio.createMediaStreamSource(stream).connect(tap);
  }catch{close();$('trouble').textContent='The microphone is blocked. Allow it for this page in your browser’s settings, then press Start again.';$('trouble').hidden=false;return;}
  blocks=[];tap.port.onmessage=e=>{blocks.push(e.data);const top=e.data.reduce((a,v)=>Math.max(a,Math.abs(v)),0);$('level').style.transform='scaleX('+Math.min(1,top*2.2)+')';};
  show('take');$('word').textContent='Ready?';$('word').className='';$('how').textContent='One word at a time';$('count').textContent='';await wait(1800);if(id!==run)return;
  heard=[];let missed=0;
  for(let i=0;i<PLAN.length;i++){
    const {word,how}=PLAN[i];if(i%20===0&&i){$('how').textContent='Next word';$('word').className='';$('word').textContent=word;await wait(1700);if(id!==run)return;}
    $('how').textContent=how;$('word').textContent=word;$('word').className='';$('count').textContent=`${i+1} of ${PLAN.length}`;await wait(450);if(id!==run)return;
    blocks=[];$('word').className='now';await wait(SLOT*1000-250);if(id!==run)return;
    const take=squeeze(blocks);$('word').className='got';
    // Nothing there? Ask once more, then move on.
    if(loudness(take)<.02&&missed<8){missed++;$('how').textContent='I didn’t hear that';await wait(900);if(id!==run)return;i--;continue;}
    heard.push(take);await wait(200);if(id!==run)return;
  }
  finish();
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const loudness=x=>x.reduce((a,v)=>Math.max(a,Math.abs(v)),0);
// Join the blocks and bring them down to one sample rate, averaging so nothing high folds back.
function squeeze(list){
  const all=new Float32Array(list.reduce((n,b)=>n+b.length,0));let at=0;for(const b of list){all.set(b,at);at+=b.length;}
  const k=audio.sampleRate/RATE,out=new Float32Array(Math.round(SLOT*RATE));for(let i=0;i<out.length;i++){const a=Math.floor(i*k),b=Math.max(a+1,Math.floor((i+1)*k));if(a>=all.length)break;let s=0,n=0;for(let j=a;j<b&&j<all.length;j++){s+=all[j];n++;}out[i]=s/n;}
  return out;
}
function wav(takes){
  const n=takes.reduce((a,t)=>a+t.length,0),v=new DataView(new ArrayBuffer(44+n*2)),text=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
  text(0,'RIFF');v.setUint32(4,36+n*2,true);text(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,RATE,true);v.setUint32(28,RATE*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,n*2,true);
  let o=44;for(const t of takes)for(const x of t){v.setInt16(o,Math.max(-1,Math.min(1,x))*32767,true);o+=2;}return v.buffer;
}
function finish(){
  close();run++;const id=Math.random().toString(36).slice(2,7);file=new File([wav(heard)],`big-mouth-voice-${heard.length}-${id}.wav`,{type:'audio/wav'});
  $('play').src=URL.createObjectURL(file);$('thanks').textContent=heard.length===PLAN.length?'Lovely barking':'Stopped early';$('summary').textContent=`That is ${heard.length} words. Listen back if you like, then send the file to whoever gave you this link.`;$('sent').textContent='';
  $('send').hidden=!navigator.canShare?.({files:[file]});show('done');
}
$('go').onclick=()=>void start();
$('stop').onclick=()=>{if(heard.length)finish();else{run++;close();show('hello');}};
$('send').onclick=async()=>{try{await navigator.share({files:[file],title:'My seal voice'});$('sent').textContent='Thank you! You can close this page.';}catch(e){if(e.name!=='AbortError')$('sent').textContent='Sending didn’t work. Save the file, then attach it to a message or email.';}};
$('save').onclick=()=>{const a=document.createElement('a');a.href=$('play').src;a.download=file.name;a.click();$('sent').textContent='Saved to your downloads. Attach it to a message or email to send it.';};
$('again').onclick=()=>{URL.revokeObjectURL($('play').src);$('play').removeAttribute('src');file=null;heard=[];blocks=[];show('hello');};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!$('take').hidden)$('stop').click();});
addEventListener('pagehide',close);
