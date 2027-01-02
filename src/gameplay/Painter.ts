import { dressHands } from './PainterHands';
import * as THREE from 'three';
import { oils } from '../art/MissingStrokes';
import { Atelier, Finish as F, loft, patch, tau } from './Atelier';
import type {ClothDye} from './TravelerCloth';
import { portrait } from './Portrait';

const {sin,cos,PI}=Math;
const walnut=0x804224,leather=0x57291e,cream=0xffe7b6,brass=0xe8ae53;


function boater(a:Atelier,head:THREE.Group) {
  // Warp the crown, braid and grosgrain together, including the underside.
  const hat=(p:THREE.Vector3,u:number)=>{
    p.y+=.071*p.x-.058*p.z+.26*p.x*p.x-.092*p.z*p.z+.009*sin(3*tau*u+.38);
    p.x*=1.065;
  };
  const reed=0xe6a74c;
  a.add(loft([[.786,0],[.786,.169],[.783,.202],[.778,.262],[.773,.319],[.778,.36],
    [.785,.367],[.79,.361],[.786,.322],[.791,.266],[.799,.214],[.811,.197],
    [.867,.193],[.916,.187],[.935,.181],[.947,.165],[.949,.141],[.938,.123],
    [.935,.075],[.943,.001]],88,hat),reed,F.Straw,(c,p,u,v)=>c.multiplyScalar(v<.3 ? .61+.48*v : 1));
  // Parallel raised rows on the straw and a dark rolled edge.
  for(const [r,y,w,dye] of [[.364,.785,.005,0xc48333],[.35,.784,.002,0xffd676],
    [.319,.786,.002,0xf6c463],[.263,.791,.002,0xffd275],[.167,.946,.002,0xffdc82],
    [.198,.866,.003,0xc64927],[.201,.813,.002,0xf9bd53]]) {
    a.add(loft(Array.from({length:9},(_,i)=>[y+w*sin(i*PI/4),r+w*cos(i*PI/4)]),88,hat),dye,F.Straw);
  }
  a.add(loft([[.8,.198],[.808,.202],[.818,.202],[.844,.198],[.862,.2],[.871,.197],[.871,.192]],88,hat),0x193550);
  const hatRoot=new THREE.Group();
  head.add(hatRoot);
  a.finish(hatRoot,'斜纹草帽');
  // Wheat tucked into the band on the painter's temple.
  for(const s of [-1,1]) {
    const z=.21;
    a.stroke([[0,.834,z,.008],[s*.039,.841,z+.006,.025],[s*.067,.839,z-.008,.021],[s*.074,.839,z-.018,.001]],0x244869,F.Canvas,.34);
  }
  a.box(0,.835,.219,.032,.049,.017,.006,0x142c47,F.Canvas);
  a.stroke([[-.017,.819,.22,.003],[.042,.873,.21,.003],[.121,.946,.163,.001]],brass,F.Brass);
  for(let i=0;i<6;i++) {
    const x=.038+i*.013,y=.869+i*.012,z=.211-i*.007;
    for(const s of [-1,1]) a.stroke([[x,y,z,.001],[x+.013+s*.008,y+.013-s*.008,z-.003,.008],
      [x+.026+s*.014,y+.026-s*.014,z-.012,.0003]],s>0 ? 0xffcb5a : 0xffe582,F.Straw,.67,7,6);
  }

  const clip=a.finish(hatRoot,'蓝罗缎 · 麦穗');
  clip.rotation.y=2.15;
  clip.position.y=.024;
  hatRoot.position.y=.7;
  for(const part of hatRoot.children) part.position.y-=.7;
  return hatRoot;
}

// Clearance on the body side of the harness in case-local coordinates.
// Extend the silhouettes by one pleat so triangles cannot cut a corner
// between particles. The depth ramps release the cloth below the palette.
export function packDepth(x:number,y:number) {
  const u=Math.abs(x);
  const box=Math.max(u-.269,-.192-y,y-.232);
  // Allow a full pleat across the lower leather edge when a wing tucks.
  const pad=Math.max(Math.abs(x-.016)-.19,-.18-y,y-.19);
  const brush=Math.max(-x-.522,x+.078,.145-y,y-.661);
  const palette=Math.max(u-.346,-.313-y,y-.171);
  return Math.min(-.091+2.2*Math.max(0,box),-.127+1.8*Math.max(0,pad),
    -.068+1.8*Math.max(0,brush),.073+2*Math.max(0,palette));
}

