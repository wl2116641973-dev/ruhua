import type { Quality } from '../graphicsQuality';
import { clueCount } from '../data/clues';
import { NoticeRail } from './NoticeRail';
import { MONET,dewName,gardenTitles,gardenEcho } from '../data/monet';
import { prepareTraveler, type PostcardTraveler } from '../art/PostcardTraveler';
import { downloadCanvasAsPng } from '../art/downloadCanvas';
import { drawMemoryStamp, gardenSeal } from '../art/memoryStamps';
import { filmCues, paintingGate, monetGate, monetCues, type FilmFrame } from '../gameplay/filmCues';
import type { PigmentId, Pigments } from '../gameplay/Pigments';
import type { GuideGoal } from '../world/GuideNavigation';
import type { Clue } from '../data/clues';
import { nightEcho } from '../data/starryNightManifest';
import { MathUtils, Vector4, type PerspectiveCamera, type Vector3 } from 'three';
import { memoryIds, type MemoryId, type GamePhase, type HotspotInfo, type JourneyTelemetry, type PaintingManifest, type PostcardOptions, type WorldEventState } from '../types/manifest';

type PostcardRenderer = (options: PostcardOptions) => HTMLCanvasElement;
let starryCardFn: PostcardRenderer | undefined;
let monetCardFn: PostcardRenderer | undefined;
let starryCardPromise: Promise<PostcardRenderer> | undefined;
let monetCardPromise: Promise<PostcardRenderer> | undefined;
function loadPostcardRenderer(garden: boolean): Promise<PostcardRenderer> {
  if (garden) {
    if (monetCardFn) return Promise.resolve(monetCardFn);
    return monetCardPromise ??= import('../art/MonetCanvas').then(m => (monetCardFn = m.gardenCard));
  }
  if (starryCardFn) return Promise.resolve(starryCardFn);
  return starryCardPromise ??= import('../art/StarryNightCanvas').then(m => (starryCardFn = m.renderMemoryPostcard));
}

const icons = {
  photo: '<path d="M3 7h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="12.5" r="4"/>',
  sound: '<path d="M3 10h4l5-4v12l-5-4H3z"/><path d="M16 8q4 4 0 8 M19 5q7 7 0 14"/>',
  mute: '<path d="M3 10h4l5-4v12l-5-4H3z M16 10l5 5m0-5-5 5"/>',
  fullscreen: '<path d="M9 4H4v5m0-5 5 5M15 4h5v5m0-5-5 5M4 15v5h5m-5 0 5-5M20 15v5h-5m5 0-5-5"/>',
  'fullscreen-exit': '<path d="M4 9h5V4m0 5L4 4m16 5h-5V4m0 5 5-5M4 15h5v5m0-5-5 5m16-5h-5v5m0-5 5 5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 2.5v.4"/>',
  spirit: '<path d="M12 4Q12 12 6 12Q12 12 12 20Q12 12 18 12Q12 12 12 4Z M8 8Q4 8 2 5Q2 13 7 15M16 8Q20 8 22 5Q22 13 17 15"/>',
  close: '<path d="M5 5l14 14M5 19L19 5"/>',
  jump: '<path d="M3 17Q12-4 21 17M6 20h12"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="1"/><path d="M3 6l9 7 9-7"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.2v5.6l5-2.8z M3 9.5h3 M3 14.5h3 M18 9.5h3 M18 14.5h3"/>',
  star: '<path d="M12 1Q12 12 2 12Q12 12 12 23Q12 12 22 12Q12 12 12 1Z"/>',
};
const icon = (name: keyof typeof icons) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24">'+icons[name]+'</svg>';
const rim='<i class="gilt" aria-hidden="true"></i>';
const tool = (action: string, name: keyof typeof icons, text: string) =>
  '<button class="icon" data-do="'+action+'" title="'+text+'" aria-label="'+text+'">'+icon(name)+'</button>';

const helpButton=tool('help','help','操作指南 · ?');
const memories = {
  letter:'未寄出的信笺', cobalt:'干涸的钴蓝', windmill:'木雕风车', paper_house:'折纸小屋',
};

type DisplayPhase = GamePhase | 'prelude';

const exhibitColors:readonly PigmentId[]=['bridge','wheat','tower'];
function exhibitState(h:JourneyTelemetry) {
  let mask=0;
  for(let i=0;i<3;i++) if(h.pigments.includes(exhibitColors[i])) mask|=1<<i;
  return mask | (h.paintingRestored ? 8 : 0) | (h.cluesUnlocked ? 16 | h.clueMask<<5 : 0);
}

export class GameUI {
  private get garden() { return this.manifest.id===MONET.id; }
  private get gate() { return this.garden ? monetGate : paintingGate; }
  private readonly objectiveLabel:HTMLElement;
  private readonly pigmentDots:HTMLElement[];
  private readonly guideButton:HTMLButtonElement;
  private readonly litPigments=new Set<string>();
  private pigmentsInitialized=false;
  private flightHintText='';
  private readonly sketchTip:HTMLElement;
  private hallStatus="";
  private exhibitSignature=-1;
  private invitationTime?:number;
  private invitation?:{garden:boolean;text:string};
  readonly notices:NoticeRail;
  private phase: DisplayPhase = 'prelude';
  private storyIndex = -1;
  private storyTime = 0;
  private readonly story;
  private readonly monologue:HTMLElement;
  private readonly lines:HTMLElement;
  private readonly notes:HTMLElement;
  private readonly spots:HTMLElement;
  private awaitingStory=false;
  private messageTime = 0;
  private readonly messages:{text:string;duration:number;title?:string}[]=[];
  private messageTitle?:string;
  private messageGap=0;
  private promptLabel='';
  private spot?: HotspotInfo;
  private card?: HTMLCanvasElement;
  private cardToken=0;
  private traveler?: PostcardTraveler;
  private artworkSource?: HTMLImageElement | HTMLCanvasElement;
  private readonly frame: HTMLElement;
  private filmComplete=false;
  private unfold=2;
  private bounds?:DOMRect;
  private readonly placement=new Vector4();
  readonly paintingLight=new Vector4(0,0,0,0);
  private moved=false;
  private readonly credit:HTMLElement;
  private readonly letter:HTMLDialogElement;
  private pointer?:number;
  readonly inspection={id:undefined as MemoryId|undefined,turn:0,fold:0,open:0};
  private motions:Animation[]=[];
  private readTime=0;
  private dragAngle=0;
  private readonly touchMedia=matchMedia('(hover: none) and (pointer: coarse)');
  get touch() {return this.touchMedia.matches;}
  private readonly drawer: HTMLDialogElement;
  private readonly art: HTMLElement;
  private readonly prompt: HTMLButtonElement;
  private readonly bearing: HTMLElement;
  private readonly seal: HTMLElement;
  private readonly clip=new Vector4();
  private readonly message: HTMLElement;

  private readonly touchEvents=new AbortController();
  resetTouch!:()=>void;
  private readonly stick: HTMLElement;
  private readonly jump: HTMLElement;
  private get<T extends HTMLElement = HTMLElement>(selector: string) {
    return this.root.querySelector<T>(selector)!;
  }

