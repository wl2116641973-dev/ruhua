import {Group, MathUtils, Matrix4, Quaternion, Vector3} from 'three';

const {clamp,damp,lerp,smoothstep}=MathUtils;
const {sin,cos,PI}=Math;
// A held pose continues to settle after the first accent.
const hold=(t:number,start:number,accent:number,release:number,end:number)=>
  (.94*smoothstep(t,start,accent)+.06*smoothstep(t,accent,accent+.35))*(1-smoothstep(t,release,end));

type Idle='brim'|'study'|'breeze'|'strap';
type Place='hall'|'night'|'garden';
const repertoire:Record<Place,Idle[]>={
  hall:['study','brim','strap','breeze'],
  night:['brim','study','breeze','strap'],
  garden:['breeze','strap','study','brim'],
};

// All times are simulation seconds. These are overlays, never input locks.
// The pose being interrupted keeps its phase while its weight falls away.
export class TravelerPerformance {
  private wait=1.8;
  private index=0;
  private age=0;
  private cue?:Idle;
  private cancel=0;
  private holding=false;
  private castAge=2;
  private dewAge=2;
  private prizeAge=2;
  private recallAge=2;
  private held=0;
  private wasCharged=0;
  private direction=1;
  private shiftTime=0;
  private readonly target=new Vector3();
  private readonly axis=new Vector3();
  private readonly pole=new Vector3();
  private readonly across=new Vector3();
  private readonly basis=new Matrix4();
  private readonly rotation=new Quaternion();

  press=0; brim=0; study=0; breeze=0; strap=0;
  aim=0; cast=0; scoop=0; prize=0; recall=0;
  shift=0; toe=0; sway=0;
  pitch=0; yaw=0; roll=0;
  nod=0; glance=0; tilt=0;
  gather=0; flick=0; opening=0;
  eyeX=0; eyeY=0;
  private dip=0;
  private catchWeight=0;
  private offer=0;
  private sweep=0;
  get busy() {return this.holding || Math.min(this.castAge,this.dewAge,this.recallAge,this.prizeAge)<1;}

  reset() {
    this.wait=1.8;
    this.index=this.age=this.cancel=this.shiftTime=0;
    this.cue=undefined;
    this.holding=false;
    this.held=this.wasCharged=0;
    this.castAge=this.dewAge=this.prizeAge=this.recallAge=2;
    this.aim=this.cast=this.scoop=this.prize=this.recall=0;
    this.press=this.brim=this.study=this.breeze=this.strap=this.shift=this.toe=0;
    this.pitch=this.yaw=this.roll=this.nod=this.glance=this.tilt=this.sway=0;
    this.opening=this.gather=this.flick=0;
    this.eyeX=this.eyeY=this.dip=this.catchWeight=this.offer=this.sweep=0;
  }

  star(phase:'aim'|'release'|'recall'|'cancel') {
    this.holding=phase==='aim';
    if(phase==='release') {
      this.castAge=0;
      this.wasCharged=this.aim;
    }
    if(phase==='recall') this.recallAge=0;
    if(phase==='aim') this.held=0;
  }
  get aiming() {return this.holding;}
  get dewTime() {return this.dewAge;}
  dew() {this.dewAge=0;}
  pigment(age=0) {this.prizeAge=age;}