function* pochade(a:Atelier,torso:THREE.Group) {
  a.box(.016,.025,-.073,.284,.244,.089,.038,leather,F.Hide);
  a.box(0,0,0,.479,.314,.124,.02,0x44221f,F.Hide);
  a.box(0,0,.034,.466,.304,.078,.016,walnut,F.Walnut);
  a.box(0,0,.074,.424,.256,.009,.004,0xb66b34,F.Walnut);
  for(const s of [-1,1]) {
    const x=s*.171;
    a.box(0,s*.13,.077,.442,.008,.007,.003,0xd88c41,F.Walnut);
    a.box(x,0,.079,.046,.314,.017,.006,leather,F.Hide);
    a.box(x,.059,.092,.058,.054,.012,.006,brass,F.Brass);
    a.box(x,.059,.099,.043,.037,.007,.003,0x743922,F.Hide);
    a.box(x,.054,.106,.006,.033,.006,.002,brass,F.Brass);
    for(const d of [-1,1]) {
      a.box(x+d*.018,0,.088,.0016,.296,.0018,.0007,0xeab674,F.Hide);
      a.oval(x,d*.115,.089,.006,.006,.003,brass,F.Brass);
      a.box(.214*s,.131*d,.073,.043,.039,.009,.004,0xad7032,F.Brass);
      a.oval(.214*s,.131*d,.079,.005,.005,.002,0xffcb74,F.Brass);
    }
    a.box(x*.43,.159,.007,.038,.014,.045,.005,brass,F.Brass);
  }
  a.stroke([[-.074,.154,.007,.013],[-.062,.209,.007,.013],[0,.218,.007,.015],
    [.063,.209,.007,.013],[.074,.154,.007,.013]],leather,F.Hide,.93,24,10);
  yield;
  // Fan the brushes from a leather socket with a visible lip.
  a.box(-.175,.127,-.022,.162,.116,.067,.014,leather,F.Hide);
  a.box(-.175,.178,-.022,.167,.018,.071,.008,0xbb793d,F.Hide);
  const dyes=[oils[0].color,0xa72c18,oils[1].color,oils[2].color];
  for(let i=0;i<4;i++) {
    const x=-.205+.021*i,tilt=.64-i*.173,h=[.301,.378,.323,.394][i];
    const mouth=x-.049*Math.tan(tilt);
    a.oval(mouth,.187,-.022,.013,.003,.013,0x3d211a,F.Hide);
    const part=(rings:number[][],dye:number,kind:F)=>
      a.add(loft(rings,24).rotateZ(tilt).translate(x,.139,-.022),dye,kind);
    part([[0,.008],[.13,.0105],[h,.009]],i%2 ? walnut : 0xe4a84f,F.Walnut);
    part([[h-.017,.012],[h-.013,.014],[h-.009,.012],[h+.023,.017],[h+.027,.018],[h+.031,.017]],brass,F.Brass);
    part([[h+.03,.016],[h+.054,.021],[h+.063,.02]],cream,F.Curl);
    part([[h+.052,.021],[h+.07,.021],[h+.089,i%2 ? .013 : .004],[h+.096,.0001,.001,0,.006]],dyes[i],F.Oil);
  }
  // Two wooden spacers, a brass keeper over the board and a peg through
  // the thumb hole prevent a visible air gap in side view.
  for(const x of [-.074,.079]) a.box(x,-.012,.099,.074,.109,.042,.008,walnut,F.Walnut);
  a.box(.187,-.128,.104,.038,.032,.07,.006,leather,F.Hide);
  a.oval(.191,-.144,.142,.018,.016,.021,brass,F.Brass);
  a.box(.008,.121,.105,.021,.024,.062,.005,leather,F.Hide);
  a.box(.008,.104,.14,.021,.048,.009,.004,leather,F.Hide);
  a.oval(.008,.091,.146,.006,.006,.003,brass,F.Brass);
  yield;
  const shape=new THREE.Shape();
  shape.moveTo(.015,.035);
  shape.bezierCurveTo(-.095,.058,-.197,.018,-.225,.098);
  shape.bezierCurveTo(-.259,.19,-.106,.282,.051,.272);
  shape.bezierCurveTo(.2,.261,.281,.181,.242,.069);
  shape.bezierCurveTo(.205,-.053,.094,-.132,.054,-.067);
  shape.bezierCurveTo(.029,-.03,.098,.017,.015,.035);
  const thumb=new THREE.Path();
  thumb.absellipse(.127,.052,.034,.025,-.4,2*PI-.4,false,-.55);
  shape.holes.push(thumb);
  const plate=new THREE.ExtrudeGeometry(shape,{depth:.016,bevelSize:.004,bevelThickness:.004,bevelSegments:2,curveSegments:14})
    .rotateZ(-.26).translate(.056,-.161,.116);
  a.add(plate,0xd99b57,F.Walnut);
  const paints=[0x193754,oils[0].color,0x288574,oils[1].color,0xd53919,oils[2].color];
  // Thick dabs left by the knife with a light catching the raised lip.
  for(const [i,[x,y]] of [[-.117,.166],[-.052,.204],[.033,.2],[.122,.162],[.197,.099],[.242,.026]].entries()){
    const dx=x+.013,dy=y-.131;
    const mark=(u:number,v:number,r:number,z=.137)=>[dx+u,dy+v,z,r];
    a.stroke([mark(-.028,-.018,.0001),mark(-.012,-.007,.024),mark(.012,.004,.026),mark(.029,.017,.0001)],paints[i],F.Oil,.53,12,10,new THREE.Vector3(0,1,0));
    a.stroke([mark(-.025,-.014,.001,.144),mark(.006,.005,.009,.149),mark(.029,.018,.001,.138)],paints[i],F.Oil,.56);
  }
  a.stroke([[.003,-.045,.137,.002],[.049,-.037,.139,.011],[.082,-.045,.137,.001]],0x749588,F.Oil,.24);
  a.stroke([[.016,-.057,.137,.001],[.053,-.046,.138,.005],[.074,-.054,.137,.0004]],0xc8c888,F.Oil,.33);
  // A fifth well beside the other handles, outside the trailing scarf.
  a.oval(-.116,.187,-.022,.013,.003,.013,0x3d211a,F.Hide);
  for(const side of [-1,1]){
    const x=.208*side;
    a.box(x,.027,-.068,.048,.074,.021,.007,leather,F.Hide);
    a.oval(x,.013,-.08,.007,.007,.004,brass,F.Brass);
  }
  yield;
  const pack=a.finish(torso,'胡桃木写生箱 · 油彩与鬃笔');
  pack.position.set(-.028,.108,.339); // leave room for the fitted lining and both pleats
  pack.rotation.z=.103;
  return pack;
}

