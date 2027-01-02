import { initQuality, isSmooth, setQuality } from './graphicsQuality';
import { GalleryPrelude } from './gameplay/GalleryPrelude';
import type { PlateRasters } from './art/plates.worker';
import { clueCount } from './data/clues';
import { ClueBook } from './ui/ClueBook';
import { tactileChrome } from './ui/tactileChrome';
import type { ClueTrail } from './gameplay/ClueTrail';
import type { ReturnPortal } from './world/ReturnPortal';
import {starryMantle,gardenMantle} from './data/mantle';
import { dewName } from './data/monet';
import { loadJourney,saveJourney,deferJourneySave,clearJourney,newJourney,unlockOnArrival,monetEggKey,starryEggKey } from './gameplay/Journey';
import { MONET,monetLosses,monetPigments } from './data/monet';
import type { MonetWorld } from './world/MonetWorld';
import type { MonetPaint } from './shaders/MonetPaint';
import type { MonetCG } from './gameplay/MonetCG';
import { MissingStrokes,landings } from './art/MissingStrokes';
import * as THREE from 'three';
import type { Photograph } from './art/photoExport';
import type { PhotoStudio } from './ui/PhotoStudio';
import { ProceduralAudio } from './audio/ProceduralAudio';
import { STARRY_NIGHT_MANIFEST as starry } from './data/starryNightManifest';
import { PlayerController } from './gameplay/PlayerController';
import type { RoamTools } from './gameplay/RoamTools';
import type { FlightTrail } from './gameplay/FlightTrail';
import { ViewInput } from './gameplay/ViewInput';
import { LostTrail } from './gameplay/Pigments';
import type { EndingCG } from './gameplay/EndingCG';
import { openFinale, openMonet } from './gameplay/filmCues';
import type * as Shaders from './shaders/painterlyShaders';
import { isMemoryId, memoryIds, type MemoryId, type GamePhase } from './types/manifest';
import type { GuideGoal } from './world/GuideNavigation';
import { GameUI } from './ui/GameUI';
import { enterDuration, gardenDuration, GalleryScene, portalStart } from './world/GalleryScene';
import type { StarryNightWorld } from './world/StarryNightWorld';

type StarryBundle = {
  StarryNightWorld: typeof import('./world/StarryNightWorld').StarryNightWorld;
  shaders: typeof Shaders;
  RoamTools: typeof import('./gameplay/RoamTools').RoamTools;
};
type MonetBundle = {
  RoamTools: StarryBundle['RoamTools'];
  MonetWorld: typeof import('./world/MonetWorld').MonetWorld;
  MonetPaint: typeof import('./shaders/MonetPaint').MonetPaint;
};
type ReturnPortalMod = typeof import('./world/ReturnPortal');
type FlightTrailMod = typeof import('./gameplay/FlightTrail');
type ClueTrailMod = typeof import('./gameplay/ClueTrail');
type EndingCGMod = typeof import('./gameplay/EndingCG');
type MonetCGMod = typeof import('./gameplay/MonetCG');
type StarryCanvasMod = typeof import('./art/StarryNightCanvas');
type MonetCanvasMod = typeof import('./art/MonetCanvas');

let starryBundlePromise: Promise<StarryBundle> | undefined;
let monetBundlePromise: Promise<MonetBundle> | undefined;
let returnPortalPromise: Promise<ReturnPortalMod> | undefined;
let flightTrailPromise: Promise<FlightTrailMod> | undefined;
let clueTrailPromise: Promise<ClueTrailMod> | undefined;
let ClueTrailCtor: ClueTrailMod['ClueTrail'] | undefined;
let endingCGPromise: Promise<EndingCGMod> | undefined;
let EndingCGCtor: EndingCGMod['EndingCG'] | undefined;
let monetCGPromise: Promise<MonetCGMod> | undefined;
let MonetCGCtor: MonetCGMod['MonetCG'] | undefined;
let starryCanvasPromise: Promise<StarryCanvasMod> | undefined;
let monetCanvasPromise: Promise<MonetCanvasMod> | undefined;

function loadStarryBundle(): Promise<StarryBundle> {
  return starryBundlePromise ??= Promise.all([
    import('./world/StarryNightWorld'),
    import('./shaders/painterlyShaders'),
    import('./gameplay/RoamTools'),
  ]).then(([w, shaders, r]) => ({
    StarryNightWorld: w.StarryNightWorld,
    shaders,
    RoamTools: r.RoamTools,
  })).catch(err => { starryBundlePromise = undefined; throw err; });
}

function loadMonetBundle(): Promise<MonetBundle> {
  return monetBundlePromise ??= Promise.all([
    import('./world/MonetWorld'),
    import('./shaders/MonetPaint'),
    import('./gameplay/RoamTools'),
  ]).then(([w, p, r]) => ({
    RoamTools: r.RoamTools,
    MonetWorld: w.MonetWorld,
    MonetPaint: p.MonetPaint,
  })).catch(err => { monetBundlePromise = undefined; throw err; });
}

function loadReturnPortal(): Promise<ReturnPortalMod> {
  return returnPortalPromise ??= import('./world/ReturnPortal')
    .catch(err => { returnPortalPromise = undefined; throw err; });
}

function loadFlightTrail(): Promise<FlightTrailMod> {
  return flightTrailPromise ??= import('./gameplay/FlightTrail')
    .catch(err => { flightTrailPromise = undefined; throw err; });
}

function loadClueTrail(): Promise<ClueTrailMod> {
  return clueTrailPromise ??= import('./gameplay/ClueTrail').then(m => {
    ClueTrailCtor = m.ClueTrail;
    return m;
  }).catch(err => { clueTrailPromise = undefined; throw err; });
}

function loadEndingCG(isGarden: boolean): Promise<EndingCGMod | MonetCGMod> {
  if (isGarden) {
    return monetCGPromise ??= import('./gameplay/MonetCG').then(m => {
      MonetCGCtor = m.MonetCG;
      return m;
    }).catch(err => { monetCGPromise = undefined; throw err; });
  }
  return endingCGPromise ??= import('./gameplay/EndingCG').then(m => {
    EndingCGCtor = m.EndingCG;
    return m;
  }).catch(err => { endingCGPromise = undefined; throw err; });
}

function loadStarryCanvas(): Promise<StarryCanvasMod> {
  return starryCanvasPromise ??= import('./art/StarryNightCanvas')
    .catch(err => { starryCanvasPromise = undefined; throw err; });
}

function loadMonetCanvas(): Promise<MonetCanvasMod> {
  return monetCanvasPromise ??= import('./art/MonetCanvas')
    .catch(err => { monetCanvasPromise = undefined; throw err; });
}

const {smoothstep, radToDeg} = THREE.MathUtils;
const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas')!;
const root = document.querySelector<HTMLElement>('#ui-root')!;

const nextPaint=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));

async function loadPainting(name:string) {
  return await decodePainting(name+'.webp') ?? decodePainting(name+'.png');
}

async function decodePainting(file:string) {
  const url=new URL('./assets/'+file,document.baseURI);
  let source:HTMLCanvasElement|HTMLImageElement|undefined;
  if(typeof createImageBitmap==='function') try {
    // ImageBitmap ignores WebGL's UNPACK_FLIP_Y. Transfer ownership to
    // an upright canvas shared by Three, the map and the postcard.
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('bitmaprenderer');
    if(context) {
      const response=await fetch(url,{priority:'low'});
      if(!response.ok) return null;
      const bitmap=await createImageBitmap(await response.blob());
      canvas.width=bitmap.width;
      canvas.height=bitmap.height;
      context.transferFromImageBitmap(bitmap);
      source=canvas;
    }
  } catch { /* Retry with the browser's image decoder. */ }
  if(!source) {
    const image=new Image();
    image.fetchPriority='low';
    image.src=url.href;
    try { await image.decode(); } catch { return null; }
    source=image;
  }
  const texture=new THREE.Texture(source);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}

function rasterise() {
  return new Promise<PlateRasters>(resolve=>{
    try {
      const worker=new Worker(new URL('./art/plates.worker.ts',import.meta.url),{type:'module'});
      const finish=(data:PlateRasters)=>{ clearTimeout(limit);worker.terminate();resolve(data); };
      const limit=setTimeout(()=>finish({}),4000);
      worker.onmessage=event=>finish(event.data);
      worker.onmessageerror=()=>finish({});
      worker.onerror=event=>{ event.preventDefault();finish({}); };
    } catch { resolve({}); } // restricted contexts use the same synchronous raster
  });
}

function isFullscreen(): boolean {
  return Boolean(document.fullscreenElement ||
    (document as unknown as {webkitFullscreenElement?: Element|null}).webkitFullscreenElement);
}

function toggleFullscreen(): void {
  if(isFullscreen()) {
    if(document.exitFullscreen) document.exitFullscreen().catch(()=>{});
    else (document as unknown as {webkitExitFullscreen?: ()=>void}).webkitExitFullscreen?.();
  } else {
    const element=document.documentElement;
    if(element.requestFullscreen) element.requestFullscreen().catch(()=>{});
    else (element as unknown as {webkitRequestFullscreen?: ()=>void}).webkitRequestFullscreen?.();
  }
}