  constructor(private root: HTMLElement, private manifest: PaintingManifest,
    private telemetry: JourneyTelemetry, private act: (action: string) => void,
    move: (x: number, y: number) => void, jump: (held: boolean) => void,
    private storySound: (quiet:boolean,bell:boolean)=>void) {
    this.story=manifest.monologue.flatMap((act,index)=>act.lines.map(line=>({...line,act:index})));
    root.dataset.art=manifest.id;
    const garden=this.garden;
    const guide=manifest.guideSpirit.name;
    root.innerHTML = `
      <span class="sketch-tip" role="status">按 C 近看画稿</span>
      <section class="entrance">
        <div class="curator">
          <header><small></small><h1></h1><p></p></header>
          <nav class="exhibit-nav" aria-label="常设展品">
            <button class="exhibit-toggle" data-do="exhibits" aria-expanded="false" aria-controls="exhibit-list">切换画作<i aria-hidden="true"></i></button>
            <div id="exhibit-list">
              <button data-do="exhibit-0" class="exhibit exhibit-chip"></button>
              <button data-do="exhibit-1" class="exhibit exhibit-chip"></button>
            </div>
          </nav>
        </div>
        <nav class="tools">${tool('photo','photo','拍摄模式 · P · 轻点画面退出')}${tool('audio','sound','关闭声音 · M')}${tool('fullscreen','fullscreen','全屏显示 · Shift+F')}${helpButton}</nav>
        <p class="walk-hint">
          <span></span>
          <i aria-hidden="true">·</i>
          <span></span>
        </p>
        <div class="entry-actions">
          <button class="entry" data-do="enter" hidden>${rim}<kbd>F</kbd><span></span></button>
          <button class="replay-cg" data-do="replay-film" hidden>${icon('film')}<span>重看结局动画</span></button>
          <button class="replay-cg" data-do="replay-echo" hidden>${icon('film')}重看回声短片</button>
          <button class="replay-cg" data-do="replay-reply" hidden>${icon('film')}重看来信凝结</button>
          <button class="restart" data-do="restart" hidden>重玩此画</button>
        </div>
      </section>
      <section class="hud">
        <p class="objective" role="status">${icon('star')}<i class="pigment-dots" aria-hidden="true"><i data-pigment="bridge"></i><i data-pigment="wheat"></i><i data-pigment="tower"></i></i><b></b><span></span></p>
        <div class="cb-way" hidden aria-hidden="true">
          <i><svg viewBox="0 0 48 48"><path/></svg></i><span></span>
        </div>
        <div class="spirit-arc" aria-hidden="true" hidden>
          <svg viewBox="0 0 96 24">
            <defs><linearGradient id="glint">
              <stop stop-color="#edb548" stop-opacity="0"/><stop offset=".5" stop-color="#fff5c6"/>
              <stop offset="1" stop-color="#edb548" stop-opacity="0"/>
            </linearGradient></defs>
            <path fill="url(#glint)" d="M0 21Q48 -8 96 21Q48 -3 0 21M12 22Q44 3 76 17Q44 5 12 22"/>
            <path fill="#fff7d7" d="M48 1Q48 8 55 8Q48 8 48 16Q48 8 41 8Q48 8 48 1"/>
          </svg>
        </div>
        <nav class="tools">${tool('photo','photo','拍摄模式 · P · 轻点画面退出')}${tool('audio','sound','关闭声音')}${tool('fullscreen','fullscreen','全屏显示 · Shift+F')}${helpButton}</nav>
        <aside class="help glass" id="help-panel" role="dialog" aria-modal="true" aria-labelledby="help-title" hidden>
          ${tool('close-help','close','收起操作指南')}
          <h2 id="help-title">操作指南</h2>
          <div class="quality">
            <span id="quality-label">画面表现</span>
            <div role="group" aria-labelledby="quality-label">
              <button data-do="standard">标准</button><button data-do="smooth">流畅</button>
            </div>
          </div>
          <dl class="gallery-help">
            <dt>选画</dt><dd>点画作或画名走近，再点画作或按 F 入画。</dd>
            <dt>行走</dt><dd class="walk-controls"></dd>
            <dt>P</dt><dd>拍摄，按 Esc 退出</dd>
            <dt>M</dt><dd>静音或恢复声音</dd>
          </dl>
          <dl>
            <dt>W A S D</dt><dd>行走或飞行</dd>
            <dt>鼠标 / 方向键</dt><dd>转动视角，Esc 释放光标</dd>
            <dt>M</dt><dd>静音或恢复声音</dd>
            <dt>Shift+F / F11</dt><dd>切换全屏浏览</dd>
            <dt>P</dt><dd>滚轮拉近，1/2/3 切换画幅与典藏画框，Enter 快门珍藏。按 P 或 Esc 退出</dd>
            <dt>静立片刻</dt><dd>约五秒后，旅人开始写生。按 C 近看画稿，再按 C、Esc 或移动退出</dd>
            <dt>空格</dt><dd>轻按跳跃，长按飞翔<br>松开 WASD 悬停，松开空格落下</dd>
            <dt>F</dt><dd>靠近后互动，颜料会自动拾取${garden?'。入画处前方的粉莲可授「掬荷露」':''}</dd>
            <dt class="guide-help">Q</dt><dd class="guide-help">请${guide}带路</dd>
            <dt class="seek-help" hidden>Q / J</dt><dd class="seek-help" hidden>按 Q 寻最近的旧物，再按收起。按 J 可在星图中指定一件。</dd>
            <dt>G</dt><dd>返馆并保留进度，三色齐后也可走入起点光门</dd>
            <dt class="star-help" hidden>R</dt><dd class="star-help" hidden>${garden?dewName+'，按住蓄力，松开向桥下抛出，打水漂、摇风铃':'按住蓄力，松开抛星星，再按收回'}</dd>
          </dl>
          <dl class="touch-note">
            <dt>左侧摇杆</dt><dd>行走或飞行</dd>
            <dt>右侧拖动</dt><dd>转动视角</dd>
            <dt>相机</dt><dd>隐藏界面，拖动取景，双指缩放，轻点退出</dd>
            <dt>静立片刻</dt><dd>约五秒后，旅人会画下正前方的风景</dd>
            <dt>跳跃</dt><dd>长按飞翔，松开摇杆悬停</dd>
            <dt>互动</dt><dd>靠近后轻点提示${garden?'，在起点前方的粉莲掬露':''}</dd>
            <dt class="guide-help">${manifest.guideSpirit.actionLabel}</dt><dd class="guide-help">跟随${guide}前往下一处</dd>
            <dt class="seek-help" hidden>寻旧物</dt><dd class="seek-help" hidden>轻点寻最近的一件，或在「画外线索」中点选一枚印记。</dd>
            <dt class="star-help" hidden>${garden?dewName:'抛星星'}</dt><dd class="star-help" hidden>${garden?'按住滑动瞄准，松开抛出水光':'按住滑动瞄准，松开抛出，再点收回'}</dd>
          </dl>
          <details class="credits">
            <summary>素材与许可致谢</summary>
            <dl>
              <dt>CC BY 3.0</dt>
              <dd>钢琴与竖琴 · VSCO2 Community Edition，Versilian Studios，Nicholaus P. Brosowsky 整理。</dd>
              <dd>钟声与风铃 · OLPC Berklee Sound Library，Berklee College of Music，Tone.js 收录。</dd>
              <dt>CC BY 4.0</dt>
              <dd>环境与脚步 · Oculus Audio Pack 1，Oculus VR, LLC（Meta Creative Audio）。</dd>
              <dt>CC0 1.0</dt>
              <dd>音效 · Membeth、Kenney、Wyzowl、garsipal、lavender-cc0-sounds 与 Freesound 的 cabled_mess（#349504）。</dd>
              <dd>猫咪模型 · Realistic Kitten，Mint。</dd>
              <dt>OFL 1.1</dt>
              <dd>书法字体 · Long Cang，© 2018 The LongCang Project Authors。</dd>
            </dl>
            <a href="./audio/LICENSES.md" target="_blank" rel="noopener">查看完整音频署名与许可 ↗</a>
          </details>
        </aside>
        <nav class="actions" aria-label="探索">
          <button data-do="interact" hidden>互动<kbd>F</kbd></button>
          <button data-do="home" hidden>${icon('star')}返回画廊<kbd>G</kbd></button>
          <button data-do="guide">${rim}${icon('spirit')}<span>${manifest.guideSpirit.actionLabel}</span><kbd>Q</kbd></button>
          <button class="borrow" hidden>${icon('star')}<span>${garden?dewName:'抛星星'}</span><kbd>R</kbd><i class="charge-meter" aria-hidden="true"></i></button>
        </nav>
        <div class="stick" role="group" aria-label="移动摇杆"><i></i></div>
        <button class="jump" aria-label="跳跃">${icon('jump')}</button>
        <button class="prompt" data-do="interact" disabled>${rim}<kbd>F</kbd><span></span></button>
      </section>
      <section class="museum" hidden>
        <nav class="tools museum-camera">${tool('photo','photo','拍摄画作 · P')}</nav>
        <div class="mount"><div class="frame">
          <div class="spots">${manifest.hotspots.map((s,i) =>
            `<button style="left:${s.x*100}%;top:${s.y*100}%;animation-delay:-${i*.65}s" data-do="spot-${i}" aria-label="${s.title}" title="${s.title}"><i class="inlay"></i></button>`).join('')}</div>
        </div></div>
        <section class="monologue" hidden>
          <div class="stanza"><small></small><div class="verses" aria-live="polite" aria-relevant="additions"></div>
            <span>轻点画面或按空格继续</span></div>
          <button data-do="skip-story">跳过独白</button>
        </section>
        <section class="notes">
          <small class="homecoming">${icon('star')} 三色归画　·　${garden?'花园初醒':'星夜如初'} ${icon('star')}</small>
          <h2>${manifest.title} <span>${manifest.englishTitle}</span></h2>
          <p class="plaque">${manifest.plaqueText}</p>
          <p class="night-echo"></p>
          <div class="souvenirs"><button data-do="replay">${garden?'重听独白':'重读这封信'}</button>
            <button data-do="roam">${garden?'重返花园':'重返星夜'}</button>
            <button data-do="replay-film">${icon('film')}重看结局动画</button>
            <button data-do="replay-echo" hidden>${icon('film')}重看回声短片</button>
            <button data-do="postcard">${icon('card')}制作明信片</button><button data-do="home">返回展厅</button></div>
        </section>
        <aside class="insight glass" hidden>${tool('close','close','收起解读')}<small></small><h2></h2><p></p>
          <button data-do="roam">回到我站过的地方</button></aside>
      </section>
      <section class="film-credit" aria-hidden="true">
        ${garden ? '<p class="epigraph">'+MONET.heroQuote+'</p>' : ''}
        <header><h2>${manifest.title.slice(1,-1)}</h2>${icon('star')}<p>${garden?'Claude Monet &nbsp;·&nbsp; 1899':'Vincent van Gogh &nbsp;·&nbsp; 1889'}</p></header>
      </section>
      <button class="skip" data-do="skip">跳过动画</button>
      <dialog class="glass" aria-labelledby="postcard-title">
        ${tool('dismiss','close','收起明信片')}<small>${garden?'GIVERNY　 /　 1899':'SAINT-RÉMY　 /　 1889'}</small><h2 id="postcard-title">旅途记忆明信片</h2>
        <div class="preview"></div>
        <footer><label><input type="checkbox" checked> 保留我的旅人小背影</label>
          <button data-do="download">保存 PNG</button></footer>
      </dialog>
      <dialog class="memory" aria-labelledby="memory-title" aria-describedby="memory-body">
        <div class="examine" aria-hidden="true"></div>
        <article>
          <div class="envelope" aria-hidden="true"><i></i><b></b></div>
          <div class="stationery">
            <small>Saint-Rémy　·　Juin 1889</small>
            <h2 id="memory-title"></h2>
            <p id="memory-body"></p>
            <div class="fold-edge" aria-hidden="true"></div>
          </div>
          <canvas width="128" height="128" aria-hidden="true"></canvas>
        </article>
        <button data-do="fold"><span>合上</span><kbd>F</kbd></button>
      </dialog>
      <dialog class="glass replay-work" aria-labelledby="restart-title" aria-describedby="restart-detail">
        <form method="dialog">
          <small>常 设 展 厅</small>
          <h2 id="restart-title"></h2>
          <p id="restart-detail">这幅画的修复进度、颜料、记忆印章、画外线索和互动记录将清空。另一幅画的进度会保留。</p>
          <footer><button value="cancel" autofocus>保留进度</button><button value="restart">重置并入画</button></footer>
        </form>
      </dialog>`;
    root.querySelectorAll('button:not(.spots button)').forEach(b=>b.classList.add('tactile'));
    this.letter=this.get('.memory');
    this.letter.onclose=()=>{
      if(!this.inspection.id) return;
      this.inspection.id=undefined;
      act('memory-closed');
    };
    const study=this.get('.examine');
    study.onpointerdown=e=>{
      study.setPointerCapture(e.pointerId);
      this.pointer=e.clientX;
    };
    study.onpointermove=e=>{
      if(this.pointer===undefined || !study.hasPointerCapture(e.pointerId)) return;
      this.dragAngle+=(this.pointer-e.clientX)*.011;
      this.pointer=e.clientX;
    };
    study.onlostpointercapture=()=>{this.pointer=undefined;};
    this.letter.oncancel=e=>{ e.preventDefault(); this.foldMemory(); };
    this.letter.onclick=e=>{ if(e.target===this.letter) this.foldMemory(); };
    this.drawer = this.get('dialog');
    this.drawer.onclose=()=>{ if(!this.drawer.open) this.releaseCard(); };
    this.objectiveLabel=this.get('.objective span');
    this.pigmentDots=Array.from(root.querySelectorAll<HTMLElement>('.pigment-dots i'));
    this.guideButton=this.get<HTMLButtonElement>('[data-do=guide]');
    this.sketchTip=this.get('.sketch-tip');
    this.art = this.get('.museum');
    this.frame = this.get('.frame');
    this.lines=this.get('.verses');
    this.monologue=this.get('.monologue');
    this.notes=this.get('.notes');
    this.spots=this.get('.spots');
    this.credit=this.get('.film-credit');
    this.prompt = this.get('.prompt');
    // Keep a short tap on the prompt even while its entrance eases into place.
    this.prompt.onpointerdown=e=>{
      if(e.button===0 && !this.prompt.disabled) this.prompt.setPointerCapture(e.pointerId);
    };
    this.bearing = this.get('.spirit-arc');
    this.seal=this.get('.cb-way');
    this.notices=new NoticeRail(root,this.touch);
    this.message=this.notices.message;
    for(const button of root.querySelectorAll('[data-do=help]')) button.setAttribute('aria-controls','help-panel');
    const fullscreenEnabled=Boolean(document.fullscreenEnabled ||
      (document as unknown as {webkitFullscreenEnabled?: boolean}).webkitFullscreenEnabled);
    for(const btn of root.querySelectorAll<HTMLButtonElement>('[data-do=fullscreen]')) btn.hidden=!fullscreenEnabled;
    this.stick = this.get('.stick');
    this.jump = this.get('.jump');
    this.drawer.querySelector('input')!.addEventListener('change', () => this.renderCard());
    root.onclick=e=>{
      const button = (e.target as Element).closest('button');
      const action = button?.dataset.do;
      if (this.reading) {
        if(action==='skip-story') this.finishStory();
        else this.advanceStory();
        return;
      }
      if (!action) return;
      if(action==='photo' || action.startsWith('spot-')) button.focus({preventScroll:true});
      else if(e.detail) button.blur();
      if(action==='exhibits') {
        this.expandExhibits(button!.getAttribute('aria-expanded')!=='true');
      }
      else if(action.startsWith('exhibit-')) {
        this.expandExhibits(false);
        if(!e.detail) (document.activeElement as HTMLElement)?.blur();
        act(action);
      }
      else if (action==='dismiss-invitation') this.dismissInvitation();
      else if (action==='close-help') this.toggleHelp();
      else if (action==='fold') this.foldMemory();
      else if (action.startsWith('spot-')) this.showSpot(manifest.hotspots[Number(action.slice(5))]);
      else if (action==='close') this.showSpot();
      else if (action==='replay') this.beginStory();
      else if (action==='postcard') { this.resetTouch(); this.renderCard(); this.drawer.showModal(); }
      else if (action==='dismiss') this.drawer.close();
      else if (action==='download' && this.card) downloadCanvasAsPng(this.card,'星夜回廊·'+manifest.title+'-旅途记忆.png');
      else if (action==='roam') act(this.spot?.id ?? 'roam');
      else act(action);
    };
    this.bindTouch(move,jump);
    const describeInput=()=>{
      this.get('.walk-hint span:first-child').textContent=this.touch?'左侧移动，右侧转视角':'WASD 行走　·　拖动或方向键转视角　·　P 拍摄';
      this.get('.walk-hint span:last-child').textContent=(this.touch?'轻点':'点击')+'画作走近，再点入画';
      this.get('.walk-controls').textContent=this.touch?'推动摇杆，拖动画面转身。':'按 WASD 行走，拖动画面或按方向键转身。';
    };
    describeInput();
    let lastTouch=this.touch;
    const syncInput=()=>{
      if(lastTouch===this.touch) return;
      lastTouch=this.touch;
      this.resetTouch();
      describeInput();
      this.notices.setTouch(this.touch);
      this.get('.actions [data-do=interact]').hidden=!this.promptLabel || this.touch;
      if(this.objectiveLabel.parentElement!.classList.contains('seeking-objects')) this.updateSeekLabel();
    };
    const {signal}=this.touchEvents;
    this.touchMedia.addEventListener('change',syncInput,{signal});
    // Edge can update pointer media queries without dispatching change when
    // switching devices. The stick's layout follows the same CSS condition.
    const stickSize=new ResizeObserver(syncInput);
    stickSize.observe(this.stick);
    signal.addEventListener('abort',()=>stickSize.disconnect(),{once:true});
    const menu=this.get('.exhibit-nav');
    window.addEventListener('pointerdown',e=>{
      if(!menu.contains(e.target as Node) && menu.querySelector('[aria-expanded=true]')) this.expandExhibits(false);
    },{signal:this.touchEvents.signal});
    this.setPhase(root.dataset.phase==='prelude' ? 'prelude' : 'gallery');
  }