function sleeves(a:Atelier,arm:THREE.Group,other:THREE.Group) {
  // Author the arm hanging down, then align with the interaction ray (-Z).
  const sleeve=loft([[-.257,.056],[-.242,.073],[-.233,.077],[-.221,.085],[-.204,.092],
    [-.182,.087],[-.133,.094],[-.073,.099],[-.01,.104],[.039,.091],[.072,.064],[.093,.031],[.097,0]],36,
    (p,u,v)=>{
      const fold=sin(u*tau*5+v*2);
      p.y+=.009*fold*sin(PI*v);
      p.x*=1+.036*fold;
      p.z+=.012*sin(v*PI);
    });
  a.add(sleeve,0x245273);
  a.add(loft([[-.283,0],[-.287,.049],[-.291,.062],[-.29,.073],[-.284,.081],
    [-.268,.085],[-.251,.089],[-.244,.088],[-.24,.085],[-.234,.092],[-.225,.093],
    [-.216,.09],[-.213,.084],[-.216,.074]],36,(p,u)=>p.y+=.009*sin(tau*u+.65)+.004*cos(3*tau*u)),
    0xffe4b1,F.Canvas,(c,p,u,v)=>c.multiplyScalar(v<.33 ? .73+.7*v : Math.abs(v-8/13)<.01 ? .68 : 1));
  a.add(loft([[-.233,.0925],[-.23,.094],[-.227,.094]],48,
    (p,u)=>p.y+=.009*sin(tau*u+.65)+.004*cos(3*tau*u)),0xc69153,F.Canvas);
  const upper=a.finish(arm,'靛蓝袖 · 亚麻卷边');
  upper.rotation.x=PI/2;
  const opposite=upper.clone();
  opposite.geometry=upper.geometry.clone();
  opposite.scale.x=-1;
  other.add(opposite);
  const elbow=new THREE.Group();
  elbow.position.z=-.318;
  const left=elbow.clone();
  left.scale.x=-1;
  arm.add(elbow);
  other.add(left);
  // Gather the inside of the linen roll as the elbow closes.
  const cuffs=[upper,opposite].map(mesh=>{
    const pos=mesh.geometry.attributes.position;
    const rest=pos.clone();
    let last=0;
    return (bend:number)=>{
      const w=THREE.MathUtils.smoothstep(bend,.25,1.96);
      if(Math.abs(last-w)<.002)return;
      last=w;
      for(let i=0;i<pos.count;i++){
        const y=rest.getY(i),z=rest.getZ(i);
        const gather=THREE.MathUtils.smoothstep(-y,.193,.285)*THREE.MathUtils.smoothstep(-z,-.025,.068);
        pos.setY(i,y+.045*w*gather);
      }
      pos.needsUpdate=true;
      mesh.geometry.computeVertexNormals();
    };
  });
  return {elbows:{left,right:elbow},fitCuffs(){cuffs[0](elbow.rotation.x);cuffs[1](left.rotation.x);}};
}

