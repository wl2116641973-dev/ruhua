import type { ProceduralAudio } from './ProceduralAudio';

// One-shots are scheduled against the existing AudioContext, never wall timers.
// Keep all sources (including notes not started yet) cancellable on exit.
export class ClueSounds {
  private readonly voices=new Map<AudioScheduledSourceNode,()=>void>();
  private noise?:AudioBuffer;
  private output?:BiquadFilterNode;
  private level?:GainNode;

  constructor(private readonly audio:ProceduralAudio) {}

  // Trigger each phrase on its actual camera cue. Scheduling the entire
  // score at entry would put the release ahead of the crane on a slow GPU.
  private phrase=-1;
  resetScore() {
    this.phrase=-1;
    // A skip can still be fading on the audio thread when replay is pressed.
    this.dispose();
  }
  score(garden:boolean,phrase:number) {
    if(phrase<=this.phrase) return;
    this.phrase=phrase;
    this.play(garden?'pond':'night',0,phrase);
  }

  fade(seconds=.12) {
    if(!this.level) return;
    const now=this.level.context.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setValueAtTime(this.level.gain.value,now);
    this.level.gain.linearRampToValueAtTime(0,now+seconds);
    for(const source of this.voices.keys()) source.stop(now+seconds+.01);
  }

  play(id:string,pan=0,seal=0) {
    const music=id==='night' || id==='pond' || id==='reply';
    const bus=this.audio.clueBus(music?4.7:id==='near'?0:1.65);
    if(!bus) return;
    const ctx=bus.context, now=ctx.currentTime;
    if(!this.output) {
      this.output=ctx.createBiquadFilter();
      this.output.type='lowpass';
      this.output.frequency.value=3900;
      this.output.Q.value=-3;
      this.level=ctx.createGain();
      this.output.connect(this.level).connect(bus);
    }
    // A previous film can still have a fade scheduled on the shared bus.
    this.level!.gain.cancelScheduledValues(now);
    this.level!.gain.setValueAtTime(.82,now);
    const output=this.output;
    const note=(hz:number,delay:number,length:number,volume:number,to=hz,kind:OscillatorType|'air'='sine',attack=.012,spread=0,sustain=0)=>{
      const start=now+delay,end=start+length;
      let source:AudioScheduledSourceNode;
      const gain=ctx.createGain(),stereo=ctx.createStereoPanner();
      const nodes:AudioNode[]=[gain,stereo];
      if(kind==='air') {
        if(!this.noise) {
          this.noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
          const data=this.noise.getChannelData(0);
          for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
        }
        const wind=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
        wind.buffer=this.noise;
        filter.type='bandpass';filter.Q.value=1.4;
        filter.frequency.setValueAtTime(hz,start).exponentialRampToValueAtTime(to,end);
        wind.connect(filter).connect(gain);
        nodes.push(filter);
        source=wind;
      } else {
        const tone=ctx.createOscillator();
        tone.type=kind;
        tone.frequency.setValueAtTime(hz,start).exponentialRampToValueAtTime(to,end);
        tone.connect(gain);
        source=tone;
      }
      stereo.pan.value=pan+spread;
      const peak=start+Math.min(attack,length*.45);
      gain.gain.setValueAtTime(0,start).linearRampToValueAtTime(volume,peak);
      if(sustain>0) gain.gain.linearRampToValueAtTime(volume*.71,peak+(end-peak)*sustain);
      gain.gain.exponentialRampToValueAtTime(.00001,end);
      gain.connect(stereo).connect(output);
      const clear=()=>{
        source.onended=null;
        source.disconnect();
        nodes.forEach(n=>n.disconnect());
        this.voices.delete(source);
        if(!this.voices.size) this.disconnect();
      };
      this.voices.set(source,clear);
      source.onended=clear;
      source.start(start);source.stop(end);
    };
    const air=(f:number,to:number,t:number,d:number,v:number,a=.04)=>note(f,t,d,v,to,'air',a);
    const drip=(t:number)=>note(480,t,.41,.046,1420);
    const chord=()=>[146.83,220,329.63,369.99,554.37,659.25].forEach((f,i)=>note(f,i*.128,3.8,.061-i*.005,f,'sine',.083,(i%2?1:-1)*(.08+i*.072)));
    switch(id) {
      case 'answer': {
        // Each seal answers the call on a different step of the same chord.
        const f=[587.33,659.25,783.99,880,987.77,1174.66][seal%6];
        note(f,0,1.67,.034,f*1.002,'sine',.046);
        note(f*1.5,.135,1.15,.013,f*1.498,'sine',.058);
        break;
      }
      case 'near': note(784,0,1.45,.009,786,'sine',.33);note(1175,.24,1.23,.005,1176,'sine',.19);break;
      case 'bars': [136,314,711,1520].forEach((f,i)=>note(f,0,1.33-i*.16,.075/(i+1),f*.99,'triangle'));air(2600,280,0,.15,.16,.005);break;
      case 'key':
        for(const t of [0,.085]) {air(3400,630,t,.115,.16,.005);note(1150-t*5000,t,.18,.04);}
        for(const t of [.34,.65,.94]) {air(610,140,t,.32,.21-t*.09);note(113,t,.19,.03,72);}
        break;
      case 'wheat': air(730,3400,0,1.34,.105,.3);air(3100,840,.34,1.48,.07,.24);break;
      case 'vane': [987,1318,1760].forEach((f,i)=>{note(f,i*.23,1.84,.028);note(f*2.14,i*.23,.8,.008);});break;
      case 'watch': for(const t of [.12,.58]) {note(t<.5?1697:1340,t,.074,.062);air(3900,920,t,.1,.165,.006);}break;
      case 'receipt': air(1400,5600,0,.49,.1);air(4800,1300,.34,.61,.13);air(2000,900,.86,.31,.13);break;
      case 'ticket':
        for(let i=0;i<9;i++) {
          const t=.19+i*.231;
          note(i%2?981:656,t,.31,.026);
          air(850,147,t+.04,.14,.069);
        }
        [392,493,586].forEach(f=>note(f,0,2.48,.025,f*.941,'triangle',.36));air(840,2440,.1,1.75,.085,.31);break;
      case 'petition': air(600,1700,0,1.88,.18,.21);for(let i=0;i<6;i++) note(131+23*(i%3),i*.15,.65,.019,103+16*(i%4),'triangle',.16);break;
      case 'brush': air(690,3180,0,.45,.15);air(2700,880,.31,.38,.126);drip(.73);break;
      case 'bucket': air(330,1900,0,.84,.22,.18);drip(.31);drip(.56);air(1400,180,.61,1.11,.25,.23);break;
      case 'tar': note(346,0,.46,.036,321,'triangle');note(277,0,.39,.032,257,'triangle');air(430,112,.19,1.39,.34,.22);break;
      case 'stove': for(let i=0;i<11;i++) air(3100,470,i*.11,.05+(i%4)*.04,.085+i%3*.031,.005);air(390,1700,.15,1.76,.086,.42);break;
      case 'night':
      case 'pond': {
        const pond=id==='pond';
        if(seal<6) {
          const pitch=(pond?[293.66,369.99,440,493.88,659.25,739.99]:
            [196,246.94,293.66,392,493.88,587.33])[seal];
          const side=.28*Math.sin(seal*2.4);
          note(pitch,0,1.94,.071,pitch,'sine',.044,side,.14);
          note(pitch*2.003,.017,.96,.019,pitch*2,'sine',.022,-side);
          note(pitch/2,.06,1.8,.031,pitch*.501,'triangle',.19,-side,.25);
          break;
        }
        // Resolve on the final descent. Leave the held view to the ambient landscape.
        const chord=pond?[73.42,146.83,220,293.66,369.99,493.88,659.25]:
          [49,98,146.83,196,246.94,293.66,440,587.33];
        chord.forEach((f,i)=>{
          const side=(i%2?1:-1)*(.09+.071*i),delay=i*.038;
          const level=.073/(1+i*.25);
          note(f*.998,delay,1.43-delay,level,f,'sine',.19,side,.35);
          note(f*1.003,delay,1.4-delay,level*.28,f*1.001,'triangle',.22,-side,.32);
        });
        break;
      }
      case 'reply': chord();[293.66,587,881,1395].forEach((f,i)=>note(f,.12+i*.067,4.6-i*.42,.061/(i+1),f,'sine',.09,(i-1.5)*.24));break;
    }
  }
  private disconnect() {
    this.output?.disconnect();
    this.level?.disconnect();
    this.output=this.level=undefined;
  }
  dispose() {
    // A cached world can be detached while its audio context is suspended.
    // Release scheduled as well as sounding sources without awaiting onended.
    for(const [source,clear] of this.voices) {source.stop();clear();}
    this.disconnect();
    this.noise=undefined;
  }
}