  private bindTouch(move: (x: number,y: number) => void, jump: (value: boolean) => void) {
    let active:number|undefined, jumping:number|undefined;
    const knob = this.get('.stick i');
    const steer = (e: PointerEvent) => {
      if (active!==e.pointerId || !this.stick.hasPointerCapture(active)) return;
      const box = this.stick.getBoundingClientRect();
      const x = e.clientX - box.left - box.width/2, y = e.clientY - box.top - box.height/2;
      if(!box.width) return;
      const r = box.width*.36, d = Math.max(r,Math.hypot(x,y));
      knob.style.transform = 'translate('+x*r/d+'px,'+y*r/d+'px)';
      move(x/d,y/d);
    };
    this.stick.onpointerdown = e => {
      if (active!==undefined) return;
      active=e.pointerId;
      this.stick.setPointerCapture(active);
      steer(e);
    };
    this.stick.onpointermove = steer;
    this.jump.onpointerdown = e => {
      if(jumping!==undefined) return;
      jumping=e.pointerId;
      this.jump.setPointerCapture(jumping);
      jump(true);
    };
    const release=(id?:number)=>{
      if(active!==undefined && (id===undefined || active===id)) {
        const held=active;
        active=undefined;
        if(this.stick.hasPointerCapture(held)) this.stick.releasePointerCapture(held);
        knob.style.transform='';
        move(0,0);
      }
      if(jumping!==undefined && (id===undefined || jumping===id)) {
        const held=jumping;
        jumping=undefined;
        if(this.jump.hasPointerCapture(held)) this.jump.releasePointerCapture(held);
        jump(false);
      }
    };
    for(const control of [this.stick,this.jump]) {
      control.onpointercancel=control.onlostpointercapture=e=>release(e.pointerId);
    }
    this.resetTouch=()=>release();
    const options={signal:this.touchEvents.signal};
    window.addEventListener('blur',this.resetTouch,options);
    document.addEventListener('visibilitychange',this.resetTouch,options);
  }