function tailoring(a:Atelier,torso:THREE.Group,clasp:THREE.Group,leftClasp:THREE.Group) {
  // Continuous scarf cross-section with tucked creases between the folds.
  a.add(loft([[.446,.122],[.452,.17],[.461,.204],[.473,.215],[.491,.22],
    [.503,.214],[.508,.209],[.512,.217],[.526,.219],[.541,.213],[.545,.195],
    [.55,.204],[.566,.201],[.581,.192],[.59,.171],[.587,.134],[.532,.112]],72,(p,u,v)=>{
    p.y-=.039*Math.max(0,-cos(tau*u))+.078*p.x+.009*sin(2*tau*u+6*v);
    p.z*=.99;
    p.y+=.006*sin(tau*u*3+v*5);
    p.z+=.008*sin(tau*u*2+v*9);
  }),0xe44924,F.Ribbon,(c,p,u,v)=>{
    c.multiplyScalar(.52+.48*v+.19*sin(8*Math.PI*v+.41));
  });
  a.add(loft([[.49,.13],[.552,.127],[.624,.104]],28),0x9a472d,F.Skin);
  // Follow the folded cloth exactly, including the bias across the chest.
  for(const [y,r,v] of [[.473,.215,3/16],[.526,.219,8/16]]){
    const hem=Array.from({length:41},(_,i)=>{
      const t=PI*.55+PI*.9*i/40,x=r*sin(t),z=r*cos(t)*.99+.008*sin(t*2+v*9);
      return [x,y-.039*Math.max(0,-cos(t))-.078*x-.009*sin(2*t+6*v)+.006*sin(t*3+v*5),z-.0007,.00125];
    });
    a.stroke(hem,0xe97c35,F.Ribbon,.78,64,7);
  }
  a.oval(.116,.514,.168,.064,.052,.041,0xc4351b,F.Ribbon,-.3);
  a.stroke([[.069,.485,.182,.006],[.101,.522,.202,.017],[.135,.547,.164,.003]],0xe65224,F.Ribbon,.5);
  // One continuous sling, with inset stitching on both edges.
  const sling=[
    [-.132,.226,.299],[-.158,.334,.187],[-.181,.42,.167],[-.182,.482,.098],
    [-.174,.512,.012],[-.177,.488,-.093],[-.164,.422,-.18],[-.106,.366,-.211],
    [-.013,.317,-.226],[.079,.27,-.207],[.155,.224,-.163],[.205,.195,-.117],
    [.24,.161,-.046],[.241,.139,.039],[.207,.116,.131],[.168,.107,.225],[.157,.104,.29]
  ];
  const path=new THREE.CatmullRomCurve3(sling.map(p=>new THREE.Vector3(...p)));
  const sample=(v:number,d:number,lift:number)=>{
    const p=path.getPoint(v),t=path.getTangent(v);
    const normal=new THREE.Vector3(p.x*.74,Math.max(0,p.y-.376)*1.75,p.z);
    const side=normal.cross(t).normalize();
    const up=t.cross(side);
    return p.addScaledVector(side,d).addScaledVector(up,lift);
  };
  a.add(patch(12,80,(p,u,v)=>p.copy(sample(v,.024*cos(u*tau),.007*sin(u*tau)))),leather,F.Hide);
  for(const side of [-1,1]) {
    const seam=Array.from({length:49},(_,i)=>[...sample(i/48,side*.017,.005).toArray(),.0011]);
    a.stroke(seam,0xc68645,F.Hide,1,76,5);
  }
  const buckle=(t:number,d:number)=>[...sample(t,d,.009).toArray(),.0034];
  for(const s of [-1,1]){
    a.stroke([buckle(.421,.027*s),buckle(.453,.027*s),buckle(.485,.027*s)],brass,F.Brass,1,7);
    const v=.453+s*.032;
    a.stroke([buckle(v,-.028),buckle(v,0),buckle(v,.028)],brass,F.Brass,1,7);
  }
  a.stroke([buckle(.449,-.027),buckle(.45,0),buckle(.45,.027)],brass,F.Brass);
  a.finish(torso,'丝巾 · 鞍缝皮带与铜扣');
  // Matching enamel and brass rosettes fasten the mantle over the sleeves.
  for(const side of [-1,1]) {
    const x=.243*side;
    // A padded leather foot closes the gap from the pin to the sleeve.
    a.oval(x,.39,-.115,.037,.035,.039,0x492916,F.Hide);
    a.oval(x,.39,-.145,.038,.038,.014,0x492916,F.Hide);
    a.oval(x,.39,-.155,.034,.034,.009,brass,F.Brass);
    a.oval(x,.39,-.161,.028,.028,.007,0x153356,F.Enamel);
    for(let j=0;j<8;j++) {
      const angle=j*PI/4;
      a.oval(x+.012*sin(angle),.39+.012*cos(angle),-.169,.004,j%2 ? .008 : .014,
        .003,0xffdc83,F.Brass,-angle);
    }
    a.oval(x,.39,-.172,.009,.009,.005,0xffc04e,F.Brass);
    const pin=a.finish(side<0 ? leftClasp : clasp,'星芒肩扣');
    pin.position.set(0,-.372,.02);
  }
}

