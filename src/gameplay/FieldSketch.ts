import {Group,MathUtils,Matrix4,Mesh,PerspectiveCamera,Quaternion,Scene,ShaderMaterial,Vector3,WebGLRenderer,WebGLRenderTarget} from 'three';
import {makePaper} from './SketchPaper';
import {exposureHeight,exposureWidth,passes,progressSteps,planSketch} from './SketchPlan';
import type {TravelerPerformance} from './TravelerPerformance';

const {sin,PI}=Math;
const {smoothstep,clamp,lerp}=MathUtils;
const pulse=(t:number,a:number,b:number,c:number,d:number)=>smoothstep(t,a,b)*(1-smoothstep(t,c,d));
const idleDelay=5.45;
const start=[3.81,10.55,19.12],end=[7.98,16.57,25.23];
const fallback=planSketch();

// A short dry-brush wipe draws the kit out from the grip at the hip.
// Keep the dye and passage uniforms shared with the rest of the costume.
function revealMaterial(mesh:Mesh,coordinate:string) {
  const original=mesh.material as ShaderMaterial;
  const material=original.clone();
  material.uniforms={...original.uniforms,unfold:{value:0}};
  material.fragmentShader='uniform float unfold;\n'+original.fragmentShader.replace('clipTraveler();',`
    clipTraveler();
    float edgeOfPaint=${coordinate}+.008*sin(local.y*537.+local.x*131.);
    if(edgeOfPaint>unfold) discard;
    if(edgeOfPaint>unfold-.026) { gl_FragColor=vec4(1.,.71,.24,1.); return; }
  `);
  mesh.material=material;
  return material.uniforms.unfold;
}

export class FieldSketch {
  private readonly target=new WebGLRenderTarget(exposureWidth,exposureHeight);
  private readonly closeUp=new PerspectiveCamera(57,1.42,.018,460);
  private readonly eye=new PerspectiveCamera(54,exposureWidth/exposureHeight,.055,460);
  private plan=fallback;
  private readonly paper=makePaper(this.target.texture,this.plan);
  private readonly grip=new Vector3();
  private readonly point=new Vector3();
  private readonly aim=new Vector3();
  private readonly axis=new Vector3();
  private readonly tmp=new Vector3();
  private readonly normal=new Vector3();
  private readonly basis=new Matrix4();
  private readonly rotation=new Quaternion();
  private readonly forearm=new Vector3();
  private readonly idleArm=new Quaternion();
  private readonly idleElbow=new Quaternion();
  private readonly frame=new Quaternion();
  private readonly lastPose=[new Quaternion(),new Quaternion(),new Quaternion(),new Quaternion()];
  private readonly boardEdge;
  private readonly brushEdge;
  private dt=0;
  private waiting=0;
  private age=0;
  private retract=0;
  private pending=false;
  private weight=0;
  private page=0;
  sighting=0;
  detail=false;
  view(view:PerspectiveCamera,_body:Group) {
    if(!this.detail || !this.ready) return view;
    const camera=this.closeUp;
    if(camera.aspect!==view.aspect) {
      camera.aspect=view.aspect;
      camera.zoom=Math.min(1,view.aspect/1.42);
      camera.updateProjectionMatrix();
    }
    this.board.getWorldPosition(this.point);
    this.board.getWorldQuaternion(this.rotation);
    camera.position.set(-.184,.046,.414).applyQuaternion(this.rotation).add(this.point);
    camera.up.set(0,1,0).applyQuaternion(this.rotation);
    camera.lookAt(this.point);
    camera.updateMatrixWorld();
    return camera;
  }

  get active() {return this.weight>0;}
  get ready() {return !this.retract && this.framing>=.99;}
  get framing() {return this.weight*smoothstep(this.age,.63,1.34);}

  constructor(private board:Mesh,private brush:Mesh,private wrists:((weight:number)=>void)[]) {
    this.boardEdge=revealMaterial(board,'(local.x+.204)/.408');
    this.brushEdge=revealMaterial(brush,'abs(local.y-.031)*4.6');
    this.board.add(this.paper);
    this.reset();
  }
  dispose() {this.page++;this.target.dispose();}

  reset() {
    this.detail=false;
    for(const fit of this.wrists)fit(0);
    this.waiting=this.age=this.retract=this.weight=0;
    this.pending=false;
    this.page++;
    const u=this.paper.material.uniforms;
    u.progress.value=u.cursor.value=0;
    u.glint.value=-1;
    this.board.visible=this.brush.visible=false;
  }
  cancel() {
    this.detail=false;
    this.waiting=0;
    this.pending=false;
    if(this.active && !this.retract) this.retract=.001;
  }