  dispose() {
    this.releaseCard();
    this.resetTouch();
    this.touchEvents.abort();
  }

  async primePanels(firstHint:string) {
    // Blink defers rasterization until paint. Layout alone leaves the first
    // composite of the HUD, hotspots and icons on the critical path.
    this.root.inert=true;
    this.hall(true,false);
    this.say(firstHint);
    this.root.classList.add('walking','priming');
    this.showControls(true);
    // Warm the modal compositor as well as the handwriting. Seek past
    // both delays so the moving seal and the text are actually rasterized.
    await document.fonts.load('24px "Long Cang"','镜色铃茶').catch(()=>{});
    const study=this.letter;
    study.dataset.piece='garden';
    study.querySelector('h2')!.textContent=gardenTitles.letter;
    study.querySelector('p')!.textContent=MONET.memories.letter.whisper;
    gardenSeal(study.querySelector('canvas')!.getContext('2d')!,'letter',64,64,58);
    study.querySelector('button span')!.textContent='放回原处';
    study.showModal();
    for(const motion of study.getAnimations({subtree:true})) motion.currentTime=1000;
    this.art.hidden=false;
    await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
    study.close();
    delete study.dataset.piece;
    this.showControls(false);
    this.art.hidden=true;
    this.say('');
    this.root.classList.remove('walking','priming');
    this.root.inert=false;
  }

  setArtwork(source:HTMLImageElement|HTMLCanvasElement) {
    this.artworkSource=source;
    const button=this.get<HTMLButtonElement>('[data-do="postcard"]');
    const toggle=this.drawer.querySelector('input')!;
    button.disabled=true;
    prepareTraveler(this.manifest.id).then(traveler=>{
      this.traveler=traveler;
      if(!traveler) toggle.checked=false;
      toggle.disabled=!traveler;
      button.disabled=false;
    });
  }

  showControls(open:boolean) { this.notices.showControls(open); }

  get memoryOpen() { return this.letter.open; }

  readMemory(id:MemoryId) {
    this.resetTouch();
    this.say('');
    this.setPrompt('');
    this.readTime=this.dragAngle=0;
    Object.assign(this.inspection,{id,turn:0,fold:0,open:0});
    this.letter.dataset.piece=this.garden?'garden':id;
    this.get('.memory button span').textContent=!this.garden && id==='letter' ? '折好信笺' : '放回原处';
    this.get('#memory-title').textContent=(this.garden?gardenTitles:memories)[id];
    const {whisper}=this.manifest.memories[id];
    this.get('#memory-body').textContent=whisper.replace(/。(?=.)|，/,'$&\n');
    const ctx=this.get<HTMLCanvasElement>('.memory canvas').getContext('2d')!;
    ctx.clearRect(0,0,128,128);
    if(this.garden) gardenSeal(ctx,id,64,64,58);
    else drawMemoryStamp(ctx,id,64,64,53,true);
    this.letter.showModal();
    // Drive the sheet, seal, veil and lens with one reversible playhead.
    // Closing half way through a gesture starts at that exact exposure.
    this.motions=this.letter.getAnimations({subtree:true});
    for(const motion of this.motions) {
      motion.pause();
      motion.currentTime=0;
    }
  }

  foldMemory() {
    if(!this.memoryOpen || this.inspection.fold) return;
    this.inspection.fold=performance.now();
    this.act('memory-fold');
  }

