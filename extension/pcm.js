class AudioCollector extends AudioWorkletProcessor{
 constructor(){super();this.samples=new Int16Array(3200);this.i=0;this.port.onmessage=()=>{this.port.postMessage(this.samples.slice(0,this.i));this.port.postMessage(null)}}
 process(inputs){
  const channel=inputs[0]?.[0];
  if(channel)for(const s of channel){
    this.samples[this.i++]=Math.max(-32768,Math.min(32767,Math.round(s*32767)));
    if(this.i===this.samples.length){this.port.postMessage(this.samples);this.i=0}
  }
  return true;
 }
}
registerProcessor('audio-collector',AudioCollector);
