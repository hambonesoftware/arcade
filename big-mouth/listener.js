// Hears the words "one" and "two" the moment they are said, even on top of each other.
// A small network trained on thousands of people (README.md says how) looks at the sound 62 times a second.
import {SHAPE,DATA} from './listener-data.js';
const BANDS=32,STEP=.016,LOOK=.032;
const sigmoid=x=>1/(1+Math.exp(-x));
function unpack(){
  const raw=Uint8Array.from(atob(DATA),c=>c.charCodeAt(0)).buffer,out={};let at=0;
  for(const [name,rows,cols] of SHAPE){const scale=new Float32Array(raw,at,cols);at+=cols*4;const q=new Int8Array(raw,at,rows*cols);at+=rows*cols;at+=(4-at%4)%4;out[name]={rows,cols,v:Float32Array.from(q,(n,i)=>n*scale[i%cols])};}
  return out;
}
export class Listener{
  constructor(rate){
    this.net=unpack();this.rate=rate;this.length=Math.round(LOOK*rate);this.size=1024;while(this.size<this.length*2)this.size*=2;
    this.window=Float32Array.from({length:this.length},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/this.length));this.area=this.window.reduce((a,b)=>a+b,0);
    const mel=f=>2595*Math.log10(1+f/700),lo=mel(90),hi=mel(7000),edge=Array.from({length:BANDS+2},(_,i)=>700*(10**((lo+(hi-lo)*i/(BANDS+1))/2595)-1)*this.size/rate);
    this.bank=Array.from({length:BANDS},(_,b)=>{const from=Math.max(0,Math.ceil(edge[b])),w=[];let sum=0;for(let k=from;k<edge[b+2]&&k<=this.size/2;k++){const g=Math.max(0,Math.min((k-edge[b])/(edge[b+1]-edge[b]),(edge[b+2]-k)/(edge[b+2]-edge[b+1])));w.push(g);sum+=g;}return {from,w:w.map(g=>g/Math.max(sum,1e-6))};});
    this.re=new Float32Array(this.size);this.im=new Float32Array(this.size);this.rest();
  }
  rest(){const h=this.net.g1b.cols/3;this.h1=new Float32Array(h);this.h2=new Float32Array(h);this.past=[];this.last=[[0,0],[0,0]];this.armed=[true,true];this.since=[9,9];this.sure=[0,0];}
  // The strength of 32 bands over the last 32 ms.
  bands(x,at){
    const n=this.size,re=this.re,im=this.im;re.fill(0);im.fill(0);for(let i=0;i<this.length;i++)re[i]=x[at+i]*this.window[i];
    for(let i=1,j=0;i<n;i++){let b=n>>1;while(j&b){j^=b;b>>=1;}j|=b;if(i<j){const t=re[i];re[i]=re[j];re[j]=t;}}
    for(let len=2;len<=n;len*=2){const h=len/2;for(let k=0;k<h;k++){const c=Math.cos(2*Math.PI*k/len),s=-Math.sin(2*Math.PI*k/len);for(let i=k;i<n;i+=len){const q=i+h,a=re[q]*c-im[q]*s,b=re[q]*s+im[q]*c;re[q]=re[i]-a;im[q]=im[i]-b;re[i]+=a;im[i]+=b;}}}
    return this.bank.map(({from,w})=>{let s=0;for(let k=0;k<w.length;k++)s+=w[k]*(re[from+k]**2+im[from+k]**2);return Math.log10(s/this.area**2+1e-9);});
  }
  layer(x,{rows,cols,v},bias){const y=new Float32Array(cols);if(bias)y.set(bias.v);for(let i=0;i<rows;i++){const a=x[i];if(a)for(let j=0,o=i*cols;j<cols;j++)y[j]+=a*v[o+j];}return y;}
  // One step of memory: how much to renew, how much to forget, and what to put there.
  recall(h,x,name){const w=this.layer(x,this.net[name+'w'],this.net[name+'b']),u=this.layer(h,this.net[name+'u']),n=h.length,out=new Float32Array(n);for(let i=0;i<n;i++){const z=sigmoid(w[i]+u[i]),r=sigmoid(w[n+i]+u[n+i]);out[i]=(1-z)*h[i]+z*Math.tanh(w[2*n+i]+r*u[2*n+i]);}return out;}
  // How likely it is that each word is being said right now.
  think(bands){
    const x=bands.map(v=>(v+5)/1.5);this.past.push(x);if(this.past.length>3)this.past.shift();const before=this.past[0],a=this.layer([...x,...x.map((v,i)=>v-before[i])],this.net.a,this.net.ab).map(v=>Math.max(0,v));
    this.h1=this.recall(this.h1,a,'g1');this.h2=this.recall(this.h2,this.h1,'g2');return Array.from(this.layer(this.h2,this.net.o,this.net.ob),sigmoid);
  }
  // Feed sound of any length up to half a second or so; keeps what is left over. Returns the words said, 0 for one and 1 for two.
  hear(x,gain=1){
    const all=new Float32Array((this.rem?.length||0)+x.length);if(this.rem)all.set(this.rem);for(let i=0,o=this.rem?.length||0;i<x.length;i++)all[o+i]=x[i]*gain;
    const said=[];this.at=this.at||0;let p=this.at;for(;Math.round(p)+this.length<=all.length;p+=STEP*this.rate)said.push(...this.spot(this.think(this.bands(all,Math.round(p)))));
    const cut=Math.min(Math.floor(p),all.length);this.rem=all.slice(cut);this.at=p-cut;return said;
  }
  // A word counts at the top of its rise, once, and the next has to rise again.
  spot(p,on=.5){
    const said=[];for(const w of [0,1]){this.since[w]+=STEP;const [b]=this.last[w];
      if(this.armed[w]&&p[w]>on){this.armed[w]=false;this.top=this.top||[0,0];this.top[w]=p[w];if(this.since[w]>.1){this.since[w]=0;said.push(w);}}
      else if(!this.armed[w]){this.top[w]=Math.max(this.top[w],p[w]);if(p[w]<this.top[w]*.55)this.armed[w]=true;}
      this.last[w]=[p[w],b];}
    return said;
  }
}