  update(dt:number,time:number,place:Place,quiet:boolean,artAngle:number,free:number) {
    const calm=quiet && !this.busy;
    if(calm && !this.cue && (this.wait-=dt)<=0) {
      this.cue=repertoire[place][this.index++%4];
      this.age=this.cancel=0;
      this.direction=this.index%8>4 ? -1 : 1;
    }
    if(this.cue) {
      if(!calm || this.cancel) this.cancel+=dt;
      else this.age+=dt;
      const duration=this.cue==='study' ? 3.85 : this.cue==='breeze' ? 3.14 : 2.65;
      if(this.age>=duration || this.cancel>=.31) {
        this.cue=undefined;
        this.wait=2.1+.41*(this.index%5);
      }
    } else if(!calm) this.wait=1.75;
    const t=this.age,weight=free*(1-smoothstep(this.cancel,0,.31));
    this.brim=this.cue==='brim' ? weight*smoothstep(t,.23,1.08)*(1-smoothstep(t,1.78,2.62)) : 0;
    this.study=this.cue==='study' ? weight*hold(t,.138,1.03,2.6,3.85) : 0;
    this.breeze=this.cue==='breeze' ? weight*hold(t,.19,1.21,2.04,3.14) : 0;
    this.strap=this.cue==='strap' ? weight*hold(t,.19,.92,1.91,2.65) : 0;

    this.shiftTime+=dt;
    const sway=sin(1.12*this.shiftTime)+.24*sin(.69*this.shiftTime);
    this.shift=damp(this.shift,calm ? sway*free : 0,calm ? 4 : 12,dt);
    this.toe=damp(this.toe,calm ? free*Math.max(0,-sway-.37) : 0,10,dt);
    this.held+=dt;
    this.castAge=Math.min(2,this.castAge+dt);
    this.dewAge=Math.min(2,this.dewAge+dt);
    this.prizeAge=Math.min(2,this.prizeAge+dt);
    this.recallAge=Math.min(2,this.recallAge+dt);
    this.aim=damp(this.aim,this.holding ? smoothstep(this.held,0,.34) : 0,this.holding ? 13 : 7,dt);
    const shot=this.castAge,dew=this.dewAge,paint=this.prizeAge;
    const turn=smoothstep(shot,0,.136)*(1-smoothstep(shot,.235,.72))*free;
    this.sweep=smoothstep(shot,.05,.19);
    this.cast=smoothstep(shot,0,.245-.116*this.wasCharged)*(1-smoothstep(shot,.285,.86))*free;
    this.scoop=smoothstep(dew,0,.163)*(1-smoothstep(dew,.49,.96))*free;
    this.flick=smoothstep(dew,.158,.396);
    this.prize=smoothstep(paint,.02,.356)*(1-smoothstep(paint,.73,1.12))*free;
    this.catchWeight=smoothstep(paint,.42,.514)*(1-smoothstep(paint,.53,.676));
    this.offer=smoothstep(paint,.554,.765);
    this.dip=smoothstep(this.held,.54,.86);
    this.recall=hold(this.recallAge,0,.26,.55,.94)*free;
    const {brim,study,breeze,strap,cast,scoop,flick,prize,recall}=this;
    const aim=this.aim*free;
    const scan=2*smoothstep(t,1.38,2.46)-1;
    const eye=this.cue==='study' ? weight*hold(t,0,.19,2.49,3.28) : 0;
    const windEye=this.cue==='breeze' ? weight*hold(t,.01,.165,1.93,2.72) : 0;
    this.eyeX=.128*this.direction*eye*(1-2*smoothstep(t,1.18,1.59))-.155*windEye;
    this.eyeY=(place==='garden' ? -.12 : .15)*eye+.088*windEye;
    const look=place==='hall' ? artAngle+.19*scan : this.direction*(.39*scan+.13);
    const height=place==='night' ? .46 : place==='garden' ? -.21+.13*scan : .28+.06*scan;
    const press=this.press=brim*smoothstep(t,1.03,1.33)*(1-smoothstep(t,1.61,1.763));
    const tug=strap*sin((t-.93)*6.1)*hold(t,.94,1.19,1.57,1.96);
    this.gather=tug;
    this.sway=.031*this.shift-.021*brim+.022*strap-.029*breeze+.025*aim-.035*cast;
    this.pitch=(place==='hall' ? -.116 : .035)*study-.068*press-.066*strap+.039*breeze+
      .075*aim-.13*turn-.031*cast+scoop*(.248*flick-.165)
      +prize*(.089-.041*smoothstep(paint,.26,.416)-.006*this.catchWeight+.079*this.offer);
    this.yaw=.46*look*study-.095*brim+.21*strap-.18*breeze-.23*aim+.29*turn+.061*cast+
      scoop*(.44*flick-.19)+.15*recall;
    this.roll=-.037*this.shift+.072*brim-.054*strap-.078*breeze+.047*study-
      .072*aim+.106*cast+.071*scoop+.054*prize;
    this.nod=height*study+brim*(.115+.05*sin(3.7*t))-.163*press-.23*strap+.04*tug-
      .065*breeze+.155*aim+.071*cast+scoop*(.33*flick-.202)+.14*prize;
    this.glance=.79*look*study+.126*brim+.245*strap+.39*breeze-.23*aim-.15*prize-.22*recall;
    this.tilt=.092*study-.095*brim+.071*strap+.108*breeze+.074*prize;
    this.opening=Math.max(.42*breeze,.34*brim,.3*strap,.58*aim,cast,.81*scoop,.45*prize,.43*recall);
  }