async function start() {
  const app=document.getElementById('app')!;
  const controls=new AbortController();
  tactileChrome(app,controls.signal);
  const audio=new ProceduralAudio();
  let ui:GameUI;
  window.addEventListener('keydown',e=>{
    if(e.code!=='KeyF' || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if(e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.matches('input, textarea, select'))) return;
    e.preventDefault();
    if(!e.repeat) toggleFullscreen();
  });
  window.addEventListener('keydown',e=>{
    if(e.code!=='KeyM' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    e.preventDefault();
    if(!e.repeat) action('audio');
  });
  let contextLost=false;
  document.addEventListener('visibilitychange',()=>audio.setSuspended(document.hidden || contextLost));
  const prelude=new GalleryPrelude(audio);
  const nightSave=loadJourney(starry.id),pondSave=loadJourney(MONET.id);
  root.inert=true;
  const openingPanel=createPanel(starry,nightSave.history);
  // Edge compiles the HUD and message raster passes on their first paint.
  // Use the still title hold, before the film or the live corridor moves.
  if(!document.getElementById('opening')!.classList.contains('reveal')) {
    root.classList.add('prepaint');
    try {
      openingPanel.exhibits(nightSave.history,pondSave.history,0);
      // Raster the enamel, moving foil and pointer effects during the same
      // inert title frames, before the first exhibit selection.
      openingPanel.hall(true,false);
      openingPanel.setGuideNudge(true);
      openingPanel.prepaintPickup(true);
      openingPanel.say(hint(starry),5,'钴蓝　·　1 / 3');
      await nextPaint();
      await nextPaint();
    } finally {
      root.classList.remove('prepaint');
      openingPanel.prepaintPickup(false);
      openingPanel.hall(false,false);
      openingPanel.setGuideNudge(false);
      openingPanel.say('');
    }
  }
  // Without a matching film, use the title hold to warm the live corridor.
  const video=document.querySelector<HTMLVideoElement>('#opening video')!;
  const nightImage=loadPainting('starry-night-hero');
  const pondImage=loadPainting('water-lilies-hero');
  if(video.src) {
    void prelude.prefetch(()=>Promise.all([loadStarryBundle(),loadFlightTrail()]),loadMonetBundle);
    await prelude.begin();
  }
  const plates=rasterise();
  const renderer = new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  initQuality(renderer);
  let stopped=false,previous=performance.now();
  const graphicsStatus=document.getElementById('graphics-status')!;
  canvas.addEventListener('webglcontextlost',event=>{
    if(stopped) return;
    event.preventDefault();
    contextLost=true;
    audio.setSuspended(true);
    graphicsStatus.hidden=false;
    if(ui) resetInput();
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    if(stopped) return;
    contextLost=false;
    audio.setSuspended(document.hidden);
    previous=performance.now();
    graphicsStatus.hidden=true;
    if(ui) resize();
  });
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x091124);
  const camera = new THREE.PerspectiveCamera(42,1,.055,460);
  const galleryCamera = camera.clone();
  const arrivalCamera = camera.clone();
  const memoryCamera = camera.clone();
  const hall = new THREE.Scene();
  let landscape:THREE.Scene;
  await nextPaint();
  const {night:skyPlate,pond:pondPlate,studies}=await plates;
  const night={manifest:starry,mantle:starryMantle,hero:await nightImage ?? (await loadStarryCanvas()).createStarryNightTexture({CanvasTexture:THREE.CanvasTexture,SRGBColorSpace:THREE.SRGBColorSpace},{width:1920,height:1536}),
    losses:new MissingStrokes(undefined,36,skyPlate),...nightSave,open:openFinale,exhibit:undefined};
  await nextPaint();
  const garden={manifest:MONET,mantle:gardenMantle,hero:await pondImage ?? (await loadMonetCanvas()).createMonetTexture(),losses:monetLosses(pondPlate),...pondSave,
    exhibit:{x:5.75,title:'睡莲与日本桥',subtitle:'CLAUDE MONET     ·     1899',light:0xa8ffdc,palette:monetPigments},
    open:openMonet};
  const collection=[night,garden];
  let current=collection[0],{manifest,hero,history:telemetry}=current;
  await nextPaint();
  const gallery=new GalleryScene(hero,[],current.losses,
    collection.flatMap(({exhibit,hero,losses})=>exhibit ? [{...exhibit,texture:hero,losses}] : []));
  collection.forEach(({history},index)=>{
    gallery.select(index);
    if(history.paintingRestored) gallery.activeRepair.resumeCompleted();
    else if(history.pigments.length===3) gallery.activeRepair.resumeReady();
  });
  gallery.select(0);
  hall.add(gallery.group);
  type StarryPost=ReturnType<typeof Shaders.createPainterlyPostProcess>;
  type StarrySession={readonly kind:'starry';scene:THREE.Scene;world:StarryNightWorld;post:StarryPost;flightTrail:FlightTrail;portal:ReturnPortal};
  type GardenSession={readonly kind:'garden';scene:THREE.Scene;world:MonetWorld;post:MonetPaint;flightTrail:FlightTrail;portal:ReturnPortal};
  type Session=StarrySession|GardenSession;
  let clues:ClueTrail|undefined;
  // A film from the hall, museum or the other page borrows its own scene.
  // Leave the live visit, rig, camera and save binding exactly where they are.
  let screening:{session:Session;trail:ClueTrail;lens:THREE.PerspectiveCamera}|undefined;
  const currentTrail=()=>screening?.trail??clues;
  const book=new ClueBook(collection.map(item=>item.history),openBook,finishedStory=>{
    // The final letter owns the same quiet interval as the second handnote.
    if(currentTrail()?.finishStory(finishedStory)) return;
    endScreening();
  },()=>ui.notices,replayEcho,index=>void replayFilm(index));
  const occupied=()=>book.reading || !!currentTrail()?.locked;
  let active:Session|undefined,tools:RoamTools|undefined;
  const saveSoon=deferJourneySave(save);
  function save() {
    saveSoon.cancel();
    if(!telemetry.startedAt) return;
    if(active?.kind==='starry') current.windows=active.world.windowHistory();
    saveJourney(manifest.id,telemetry,current.windows);
  }
  let preparing=false,confirming=false;
  let phase: GamePhase = 'gallery';
  function startGalleryAudio() {
    window.removeEventListener('pointerdown',startGalleryAudio,true);
    window.removeEventListener('keydown',startGalleryAudio,true);
    if (phase==='gallery') audio.init();
  }
  let elapsed = 0, phaseTime = 0, bell = 23;
  let hasMoved=false;
  let tracked:GuideGoal|undefined;
  const lost=new LostTrail();
  let atLift=false;
  const reducedMotionQuery=matchMedia('(prefers-reduced-motion: reduce)');
  const prefersReducedMotion=()=>reducedMotionQuery.matches;
  let landingSpring=0,landingSpringVel=0;
  let guideNudgeUntil=0,guideUsed=false,lostNudgeActive=false;
  let flightHintDone=false,flightHintActive=false;
  try { flightHintDone=localStorage.getItem('ruhua:flight-hint:v1')==='1'; } catch {}
  function markFlightHintDone() {
    if(flightHintDone) return;
    flightHintDone=true;
    try { localStorage.setItem('ruhua:flight-hint:v1','1'); } catch {}
  }
  function resetCameraFeel() {
    landingSpring=landingSpringVel=0;
  }
  const transitionEye=new THREE.PerspectiveCamera();
  const transitionFoot=new THREE.Vector3();
  const beforeStep=new THREE.Vector3();
  let film: EndingCG|MonetCG|undefined;
  let replayFilmPending=false;
  const forward = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let hallPointer:{x:number;y:number}|undefined;
  await nextPaint();
  const player = await PlayerController.forGallery(camera,nextPaint);
  await nextPaint();
  player.canopyLimit=(f,dir,d)=>clues?.canopyLimit(f,dir,d)??d;
  const hallState={wellRestored:false,cypressRestored:false,weathervaneRestored:false,
    glidingUnlocked:false,vortexRestored:false,restorationProgress:0};
  let photo=false,saveFrame=false;
  let pendingPhoto:Photograph;
  const studioHost=document.createElement('section');
  studioHost.id='photo-studio';
  studioHost.hidden=true;
  app.append(studioHost);
  let studio:PhotoStudio|undefined;
  let photoLauncher:HTMLElement|undefined;
  let exposure=0;
  const earlyKeys:KeyboardEvent[]=[];
  function capture(shot:Photograph) {
    if(saveFrame || contextLost || stopped) return;
    pendingPhoto=shot;
    saveFrame=true;
    audio.playShutter();
  }

  // Keep the controls and PNG compositor off the opening path. An early
  // exit or scene change must invalidate a still-loading first exposure.
  async function showStudio(visible:boolean) {
    const id=++exposure;
    if(!visible) {
      saveFrame=false;
      earlyKeys.length=0;
      studio?.show(false,'');
      return;
    }
    if(!studio) {
      try {
        const {PhotoStudio}=await import('./ui/PhotoStudio');
        if(stopped || id!==exposure) return;
        studio=new PhotoStudio(studioHost,canvas,capture,()=>setPhoto(false),framed=>{
          if(phase==='appreciation') ui.fitPhoto(framed);
        });
      } catch {
        if(!stopped && id===exposure) setPhoto(false);
        return;
      }
    }
    studio.show(true,phase==='gallery'?'画廊':manifest===MONET?'睡莲与日本桥':'星月夜');
    for(const key of earlyKeys) studio.key(key);
    earlyKeys.length=0;
  }

  // Delegate once on the stable parent. Rebuilding a painting's UI must
  // never multiply clicks or leave handlers attached to retired buttons.
  const desktop=matchMedia('(hover:hover) and (pointer:fine)');
  app.addEventListener('pointerover',e=>{
    if(e.pointerType!=='mouse' || !desktop.matches) return;
    const button=(e.target as Element).closest('button:enabled');
    if(button && !(e.relatedTarget instanceof Node && button.contains(e.relatedTarget))) audio.playUiHover();
  },{signal:controls.signal});
  app.addEventListener('click',e=>{
    const button=(e.target as Element).closest('button:enabled');
    if(button && !button.matches('.shutter,[data-do=fullscreen],[data-do=audio],.jump,.borrow'))
      audio.playUiConfirm();
  },{capture:true,signal:controls.signal});
  function setPhoto(on:boolean) {
    if(on===photo) return;
    if(on) {
      if(preparing || confirming || ui.reading || ui.memoryOpen || root.querySelector('dialog[open]') ||
        !(phase==='gallery' || roaming() || phase==='ending_cg' || phase==='appreciation')) return;
      photoLauncher=document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      ui.expandExhibits(false);
      if(ui.helpOpen) ui.toggleHelp();
      tools?.cancel();
      clearHover();
      root.classList.add('exposure');
      resetCameraFeel();
    }
    viewInput.release();
    photo=on;
    player.setPhoto(on);
    root.inert=on;
    void showStudio(photo && !screening);
    if(!on) {
      photoLauncher?.focus({preventScroll:true});
      photoLauncher=undefined;
    }
  }
  let chainStep=0,lastLight=-Infinity;
  function lightChain() {
    const now=performance.now();
    chainStep=now-lastLight<=1400 ? Math.min(3,chainStep+1) : 1;
    lastLight=now;
    audio.playLightChain(chainStep);
  }
  function tap(x:number,y:number) {
    if(photo) {setPhoto(false);return true;}
    if(preparing || occupied() || ui.helpOpen) return true;
    if(player.sketch.detail) {player.sketch.detail=false;return true;}
    if(phase==='gallery') {
      const index=hit(x,y);
      if(index<0) return false;
      if(player.walkingTo===undefined && gallery.index===index && gallery.near(player.position)) {
        gallery.checkHeroHit(ray,true);
        action('enter');
      } else if(player.walkingTo!==index) action('exhibit-'+index);
      return true;
    }
    if(!roaming() || ui.memoryOpen || ui.helpOpen || tools?.busy) return true;
    const session=active!;
    if(session.kind==='garden') {
      const {world}=session;
      if(player.interacting) return true;
      mouse.set(x*2/innerWidth-1,1-y*2/innerHeight);
      ray.setFromCamera(mouse,camera);
      const piece=player.isGrounded && world.nearby(player.position,ray.ray);
      if(player.isGrounded && world.canGather(player.position) && ray.ray.distanceToPoint(world.dew)<.78) {
        interact(); return true;
      }
      if(piece) { examine(world,piece.id); return true; }
      return world.tapGarden(ray.ray,player.position);
    }
    const {world}=session;
    if(player.isGrounded && !player.interacting) {
      const hit=world.interactions.pick(player.position,camera,x,y,innerWidth,innerHeight);
      if(hit) {interact(hit,true);return true;}
    }
    mouse.set(x*2/innerWidth-1,1-y*2/innerHeight);
    ray.setFromCamera(mouse,camera);
    if(world.tapWindow(ray.ray)) {
      lightChain();
      return true;
    }
    const note=world.tapNight(ray.ray);
    if(note===undefined) return false;
    if(note==='moon') audio.playDistantBell(true);
    else { audio.playStardustChime(note); lightChain(); }
    telemetry.skyNotes++;
    return true;
  }
  function hint(work=manifest) { return work===MONET ?
    '脚下睡莲初绽，回眸时花影已淡。\n寻回三笔颜料，带回画廊补画。\n让这一池春色长留。' :
    '星光在脚下开成了花。\n一回头，花色又渐渐褪去。\n寻回三笔颜料，带回画廊补画。\n让这片星夜长明。';
  }
  const roaming = () => phase==='exploring' || phase==='free_roam';
  const canLook=()=>!contextLost && !occupied() && !preparing && !confirming && !ui.helpOpen &&
    (phase==='gallery' || (roaming() && !ui.memoryOpen));

  const canSketch=()=>canLook() && !photo && !tools?.busy && !player.interacting && !root.querySelector('dialog[open]');
  function resetInput(keepDirections=false) {
    ui.resetTouch();
    player.resetInput(keepDirections);
    player.sketch.detail=false;
    tools?.cancel();
    viewInput.release();
  }
  function createPanel(work:typeof starry,history:typeof nightSave.history) {
    return new GameUI(root,work,history,action,
      (x,y) => player.moveStick(x,y), held => player.key('Space',held),
      (quiet,bell)=>{ audio.setLetterQuiet(quiet); if(bell) audio.playDistantBell(true); });
  }
  function panels(initial?:GameUI) {
    ui?.dispose();
    const panel=initial??createPanel(manifest,telemetry);
    panel.setArtwork(hero.image);
    panel.setQuality(isSmooth(renderer)?'smooth':'standard');
    panel.setMuted(audio.isMuted());
    panel.setFullscreen(isFullscreen());
    return panel;
  }
  // Keep exactly one scene per exhibited painting. Moonlight owns objects in
  // the night scene, so a dormant night must never light the garden.
  const sessions=new Map<typeof current,Session>();
  const building=new Map<typeof current,Promise<Session>>();
  const buildGen=new Map<typeof current,number>();
  let urgentBuild:typeof current|undefined;
  function detachVisit() {
    clues?.dispose();
    clues=undefined;
    if(active?.kind==='starry') current.windows=active.world.windowHistory();
    active?.portal.hide();
    active?.post.sleep();
    tools?.dispose();
    tools=undefined;
    film=undefined;
    active?.flightTrail.clear();
    player.bindWorld();
    active=undefined;
  }
  function releaseWorld(item:typeof current) {
    buildGen.set(item,(buildGen.get(item)??0)+1);
    building.delete(item);
    if(urgentBuild===item) urgentBuild=undefined;
    const session=sessions.get(item);
    if(!session) return;
    if(active===session) detachVisit();
    sessions.delete(item);
    session.portal.dispose();
    session.flightTrail.dispose();
    session.world.group.removeFromParent();
    session.post.dispose();
    session.world.dispose();
  }

  function isBuildStale(item:typeof current,gen:number) {
    return stopped || (buildGen.get(item)??0)!==gen;
  }

  function isBuildPaused(item:typeof current) {
    if(contextLost || book.reading) return true;
    if(urgentBuild===item) return false;
    if(phase==='gallery') return preparing ? !prelude.canWarmBackground() : false;
    return true;
  }

  async function waitTurn(item:typeof current,gen:number) {
    do {
      await nextPaint();
    } while(!isBuildStale(item,gen) && isBuildPaused(item));
  }

  // Build exhibits incrementally across gallery frames. Generators restore
  // the borrowed visitor and framebuffer before yielding to another frame.
  async function runSteps(steps:Generator<void|'link'>,item:typeof current,gen:number) {
    const budget=()=>urgentBuild===item ? 14 : 4;
    while(!isBuildStale(item,gen) && isBuildPaused(item)) {
      await nextPaint();
    }
    let deadline=performance.now()+budget();
    for(const step of steps) {
      if(isBuildStale(item,gen)) break;
      if(step==='link' || performance.now()>=deadline || isBuildPaused(item)) {
        await waitTurn(item,gen);
        if(isBuildStale(item,gen)) break;
        deadline=performance.now()+budget();
      }
    }
  }

  // The last part of entry switches from the linear portal to the screen.
  // Exercise that variant too, repainting the hall in the same callback
  // before the browser can present a frame.
  function primeView({scene,post}:Session,lens:THREE.PerspectiveCamera,screen=false) {
    const previous=renderer.getRenderTarget();
    const direct=screen && phase==='gallery';
    try {
      renderer.setRenderTarget(direct ? null : gallery.vista);
      post.render(scene,lens);
    } finally {
      renderer.setRenderTarget(previous);
      if(direct) renderer.render(hall,galleryCamera);
    }
  }

  async function plantGarden(gen:number):Promise<Session> {
    let world:MonetWorld|undefined;
    let post:MonetPaint|undefined;
    let flightTrail:FlightTrail|undefined;
    let portal:ReturnPortal|undefined;
    try {
      const [{MonetWorld,MonetPaint},{ReturnPortal},{FlightTrail}]=await Promise.all([loadMonetBundle(),loadReturnPortal(),loadFlightTrail()]);
      if(isBuildStale(garden,gen)) throw new Error('aborted');
      await waitTurn(garden,gen);
      if(isBuildStale(garden,gen)) throw new Error('aborted');
      world=new MonetWorld(true);
      await waitTurn(garden,gen);
      if(isBuildStale(garden,gen)) throw new Error('aborted');
      portal=new ReturnPortal(world.group,world.spawnPosition,true);
      flightTrail=new FlightTrail('garden');
      post=new MonetPaint(renderer,world,garden.hero,[flightTrail.mesh]);
      const scene=new THREE.Scene();
      scene.background=new THREE.Color(0xeaf5d6);
      const session:GardenSession={kind:'garden',world,post,scene,flightTrail,portal};
      post.film(garden.hero,camera.aspect);
      await waitTurn(garden,gen);
      if(isBuildStale(garden,gen)) throw new Error('aborted');
      await runSteps(post.prime(camera,player.group,gallery.vista),garden,gen);
      if(isBuildStale(garden,gen)) throw new Error('aborted');
      await waitTurn(garden,gen);
      if(isBuildStale(garden,gen)) throw new Error('aborted');
      scene.add(world.group,flightTrail.mesh);
      const lens=approach(player.spawnLens(world),true,portalStart);
      flightTrail.warm(lens);
      primeView(session,lens,true);
      flightTrail.clear();
      portal.hide();
      await waitTurn(garden,gen);
      if(isBuildStale(garden,gen)) throw new Error('aborted');
      return session;
    } catch(error) {
      portal?.dispose();
      flightTrail?.dispose();
      world?.group.removeFromParent();
      post?.dispose();
      world?.dispose();
      throw error;
    }
  }

  // A common optical beat on both sides of the frame. The playable lens
  // stays untouched, including when the same shot is played in reverse.
  function passageZoom(p:number) {
    if(p<=.22 || p>=.88) return 1;
    const ease=THREE.MathUtils.smootherstep;
    return 1-.026*ease(p,.22,.43)+.085*ease(p,.43,.624)-.059*ease(p,.624,.88);
  }

  function approach(view:THREE.PerspectiveCamera,morning:boolean,progress:number) {
    const drift=1-THREE.MathUtils.smootherstep(progress,portalStart,1);
    const lens=arrivalCamera.copy(view,false);
    lens.zoom=passageZoom(progress);
    lens.updateProjectionMatrix();
    lens.position.x+=drift*(morning ? -.94 : 1.42);
    lens.position.y+=drift*(morning ? 1.11 : 1.93);
    lens.position.z+=drift*(morning ? 1.76 : 2.24);
    lens.rotateY(drift*(morning ? -.094 : .15));
    lens.rotateX(-drift*(morning ? .076 : .132));
    lens.rotateZ(drift*(morning ? -.019 : .061));
    lens.updateMatrixWorld();
    return lens;
  }

  // Replays from the book can request a cold exhibit without replacing
  // the active visit or its save binding.
  async function buildSession(item:typeof current,gen:number):Promise<Session> {
    if(item===garden) return plantGarden(gen);
    let world:StarryNightWorld|undefined;
    let post:StarryPost|undefined;
    let flightTrail:FlightTrail|undefined;
    let portal:ReturnPortal|undefined;
    try {
      const [{StarryNightWorld,shaders},{ReturnPortal},{FlightTrail}]=await Promise.all([loadStarryBundle(),loadReturnPortal(),loadFlightTrail()]);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      await waitTurn(item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      world=new StarryNightWorld(shaders,starry.guideSpirit,item.losses,true);
      await waitTurn(item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      await Promise.all([
        runSteps(world.plant(starry.guideSpirit),item,gen),
        world.prepareSurfaces(renderer,steps=>runSteps(steps,item,gen)),
      ]);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      await waitTurn(item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      portal=new ReturnPortal(world.group,world.spawnPosition,false);
      flightTrail=new FlightTrail('starry');
      post=shaders.createPainterlyPostProcess(renderer,world.lifeTrail,
        [world.pigments.ink.mesh,...world.pigments.tubes,world.guide.paint.group,world.atlas.starlight.mesh,flightTrail.mesh],world.keepsake);
      const scene=new THREE.Scene();
      const session:StarrySession={kind:'starry',world,post,scene,flightTrail,portal};
      scene.add(world.group,flightTrail.mesh);
      world.stepSound=(surface,weight)=>{ if(roaming()) audio.walk(surface,weight); };
      const {history}=item;
      history.totalWindows=world.totalWindows;
      world.resumeWindows(item.windows);
      history.windowsLitCount=world.windowHistory().length;
      world.resumeLandmarks(history.wellRestored,history.cypressRestored,history.weathervaneRestored);
      for(const id of history.discoveredMemories) { world.discoverMemory(id); world.memories.setOpening(id,0); }
      world.guide.watch(camera);
      world.lightShafts(post.air);
      await waitTurn(item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      await runSteps(post.prepare(scene,player.spawnLens(world),player.group),item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      await world.texturesReady;
      if(isBuildStale(item,gen)) throw new Error('aborted');
      await waitTurn(item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      post.film(item.hero,camera.aspect);
      const lens=player.spawnLens(world);
      world.update(0,elapsed,world.spawnPosition,0,false,false);
      // A real first draw discovers the depth and bloom variants.
      await waitTurn(item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      flightTrail.warm(lens);
      primeView(session,lens,true);
      await waitTurn(item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      primeView(session,approach(player.spawnLens(world),false,portalStart));
      flightTrail.clear();
      portal.hide();
      await waitTurn(item,gen);
      if(isBuildStale(item,gen)) throw new Error('aborted');
      return session;
    } catch(error) {
      portal?.dispose();
      flightTrail?.dispose();
      world?.group.removeFromParent();
      post?.dispose();
      world?.dispose();
      throw error;
    }
  }

  function ensureSession(item:typeof current,urgent=false):Promise<Session> {
    if(urgent) urgentBuild=item;
    const ready=sessions.get(item);
    if(ready) return Promise.resolve(ready);
    const pending=building.get(item);
    if(pending) return pending;
    const gen=buildGen.get(item)??0;
    const promise=buildSession(item,gen).then(session=>{
      if(isBuildStale(item,gen)) {
        session.portal.dispose();
        session.flightTrail.dispose();
        session.world.group.removeFromParent();
        session.post.dispose();
        session.world.dispose();
        throw new Error('aborted');
      }
      if(urgentBuild!==item) session.post.sleep();
      sessions.set(item,session);
      return session;
    }).finally(()=>{
      if(building.get(item)===promise) building.delete(item);
      if(urgentBuild===item) urgentBuild=undefined;
    });
    building.set(item,promise);
    return promise;
  }

  let warmupStarted=false;
  async function startGalleryWarmup() {
    if(warmupStarted || prelude.savingData) return;
    warmupStarted=true;
    await nextPaint();
    await nextPaint();
    if(stopped) return;
    const first=collection[gallery.index]??collection[0];
    const order=[first,...collection.filter(item=>item!==first)];
    for(const item of order) {
      if(stopped) return;
      while(!stopped && isBuildPaused(item)) await nextPaint();
      if(stopped) return;
      if(sessions.has(item)) continue;
      try {
        const session=await ensureSession(item,false);
        if(session.kind==='starry') {
          const views=session.post.sweep(session.scene,player.spawnLens(session.world));
          try {
            do {
              await nextPaint();
              if(stopped || contextLost || sessions.get(item)!==session || phase!=='gallery' ||
                (preparing && !prelude.canWarmBackground()) || screening || book.reading || saveFrame) break;
            } while(!views.next().done);
          } finally { views.return(); }
        }
      } catch { /* Silent background warm-up; explicit entry retries safely. */ }
    }
  }

  async function prepare(index:number) {
    const item=collection[index];
    if(current===item && active) return;
    detachVisit();
    const switched=current!==item;
    if(switched) {
      current=item;
      ({manifest,hero,history:telemetry}=item);
    }
    active=await ensureSession(item,true);
    if(stopped) return;
    const session=active;
    const {world,post}=session;
    // Keep the existing HUD through asynchronous construction. RoamTools
    // needs the new panel's button as soon as it binds the finished world.
    if(switched) ui=panels();
    landscape=session.scene;
    world.easterEggs.audio.mixer=audio;
    world.easterEggs.notify=(text,seconds)=>{
      if(active?.world===world && roaming() && canLook() && !photo) ui.say(text,seconds);
    };
    player.bindWorld(world,item.mantle);
    player.glidedDistance=telemetry.glidedDistance;
    world.pigments.resume(telemetry.pigments);
    telemetry.pigments=world.pigments.order;
    if(telemetry.cluesUnlocked || telemetry.paintingRestored) void loadClueTrail();
    const {RoamTools}=await (session.kind==='starry' ? loadStarryBundle() : loadMonetBundle());
    if(stopped || active!==session) return;
    tools=new RoamTools(root,world,camera,player,audio,telemetry,
      ()=>!photo && roaming() && canLook() && !player.interacting,text=>ui.say(text,5),saveSoon);
    if(session.kind==='garden') {
      for(const id of telemetry.discoveredMemories) session.world.memories.found.add(id);
      session.world.dewTaken=telemetry.wellRestored;
      session.world.pond.sound=(event,step,weight)=>{
        if(event==='skip') telemetry.starSkips++;
        if(event==='bell') telemetry.starBell=true;
        if(event==='skip' || event==='bell') saveSoon();
        audio.pondSound(event,step,weight);
      };
    }
    if(telemetry.paintingRestored) world.finishAwakening();
    post.film(hero,camera.aspect);
    ui.setProgress(world.getEventState(),world.pigments);
  }
  const viewInput=new ViewInput(canvas,()=>canLook() ? player : undefined,
    ()=>roaming() && canLook() && !photo,tap,()=>ui.say('当前无法锁定鼠标，拖动画面或按方向键转视角。',4),()=>photo);
  let pinch=0;
  canvas.addEventListener('touchstart',event=>{
    // A stationary first finger must not become a tap on pinch release.
    if(photo && event.touches.length===2) viewInput.release();
  },{passive:true});
  canvas.addEventListener('touchmove',event=>{
    if(!photo || event.touches.length!==2) return;
    const [a,b]=event.touches;
    const span=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    if(pinch) player.zoomBy((pinch-span)*.018);
    pinch=span;
  },{passive:true});
  canvas.addEventListener('touchend',()=>{pinch=0;});
  canvas.addEventListener('touchcancel',()=>{pinch=0;});
  const galleryFov = () => Math.max(51,radToDeg(2*Math.atan(.375/camera.aspect)));
  // Keep the same playable lens on the ground and in flight, including portrait.
  const worldFov=59;
  const screeningFov=()=>Math.max(worldFov,Math.min(87,radToDeg(2*Math.atan(.32/camera.aspect))));

  const pointer=matchMedia('(hover: none) and (pointer: coarse)');
  let shoulder=0,dprPending=false;
  const canAdjustDpr=()=>!saveFrame && !screening && !currentTrail()?.filming &&
    (phase==='gallery' || roaming() || phase==='appreciation');
  function sizeVista() {
    const live=phase==='gallery' || phase==='entering' || phase==='restoring' || phase==='returning';
    gallery.vista.setSize(live?Math.max(1,canvas.width):1,live?Math.max(1,canvas.height):1);
  }
  function resize() {
    if(contextLost) return;
    const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight);
    const native=window.devicePixelRatio || 1;
    const dpr=isSmooth(renderer) ? Math.min(native*.8,1) : Math.min(native,pointer.matches ? 1.25 : 1.75);
    dprPending=dpr!==renderer.getPixelRatio() && !canAdjustDpr();
    if(!dprPending && dpr!==renderer.getPixelRatio()) renderer.setPixelRatio(dpr);
    renderer.setSize(width,height,false);
    studio?.resize();
    camera.aspect = galleryCamera.aspect = width/height;
    if(phase==='gallery') visitorEye(galleryCamera.position);
    if(screening) {
      screening.lens.aspect=camera.aspect;
      screening.lens.fov=screeningFov();
      screening.lens.updateProjectionMatrix();
    }
    currentTrail()?.resize(camera.aspect);
    galleryCamera.fov = galleryFov();
    galleryCamera.updateProjectionMatrix();
    if(phase==='ending_cg') {
      const {world,post}=active!;
      const shot=film!.update(0);
      world.filmFrame(camera,shot);
      post.film(hero,camera.aspect,shot);
      ui.film(shot);
    } else {
      camera.fov = worldFov;
      camera.updateProjectionMatrix();
    }
    sizeVista();
    ui.resize();
    if(phase==='appreciation' && !screening) hangPainting();
  }
  function hangPainting() {
    if(preparing || !active) return;
    const rect=ui.takePaintingPlacement(saveFrame);
    if(rect) active.post.hang(rect,ui.paintingLight);
  }
  ui=panels(openingPanel);
  resize();
  window.addEventListener('resize',resize);
  pointer.addEventListener('change',resize);
  screen.orientation?.addEventListener('change',resize);
  let fullscreen=isFullscreen();
  const fullscreenChanged=()=>{
    const entered=isFullscreen();
    if(entered===fullscreen) return;
    fullscreen=entered;
    audio.playFullscreenToggle(entered);
    ui.setFullscreen(entered);
    resize();
  };
  document.addEventListener('fullscreenchange',fullscreenChanged);
  document.addEventListener('webkitfullscreenchange',fullscreenChanged);
  function visitorEye(out:THREE.Vector3,dt=0) {
    out.copy(camera.position);
    // Offset the shoulder to leave the painting and its title unobscured.
    const side=forward.setFromMatrixColumn(camera.matrixWorld,0);
    const offset=gallery.solids.cameraLimit(camera.position,side,Math.min(1,camera.aspect*.68)*player.shoulderOffset);
    shoulder=dt ? Math.min(offset,THREE.MathUtils.damp(shoulder,offset,7,dt)) : offset;
    return out.addScaledVector(side,shoulder);
  }
  function followVisitor(dt=0) {
    visitorEye(galleryCamera.position,dt);
    if(galleryCamera.zoom!==camera.zoom) {
      galleryCamera.zoom=camera.zoom;
      galleryCamera.updateProjectionMatrix();
    }
    galleryCamera.quaternion.copy(camera.quaternion);
    galleryCamera.updateMatrixWorld();
    const index=gallery.focus(player.position,galleryCamera.getWorldDirection(forward));
    const closeToArt=gallery.near(player.position);
    const near=player.walkingTo===undefined && closeToArt;
    if(near || player.walkingTo===index && closeToArt) gallery.approach();
    ui.exhibits(night.history,garden.history,index,player.walkingTo);
    const repair=gallery.activeRepair;
    if(hallPointer) {
      const hovered=canLook() && !photo && !player.sketch.detail && player.walkingTo===undefined ? hit(hallPointer.x,hallPointer.y) : -1;
      gallery.hoverPainting(hovered);
      const cursor=hovered>=0 ? 'pointer' : '';
      if(canvas.style.cursor!==cursor) canvas.style.cursor=cursor;
    }
    const {manifest:work,history}=collection[index];
    ui.hall(near,repair.home,work,repair.done,index,!!history.startedAt,
      history.cluesUnlocked?clueCount(history.clueMask):undefined,book.both,gallery.facingPlaceholder,closeToArt);
    book.mount(root,index);
  }
  hall.add(player.group);
  player.enterGallery(gallery);
  followVisitor();
  preparing=true;
  await nextPaint();
  elapsed=await prelude.play(renderer,hall,gallery,player,galleryCamera,studies,async()=>{
    // Submit small groups in each colour space. A driver can block the
    // compositor on the next frame even when compileAsync returns quickly.
    const before=new Set(renderer.info.programs);
    const parts=[...gallery.group.children.filter(o=>!(o instanceof THREE.Light)),player.group];
    for(const target of [null,gallery.vista]) {
      const pending:Promise<unknown>[]=[];
      for(const part of parts) {
        await nextPaint();
        const prior=renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(target);
          pending.push(renderer.compileAsync(part,galleryCamera,hall));
        } finally { renderer.setRenderTarget(prior); }
      }
      await Promise.all(pending);
    }
    await prelude.build((function*(){
      // First use also reflects the linked uniforms. Spread this work
      // over frames instead of paying for every material on the first draw.
      for(const program of renderer.info.programs??[]) {
        if(before.has(program) || !program.usedTimes) continue;
        program.getUniforms();
        yield;
      }
      for(const {hero} of collection) {
        renderer.initTexture(hero);
        yield;
      }
      player.sketch.expose(renderer,hall,player.group,galleryCamera);
      yield;
      const target=new THREE.WebGLRenderTarget(32,32);
      try {
        renderer.setRenderTarget(target);
        gallery.prime(renderer,hall,galleryCamera);
      } finally { renderer.setRenderTarget(null);target.dispose(); }
    })());
  },()=>{ void startGalleryWarmup(); });
  root.classList.add('arriving');
  root.addEventListener('animationend',function appeared(e) {
    if(e.animationName==='arrive-in-gallery') {
      root.classList.remove('arriving');
      root.removeEventListener('animationend',appeared);
    }
  });
  ui.setPhase('gallery');
  preparing=false;
  // A silent visit may receive its first gesture after the opening film.
  window.addEventListener('pointerdown',startGalleryAudio,true);
  window.addEventListener('keydown',startGalleryAudio,true);
  followVisitor();
  if(!contextLost) renderer.render(hall,galleryCamera);
  void startGalleryWarmup();

  function arrive(item:typeof current) {
    if(unlockOnArrival(item.manifest.id,item.history,item.windows))
      ui.inviteBack(item===garden,clueCount(item.history.clueMask));
  }
  collection.forEach(arrive);
  book.mount(root,gallery.index);

  function change(next: GamePhase) {
    player.cancelWalk();
    const replayReturn=next==='appreciation' && replayFilmPending;
    if(next!=='ending_cg') replayFilmPending=false;
    setPhoto(false);
    lastLight=-Infinity;
    resetCameraFeel();
    flightHintActive=false;
    lostNudgeActive=false;
    guideUsed=false;
    guideNudgeUntil=next==='exploring' ? 12 : 0;
    const session=active!;
    const {world,post}=session;
    viewInput.release();
    if(phase==='gallery') {
      // A replay already lives at the painting's spawn. Only an outward
      // walk through the frame has a visitor position to interpolate from.
      if(next==='entering' || next==='restoring') {
        transitionEye.copy(galleryCamera);
        transitionFoot.copy(player.position);
      }
      clearHover();
    }
    if(phase==='appreciation') post.film(hero,camera.aspect);
    if(phase==='ending_cg') {
      // A finished or explicitly skipped finale goes to appreciation. A
      // reload during playback must not be mistaken for that transition.
      if(next==='appreciation' && !telemetry.endingSeen) {
        telemetry.endingSeen=true;
        save();
      }
      world.finishAwakening();
      player.finishFinale();
      world.filmFrame(camera);
      if(session.kind==='starry') session.post.finishFilm();
      film=undefined;
      post.film(hero,camera.aspect);
      camera.zoom=1;
      camera.fov=worldFov;
      camera.updateProjectionMatrix();
    }
    phase = next;
    sizeVista();
    phaseTime = 0;
    tracked=undefined;
    if(!roaming()) {
      world.guide.dismiss();
      session.flightTrail.clear();
      session.portal.hide();
    }
    player.setEnabled(roaming() || next==='gallery');
    player.group.visible = next!=='appreciation' && next!=='ending_cg';
    book.hide();
    ui.setPhase(next);
    if(replayReturn) ui.returnFromReplay();
    tools?.phase(roaming());
    if(roaming()) {
      // Both the return button and a hotspot can bypass the gallery.
      if(next==='free_roam') unlockOnArrival(manifest.id,telemetry,current.windows);
      updateProgress();
      book.mount(root,collection.indexOf(current));
      if(telemetry.cluesUnlocked) {
        if(!clues) {
          if(ClueTrailCtor) {
            clues=new ClueTrailCtor(root,world,audio,book,telemetry,current===night?garden.history:night.history,
              save,releaseForBook,camera,()=>ui.setSeeking());
            clues.prewarm(renderer,landscape);
          } else {
            const targetSession=session,targetItem=current,targetScene=landscape;
            void loadClueTrail().then(({ClueTrail})=>{
              if(stopped || !roaming() || active!==targetSession || current!==targetItem || clues) return;
              clues=new ClueTrail(root,targetSession.world,audio,book,telemetry,
                targetItem===night?garden.history:night.history,
                save,releaseForBook,camera,()=>ui.setSeeking());
              clues.prewarm(renderer,targetScene);
              updateProgress();
              if(phase==='free_roam') hintClues();
            });
          }
        }
      }
    } else {
      clues?.dispose();
      clues=undefined;
    }
    audio.setPhase(next,session.kind==='garden' && next!=='gallery');
    if (next==='entering') {
      canvas.style.cursor = '';
      if(!telemetry.startedAt) { telemetry.startedAt=Date.now(); save(); }
      audio.init();
      audio.beginPassage();
      player.group.visible = true;
    } else if (next==='exploring') {
      if(!world.pigments.order.length) ui.setGuideNudge(true);
      ui.say(world.pigments.full ? '入画处的光门已开。走入光门，或返回画廊补画。' :
        hint()+(session.kind==='garden' && !session.world.dewTaken ? '\n靠近前方的粉莲，掬一捧晨露。' : ''),11);
    } else if(next==='returning') {
      save();
      audio.playScrollUnfurl(false);
    } else if(next==='gallery') {
      gallery.resetPortal();
      detachVisit();
      arrive(current);
      followVisitor();
    } else if(next==='restoring') {
      audio.playScrollUnfurl(true);
      void loadEndingCG(session.kind==='garden');
      if(session.kind==='starry') session.post.prepareFilm(hero);
    } else if (next==='ending_cg') {
      telemetry.paintingRestored=true;
      save();
      if(session.kind==='starry') session.world.setVortexGuideVisible(false);
      gallery.resetPortal();
      if(session.kind==='starry') session.post.prepareFilm(hero);
      audio.playAwakeningSilenceAndBurst();
      film=session.kind==='starry' ? new EndingCGCtor!(session.world,camera) : new MonetCGCtor!(camera);
      if(session.kind==='starry') player.stageFinale();
      world.filmFrame(camera,film.update(0));
    } else if (next==='appreciation') {
      void loadClueTrail();
    } else if (next==='free_roam') {
      bell = 12;
      hintClues();
    }
  }

  function missingMemories() {
    return current===garden && telemetry.discoveredMemories.length<memoryIds.length;
  }
  function hintClues() {
    if(!clues || telemetry.clueMask===63) {
      ui.say('这一次，身后的颜色不会再褪去了。');
      return;
    }
    const text=missingMemories()
      ? ui.touch ? '轻点「寻记忆」跟漪漪走，在「画外线索」中点选旧物。' : '按 Q 随漪漪寻找遗漏的记忆，按 J 在星图中点选旧物。'
      : ui.touch ? '轻点「寻旧物」，跟着微光走。\n在「画外线索」中，也可点选印记。' :
        '按 Q 寻最近的旧物，按 J 在星图中挑选。';
    ui.say(text,8,'画外旧闻　·　寻访六件旧物');
  }

  function updateProgress() {
    const {world}=active!;
    ui.setProgress(world.getEventState(),world.pigments,tracked,clues?.pending ? undefined : clues?.selected);
  }

  function nearby() {
    if(photo || ui.memoryOpen || tools?.busy || ui.helpOpen) return;
    if(player.resting) return {id:'rise',label:'起身'};
    if(player.interacting || !player.isGrounded) return;
    const session=active!;
    if(session.kind==='garden') return;
    return session.world.getNearbyInteraction(player.position,camera.getWorldDirection(forward));
  }

  function examine(world:MonetWorld,id:MemoryId) {
    player.touch(world.memories.target(id),id,()=>{
      if(!telemetry.discoveredMemories.includes(id)) {
        telemetry.discoveredMemories.push(id);
        save();
        updateProgress();
      }
      world.memories.touch(id);
      world.guide.dismiss(id);
      world.pulse(world.memories.target(id),4.7);
      if(id==='windmill') world.pond.chime();
      viewInput.release();
      player.holdForMemory();
      audio.setLetterQuiet(true);
      audio.gardenMemory(id);
      ui.readMemory(id);
    });
  }

  function releaseForBook() {
    resetInput(true);
    resetCameraFeel();
    player.sketch.cancel();
    ui.setPrompt('');
    book.hideHook();
  }
  function endScreening() {
    audio.setLetterQuiet(false);
    if(!screening) return;
    screening.trail.dispose();
    if(screening.session!==active || !roaming()) screening.session.post.sleep();
    screening=undefined;
    if(phase==='appreciation') {
      book.hide();
      ui.resize();
    } else if(roaming() && active) updateProgress();
  }
  function skipEcho() {
    if(currentTrail()?.skip()) endScreening();
  }
  async function replayEcho(index:number,reply=false) {
    const item=collection[index];
    if(!item?.history.cluesUnlocked || item.history.clueMask!==63 || occupied() ||
       reply && !book.both ||
       preparing || confirming || photo || ui.reading || ui.memoryOpen) {
      audio.setLetterQuiet(false);
      return;
    }
    // Switching tabs in the held final frame may select a different film.
    if(screening) endScreening();
    if(item===current && clues) {
      if(!clues.replay(reply)) audio.setLetterQuiet(false);
      return;
    }
    clues?.finishStory(false);
    let session=sessions.get(item);
    let ClueTrailClass=ClueTrailCtor;
    if(!session || !ClueTrailClass) {
      preparing=true;
      try {
        const [readySession,clueMod]=await Promise.all([
          session ? Promise.resolve(session) : ensureSession(item,true),
          ClueTrailClass ? Promise.resolve({ClueTrail:ClueTrailClass}) : loadClueTrail(),
        ]);
        if(stopped) return;
        session=readySession;
        ClueTrailClass=clueMod.ClueTrail;
      } catch(error) {
        console.error(error);
        if(!sessions.has(item)) releaseWorld(item);
        audio.setLetterQuiet(false);
        ui.say('画境还未展开，请稍后再试。');
        return;
      } finally { preparing=false; }
    }
    const {world,post,scene}=session;
    const lens=player.spawnLens(world);
    lens.zoom=1;
    lens.fov=screeningFov();
    lens.updateProjectionMatrix();
    world.pigments.resume(item.history.pigments);
    world.finishAwakening();
    post.film(item.hero,lens.aspect);
    if(phase==='appreciation') book.mount(root,index);
    const trail=new ClueTrailClass(root,world,audio,book,item.history,collection[1-index].history,
      ()=>saveJourney(item.manifest.id,item.history,item.windows),releaseForBook,lens,()=>ui.setSeeking());
    screening={session,trail,lens};
    trail.prewarm(renderer,scene);
    if(!trail.replay(reply)) endScreening();
  }
  function openBook() {
    player.cancelWalk();
    ui.expandExhibits(false);
    if(!book.available || book.host.hidden || occupied() || preparing || confirming || photo || clues?.pending) return;
    if(phase!=='gallery' && !clueAvailable()) return;
    releaseForBook();
    audio.setLetterQuiet(true);
    book.map(clues && phase==='free_roam' ? seekClue : undefined,clues?.tracing,clues?.nearest(player.position));
  }
  function seekClue(index?:number) {
    if(!clues || phase!=='free_roam' || !clueAvailable() || clues.pending) return;
    player.sketch.cancel();
    if(clues.selected && (index===undefined || index===clues.tracing)) {
      clues.stop();
      ui.setSeeking();
      ui.say('');
      return;
    }
    clues.seek(player.position,index??clues.nearest(player.position));
    if(!clues.selected) {
      ui.say('请移步至开阔处，再唤星灵。');
      return;
    }
    hasMoved=true;
    ui.showControls(false);
    ui.setSeeking(clues.selected);
    audio.playGuideCall(manifest.guideSpirit.voiceId);
    ui.say(`随${manifest.guideSpirit.name}去${clues.selected.hint}。`,4.2);
  }
  function clueAvailable() {
    return roaming() && !photo && !ui.memoryOpen && !ui.helpOpen && !tools?.busy &&
      !player.interacting && !player.resting && !occupied() && !root.querySelector('dialog[open]');
  }

  // One prompt and one F handler across both worlds. Main interactions have
  // priority, then a reachable undiscovered object, then the repeatable eggs.
  function promptFor(world:StarryNightWorld|MonetWorld,dt:number,label:string,seat=false) {
    const enabled=clueAvailable(),available=(!label || seat) && player.isGrounded && enabled;
    clues?.update(dt,player.position,enabled,available);
    if(clues?.selected) ui.pointSpirit(camera,clues.marker,player.position,clues.distance(player.position),clues.atTarget);
    else ui.pointSpirit(camera,tools?.busy ? undefined : world.guide.marker);
    if(book.available && book.host.hidden===enabled) book.host.hidden=!enabled;
    const clue=available && clues?.prompt;
    ui.setPrompt(clue || label || (available ? world.easterEggs.prompt : ''),!!clue);
  }

  function ambientInteraction(world:StarryNightWorld|MonetWorld) {
    if(!player.isGrounded || !clueAvailable()) return;
    if(clues?.prompt) {
      clues.take(player.position);
      updateProgress();
      ui.say('');
      hasMoved=true;
      ui.showControls(false);
      ui.setPrompt('');
    }
    else world.easterEggs.interact();
  }

  function interact(marker=nearby(),picked=false) {
    const session=active!;
    if(session.kind==='garden') {
      const {world}=session;
      if(!player.isGrounded || player.interacting || ui.helpOpen || ui.memoryOpen || tools?.busy) return;
      if(world.canGather(player.position)) {
        player.touch(world.dew,'dew',()=>{
          world.gatherDew();
          telemetry.wellRestored=true;
          audio.pondSound('drop',0);
          updateProgress();
          save();
          ui.say('露珠落入掌心，学会了「'+dewName+'」。'+(ui.touch?'轻点「'+dewName+'」':'按 R')+'，让水光跳过池面。',7);
        });
        return;
      }
      const m=world.nearby(player.position);
      if(m) examine(world,m.id);
      else ambientInteraction(world);
      return;
    }
    const {world}=session;
    // The receipt rests at a bench foot. Offer the paper first, then the seat.
    if(!marker || !picked && marker.id==='bench' && clues?.prompt) {
      ambientInteraction(world);
      return;
    }
    const {id}=marker;
    if(id==='rise') { player.stand(); return; }
    if(!('worldPosition' in marker)) return;
    const act=()=>contact(id);
    const accepted=marker.seat ? player.sit(marker.seat,act) :
      id==='cat' || id==='bell' ? player.approach(id,act) : player.touch(marker.worldPosition,id,act);
    if(accepted) world.interactions.consumed();
  }

  function contact(id:string) {
    const session=active!;
    if(session.kind!=='starry') return;
    const {world}=session;
    if(id==='bench') {
      audio.playRest();
    } else if(id==='cat') {
      telemetry.catPets++;
      telemetry.catFollowed=true;
      audio.playCatPurr(true);
      audio.playCatBell();
    } else if(id==='bell' && world.ringBell()) {
      bell=32;
      audio.playBellChime(world.getEventState().vortexRestored);
    } else if (id==='well') {
      const first=world.restoreWell();
      telemetry.wellRestored=true;
      audio.playWellRipple();
      if(first) ui.explainStar();
    } else if (id==='weathervane') {
      world.restoreWeathervane();
      telemetry.weathervaneRestored = true;
      audio.playWeathervaneWind();
      ui.say('风向标转了起来。');
    } else if (id==='cypress') {
      world.restoreCypress();
      telemetry.cypressTouched = telemetry.cypressRestored = true;
      audio.playCypressBreath();
      ui.say('星光重新点亮了柏树的枝梢。');
    } else if(isMemoryId(id)) {
      if(world.discoverMemory(id)) telemetry.discoveredMemories.push(id);
      if(id==='letter') audio.playScrollUnfurl(true);
      if(id==='cobalt') {
        telemetry.asylumShadowDiscovered=true;
        audio.playAsylumEcho();
      }
      if(id==='windmill') audio.playDistantBell();
      if(id==='paper_house') { audio.playScrollUnfurl(true); audio.playWindowLight(); }
      viewInput.release();
      player.holdForMemory();
      ui.readMemory(id);
    }
    if(id==='well') updateProgress();
    save();
  }

  function summon(goal:GuideGoal) {
    const {world}=active!;
    const right=forward.setFromMatrixColumn(camera.matrixWorld,0);
    if(!world.guide.call(player.position,right,goal)) {
      ui.say('请移步至开阔处，再唤星灵。');
      return false;
    }
    tracked=goal;
    guideUsed=true;
    lostNudgeActive=false;
    ui.setGuideNudge(false);
    lost.reset();
    if(active!.kind==='garden') ui.say('跟着漪漪，去'+monetPigments.find(p=>p.id===goal)!.place+'。',5);
    else ui.say(goal==='tower' ? '穿过村巷，绕到钟楼后。晨星的白落在石墙边的花径上。' :
      goal==='bridge' ? '从石桥向西，沿溪去果园浅滩，找回旋涡里的蓝。' : '越过东坡果林。月牙的金，藏在高处的麦田里。',6);
    audio.playGuideCall(manifest.guideSpirit.voiceId);
    return true;
  }

  // A failed load can leave neither the previous visit nor a usable new
  // world. Rebuild the hall directly without change() dereferencing active.
  function recoverGallery(index:number) {
    replayFilmPending=false;
    resetCameraFeel();
    flightHintActive=lostNudgeActive=guideUsed=false;
    guideNudgeUntil=0;
    player.finishFinale();
    detachVisit();
    releaseWorld(collection[index]);
    gallery.resetPortal();
    phase='gallery';
    sizeVista();
    phaseTime=0;
    tracked=undefined;
    camera.zoom=1;
    camera.fov=worldFov;
    camera.updateProjectionMatrix();
    hall.add(player.group);
    player.enterGallery(gallery,true);
    player.setEnabled(true);
    book.hide();
    ui=panels();
    ui.setPhase('gallery');
    audio.setPhase('gallery',false);
    followVisitor();
  }

  async function enter() {
    if(preparing || confirming || !gallery.near(player.position)) return;
    preparing=true;
    viewInput.release();
    player.setEnabled(false);
    try {
      audio.init();
      if(!active || collection[gallery.index]!==current) {
        if(!sessions.has(collection[gallery.index])) {
          root.querySelector('.entry span')!.textContent='画境展开中…';
          await nextPaint();
        }
        await prepare(gallery.index);
        if(stopped) return;
      }
      previous=performance.now();
      hasMoved=atLift=false;
      lost.reset();
      const repair=gallery.activeRepair;
      if(!repair.home || repair.done) change('entering');
      else {
        await loadEndingCG(current===garden);
        if(stopped) return;
        if(repair.begin(player.position)) change('restoring');
      }
    } catch(error) {
      console.error(error);
      if(stopped) return;
      recoverGallery(gallery.index);
      root.querySelector('.entry span')!.textContent='画境未展开，轻点重试';
    } finally {
      preparing=false;
      if(!stopped && phase==='gallery') player.setEnabled(true);
    }
  }

  async function replay() {
    if(preparing || confirming || !gallery.near(player.position)) return;
    const item=collection[gallery.index];
    if(!item.history.startedAt) return;
    confirming=true;
    viewInput.release();
    player.setEnabled(false);
    const restart=await ui.confirmReplay(item.manifest.title);
    confirming=false;
    player.setEnabled(true);
    if(!restart || stopped || collection[gallery.index]!==item) return;
    // A saved night may already be on the GPU at launch. Never reuse its
    // awakened world, painted scroll or completed repair for a new journey.
    releaseWorld(item);
    gallery.activeRepair.reset();
    clearJourney(item.manifest.id,item===garden?monetEggKey:starryEggKey);
    Object.assign(item.history,newJourney());
    book.refresh();
    item.windows=[];
    if(current===item) ui=panels();
    followVisitor();
    await enter();
  }

  // Replay the completed finale from the gallery or the open museum notes.
  // The world stays restored while the lens and costume cues start over.
  async function replayFilm(fromBook?:number) {
    if(preparing || confirming || photo || stopped || ui.reading || ui.memoryOpen) return;
    if(phase==='gallery' || fromBook!==undefined && fromBook!==collection.indexOf(current)) {
      if(fromBook===undefined && !gallery.near(player.position)) return;
      const index=fromBook??gallery.index;
      const item=collection[index];
      if(!item?.history.paintingRestored) return;
      if(phase!=='gallery') save();
      gallery.select(index);
      preparing=true;
      viewInput.release();
      player.setEnabled(false);
      try {
        if(!active || current!==item) await prepare(index);
        if(stopped || current!==item) return;
        await loadEndingCG(current===garden);
        if(stopped || current!==item) return;
        const {world}=active!;
        world.finishAwakening();
        player.leaveGallery();
        if(player.group.parent!==landscape) landscape.add(player.group);
        current.open(camera);
        camera.updateMatrixWorld();
        replayFilmPending=true;
        preparing=false;
        change('ending_cg');
      } catch(error) {
        console.error(error);
        if(stopped) return;
        recoverGallery(index);
        ui.say('结局动画暂时无法播放，请稍后再试。',5);
      } finally {
        preparing=false;
      }
      return;
    }
    if(phase==='appreciation' || phase==='free_roam') {
      const {world}=active!;
      if(!current.history.paintingRestored && !world.getEventState().vortexRestored) return;
      viewInput.release();
      if(ui.helpOpen) ui.toggleHelp();
      preparing=true;
      try {
        await loadEndingCG(current===garden);
        if(stopped || !active) return;
      } catch(error) {
        console.error(error);
        ui.say('结局动画暂时无法播放，请稍后再试。',5);
        return;
      } finally {
        preparing=false;
      }
      world.finishAwakening();
      current.open(camera);
      camera.updateMatrixWorld();
      replayFilmPending=true;
      change('ending_cg');
    }
  }

  function action(id:string) {
    if(id==='fullscreen') { toggleFullscreen(); return; }
    if(id==='audio') {
      audio.setMuted(!audio.isMuted());
      ui?.setMuted(audio.isMuted());
      return;
    }
    if(preparing || contextLost) return;
    if(id==='skip-echo') { skipEcho(); return; }
    if(occupied()) return;
    if(ui.helpOpen && (id==='standard' || id==='smooth')) {
      const changed=isSmooth(renderer)!==(id==='smooth');
      setQuality(renderer,id);
      ui.setQuality(id);
      if(changed) resize();
      return;
    }
    if(ui.helpOpen && id!=='help' && id!=='photo') return;
    if(id==='interact' && (tools?.busy || photo)) return;
    if(phase==='gallery') {
      if(id==='help') {
        resetInput(true);
        ui.expandExhibits(false);
        ui.toggleHelp();
        return;
      }
      if(id==='exhibit-0' || id==='exhibit-1') {
        if(!confirming && !photo && !ui.helpOpen) player.walkToExhibit(id==='exhibit-0'?0:1);
        return;
      }
      if(player.walkingTo!==undefined && id!=='photo') return;
    }
    if(id==='replay-film') { void replayFilm(); return; }
    if(id==='replay-reply' && phase==='gallery' && gallery.near(player.position)) {
      replayEcho(gallery.index,true);
      return;
    }
    if(id==='replay-echo') {
      if(phase==='gallery' && gallery.near(player.position)) replayEcho(gallery.index);
      else if(phase==='appreciation') replayEcho(collection.indexOf(current));
      return;
    }
    if(id==='photo') {setPhoto(!photo);return;}
    if(['enter','interact'].includes(id)) player.sketch.cancel();
    if(phase==='gallery') {
      if(id==='enter') void enter();
      if(id==='restart') void replay();
      return;
    }
    const session=active!;
    const {world}=session;
    const repair=gallery.activeRepair;
    if(id==='home' && (roaming() || phase==='appreciation') && !ui.memoryOpen && !ui.reading) {
      if(phase==='appreciation') {
        player.teleportTo(world.viewpointPosition,world.viewpointLookTarget);
        player.group.visible=true;
      }
      if(world.pigments.full && !repair.home) repair.returnWith(world.pigments);
      change('returning');
      return;
    }
    if (phase==='ending_cg' && id==='skip') { change('appreciation'); return; }
    if (phase==='appreciation') {
      const spot = manifest.hotspots.find(h => h.id===id);
      if (spot) {
        const [x,z] = spot.revisitPosition;
        player.teleportTo(new THREE.Vector3(x,0,z),new THREE.Vector3(...spot.revisitLookAt));
      } else if (id==='roam') player.teleportTo(world.viewpointPosition,world.viewpointLookTarget);
      else return;
      change('free_roam');
      return;
    }
    if (!roaming()) return;
    if(id==='memory-fold') {
      if(ui.inspection.id==='letter' || session.kind==='starry' && ui.inspection.id==='paper_house') audio.playScrollUnfurl(false);
      return;
    }
    if(id==='memory-closed') {
      if(session.kind==='garden') {
        audio.setLetterQuiet(false);
        session.world.memories.close();
        player.group.visible=true;
      }
      player.setEnabled(true);
      return;
    }
    if(ui.memoryOpen) return;
    if(id==='help' || id==='guide') tools?.cancel();
    if (id==='help') {
      viewInput.release();
      player.sketch.detail=false;
      ui.toggleHelp();
    }
    else if (id==='interact') interact();
    else if(id==='guide') {
      guideUsed=true;
      lostNudgeActive=false;
      ui.setGuideNudge(false);
      player.sketch.cancel();
      if(world.pigments.full) {
        if(clues && phase==='free_roam' && telemetry.clueMask!==63 && (clues.selected || !missingMemories())) {
          seekClue();
          return;
        }
        if(session.kind==='garden') {
          const here=player.position;
          const book=session.world.memories;
          const next=memoryIds.filter(m=>!book.found.has(m)).sort((a,b)=>
            here.distanceToSquared(book.target(a))-here.distanceToSquared(book.target(b)))[0];
          if(next) {
            session.world.guide.call(here,forward.setFromMatrixColumn(camera.matrixWorld,0),next);
            audio.playGuideCall(MONET.guideSpirit.voiceId);
            ui.say('跟着漪漪，去'+MONET.memories[next].prompt+'。',5);
            return;
          }
        }
        if(phase==='exploring') ui.suggestHome();
        else ui.say('按 G 可返回展厅。');
        return;
      }
      const goal=tracked ?? world.pigments.next;
      if(goal && !world.pigments.order.includes(goal) && summon(goal)) updateProgress();
    }
  }

  function hit(x:number,y:number) {
    mouse.set(2*x/innerWidth-1,1-2*y/innerHeight);
    ray.setFromCamera(mouse,galleryCamera);
    return gallery.paintingAt(ray);
  }
  function clearHover() {
    hallPointer=undefined;
    gallery.hoverPainting();
    canvas.style.cursor='';
  }
  canvas.addEventListener('pointermove',e=>{
    if(photo || phase!=='gallery' || e.pointerType==='touch') return;
    if(e.buttons) clearHover();
    else hallPointer={x:e.clientX,y:e.clientY};
  });
  canvas.addEventListener('pointerleave',clearHover);
  window.addEventListener('blur',clearHover);
  let clueHintAfter=0;
  const bindings: Record<string,string> = {
    KeyF:'interact',KeyQ:'guide',KeyG:'home',Slash:'help',
  };
  window.addEventListener('keydown', e => {
    if(!contextLost && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing &&
       (preparing || confirming || ui.memoryOpen || phase==='entering' || phase==='returning') &&
       /^Key[WASD]$/.test(e.code)) player.key(e.code,true);
    if(preparing || contextLost || e.code==='KeyM' || (e.code==='KeyF' && e.shiftKey)) return;
    if(e.code==='Escape' && e.repeat) { e.preventDefault();return; }
    if(confirming) return; // Native restart dialog owns Escape.
    if(occupied()) {
      if(e.target instanceof HTMLButtonElement && e.target.dataset.do==='skip-echo' &&
        (e.code==='Space' || e.code==='Enter')) return;
      if(e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if(e.code==='Escape' && book.reading) {
        e.preventDefault();
        book.dismiss();
      } else if(e.code==='Escape' && currentTrail()?.locked) {
        e.preventDefault();
        if(!e.repeat) skipEcho();
      } else if(e.code==='KeyQ' && book.reading) {
        e.preventDefault();
        if(!e.repeat) book.follow();
      } else if(e.code==='KeyJ' && book.reading) {
        e.preventDefault();
        if(!e.repeat) book.dismiss();
      } else if(!book.reading && (e.code==='Space' || e.code==='Enter')) e.preventDefault();
      return;
    }
    if(ui.memoryOpen) {
      if(e.code==='Escape' || e.code==='KeyF') {
        e.preventDefault();
        if(!e.repeat) ui.foldMemory();
      }
      return;
    }
    if(e.code==='Escape') {
      e.preventDefault();
      if(photo) {
        if(!studio?.dismissPreview()) setPhoto(false);
      } else if(ui.helpOpen) ui.toggleHelp();
      else if(tools?.busy) tools.cancel();
      else if(player.sketch.detail) player.sketch.detail=false;
      else if(viewInput.active) viewInput.release();
      else if(phase==='gallery') {
        if(ui.exhibitsOpen) ui.expandExhibits(false);
        else player.cancelWalk();
      } else if(phase==='ending_cg') action('skip');
      else if(phase==='appreciation') ui.escape();
      return;
    }
    if(viewInput.active && e.key==='Alt') {
      e.preventDefault();
      viewInput.release();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if(ui.helpOpen) {
      if(e.key==='Tab') { ui.trapHelpTab(e);return; }
      if(e.target instanceof HTMLButtonElement && (e.code==='Enter' || e.code==='Space')) return;
      if(e.code.startsWith('Arrow')) return;
      if(e.repeat) return;
      if(e.code==='Slash' || e.key==='?') { ui.toggleHelp();return; }
      if(!/^Key[WASD]$/.test(e.code)) return;
      ui.toggleHelp();
    }
    if(e.code==='KeyJ') {
      if(e.repeat || photo) return;
      if((phase==='gallery' || roaming()) && !book.available) {
        const now=performance.now();
        if(now>=clueHintAfter) {
          clueHintAfter=now+2500;
          ui.say('补全画作缺笔后，开启画外线索。',2.5);
        }
      } else openBook();
      return;
    }
    if(e.code==='KeyP') {
      e.preventDefault();
      if(!e.repeat) setPhoto(!photo);
      return;
    }
    if(e.code==='KeyC') {
      if(!e.repeat && player.sketch.ready && canSketch()) player.sketch.detail=!player.sketch.detail;
      return;
    }
    if(photo && !studio && (e.key==='Enter' || /^Digit[123]$/.test(e.code))) {
      e.preventDefault();
      if(!e.repeat) earlyKeys.push(e);
      return;
    }
    if(photo && studio?.key(e)) return;
    if(photo && e.key==='Enter') { e.preventDefault(); return; }
    if(photo && (bindings[e.code] || e.key==='?' || e.code==='KeyR' || phase==='gallery' && e.code==='Space')) {
      e.preventDefault();
      setPhoto(false);
      return;
    }
    if(e.target instanceof HTMLButtonElement && (e.code==='Enter' || e.code==='Space')) {
      if(e.repeat) e.preventDefault();
      return;
    }
    if(e.code==='KeyF' || e.code==='KeyR') player.sketch.cancel();
    if(phase==='gallery') {
      if(e.code==='Slash' || e.key==='?') {
        if(!e.repeat) action('help');
        return;
      }
      if(e.code==='Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if(e.repeat) return;
      if(['KeyF','Enter','Space'].includes(e.code)) action('enter');
      else player.key(e.code,true);
      return;
    }
    if ((phase==='ending_cg' || phase==='appreciation') && e.repeat) return;
    if (phase==='appreciation' && ui.reading && e.code==='Space') {
      e.preventDefault();
      ui.advanceStory();
      return;
    }
    if (phase==='appreciation' && e.code==='KeyG' && !root.querySelector('dialog[open]')) { action('home');return; }
    if (!roaming()) return;
    if (e.code==='Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    if(e.code==='KeyR') { tools?.press();return; }
    const cmd = bindings[e.code] ?? (e.key==='?' ? 'help' : '');
    if (cmd) action(cmd);
    else player.key(e.code,true);
  });
  window.addEventListener('keyup',e => {
    if(e.code==='KeyR') tools?.release();
    player.key(e.code,false);
  });

  function explore(dt: number) {
    const session=active!;
    const {world}=session;
    const paint=world.pigments,p=player.position;
    const paused=photo || ui.memoryOpen || ui.helpOpen || occupied() || confirming || document.hidden;
    const eggsBlocked=paused || player.interacting || !!tools?.busy;
    const playing=phase==='exploring' && !eggsBlocked;
    if(playing && !paint.full) {
      const found=paint.collect(p);
      const tip=session.kind==='starry' ? session.world.spireLift : undefined;
      const lift=!!tip && Math.hypot(p.x-tip.x,p.z-tip.z)<2.3 && p.y>tip.y-9 && p.y<tip.y-6;
      if(found) {
        // The rig has already stepped. The vessel takes its first tick below.
        player.collectPigment(dt);
        save();
        lost.reset();
        lostNudgeActive=false;
        ui.setGuideNudge(false);
        ui.celebratePigment(found.id);
        const burstHex = session.kind==='garden'
          ? ({bridge:'#5ccdb8',wheat:'#f7a8c6',tower:'#b79cff'} as const)[found.id]
          : ({bridge:'#5898ff',wheat:'#ffd464',tower:'#fff6dc'} as const)[found.id];
        session.flightTrail.burstPigment(p, burstHex, prefersReducedMotion());
        audio.playPigmentBloom(paint.order.length,session.kind==='garden');
        if(session.kind==='garden') session.world.pulse(p);
        else session.world.atlas.pulse(p,1.7);
        world.guide.dismiss(found.id);
        if(tracked===found.id) tracked=undefined;
        const title=found.name+'　·　'+paint.order.length+' / 3';
        if(paint.full) ui.suggestHome(found.echo,title);
        else ui.say(found.echo,5,title);
        updateProgress();
      } else if(lift && !atLift) ui.terraceHint();
      else if(!tracked && !lift && lost.update(dt,p,paint,player.viewYaw)) {
        lostNudgeActive=true;
        ui.suggestGuide();
      }
      atLift=lift;
    } else lost.reset();
    if(phase==='exploring') {
      const nudgeOn=!photo && !ui.helpOpen && !ui.memoryOpen && !paint.full && !tracked &&
        ((paint.order.length===0 && !guideUsed && phaseTime<guideNudgeUntil) || lostNudgeActive);
      ui.setGuideNudge(nudgeOn);
    }
    if(player.gliding) {
      markFlightHintDone();
      if(flightHintActive) {
        flightHintActive=false;
        ui.clearFlightHint();
      }
    } else if(!flightHintDone && !flightHintActive && playing &&
      !player.isGrounded && world.getEventState().glidingUnlocked) {
      flightHintActive=true;
      ui.showFlightHint();
    }
    if(!paused && player.receivingPaint) paint.receive(player.raisedPalm(forward));
    if(paint.full && !telemetry.paintingRestored) {
      if(session.portal.update(dt,p,playing && player.isGrounded && !player.resting)) {
        action('home');
        return;
      }
    }
    if(!hasMoved) {
      const moving=player.speed>.26 || !player.isGrounded || player.interacting || tools?.busy || ui.helpOpen;
      if(moving) {hasMoved=true;ui.showControls(false);}
      else if(phaseTime>1.15) ui.showControls(true);
    }
    telemetry.glidedDistance=player.glidedDistance;
    tools?.update(dt,elapsed,paused);
    if(session.kind==='garden') {
      const gardenWorld=session.world;
      gardenWorld.update(dt,elapsed,p,player.speed,true,player.gliding,eggsBlocked,paused);
      if(player.skimmed) { telemetry.skimCount++;saveSoon(); gardenWorld.pulse(p);audio.playSplash(.6); }

      const prompt=!photo && !tools?.busy && !ui.memoryOpen && !ui.helpOpen && !player.interacting && player.isGrounded ?
        gardenWorld.canGather(p) ? '从粉莲掬一捧晨露' : gardenWorld.nearby(p)?.label??'' : '';
      promptFor(gardenWorld,dt,prompt);
      return;
    }
    const starryWorld=session.world;
    const feedback = starryWorld.update(dt,elapsed,player.position,player.speed,player.group.visible,
      player.isGrounded,player.landed,!eggsBlocked,player.gliding,eggsBlocked);
    if(feedback.lampNote>=0) audio.playStardustChime(feedback.lampNote);
    if(feedback.splash) audio.playSplash(feedback.splash);
    if (feedback.nearBellTower) telemetry.bellTowerTimeSeconds += dt;
    if (phase==='exploring' && feedback.newlyLitWindows) {
      telemetry.windowsLitCount+=feedback.newlyLitWindows;
      save();
      if(!feedback.starLitWindow) audio.playWindowLight();
    }
    if (feedback.roofStardustTriggered) {
      telemetry.roofStardustTriggered = true;
      audio.playStardustChime(3);
    }
    if (feedback.catBell) audio.playCatBell();
    if (feedback.catWoke) {
      telemetry.catFollowed=true;
      audio.playCatPurr();
    }
    if (feedback.cypressTouched) telemetry.cypressTouched=true;
    const marker = nearby();
    promptFor(starryWorld,dt,marker?.label ?? '',marker?.id==='bench');
    if (!player.interacting && (bell-=dt)<=0) {
      audio.playBellChime(phase==='free_roam');
      bell = 32;
    }
  }

  // Returning from the browser's back/forward cache needs a live context.
  // On final departure release the complete live rig, post targets and room.
  window.addEventListener('pagehide',event=>{
    if(!stopped && phase!=='gallery') save();
    if(event.persisted || stopped) return;
    stopped=true;
    saveSoon.cancel();
    screening?.trail.dispose();
    detachVisit();
    book.dispose();
    controls.abort();
    studio?.dispose();
    ui.dispose();
    player.dispose();
    if(gallery.group.parent) gallery.dispose();
    for(const item of collection) releaseWorld(item);
    collection.forEach(({hero,losses})=>{hero.dispose();losses.texture.dispose();});
    renderer.dispose();
    // Only on final navigation. Three's four fallback textures and scratch
    // framebuffers belong to the GL context, not to a gallery or world.
    renderer.forceContextLoss();
    audio.dispose();
  });

  document.addEventListener('visibilitychange',()=>{
    previous=performance.now();
    tools?.cancel();
    if(document.hidden) {
      for(const session of sessions.values()) {
        session.world.easterEggs.audio.silence();
        if(session.kind==='garden') session.world.easterEggs.cancelChorus();
      }
      resetInput();
      if(!stopped && phase!=='gallery') save();
    }
  });
  function frame(now: number) {
    if(stopped) return;
    if(contextLost || (preparing && phase!=='gallery')) {
      previous=now;
      requestAnimationFrame(frame);
      return;
    }
    if(dprPending && canAdjustDpr()) resize();
    const delta = Math.max(0,(now-previous)/1000);
    const dt = Math.min(.1,delta);
    previous = now;
    if(!currentTrail()?.takingOver) elapsed += dt;
    let listener=player.position;
    viewInput.flush(dt,canLook() ? player : undefined);
    const repair=gallery.activeRepair;
    phaseTime += dt;
    if(screening) {
      const {session,trail,lens}=screening;
      const {world,post,scene}=session;
      if(!book.reading) {
        if(session.kind==='garden') session.world.update(dt,elapsed,session.world.spawnPosition,0,false,false,true,true);
        else session.world.update(dt,elapsed,session.world.spawnPosition,0,false,true,0,false,false,true);
      }
      const view=book.reading ? trail.heldView??lens : trail.view(dt,lens,world.spawnPosition);
      listener=view.position;
      post.render(scene,view);
    } else if(phase==='gallery') {
      if(!preparing && !confirming && !book.reading && !ui.helpOpen) {
        player.update(dt,elapsed,hallState);
        followVisitor(dt);
      }
      gallery.update(dt,elapsed);
      renderer.render(hall,player.sketchView(renderer,hall,galleryCamera));
    } else if(phase==='entering' || phase==='returning' || phase==='restoring') {
      const session=active!;
      const {world,post}=session;
      const back=phase==='returning',restoring=phase==='restoring';
      if(restoring) {
        const before=repair.progress;
        repair.update(dt,player.raisedPalm(forward));
        for(const [i,cue] of landings.entries())
          if(before<cue && repair.progress>=cue) audio.playStardustChime(2+i*2);
      }
      const morning=session.kind==='garden';
      const progress=restoring ? repair.passage : back ? Math.max(0,1-phaseTime/3.65) :
        Math.min(1,phaseTime/(morning ? gardenDuration : enterDuration));
      if(!restoring && !back) audio.scorePassage(progress);
      if(back && progress<=portalStart && player.group.parent===landscape) {
        hall.add(player.group);
        player.enterGallery(gallery,true);
        player.setEnabled(false);
        transitionEye.zoom=1;
        visitorEye(transitionEye.position);
        transitionEye.quaternion.copy(camera.quaternion);
      }
      // On return the selected exhibit owns the landing, including when
      // a visitor started a film from the other painting's notebook page.
      const foot=gallery.applyEnterCamera(galleryCamera,progress,back?undefined:transitionFoot);
      const direct=progress>=.94;
      // The last fibre is already folded by .592. Use this short blind
      // interval to reset the rig separately from the first landscape draw.
      if(!back && !restoring && progress>.592 && player.group.parent===hall) {
        landscape.add(player.group);
        player.leaveGallery();
      }
      if(progress>portalStart) {
        if(player.group.parent===hall) {
          landscape.add(player.group);
          player.leaveGallery(restoring);
          if(restoring) {
            player.group.visible=false;
            current.open(camera);
          }
        }
        // Move through a live view of the actual landscape. Do not move
        // the orbit pivot or borrow the finale's opening camera on descent.
        let vistaEye=camera;
        if(!back && !restoring) {
          player.arrive(dt,elapsed,progress,world.getEventState().restorationProgress);
          vistaEye=approach(camera,morning,progress);
        }
        if(session.kind==='garden') session.world.update(dt,elapsed,player.position,0,!restoring && !back);
        // During descent, airborne footsteps would plant several tall
        // flowers between the camera and the still-white hem.
        else session.world.update(dt,elapsed,player.position,0,player.group.visible,back || progress>=.926);
        // Once the frame and the very last flecks have cleared the lens,
        // continue in the same shot without a redundant full-screen copy.
        if(direct) post.render(landscape,vistaEye);
        else {
          renderer.setRenderTarget(gallery.vista);
          try { post.render(landscape,vistaEye); }
          finally { renderer.setRenderTarget(null); }
        }
      } else {
        if(player.group.parent===hall){
          player.galleryPose(dt,elapsed,restoring ? repair.stroke : 0,foot,progress,back);
        }
      }
      const follow=back ? 1-smoothstep(progress,0,.25) :
        1-THREE.MathUtils.smootherstep(phaseTime,0,restoring ? 1.26 : 1.03);
      const zoom=passageZoom(progress)+(transitionEye.zoom-1)*follow*smoothstep(progress,0,.22);
      if(galleryCamera.zoom!==zoom) {
        galleryCamera.zoom=zoom;
        galleryCamera.updateProjectionMatrix();
      }
      if(follow>0) {
        galleryCamera.position.lerp(transitionEye.position,follow);
        galleryCamera.quaternion.slerp(transitionEye.quaternion,follow);
      }
      gallery.update(dt,elapsed);
      if(!direct) renderer.render(hall,galleryCamera);
      if(back && progress===0) change('gallery');
      if(!back && progress===1) change(restoring ? 'ending_cg' : repair.done ? 'free_roam' : 'exploring');
    } else if (phase!=='appreciation') {
      const session=active!;
      const {world,post}=session;
      let endFilm = false;
      if (roaming() && !occupied() && !ui.helpOpen) {
        ui.advanceMemory(dt);
        if(session.kind==='starry' && ui.inspection.id)
          session.world.memories.setOpening(ui.inspection.id,ui.inspection.open);
        player.inspection=ui.memoryOpen ? ui.inspection.open : 0;
        beforeStep.copy(player.position);
        const airborne=!player.isGrounded;
        player.update(dt,elapsed,world.getEventState(),!document.hidden && !ui.memoryOpen);
        if(world.leaves.update(dt,beforeStep,player.position,airborne)) audio.playLeaves();
        explore(dt);
        if(roaming()) {
          const reduced=prefersReducedMotion();
          const p=player.position;
          const overWater=session.kind==='garden' && player.gliding && p.y<2.5 && session.world.groundMaterial(p)==='water';
          session.flightTrail.update(dt,elapsed,p,player.bodyYaw,player.wingSpread,player.gliding,player.speed,player.landed,overWater,0,reduced);
          if(photo || reduced) {
            landingSpring=landingSpringVel=0;
          } else {
            if(player.landed>0) landingSpringVel-=4.2*Math.min(1,player.landed);
            if(landingSpring!==0 || landingSpringVel!==0) {
              const w=14,e=Math.exp(-w*dt);
              const nextPos=(landingSpring+(landingSpringVel+w*landingSpring)*dt)*e;
              const nextVel=(landingSpringVel-w*(landingSpringVel+w*landingSpring)*dt)*e;
              if(Math.abs(nextPos)<.0005 && Math.abs(nextVel)<.001) {
                landingSpring=landingSpringVel=0;
              } else {
                landingSpring=Math.max(-.14,nextPos);
                landingSpringVel=nextVel;
              }
              if(landingSpring!==0) {
                camera.position.y+=landingSpring;
                camera.updateMatrixWorld();
              }
            }
          }
        }
      } else if(roaming() && clues?.locked) {
        // Keep the painting's clock alive while the borrowed lens owns input.
        // Frame zero reuses the last live simulation tick, including dust,
        // contact lights and the traveller. Advance only after it is drawn.
        if(!clues.takingOver) {
          if(session.kind==='garden') session.world.update(dt,elapsed,player.position,0,true,false,true,true);
          else session.world.update(dt,elapsed,player.position,0,true,true,0,false,false,true);
          world.leaves.update(dt,player.position,player.position,false);
        }
      } else if (phase==='ending_cg') {
        // Do not jump the lens across a shot after a background or driver
        // stall. The musical cues and the projection use the same clock.
        const shot = film!.update(dt);
        audio.scoreFilm(shot.time);
        post.film(hero,camera.aspect,shot);
        if(shot.melt<1) {
          if(session.kind==='starry') {
            player.filmPose(dt,elapsed,shot.time);
            if(shot.time>=12.5 && shot.time<19.5) session.post.flight(camera,player.brushTip(forward),shot);
            session.world.filmFrame(camera,shot);
            session.world.update(dt,elapsed,player.position,0,true,player.isGrounded);
          } else {
            session.world.filmFrame(camera,shot);
            session.world.update(dt,elapsed,player.position,0,false);
          }
        }
        ui.film(shot);
        endFilm = shot.done;
      }
      // A keepsake has its own lens. Closing it reveals the untouched orbit.
      let view=camera;
      if(ui.memoryOpen && session.kind==='garden') {
        view=memoryCamera.copy(camera,false);
        session.world.memories.inspect(view,dt,ui.inspection);
      }
      const handoff=!!clues?.takingOver;
      if(roaming() && !book.reading) view=clues?.locked ? clues.view(dt,view,player.position) : player.sketchView(renderer,landscape,view);
      else if(book.reading && clues?.heldView) view=clues.heldView;
      if(!handoff || !clues?.presentPickup(renderer,view)) post.render(landscape,view);
      clues?.rememberPickup(renderer);
      if(ui.memoryOpen && session.kind==='starry') session.world.memories.inspect(renderer,camera.aspect,ui.inspection);
      if(endFilm) change('appreciation');
    }
    const activeSession=screening?.session ?? (phase==='gallery' ? undefined : active);
    const world=activeSession?.world;
    let galleryBlend=0,galleryPan=0;
    if(!activeSession) {
      // Two fixed emitters on the wall. Near the paintings distance wins,
      // further down the aisle the direction of the visitor's gaze matters.
      const dx=gallery.exhibitX(0)-listener.x,rx=gallery.exhibitX(1)-listener.x;
      const z=listener.z,left=Math.hypot(dx,z),right=Math.hypot(rx,z);
      galleryCamera.getWorldDirection(forward);
      const facingLeft=(dx*forward.x-z*forward.z)/Math.max(.01,left);
      const facingRight=(rx*forward.x-z*forward.z)/Math.max(.01,right);
      const bias=(left-right)/(rx-dx)+.48*(facingRight-facingLeft);
      galleryBlend=smoothstep(bias,-.76,.76);
      const lateral=(dx+(rx-dx)*galleryBlend)*-forward.z-z*forward.x;
      galleryPan=THREE.MathUtils.clamp(lateral/Math.max(4,z)*.42,-.28,.28);
    }
    const state=world?.getEventState()??hallState;
    const isGliding = !screening && !ui.helpOpen && roaming() && player.gliding;
    audio.updateAmbience(dt,{
      pond:activeSession?.kind==='garden',
      waterProximity:world?.waterProximity(listener)??0,
      windIntensity:.14+.78*(world?.windStrength??0),
      nearAnomaly:world ? (1-state.restorationProgress)*(1-smoothstep(listener.distanceTo(world.viewpointPosition),2,30)) : 0,
      isGliding,
      airspeed:player.speed,verticalSpeed:player.verticalSpeed,flightLift:player.flightLift,
      galleryBlend:activeSession ? undefined : galleryBlend,galleryPan,
      resting:!screening && player.resting,
      updraft:world && isGliding ? world.updraft(player.position) : 0,
      isMoving:!ui.helpOpen && !occupied() && (phase==='gallery' || roaming()) && player.isGrounded && player.speed>.3,
      surface:world?.groundMaterial(listener)??'stone',
      groundSpeed:screening ? 0 : player.speed,
      restorationProgress:state.restorationProgress,
    });
    if(!occupied()) {
      ui.update(phase==='gallery'?Math.min(phaseTime,dt):dt);
      if(phase==='gallery') ui.notices.fit(galleryCamera,player.position,gallery);
      else if(roaming()) ui.notices.fit(camera,player.position);
    }
    if(phase==='appreciation' && !screening) hangPainting();
    const sketching=player.sketch.ready && !photo && canSketch();
    root.classList.toggle('sketch-detail',sketching && player.sketch.detail);
    ui.sketchHint(sketching);
    // Export before the non-preserved WebGL drawing buffer is discarded.
    if(saveFrame) {
      saveFrame=false;
      const snapshot=document.createElement('canvas');
      snapshot.width=canvas.width;
      snapshot.height=canvas.height;
      const ctx=snapshot.getContext('2d');
      try {
        ctx?.drawImage(canvas,0,0);
        void studio!.print(ctx ? snapshot : null,pendingPhoto);
      } catch { void studio!.print(null,pendingPhoto); }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

}

void start().catch(error => {
  console.error(error);
  document.getElementById('opening')?.remove();
  document.getElementById('graphics-status')?.remove();
  root.dataset.phase='error';
  root.inert=false;
  root.setAttribute('role','alert');
  root.textContent = '画境暂时无法展开，请使用支持 WebGL 2 的浏览器并开启硬件加速。';
});