  advanceMemory(dt:number) {
    if(!this.memoryOpen) return;
    const view=this.inspection,letter=!this.garden && view.id==='letter';
    const duration=letter ? 1.32 : this.garden ? 1.3 : 1.12;
    const rate=matchMedia('(prefers-reduced-motion:reduce)').matches ? 6 : 1;
    const last=this.readTime;
    this.readTime=MathUtils.clamp(last+Math.min(dt,.05)*rate*(view.fold ? -1.32 : 1),0,duration);
    view.open=MathUtils.smootherstep(this.readTime,0,letter ? 1.13 : .94);
    view.turn=MathUtils.damp(view.turn,this.dragAngle,13,dt);
    if(last!==this.readTime) for(const motion of this.motions) motion.currentTime=this.readTime*1000;
    if(view.fold && !this.readTime) {
      this.motions.length=0;
      this.letter.close();
    }
  }

  confirmReplay(title:string) {
    this.resetTouch();
    const dialog=this.get<HTMLDialogElement>('.replay-work');
    this.get('#restart-title').textContent='重玩'+title+'？';
    dialog.returnValue='';
    return new Promise<boolean>(resolve=>{
      dialog.addEventListener('close',()=>resolve(dialog.returnValue==='restart'),{once:true});
      dialog.showModal();
    });
  }

  inviteBack(garden:boolean,found:number) {
    const place=garden?'睡莲池畔':'《星月夜》中';
    const text=found ? `${place}还有 ${6-found} 件旧物，等你重返画中寻访。` :
      garden ? '睡莲池畔藏着六件旧物。重返画中，寻一寻谁曾来过。' :
        '《星月夜》里还藏着六件旧物。重返画中，探一探它们的来历。';
    this.invitation={garden,text};
    this.invitationTime=0;
  }

  private dismissInvitation() {
    this.invitationTime=this.invitation=undefined;
    this.notices.dismiss();
  }

  get exhibitsOpen() { return this.get('.exhibit-toggle').getAttribute('aria-expanded')==='true'; }

  expandExhibits(open:boolean) {
    const toggle=this.get('.exhibit-toggle');
    toggle.setAttribute('aria-expanded',String(open));
    if(open) this.get('.exhibit[aria-current=true]').focus({preventScroll:true});
    if(!open && this.get('#exhibit-list').contains(document.activeElement) && toggle.offsetWidth)
      toggle.focus({preventScroll:true});
  }

  exhibits(night:JourneyTelemetry,pond:JourneyTelemetry,focus:number,destination?:number) {
    // Two eleven-bit progress records, plus physical focus and walking intent.
    const key=exhibitState(night) | exhibitState(pond)<<11 | focus<<22 | ((destination??-1)+1)<<23;
    if(key===this.exhibitSignature) return;
    const previous=this.exhibitSignature;
    this.exhibitSignature=key;
    [night,pond].forEach((h,i)=>{
      const button=this.get('[data-do=exhibit-'+i+']');
      button.setAttribute('aria-current',String(i===focus));
      button.classList.toggle('enroute',destination===i);
      // Keep the foil and gems mounted when only the walk target changes.
      if(previous!==-1 && !((previous^key) & (0x7ff << (11*i)))) return;
      const title=i?'睡莲与日本桥':'星月夜';
      const seal=h.paintingRestored?'<i class="exhibit-seal"></i>':'';
      const dots=exhibitColors.map(id=>`<i class="swatch${h.pigments.includes(id)?' on':''}"></i>`).join('');
      const stars=h.cluesUnlocked ? '<span class="exhibit-stars">'+Array.from({length:6},(_,j)=>
        `<i class="${h.clueMask>>j&1?'on':''}"></i>`).join('')+'</span>' : '';
      button.setAttribute('aria-label',`走向 0${i+1} ${title}，颜料 ${h.pigments.length}/3`+
        (seal?'，已修复':'')+(stars?`，旧物 ${clueCount(h.clueMask)}/6`:''));
      button.innerHTML=`${rim}<span class="exhibit-name"><b>0${i+1}</b> ${title}${seal}</span>
        <span class="exhibit-progress" aria-hidden="true">${dots}${stars}</span>`;
    });
  }

  hall(near:boolean,returned:boolean,work=this.manifest,complete=false,index=0,played=false,found?:number,paris=false,placeholder=false,closeToArt=near) {
    const key=work.id+near+returned+complete+played+found+paris+placeholder+closeToArt;
    if(key===this.hallStatus) return;
    this.hallStatus=key;
    this.get('.entrance header').hidden=placeholder;
    const garden=work.id===MONET.id;
    this.get('.entrance small').textContent='常 设 展 厅　 /　 '+String(index+1).padStart(2,'0');
    this.get('.entrance h1').innerHTML='星夜回廊<span>：</span><wbr><bdi>'+work.title.slice(1,-1)+'</bdi>';
    this.get('.entrance header p').textContent=complete ?
      found===undefined ? '三色已归画。看完结局动画，再回画廊走走。' :
      `旧物 ${found} / 6` :
      garden ? returned ? '把青还给桥，把粉还给花，把紫还给柳荫。' : '雾还没有散。桥、睡莲和柳荫，各缺了一笔。' :
      returned ? '把蓝还给风，把金还给月亮，把白还给晨星。' : '风停了。月牙、旋涡和晨星，各缺了一笔。';
    this.get('.entrance').classList.toggle('near',closeToArt);
    this.get('.walk-hint').hidden=near;
    this.get('.entry').hidden=!near;
    this.get('.entry-actions [data-do=replay-film]').hidden=!near || !complete;
    this.get('.replay-cg span').textContent=found===undefined?'观看结局动画':'重看结局动画';
    this.get('.entry-actions [data-do=replay-echo]').hidden=!near || !complete || found!==6;
    this.get('[data-do=replay-reply]').hidden=!near || !paris || found!==6;
    this.get('[data-do=restart]').hidden=!near || !played;
    this.get('.entry span').textContent=complete ? '重游画境' : returned ? '执笔补画' : played ? '继续寻色' : '步入画中';
  }

  sketchHint(visible:boolean) {
    this.sketchTip.classList.toggle('lit',visible && !this.touch);
  }

  suggestGuide() {
    if(this.garden) return this.say(this.touch ? '轻点「蜻蜓带路」，漪漪会来接你。' : '按 Q 唤一声漪漪，让蜻蜓带路。',6);
    this.say(this.touch ? '轻点「星灵带路」，曦微会来接你。' : '按 Q，让星灵「曦微」为你带路。',6);
  }

  suggestHome(echo='',title?:string) {
    this.say(echo+(this.touch ? ' 起点光门已开，走入或轻点「返回画廊」。' : ' 起点光门已开，走入或按 G 回画廊补画。'),8,title);
  }

  terraceHint() {
    this.say(this.touch ? '站在上升的光里，松开摇杆，长按跳跃。' : '站在上升的光里，松开移动键，长按空格升至塔尖。',7);
  }

  setProgress(state: WorldEventState,paint:Pigments,goal?:GuideGoal,seeking?:Clue) {
    const count=paint.order.length;
    const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
    for(const dot of this.pigmentDots) {
      const id=dot.dataset.pigment as PigmentId;
      const collected=paint.order.includes(id);
      const newlyLit=collected && !this.litPigments.has(id);
      dot.classList.toggle('lit',collected);
      if(collected) this.litPigments.add(id);
      else this.litPigments.delete(id);
      if(newlyLit && this.pigmentsInitialized && !reduced) {
        this.pulsePigmentDot(dot);
      }
    }
    this.pigmentsInitialized=true;
    const target=paint.palette.find(p=>p.id===goal);
    const task=state.vortexRestored ? (this.garden?'花园已苏醒':'星夜已完整') : paint.full ? '回画廊，补上三笔' :
      target ? `随${this.manifest.guideSpirit.name}去${target.place} · ${target.name}` : '找回三笔';
    const {cluesUnlocked,clueMask}=this.telemetry;
    const seekingObjects=cluesUnlocked && clueMask!==63;
    this.get('.objective b').textContent=seekingObjects ? `旧物 ${clueCount(clueMask)} / 6` : `${count} / 3`;
    if(seekingObjects) this.updateSeekLabel();
    else this.objectiveLabel.textContent=task;
    this.objectiveLabel.parentElement!.classList.toggle('seeking-objects',seekingObjects);
    this.get('.actions [data-do=home]').hidden=false;
    this.setSeeking(seeking);
    this.get('.borrow').hidden=!state.wellRestored;
    this.root.querySelectorAll<HTMLElement>('.star-help').forEach(el=>el.hidden=!state.wellRestored);
    this.jump.setAttribute('aria-label','跳跃，长按飞翔');
  }