  // Two-bone IK in chest space. The forearm rotates about cuff-local X.
  // Aim -Z along the upper arm and choose +Y in the plane of flexion.
  // Keeping the pole outside the ribcage avoids elbow flips near extension.
  reach(arm:Group,elbow:Group,w:number,x:number,y:number,z:number,
    outward:number,down:number,back:number,twist:number,length=.27) {
    if(w<=.0001) return;
    const d=this.target.set(x,y,z).sub(arm.position);
    const upper=.318;
    const distance=clamp(d.length(),.225,upper+length-.001);
    d.normalize();
    const pole=this.pole.set(outward,down,back);
    pole.addScaledVector(d,-pole.dot(d)).normalize();
    const along=(upper*upper+distance*distance-length*length)/(2*distance);
    const side=Math.sqrt(Math.max(0,upper*upper-along*along));
    const axis=this.axis.copy(d).multiplyScalar(-along).addScaledVector(pole,-side).normalize();
    const across=this.across.crossVectors(pole,d).normalize();
    pole.crossVectors(axis,across);
    this.rotation.setFromRotationMatrix(this.basis.makeBasis(across,pole,axis));
    arm.quaternion.slerp(this.rotation,w);
    const bend=Math.acos(clamp((distance*distance-upper*upper-length*length)/(2*upper*length),-1,1));
    elbow.rotation.set(lerp(elbow.rotation.x,bend,w),elbow.rotation.y*(1-w),lerp(elbow.rotation.z,twist,w));
  }

  upperBody(right:Group,left:Group,r:Group,l:Group,head:Group,time:number,free:number) {
    const {brim,study,breeze,strap,gather,prize,recall,cast,scoop,flick}=this;
    // Touch the moving front quarter of the woven brim, not a fixed height.
    if(brim) {
      const tip=this.target.set(.287,.128,-.243).applyQuaternion(head.quaternion).add(head.position);
      this.reach(right,r,brim,tip.x+.026*(1-brim),tip.y-.013,tip.z,.98,-.42,-.92,.36,.317);
    }
    this.reach(right,r,strap,-.072,.348+.032*gather,-.268,.68,-1,-.36,.32);
    this.reach(left,l,.53*study,-.353,-.132,-.168,-.45,-1,.7,-.22);
    const float=smoothstep(this.age,1.21,1.56);
    this.reach(left,l,breeze,-.66-.038*float,.315+.037*float+.022*sin(3*this.age),-.327,-.72,-1,.33,1.18+.18*float);
    this.reach(right,r,.57*breeze,.33,.035,-.285,.86,-1,.49,-.34);
    const weight=this.catchWeight;
    // Retreat slightly towards the chest as the load flexes the elbow.
    this.reach(right,r,prize,.486-.024*weight-.047*this.offer,.569-.045*weight+.105*this.offer,
      -.407+.032*weight-.03*this.offer,.85,-1,.38,-1.41+.124*weight);
    this.reach(left,l,.53*prize,-.482,.21,-.28,-.78,-1,.58,.96);
    this.reach(right,r,recall,.675-.215*recall,.47,-.33,.84,-1,.16,-1.36);
    const aim=this.aim*free;
    this.reach(right,r,aim,.664,.526+.087*smoothstep(this.held,.26,.59)-.024*this.dip+.014*sin(time*4),
      -.206,.67,-1-.22*this.dip,.26,-1.44);
    this.reach(left,l,.72*aim,-.407,.174,-.45,-.69,-1,.22,.45);
    if(cast) {
      // Azimuth and elevation about the shoulder keep the elbow on the
      // outside of the throw. The wrist trails the leading turn by 70 ms.
      const t=this.castAge,load=sin(PI*smoothstep(t,0,.112));
      const follow=smoothstep(t,.19,.53),whip=smoothstep(t,.12,.251);
      const after=Math.max(0,t-.245);
      const pendulum=sin(18*after)*Math.exp(-5*after);
      const a=1.17+.14*load-1.38*this.sweep-.18*follow+.129*pendulum;
      const lift=.417-.279*load+.096*sin(PI*this.sweep)-.617*follow;
      const radius=.523+.061*this.sweep-.088*follow;
      const plane=radius*cos(lift);
      this.reach(right,r,cast,right.position.x+plane*sin(a),right.position.y+radius*sin(lift),
        right.position.z-plane*cos(a),.84,-1,.25,-1.44+2.06*whip+.23*pendulum);
      this.reach(left,l,.78*cast,-.67,.26+.07*sin(PI*this.sweep),-.33+.28*this.sweep,-.77,-1,.37,.47);
    }
    if(scoop) {
      const t=this.dewAge,cupped=smoothstep(t,0,.153),roll=smoothstep(t,.328,.423);
      const lower=smoothstep(t,.49,.852);
      const arc=sin(PI*flick);
      const pitch=-.56-.283*cupped+1.476*flick-.784*lower;
      const a=.16+.341*cupped+.34*arc-.609*flick+.37*lower;
      const radius=.446+.122*flick-.134*lower;
      const plane=radius*cos(pitch);
      this.reach(right,r,scoop,right.position.x+plane*sin(a),right.position.y+radius*sin(pitch),
        right.position.z-plane*cos(a),.92,-1,.1,-1.31+1.417*roll-.47*lower);
      this.reach(left,l,scoop*.89,-.273-.284*flick,.117+.22*flick,-.358,-.81,-1,.32,1.17);
    }
  }
}