function waistcoat(a:Atelier,coat:THREE.Mesh) {
  // The placket and buttons move with the vest as it folds into the lap.
  const opening=(y:number)=>-.135+.025*(y-.12);
  for(const y of [.36,.272,.184,.096,.008,-.08,-.168]){
    const z=y>.12 ? -.136-.171*(y-.12) : opening(y);
    a.oval(0,y,z-.003,.012,.012,.006,0x563520,F.Hide);
    a.oval(0,y,z-.008,.009,.009,.005,brass,F.Brass);
  }
  const studs=a.finish(coat,'黄铜排扣');
  studs.scale.z=1/coat.scale.z;
}

function bootDetails(a:Atelier,shin:THREE.Group,ankle:THREE.Group,side:number) {
  a.add(loft([[-.347,.076],[-.344,.081],[-.318,.081],[-.315,.077]],28),0x633324,F.Hide);
  for(const [y,r,w] of [[-.215,.091,.0025],[-.341,.081,.0015],[-.319,.081,.0015]]) {
    a.add(new THREE.TorusGeometry(r,w,6,32).rotateX(PI/2).translate(0,y,0),0xce904c,F.Hide);
  }
  a.box(.055*side,-.33,-.061,.032,.027,.012,.003,brass,F.Brass);
  a.box(.055*side,-.33,-.067,.02,.014,.005,.002,leather,F.Hide);
  a.box(.061*side,-.33,-.071,.014,.003,.003,.001,brass,F.Brass);
  a.stroke([[0,-.27,.08,.007],[0,-.205,.091,.011],[0,-.177,.086,.009],[0,-.196,.067,.007]],leather,F.Hide,.52);
  a.finish(shin,'皮靴 · 袢带与搭扣');
  a.add(loft([[-.082,.077,.137,-.062],[-.077,.084,.144,-.062],[-.07,.084,.144,-.062],[-.066,.08,.14,-.062]],32),0x371f22,F.Hide);
  a.add(loft([[-.071,.0855,.1455,-.062],[-.068,.0855,.1455,-.062]],32),0xab6d38,F.Hide);
  // Sample the sloping vamp at each crossing, including the medial
  // curvature. Both rows of eyelets move with the foot, below the shin.
  const lace=(x:number,y:number,lift=0)=>{
    const t=Math.min(1,Math.max(0,(y+.03)/.018)),u=Math.max(0,(y+.012)/.036);
    const z=-.056+.03*t+.026*u;
    const r=.077-.006*t,depth=.129-.033*t-.022*u;
    return [x,y,z-depth*Math.sqrt(1-(x/r)**2)-lift];
  };
  for(const side of [-1,1]){
    const seam=[];
    for(let i=0;i<4;i++){
      const y=-.022+i*.011;
      const [x,_,z]=lace(side*.035,y,.001);
      seam.push([...lace(side*.045,y,.0008),.0014]);
      a.oval(x,y,z,.0054,.0043,.006,brass,F.Brass);
      if(i===3)continue;
      const cord=Array.from({length:9},(_,j)=>{
        const u=j/8;
        return [...lace(side*(.035-.07*u),y+.011*u,.002+(side>0?.007:.001)*sin(PI*u)),.0027];
      });
      a.stroke(cord,0xb37441,F.Hide,.94,18,9);
    }
    a.stroke(seam,0xc68953,F.Hide,1,12,6);
  }
  const toeSeam=Array.from({length:27},(_,j)=>{
    const t=(j/26-.5)*PI;
    return [.078*sin(t),-.036,-.057-.134*cos(t),.0016];
  });
  a.stroke(toeSeam,0x995636,F.Hide,1,32,8);
  a.finish(ankle,'皮靴 · 沿条与鞋带');
}


