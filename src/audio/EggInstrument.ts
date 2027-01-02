import type { ProceduralAudio } from './ProceduralAudio';

// Per-world output. Discard tails on hide or teardown without closing the
// shared context or reconnecting previously scheduled notes on return.
export class EggInstrument {
  mixer?:ProceduralAudio;
  protected output?:GainNode;
  private readonly voices=new Map<AudioScheduledSourceNode,AudioNode[]>();

  protected track(source:AudioScheduledSourceNode,...nodes:AudioNode[]) {
    const clear=()=>{
      source.onended=null;
      source.disconnect();
      for(const node of nodes) node.disconnect();
      this.voices.delete(source);
    };
    this.voices.set(source,nodes);
    source.onended=clear;
  }

  protected ensureContext() {
    const bus=this.mixer?.eggBus();
    if(!bus) return;
    if(!this.output) {
      this.output=bus.context.createGain();
      this.output.connect(bus);
    }
    return bus.context;
  }
  silence() {
    const output=this.output;
    if(!output) return;
    this.output=undefined;
    const {context,gain}=output, now=context.currentTime;
    const fade=context.state==='running' ? .02 : 0;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value,now);
    gain.linearRampToValueAtTime(0,now+fade);
    const retiring=Array.from(this.voices);
    this.voices.clear();
    for(const [source] of retiring) source.stop(now+fade);
    // A suspended device may never dispatch ended. Retire only this batch,
    // so a new gesture can immediately open an independent output.
    const detach=()=>{
      for(const [source,nodes] of retiring) {
        if(!source.onended) continue;
        source.onended=null;
        source.disconnect();
        for(const node of nodes) node.disconnect();
      }
      output.disconnect();
    };
    if(fade) setTimeout(detach,40);
    else detach();
  }
  dispose() {
    this.silence();
    this.mixer=undefined;
  }
}