  update(dt:number,quiet:boolean) {
    this.dt=dt;
    if(!quiet) this.cancel();
    if(this.retract) {
      this.retract+=dt;
      if(this.retract>=.34) this.reset();
    } else if(quiet) {
      this.waiting+=dt;
      if(this.waiting>idleDelay) {
        if(!this.age) this.pending=true;
        this.age=this.waiting-idleDelay;
      }
    }
    this.weight=smoothstep(this.age,0,.45)*(1-smoothstep(this.retract,.161,.335));
  }

  capture(renderer:WebGLRenderer,scene:Scene,visitor:Group,body:Group,place:"hall"|"garden"|"night") {
    if(!this.pending) return;
    this.pending=false;
    const pitch=place==='hall' ? .218 : place==='garden' ? -.055 : .186;
    const u=this.paper.material.uniforms;
    u.foliage.value=+(place==='garden');
    const eye=this.eye;
    eye.position.copy(body.position);
    eye.position.y+=1.53;
    eye.rotation.set(pitch,body.rotation.y,0,'YXZ');
    eye.updateMatrixWorld();
    this.expose(renderer,scene,visitor,eye);
    const page=++this.page;
    const install=(plan:typeof fallback)=>{
      this.plan=plan;
      u.marks.value=plan.paths;
      u.styles.value=plan.styles;
    };
    install(fallback);
    // Only read the single exposure, asynchronously. Never replace paths
    // after dipping the brush or after a teleport, abort or scene change.
    if(renderer.readRenderTargetPixelsAsync) {
      const bytes=new Uint8Array(exposureWidth*exposureHeight*4);
      renderer.readRenderTargetPixelsAsync(this.target,0,0,exposureWidth,exposureHeight,bytes).then(()=>{
        if(page===this.page && !this.retract && this.age<2.85) install(planSketch(bytes));
      }).catch(()=>{ /* Keep the non-raster fallback on context loss. */ });
    }
  }

  expose(renderer:WebGLRenderer,scene:Scene,visitor:Group,eye:PerspectiveCamera) {
    // At gallery warm-up the kit is folded away. Compile both colour
    // variants before the first stop, including the hidden paper.
    if(!this.age && renderer.compile) {
      renderer.compile(this.board,eye,scene);
      renderer.compile(this.brush,eye,scene);
    }
    const previous=renderer.getRenderTarget(),visible=visitor.visible;
    try {
      visitor.visible=false;
      renderer.setRenderTarget(this.target);
      if(!this.age && renderer.compile) {
        renderer.compile(this.board,eye,scene);
        renderer.compile(this.brush,eye,scene);
      }
      renderer.render(scene,eye);
    } finally {
      renderer.setRenderTarget(previous);
      visitor.visible=visible;
    }
  }

  // Move the wet edge only during contact. On the return arc leave the
  // preceding stroke fully drawn and the next one completely dry.
  private mark(round:number,t:number) {
    const {plan,point,tmp}=this;
    const first=passes[round],last=passes[round+1];
    const phase=clamp((t-start[round])/(end[round]-start[round]),0,1);
    let i=first;
    while(i+1<last && phase>=plan.timing[i]) i++;
    const prev=i===first?0:plan.timing[i-1];
    const f=(phase-prev)/(plan.timing[i]-prev);
    const contact=i+1===last?1:i<8?.68:i<22?.57:.43;
    const drag=smoothstep(f,0,contact);
    const lift=f>contact?smoothstep(f,contact,1):0;
    plan.point(i,drag,point);
    if(i+1<last) point.lerp(plan.point(i+1,0,tmp),lift);
    point.z+=.041*sin(PI*lift);
    const u=this.paper.material.uniforms;
    u.cursor.value=i+drag;
    u.progress.value=lerp(progressSteps[round],progressSteps[round+1],(i+drag-first)/(last-first));
    u.glint.value=t>=start[round]&&t<end[round]&&!lift&&!this.retract?i:-1;
  }

