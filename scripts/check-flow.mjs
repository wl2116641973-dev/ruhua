// Probe fixed world-space texels, including the interpolation the shaders
// apply between uploads. This measures colour steps separately from fps.
import {build} from 'esbuild';
import assert from 'node:assert/strict';

const root=process.argv[2]??'src';
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {Vector3 as V} from 'three';
    export {MonetWorld} from './${root}/world/MonetWorld';
    export {LivingTrail} from './${root}/world/LivingTrail';
    export {worldEdge} from './${root}/world/SolidField';`},
  platform:'node',bundle:true,write:false,format:'esm'
});
const {V,MonetWorld,LivingTrail,worldEdge}=await import(
  'data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const results=[];
for(const garden of [true,false]) {
  const world=garden?new MonetWorld():new LivingTrail(()=>0);
  const {width:n,data}=garden?world.light.wakeMap.value.image:world.map.image;
  const channels=data.length/(n*n);
  const metres=(garden?256:worldEdge*2)/n;
  const origin=new V(0,0,0);
  for(const [mode,speed] of [['walk',4],['run',8],['glide',12],['cast',14]]) {
    for(const hz of [30,60,120]) {
      const dt=1/hz;
      const y=results.length%12*12-68;
      const row=Math.floor(y/metres+n/2);
      const z=(row+.5-n/2)*metres;
      const x=32;
      const p=new V();
      let peak=0,longestHold=0,transitions=0;
      // Probe different alignments between a stride and the sampling grid.
      const probes=Array.from({length:8},(_,i)=>({
        k:(row*n+Math.floor(x/metres+n/2)+i)*channels,last:0,hold:0
      }));
      for(let i=0;i<=Math.ceil(17*hz/speed);i++) {
        const t=results.length*12+i*dt,cast=mode==='cast',flight=mode==='glide';
        p.set(x-7+speed*i*dt,0,z);
        if(garden) {
          p.y=world.getGroundHeight(p.x,z)+(flight?2:0);
          if(cast) {world.light.clock.value=t;world.paintWater(p);}
          world.update(dt,t,cast?origin:p,speed,!cast,flight);
        } else {
          if(cast) world.paintStar(p,'soil',false);
          world.update(dt,cast?origin:p,!flight&&!cast,'soil',0,0,flight?0:undefined);
        }
        for(const probe of probes) {
          const {k,last}=probe;
          let wet=data[k]/255;
          if(garden && world.light.priorWake) {
            const prior=world.light.priorWake.value.image.data[k]/255;
            wet=prior+(world.light.wakeMap.value.image.data[k]/255-prior)*world.light.wakeFraction.value;
          }
          if(!garden && world.previous) {
            const prior=world.previous.value.image.data[k]/255;
            wet=prior+(world.map.image.data[k]/255-prior)*world.fraction.value;
          }
          if(last<.98 && wet>last) {
            transitions++;
            peak=Math.max(peak,wet-last);
          }
          if(wet>.04 && wet<.96 && Math.abs(wet-last)<.0001) probe.hold++;
          else probe.hold=0;
          longestHold=Math.max(longestHold,probe.hold);
          probe.last=wet;
        }
      }
      results.push({world:garden?'monet':'night',mode,hz,peak:+peak.toFixed(5),longestHold,transitions});
      if(root==='src') {
        assert(transitions>=8,JSON.stringify(results.at(-1)));
        assert(peak<.45*30/hz,JSON.stringify(results.at(-1)));
        assert(longestHold<=1,JSON.stringify(results.at(-1)));
      }
    }
  }
  if(garden) world.dispose();
  else {world.previous?.value.dispose();world.growth.dispose();world.map.dispose();world.flowers.dispose();}
}
console.log(JSON.stringify(results,null,2));