  private clearSeal() {
    this.seal.hidden=this.bearing.hidden=true;
    this.seal.className='cb-way';
    this.seal.style.removeProperty('transform');
    this.seal.querySelector('path')!.removeAttribute('d');
    this.seal.lastElementChild!.textContent='';
    this.root.classList.remove('cb-seeking');
  }

  private updateSeekLabel() {
    this.objectiveLabel.textContent=this.garden && this.telemetry.discoveredMemories.length<memoryIds.length
      ? this.touch?' · 画外线索':' · 按 J 寻踪'
      : this.touch?' · 轻点「寻旧物」':' · 按 Q 寻踪';
  }

  setSeeking(clue?:Clue) {
    const h=this.telemetry, seek=h.cluesUnlocked && h.clueMask!==63 && this.phase==='free_roam';
    const memories=this.garden && h.discoveredMemories.length<memoryIds.length;
    const button=this.get('[data-do=guide]');
    button.hidden=!seek && h.pigments.length===3 && !memories;
    button.querySelector('span')!.textContent=seek ? clue?'收起寻踪':memories?'寻记忆':'寻旧物' : this.manifest.guideSpirit.actionLabel;
    button.setAttribute('aria-pressed',String(!!clue));
    if(this.garden && seek) {
      this.get('dl:not(.touch-note) dd.seek-help').textContent=memories?
        '按 Q 随漪漪寻记忆。按 J 在星图中指定旧物，按 Q 收起寻踪。':'按 Q 寻最近的旧物，再按收起。按 J 可在星图中指定一件。';
      this.get('.touch-note dt.seek-help').textContent=memories?'寻记忆':'寻旧物';
      this.get('.touch-note dd.seek-help').textContent=memories?'跟随漪漪寻找记忆。找旧物时在「画外线索」中点选印记。':'轻点寻最近的一件，或在「画外线索」中点选一枚印记。';
    }
    this.root.querySelectorAll<HTMLElement>('.seek-help').forEach(el=>el.hidden=!seek);
    this.root.querySelectorAll<HTMLElement>('.guide-help').forEach(el=>el.hidden=seek);
    this.clearSeal();
    if(clue) {
      this.root.classList.add('cb-seeking');
      this.seal.querySelector('path')!.setAttribute('d',clue.icon);
    }
  }

  explainStar() {
    const key=this.touch ? '轻点「抛星星」' : '按 R 抛星星';
    this.say(`石井赠你一颗星。${key}，沿途染色，也能逗猫、打水漂、点亮窗户。`,7);
  }

  private pulsePigmentDot(dot:HTMLElement) {
    if(typeof dot.animate!=='function') return;
    dot.animate(
      [{transform:'scale(.75)'},{transform:'scale(1.65)',offset:.42},{transform:'scale(1)'}],
      {duration:620,easing:'cubic-bezier(.22,1.18,.36,1)'},
    );
  }

  prepaintPickup(active:boolean) {
    const first=this.pigmentDots[0];
    if(first) first.classList.toggle('lit',active);
    this.get('.actions [data-do=home]').hidden=!active;
  }

  celebratePigment(id:PigmentId) {
    const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
    const dot=this.pigmentDots.find(el=>el.dataset.pigment===id);
    if(dot) {
      dot.classList.add('lit');
      this.litPigments.add(id);
      if(!reduced) this.pulsePigmentDot(dot);
    }
  }

  setGuideNudge(active:boolean) {
    this.guideButton.classList.toggle('nudge',active);
  }

  showFlightHint() {
    const text=this.touch ? '空中长按跳跃键，即可展翼滑翔。' : '空中长按空格，即可展翼滑翔。';
    this.flightHintText=text;
    if(this.notices?.busy || (this.messageTime>0 && this.messageTitle)) {
      this.say(text,4.5);
      return;
    }
    this.messages.length=0;
    this.messageGap=0;
    this.message.textContent=text;
    this.messageTime=4.5;
    this.messageTitle=undefined;
    this.message.classList.add('show');
    this.notices?.displayMessage();
  }

  clearFlightHint() {
    if(!this.flightHintText) return;
    const hint=this.flightHintText;
    this.flightHintText='';
    if(this.message.textContent===hint && !this.messageTitle) {
      this.fadeMessage();
    } else {
      const idx=this.messages.findIndex(m=>m.text===hint && !m.title);
      if(idx>=0) this.messages.splice(idx,1);
    }
  }

  setPhase(phase: DisplayPhase) {
    const from=this.phase;
    this.phase = phase;
    this.expandExhibits(false);
    this.dismissInvitation();
    this.notices.reset();
    this.hallStatus='';
    this.setGuideNudge(false);
    this.flightHintText='';
    this.root.dataset.phase = phase;
    this.root.classList.toggle('walking',['exploring','free_roam'].includes(phase));
    this.resetTouch();
    this.setHelp(false);
    this.showControls(false);
    this.setPrompt('');
    this.clearSeal();
    this.say('');
    // Wait until the HUD has a painted, transparent caption before the
    // first fade-in. The HUD itself was display:none during the passage.
    if(phase==='exploring' || phase==='free_roam') this.messageGap=.16;
    this.art.hidden = phase!=='appreciation';
    this.showSpot();
    if(phase==='restoring' || phase==='ending_cg' || phase==='appreciation') {
      void loadPostcardRenderer(this.garden);
    }
    if(phase==='ending_cg') {
      this.filmComplete=false;
      this.credit.classList.remove('final');
      this.credit.setAttribute('aria-hidden','false');
    }
    if (phase==='appreciation') {
      this.get('.souvenirs [data-do=replay-echo]').hidden=!this.telemetry.cluesUnlocked || this.telemetry.clueMask!==63;
      this.get('.night-echo').textContent=this.garden ? gardenEcho(this.telemetry) : nightEcho(this.telemetry);
      this.unfold=this.filmComplete ? 0 : 2;
      this.filmComplete=false;
      this.awaitingStory=from==='ending_cg';
      this.setPanel(!this.awaitingStory);
      if(this.awaitingStory && this.unfold>=1.8) this.beginStory();
    } else {
      // Composite the two text runs during restoration. This primes the
      // actual font and shadow raster, which document.fonts.load alone
      // cannot do. Keep that layer alive until the final exposure.
      const prime=this.garden && (phase==='restoring' || phase==='ending_cg');
      if(prime) this.credit.style.setProperty('--height',100*this.gate(innerWidth/innerHeight,1).height+'vh');
      this.credit.style.opacity=prime?'.004':'0';
      this.credit.style.setProperty('--plate',prime?'1':'0');
      if(phase!=='ending_cg') this.credit.setAttribute('aria-hidden','true');
    }

  }

  // A replayed finale returns to the already-opened museum notes without
  // showing the arrival unfold or the monologue a second time.
  returnFromReplay() {
    this.unfold=2;
    this.filmComplete=false;
    this.awaitingStory=false;
    this.finishStory();
  }

  setQuality(quality:Quality) {
    for(const b of this.root.querySelectorAll<HTMLButtonElement>('.quality button'))
      b.setAttribute('aria-pressed',String(b.dataset.do===quality));
  }

