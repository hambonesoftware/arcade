// Opt-in Web Audio. All voices are built once and follow the simulated cars.
export function installSound(button) {
  let ctx, voices, enabled=false;
  const Audio=window.AudioContext||window.webkitAudioContext;
  if (!Audio) button.hidden=true;

  function build() {
    ctx=new Audio();
    const master=ctx.createGain();
    master.gain.value=0;
    master.connect(ctx.destination);
    function voice(type) {
      const osc=ctx.createOscillator(), volume=ctx.createGain();
      osc.type=type;
      volume.gain.value=0;
      osc.connect(volume).connect(master);
      osc.start();
      return {hz:osc.frequency, level:volume.gain};
    }
    const source=ctx.createBufferSource();
    const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const samples=noise.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    source.buffer=noise;source.loop=true;
    const filter=ctx.createBiquadFilter(),wind=ctx.createGain();
    filter.type='lowpass';wind.gain.value=0;
    source.connect(filter).connect(wind).connect(master);
    source.start();
    // Tyre screech: the same noise through a narrow band, for drifts and barrier scrapes.
    const squeal=ctx.createBiquadFilter(),screech=ctx.createGain();
    squeal.type='bandpass';squeal.frequency.value=1700;squeal.Q.value=7;screech.gain.value=0;
    source.connect(squeal).connect(screech).connect(master);
    voices={master:master.gain,wind:wind.gain,cutoff:filter.frequency,screech:screech.gain,squeal:squeal.frequency,
      motor:voice('triangle'),exhaust:voice('sawtooth'),siren:voice('sine')};
  }
  button.onclick=async()=>{
    button.blur();
    try {
      if(!ctx)build();
      if(!enabled)await ctx.resume();
      enabled=!enabled;
      button.textContent=enabled?'Sound on':'Sound off';
      button.setAttribute('aria-pressed',String(enabled));
      voices.master.setTargetAtTime(enabled?.65:0,ctx.currentTime,.04);
    } catch {button.textContent='No audio';button.disabled=true;}
  };
  document.addEventListener('visibilitychange',()=>{
    if(ctx&&enabled)voices.master.setTargetAtTime(document.hidden?0:.65,ctx.currentTime,.03);
  });
  return (s,tail)=>{
    if(!enabled||document.hidden)return;
    const time=ctx.currentTime;
    const set=(param,v)=>param.setTargetAtTime(v,time,.06);
    const {motor,exhaust,wind,cutoff,siren}=voices;
    const speed=s.speed, gear=speed<21?1:speed<30?.74:speed<38?.58:.48;
    const pitch=44+speed*gear*4.1+Math.sin(time*30)*1.3;
    set(motor.hz,pitch);set(exhaust.hz,pitch*.501);
    set(motor.level,.12+s.boost*.04);set(exhaust.level,.046);
    set(cutoff,300+speed*29);set(wind,(speed/45)**2*.42);
    set(siren.hz,730+210*Math.sin(time*4.1)+(tail?tail.speed-speed:0)*6);
    set(siren.level,tail?Math.min(.085,.35/Math.max(2,-tail.z)):0);
    const slip=(s.speed>15?(s.slide||0):0);
    set(voices.screech,slip*.5+(s.scrape?.3:0));
    set(voices.squeal,1500+slip*500+Math.sin(time*23)*120);
    if(s.won)set(voices.master,0);
  };
}
