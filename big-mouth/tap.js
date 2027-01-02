// Passes every sample from the microphone on, in order, a few hundred at a time.
registerProcessor('tap',class extends AudioWorkletProcessor{
  constructor(){super();this.held=new Float32Array(512);this.n=0;}
  process([input]){const x=input[0];if(x){this.held.set(x,this.n);if((this.n+=x.length)>=this.held.length){this.port.postMessage(this.held.slice());this.n=0;}}return true;}
});