  get helpOpen() { return !this.get('.help').hidden; }
  trapHelpTab(e:KeyboardEvent) {
    const nodes=Array.from(this.get('.help').querySelectorAll<HTMLElement>('button:enabled,summary,a[href]'))
      .filter(el=>el.getClientRects().length && getComputedStyle(el).visibility==='visible');
    const i=nodes.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    const next=i<0 ? (e.shiftKey?nodes.length-1:0) : (i+(e.shiftKey?-1:1)+nodes.length)%nodes.length;
    nodes[next]?.focus();
  }
  toggleHelp() { this.setHelp(!this.helpOpen); }
  private helpLauncher=false;
  private setHelp(open:boolean) {
    const help=this.get('.help');
    const toggle=this.get(this.phase==='gallery'?'.entrance [data-do=help]':'.hud [data-do=help]');
    const restore=help.contains(document.activeElement);
    help.hidden=!open;
    for(const b of this.root.querySelectorAll('[data-do=help]')) b.setAttribute('aria-expanded',String(open));
    if(open) {
      help.scrollTop=0;
      this.helpLauncher=document.activeElement===toggle;
      this.resetTouch();
      this.get('[data-do=close-help]').focus();
    } else if(restore) {
      // Only return focus to a keyboard launcher. A hotkey shouldn't
      // strand Space on the help button instead of jumping.
      if(this.helpLauncher) toggle.focus({preventScroll:true});
      else (document.activeElement as HTMLElement)?.blur();
    }
  }
  setMuted(muted: boolean) {
    for(const btn of this.root.querySelectorAll<HTMLButtonElement>('[data-do=audio]')) {
      btn.innerHTML = icon(muted ? 'mute' : 'sound');
      btn.title = muted ? '开启声音 · M' : '关闭声音 · M';
      btn.setAttribute('aria-label',btn.title);
      btn.setAttribute('aria-pressed',String(muted));
    }
  }
  setFullscreen(active: boolean): void {
    for(const btn of this.root.querySelectorAll<HTMLButtonElement>('[data-do=fullscreen]')) {
      btn.innerHTML = icon(active ? 'fullscreen-exit' : 'fullscreen');
      btn.title = active ? '退出全屏 · Esc / Shift+F' : '全屏显示 · Shift+F';
      btn.setAttribute('aria-label',btn.title);
      btn.setAttribute('aria-pressed',String(active));
    }
  }
  pointSpirit(camera:PerspectiveCamera,point?:Vector3,origin?:Vector3,metres=0,ready=false) {
    if(this.seal && (!point || !origin)) this.seal.hidden=true;
    if(!point) {
      if(!this.bearing.hidden) this.bearing.hidden=true;
      return;
    }
    // Keep homogeneous coordinates so crossing behind the camera never
    // mirrors the bearing or divides by a near-zero depth.
    const v=this.clip.set(point.x,point.y,point.z,1)
      .applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    if(origin) {
      // In third person a point behind the walker can still project at the
      // centre of the screen. Use the walker's heading for the turn cue.
      const m=camera.matrixWorld.elements,dx=point.x-origin.x,dz=point.z-origin.z;
      const side=dx*m[0]+dz*m[2],back=dx*m[8]+dz*m[10];
      const w=innerWidth/2,h=innerHeight/2;
      const turn=!ready && (back>0 || Math.abs(v.x)>.92*v.w);
      const sign=side<0?-1:1;
      const x=turn ? sign*(w-66) : MathUtils.clamp(w*v.x/Math.max(.01,v.w),62-w,w-62);
      const top=Math.max(104,this.notices.bottom+86);
      const y=turn ? 0 : MathUtils.clamp(-h*v.y/Math.max(.01,v.w)-26,Math.min(top-h,h-78),h-78);
      const label=ready ? '在此' : (turn ? (sign<0?'左转 · ':'右转 · ') : '')+Math.ceil(metres)+' 米';
      const caption=this.seal.lastElementChild!;
      if(caption.textContent!==label) caption.textContent=label;
      this.seal.hidden=false;
      this.seal.classList.toggle('turn',turn);
      this.seal.classList.toggle('here',ready);
      this.seal.style.transform=`translate(${x}px,${y}px)`;
      this.bearing.hidden=!turn;
      if(turn) this.bearing.style.transform=`translateX(${sign*(w-19)}px) rotate(${sign*90}deg)`;
      return;
    }
    this.bearing.hidden=Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<=v.w;
    if(this.bearing.hidden) return;
    const w=innerWidth/2,h=innerHeight/2;
    const x=v.x*w,y=Math.abs(x)+Math.abs(v.y*h)<.001 ? 1 : -v.y*h;
    const scale=1/Math.max(Math.abs(x)/Math.max(1,w-24),Math.abs(y)/Math.max(1,h-24));
    this.bearing.style.transform=`translate(${x*scale}px,${y*scale}px) rotate(${Math.atan2(x,-y)}rad)`;
  }
  setPrompt(label:string,clue=false) {
    if(this.promptLabel===label) return;
    this.promptLabel=label;
    this.prompt.classList.toggle('cb-prompt',clue);
    if(label) this.prompt.lastElementChild!.textContent=label;
    this.prompt.disabled=!label;
    this.get('.actions [data-do=interact]').hidden=!label || this.touch;
  }
  say(text:string,duration=5,title?:string) {
    // A new action supersedes stale instructions. Within the same cue,
    // show one sentence at a time and keep its text intact until it fades.
    const lines=text.split(/\n+|(?<=[。！？])(?=\s*[^\s」』])/u).map(s=>s.trim()).filter(Boolean);
    // A short ambient reaction must not cut off a newly collected colour.
    const pending=this.messages[0];
    this.messages.length=0;
    if(lines.length && !title && pending?.title) this.messages.push(pending);
    if(!lines.length) {
      this.messageTime=this.messageGap=0;
      this.message.classList.remove('show');
      this.message.textContent='';
      this.messageTitle=undefined;
      this.notices?.displayMessage();
      return;
    }
    for(const line of lines) {
      const seconds=lines.length===1 ? duration : Math.max(duration/lines.length,2.12+line.length*.105);
      this.messages.push({text:line,duration:seconds,title});
      title=undefined;
    }
    if(this.notices?.busy || this.messageTime>0 && this.messageTitle && !this.messages[0].title) return;
    if(this.messageTime>0) {
      if(this.message.textContent===lines[0]) {
        this.messageTime=this.messages.shift()!.duration;
        return;
      }
      this.fadeMessage();
    } else if(!this.messageGap) this.nextMessage();
  }

  private fadeMessage() {
    this.messageTime=0;
    this.message.classList.remove('show');
    this.messageGap=.8; // Fade, then a short breath before the next cue.
  }

  private nextMessage() {
    const line=this.messages.shift();
    this.message.textContent=line?.text??'';
    this.messageTime=line?.duration??0;
    this.message.classList.toggle('show',!!line);
    this.messageTitle=line?.title;
    this.notices?.displayMessage(line?.title);
  }

  film(frame: FilmFrame) {
    this.filmComplete=frame.done;
    this.credit.classList.toggle('final',frame.time>=(this.garden?monetCues.dry:filmCues.dry));
    if(frame.plaque===0) return;
    if(this.garden) {
      // Only the compositor's opacity changes. Keep the calligraphy at
      // integral raster scale through the fade and museum hand-off.
      this.credit.style.opacity=String(Math.max(.004,frame.plaque));
      return;
    }
    const gate=this.gate(innerWidth/innerHeight,1);
    this.credit.style.setProperty('--height',100*gate.height+'vh');
    this.credit.style.opacity='1';
    this.credit.style.setProperty('--plate',String(frame.plaque));
  }

  resize() {
    this.notices.resize();
    if(this.garden && this.phase==='ending_cg')
      this.credit.style.setProperty('--height',100*this.gate(innerWidth/innerHeight,1).height+'vh');
    if(this.phase!=='appreciation') return;
    this.bounds=this.frame.getBoundingClientRect();
    this.unfoldMuseum();
  }

  private photoMat=false;
  fitPhoto(framed:boolean) {
    this.photoMat=framed;
    this.resize();
  }

