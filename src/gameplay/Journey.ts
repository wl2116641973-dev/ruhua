import { isMemoryId, type JourneyTelemetry } from '../types/manifest';
import { pigments, type PigmentId } from './Pigments';

export const monetEggKey = 'ruhua_monet_eggs_v1';
export const starryEggKey = 'ruhua_starry_eggs_v1';

export const newJourney=():JourneyTelemetry=>({
  endingSeen:false,cluesUnlocked:false,clueMask:0,clueLetterRead:false,
  discoveredMemories:[],startedAt:0,windowsLitCount:0,totalWindows:0,roofStardustTriggered:false,
  catFollowed:false,catPets:0,cypressTouched:false,asylumShadowDiscovered:false,bellTowerTimeSeconds:0,
  wellRestored:false,weathervaneRestored:false,cypressRestored:false,scrollOpenedCount:0,
  glidedDistance:0,pigments:[],lampChains:0,skyNotes:0,
  starThrows:0,starSkips:0,catCaughtStar:false,starBell:false,starMeadow:false,
  skimCount:0,paintingRestored:false,
});

const key=(id:string)=>'ruhua:journey:v1:'+id;
const legacy=(id:string)=>'ruhua:restored:'+id;
function read(key:string) {
  try { return JSON.parse(localStorage.getItem(key)??'null'); }
  catch { return null; }
}

// Only the gallery reads storage. Constructing either game world (including
// a speculative garden or a headless run) always starts from a clean slate.
export function loadJourney(id:string) {
  const history=newJourney();
  const data=read(key(id));
  const old=legacy(id);
  const saved=data?.history ?? {pigments:read(old),discoveredMemories:read(old+':seals'),paintingRestored:true};
  const unique=(list:unknown)=>Array.isArray(list) ? [...new Set(list)] : [];
  for(const k of Object.keys(history) as (keyof JourneyTelemetry)[]) {
    const value=saved[k];
    if(typeof history[k]==='boolean' && typeof value==='boolean' ||
       typeof history[k]==='number' && Number.isFinite(value) && value>=0)
      Object.assign(history,{[k]:value});
  }
  if(!Number.isInteger(history.clueMask) || history.clueMask>63) history.clueMask=0;
  history.clueLetterRead=history.clueMask===63 && history.clueLetterRead;
  history.discoveredMemories=unique(saved.discoveredMemories).filter(isMemoryId);
  history.pigments=unique(saved.pigments).filter((id):id is PigmentId=>pigments.some(p=>p.id===id));
  history.paintingRestored=history.paintingRestored && history.pigments.length===pigments.length;
  // Earlier saves only knew about restoration. Honour completed paintings,
  // but keep any pre-restoration discoveries dormant until the gallery return.
  const legacyComplete=saved.endingSeen===undefined && saved.cluesUnlocked===undefined;
  history.endingSeen=history.paintingRestored && (legacyComplete || history.endingSeen || history.cluesUnlocked);
  history.cluesUnlocked=history.endingSeen && (legacyComplete || history.cluesUnlocked);
  if(!history.cluesUnlocked) {
    history.clueMask=0;
    history.clueLetterRead=false;
  }
  if(!history.startedAt && (history.discoveredMemories.length || history.pigments.length)) history.startedAt=Date.now();
  const windows=unique(data?.windows).filter(i=>Number.isSafeInteger(i) && i>=0);
  return {history,windows};
}

// Batch short bursts of skips and impacts. Explicit saves (including
// visibilitychange) always supersede a pending postcard update.
export function deferJourneySave(save:()=>void) {
  let timer:ReturnType<typeof setTimeout>|undefined;
  const schedule=()=>{
    clearTimeout(timer);
    timer=setTimeout(save,2000);
  };
  schedule.cancel=()=>clearTimeout(timer);
  return schedule;
}

export function saveJourney(id:string,history:JourneyTelemetry,windows:number[]) {
  try { localStorage.setItem(key(id),JSON.stringify({history,windows})); }
  catch { /* Restricted storage still permits a session in memory. */ }
}

export function clearJourney(id:string,eggKey?:string) {
  for(const k of [key(id),legacy(id),legacy(id)+':seals',eggKey]) {
    if(!k) continue;
    try { localStorage.removeItem(k); } catch { /* Session only. */ }
  }
}

// First arrival after the finale, either back in the painting or in the hall.
// The persisted unlock also consumes the gallery invitation.
export function unlockOnArrival(id:string,history:JourneyTelemetry,windows:number[]) {
  if(!history.paintingRestored || !history.endingSeen || history.cluesUnlocked) return false;
  history.cluesUnlocked=true;
  saveJourney(id,history,windows);
  return history.clueMask!==63;
}