  pose(motion:TravelerPerformance,left:Group,right:Group,l:Group,r:Group,head:Group) {
    const joints=[left,right,l,r];
    const {board,brush,grip,point,axis,aim,tmp,normal,weight:w,age:t,retract}=this;
    this.sighting=0;
    const holding=w>.999;
    for(const forearm of [l,r]){
      forearm.children[0].visible=!holding;
      forearm.children[1].visible=holding;
    }
    board.visible=brush.visible=holding;
    if(!this.active && !retract) {
      for(let i=0;i<4;i++) this.lastPose[i].copy(joints[i].quaternion);
      return;
    }
    const round=t<end[0]+1.53?0:t<end[1]+1.53?1:2;
    const a=start[round],b=end[round];
    const finished=Math.max(0,t-b);
    const review=(t-end[2])%7;
    const sight=pulse(t,1.18,1.95,2.64,3.19)+(t>26?pulse(review,3.1,3.96,4.97,5.83):0);
    this.sighting=sight*w;
    const inspect=round<2 ? pulse(finished,.12,.68,.98,1.53) :
      t>b?pulse(review,.14,.88,2.36,3.09):0;
    const dip=pulse(t,a-.95,a-.54,a-.42,a);
    const work=pulse(t,a-1.03,a-.59,b,b+.56);
    const entry=smoothstep(t,.55,1.33);
    const open=smoothstep(t,.45,.94)*(1-smoothstep(retract,.036,.161));
    this.paper.material.uniforms.unfold.value=this.boardEdge.value=this.brushEdge.value=lerp(-.09,1.12,open);
    const lean=entry*(1-sight);
    head.rotation.x+=w*(.041*sight-.302*lean+.124*inspect+.038*inspect*sin(8*t));
    head.rotation.y+=w*(.082*lean-.19*sight+.044*sin(t*2.1));
    head.rotation.z+=w*(.107*sight-.129*inspect+.024*sin(t*2.7));

    const low=Math.max(1-entry,smoothstep(retract,.055,.27));
    board.rotation.set(-1.41+.72*inspect+.022*sin(t*2.3),.112-.048*inspect,-.057+.019*sin(3*t),'YXZ');
    // Keep the working plane shallow enough to clear the brush heel.
    board.position.set(.031-.057*sight-.093*low,.232-.065*sight+.092*inspect+.006*sin(2.7*t)-.081*low,
      -.496-.053*inspect+.017*sight+.018*low);
    grip.set(-.218,-.233,-.069).applyQuaternion(board.quaternion).add(board.position);
    motion.reach(left,l,w,grip.x,grip.y,grip.z,-1,-2.2,.12,.28,.227);

    this.mark(round,t);
    point.lerp(tmp.set(.003+.046*this.plan.wells[round],-.166,.025),dip);
    point.z+=.052*sin(PI*dip)+.092*(1-work)+.052*work*smoothstep(retract,0,.09);
    point.applyQuaternion(board.quaternion).add(board.position);
    // Lift away from the paper before moving out to the side.
    const travel=1-work;
    const restX=.362+.026*sin(t*2.3);
    point.lerp(tmp.set(restX,.35+.036*sin(t*3.1),-.386),travel);
    point.lerp(tmp.set(.153+.006*sin(3*t),.716+.002*sin(4*t),-.61),sight);
    point.lerp(tmp.set(.391,.169,-.334),1-entry);
    point.lerp(tmp.set(.318,.353,-.409),.65*smoothstep(retract,0,.196));
    // Treat the elbow, grip and nib as one bent link. Solve the shoulder
    // and elbow against its chord before choosing the roll of the hand.
    const {forearm,frame,basis}=this;
    // Brush-space wrist to knuckles, with a small extension and a slow
    // pulse. The wrist sits at (79,10,0) mm and the nib at (0,190,0).
    forearm.set(-.68,.66,-.63+.035*sin(4*t)).normalize();
    axis.set(-.079,.18,0).addScaledVector(forearm,.227);
    const length=axis.length();
    axis.normalize();
    normal.set(.23,-.22,-1);
    aim.crossVectors(normal,axis).normalize();
    normal.crossVectors(axis,aim);
    frame.setFromRotationMatrix(basis.makeBasis(aim,normal,axis)).invert();
    const idleArm=this.idleArm.copy(right.quaternion),idleElbow=this.idleElbow.copy(r.quaternion);
    motion.reach(right,r,1,point.x,point.y,point.z,1,.86-.79*travel-.42*smoothstep(point.x,-.06,.21),-.64,-.31,length);
    axis.set(0,0,-1).applyQuaternion(r.quaternion).applyQuaternion(right.quaternion);
    // Ease the roll across the body so the wide bristles clear the far
    // edge. Project the dorsal direction perpendicular to the chord.
    normal.set(-.16,1,-.08+.075*work*(1-smoothstep(point.x,-.13,.01)));
    aim.crossVectors(normal,axis).normalize();
    normal.crossVectors(axis,aim);
    brush.quaternion.setFromRotationMatrix(basis.makeBasis(aim,normal,axis)).multiply(frame);
    brush.position.set(0,-.19,0).applyQuaternion(brush.quaternion).add(point);
    forearm.applyQuaternion(brush.quaternion);
    frame.setFromUnitVectors(axis,forearm);
    r.quaternion.premultiply(this.rotation.copy(right.quaternion).invert().multiply(frame).multiply(right.quaternion));
    right.quaternion.slerp(idleArm,1-w);
    r.quaternion.slerp(idleElbow,1-w);
    for(let i=0;i<4;i++) {
      const q=joints[i].quaternion;
      // During contact the hand and tool must follow the same solve, even
      // when a long frame spans the entire lift between two strokes.
      if(holding && (joints[i]===right || joints[i]===r)){
        this.lastPose[i].copy(q);
        continue;
      }
      q.copy(this.lastPose[i].rotateTowards(q,28*this.dt));
    }
    for(const fit of this.wrists) fit(w);
  }
}