  private unfoldMuseum() {
    const box=this.bounds;
    if(!box || box.width<=0 || box.height<=0) return;
    // The frame is drawn by the film lens. DOM hotspots sit in their final
    // layout, inert until the projection arrives. No full-canvas copy.
    const t=Math.min(1,Math.max(0,(this.unfold-.26)/1.54));
    const u=t*t*t*(10+t*(-15+6*t));
    const gate=this.gate(innerWidth/innerHeight,1);
    const w=box.width/innerWidth,h=box.height/innerHeight;
    this.placement.set(.5+u*(box.left/innerWidth+.5*w-.5),
      .5-u*(box.top/innerHeight+.5*h-.5),w*(gate.width/w)**(1-u),h*(gate.height/h)**(1-u));
    if(this.root.inert) {
      // Centre the original painting in the opening above the signature.
      const scale=this.photoMat ? .94 : 1;
      const shift=this.photoMat ? .04*Math.min(1,innerWidth/innerHeight) : 0;
      this.placement.set(.5,.5+shift,gate.width*scale,gate.height*scale);
    }
    this.moved=true;
    this.art.classList.toggle('arriving',t<1);
    this.art.style.setProperty('--labels',String(Math.max(0,(u-.55)/.45)));
    this.art.inert=u<.77 && !this.reading;
    const fade=Math.min(1,this.unfold/.63);
    this.credit.style.opacity=String(1-fade*fade*(3-2*fade));
    if(fade===1) this.credit.setAttribute('aria-hidden','true');
  }

  takePaintingPlacement(force=false) {
    if(!force && !this.moved) return;
    this.moved=false;
    return this.placement;
  }

  private spotLauncher?:HTMLElement;
  private showSpot(spot?: HotspotInfo) {
    this.spot = spot;
    this.get('.insight').hidden = !spot;
    if(!spot) {
      this.spotLauncher?.focus({preventScroll:true});
      this.spotLauncher=undefined;
      return;
    }
    this.spotLauncher=document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    this.get('.insight [data-do=close]').focus({preventScroll:true});
    this.get('.insight small').textContent = spot.subtitle;
    this.get('.insight h2').textContent = spot.title;
    this.get('.insight p').textContent = spot.insight;
  }

  escape() {
    if (this.drawer.open) this.drawer.close();
    else if (this.reading || this.awaitingStory) this.finishStory();
    else if (this.spot) this.showSpot();
  }

  get reading() { return this.storyIndex>=0 || this.awaitingStory; }

  private setPanel(open:boolean) {
    this.art.classList.toggle('reading',!open);
    this.notes.inert=this.spots.inert=!open;
    this.monologue.hidden=open || this.awaitingStory;
    this.resize();
  }

  private beginStory() {
    this.awaitingStory=false;
    this.showSpot();
    this.setPanel(false);
    this.lines.replaceChildren();
    this.art.classList.toggle('has-letter',this.telemetry.discoveredMemories.includes('letter'));
    this.showLine(0);
  }

  private showLine(index:number) {
    if(index>=this.story.length) { this.finishStory(); return; }
    this.storyIndex=index;
    this.storyTime=0;
    const line=this.story[index];
    this.art.dataset.cue=line.cue ?? '';
    this.storySound(line.act===2,line.cue==='village');
    if(!index || this.story[index-1].act!==line.act) {
      this.lines.replaceChildren();
      const act=this.manifest.monologue[line.act];
      this.get('.stanza small').textContent=act.title;
      this.monologue.classList.remove('closing-act');
    }
    const text=document.createElement('p');
    const glyphs=Array.from(line.text);
    const step=Math.min(.104,.88/Math.max(1,glyphs.length-1));
    glyphs.forEach((glyph,i)=>{
      const ink=document.createElement('span');
      ink.textContent=glyph;
      ink.style.animationDelay=i*step+'s';
      text.append(ink);
    });
    this.lines.append(text);
    // Fill three lines before lifting the older writing out of the light.
    const lift=Math.max(0,this.lines.childElementCount-3);
    this.lines.style.setProperty('--lift',(-100*lift)+'%');
  }

  advanceStory() {
    if(!this.reading) return;
    if(this.awaitingStory) return this.beginStory();
    this.showLine(this.storyIndex+1);
  }

  private finishStory() {
    this.paintingLight.set(0,0,0,0);
    this.storyIndex=-1;
    this.awaitingStory=false;
    this.storySound(false,false);
    this.lines.replaceChildren();
    delete this.art.dataset.cue;
    this.setPanel(true);
  }

  // A sentence can relight a detail in the same projected canvas. Stop
  // drawing again once the light goes out, including after manual advances.
  private illuminateLine() {
    const light=this.paintingLight, line=this.story[this.storyIndex];
    if(!line?.cue && !light.lengthSq()) return;
    const found=this.telemetry.discoveredMemories;
    const wave=line ? Math.sin(Math.PI*Math.min(1,this.storyTime/line.seconds))**2 : 0;
    const village=line?.cue==='village';
    light.set(line?.cue==='star' ? wave : 0,
      village || (line?.cue==='home' && found.includes('paper_house')) ? wave : 0,
      village && found.includes('cobalt') ? wave : 0,
      line?.cue==='spire' && found.includes('windmill') ? wave : 0);
    this.moved=true;
  }

  private releaseCard() {
    ++this.cardToken;
    if(this.card) {
      this.card.width=this.card.height=0;
      this.card.remove();
      this.card=undefined;
    }
  }

  private renderCard() {
    this.releaseCard();
    const token=++this.cardToken;
    const options:PostcardOptions={manifest:this.manifest,telemetry:this.telemetry,
      artwork:this.artworkSource,
      traveler:this.drawer.querySelector('input')!.checked ? this.traveler : undefined};
    const ready=this.garden ? monetCardFn : starryCardFn;
    if(ready) {
      this.card=ready(options);
      this.get('.preview').replaceChildren(this.card);
      return;
    }
    void loadPostcardRenderer(this.garden).then(render=>{
      if(token!==this.cardToken || !this.drawer.isConnected) return;
      this.card=render(options);
      this.get('.preview').replaceChildren(this.card);
    });
  }

  update(dt: number) {
    if(this.invitation && this.invitationTime!==undefined && !document.hidden && !this.root.inert &&
      !this.root.querySelector('dialog[open]') && !this.notices.obscured) {
      const before=this.invitationTime;
      this.invitationTime+=dt;
      if(before<1 && this.invitationTime>=1) this.notices.invite(this.invitation.garden,this.invitation.text);
      if(this.invitationTime>=9) this.dismissInvitation();
    }
    if(this.phase==='appreciation' && this.unfold<1.8) {
      this.unfold=Math.min(1.8,this.unfold+dt);
      this.unfoldMuseum();
      if(this.awaitingStory && this.unfold>=1.8) this.beginStory();
    } else if(this.reading) {
      this.storyTime+=dt;
      const line=this.story[this.storyIndex];
      const endOfAct=this.story[this.storyIndex+1]?.act!==line.act;
      const fadeAt=line.seconds-.48;
      if(endOfAct && this.storyTime-dt<fadeAt && this.storyTime>=fadeAt) {
        this.monologue.classList.add('closing-act');
      }
      if(this.storyTime>=line.seconds) {
        const remainder=this.storyTime-line.seconds;
        this.showLine(this.storyIndex+1);
        this.storyTime=Math.min(.1,remainder);
      }
      this.illuminateLine();
    }
    if(this.helpOpen || this.root.inert || this.notices?.busy || this.notices?.obscured) return;
    if(this.messageGap>0) {
      this.messageGap=Math.max(0,this.messageGap-dt);
      if(!this.messageGap) this.nextMessage();
    } else if(this.messageTime>0) {
      if((this.messageTime-=dt)<=0) this.fadeMessage();
    } else if(this.messages.length) this.nextMessage();
    else this.notices?.rest();
  }
}
