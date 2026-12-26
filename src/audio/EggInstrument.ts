import type { ProceduralAudio } from './ProceduralAudio';

// Per-world output. Discard tails on hide or teardown without closing the
// shared context or reconnecting previously scheduled notes on return.
export class EggInstrument {
  mixer?:ProceduralAudio;
  protected output?:GainNode;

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
    this.output?.disconnect();
    this.output=undefined;
  }
  dispose() {
    this.silence();
    this.mixer=undefined;
  }
}