export function* dressPainter(torso:THREE.Group,head:THREE.Group,arm:THREE.Group,other:THREE.Group,
  coat:THREE.Mesh,legs:ReadonlyArray<{knee:THREE.Group;ankle:THREE.Group;side:number}>,clasp:THREE.Group,leftClasp:THREE.Group,dye:ClothDye) {
  const a=new Atelier(dye);
  const eyes=yield* portrait(a,head);
  yield;
  const hat=boater(a,head);
  yield;
  tailoring(a,torso,clasp,leftClasp);
  waistcoat(a,coat);
  yield;
  const pack=yield* pochade(a,torso);
  yield;
  const {elbows,fitCuffs}=sleeves(a,arm,other);
  torso.add(other,arm);
  for(const leg of legs) {
    bootDetails(a,leg.knee,leg.ankle,leg.side);
    yield;
  }
  // The sketch plate is held by its lower left corner. Its lower
  // rebate doubles as a palette, leaving the paper clear of the thumb.
  a.box(0,-.012,0,.454,.355,.021,.009,walnut,F.Walnut);
  a.box(0,-.003,.009,.429,.309,.006,.003,0xd58d48,F.Walnut);
  a.box(0,.147,.017,.098,.025,.009,.004,brass,F.Brass);
  a.box(0,.151,.023,.051,.008,.005,.002,leather,F.Hide);
  for(const s of [-1,1]) {
    a.oval(s*.039,.147,.024,.004,.004,.002,cream,F.Brass);
    a.box(.219*s,-.012,0,.009,.334,.022,.004,0xb8753e,F.Walnut);
  }
  for(const [i,c] of [0x23507e,0x329c82,0xe04b27,0xffb42b,0xffedbf].entries()) {
    const x=.003+i*.046;
    a.oval(x,-.166,.014,.018,.012,.009,c,F.Oil,i*.51);
    a.oval(x-.005,-.163,.021,.008,.004,.003,cream,F.Oil);
  }
  a.box(-.211,-.162,.011,.029,.04,.004,.0019,leather,F.Hide);
  const board=a.finish(torso,'写生板 · 黄铜纸夹');
  a.add(loft([[-.19,.003],[-.176,.007],[-.086,.0095],[.093,.0095],[.119,.012]],32),0x923b1f,F.Walnut);
  a.add(loft([[.092,.011],[.096,.013],[.099,.012],[.102,.011],[.132,.014],[.136,.015],[.14,.015],[.143,.016]],32),brass,F.Brass);
  a.add(loft([[.143,.015],[.16,.015],[.18,.004],[.188,.00045]],32),cream,F.Curl);
  a.add(loft([[.166,.013],[.18,.0051],[.185,.0022],[.19,0]],32),0x237889,F.Oil);
  const brush=a.finish(torso,'榉木扁笔 · 铜箍');
  // Spare brush in the case. The working brush stays in the right hand.
  const spare=brush.clone();
  spare.position.set(-.115,.205,-.022);
  spare.rotation.z=-.04;
  pack.add(spare);

  yield;
  const wrists=yield* dressHands(a,elbows.left,elbows.right,board,brush);
  return {eyes,elbows,hat,pack,board,brush,spare,wrists,fitCuffs};
}
