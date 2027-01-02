import * as THREE from 'three';
import { Atelier, Finish as F, loft, patch, tau } from './Atelier';

const {sin,cos,exp,sqrt,abs,max}=Math;
const {smoothstep}=THREE.MathUtils;
const skin=0xffc08c, umber=0x5d251c, hair=0x8c351e;
const locks=[0xad431e,0xc35826,0x93321b,0xb5481e,0xd76d2f];
const bell=(x:number)=>exp(-x*x);
const cheek=new THREE.Color(0xee795c),shadow=new THREE.Color(0xac513e);

// The cheeks, sockets, bridge, nostrils and muzzle belong to the same surface.
// Sample it again for the contours so the lids stay seated in three-quarter view.
function face(x:number,y:number) {
  const X=abs(x);
  const z=-.008-.169*sqrt(max(0,1-(x/.169)**2-((y-.693)/.201)**2));
  const cheekBone=.011*bell((X-.088)/.038)*bell((y-.663)/.027);
  const socket=.012*bell((X-.066)/.036)*bell((y-.703)/.019);
  const bridge=.031*bell(x/.019)*bell((y-.69)/.05);
  const tip=.031*bell(x/.028)*bell((y-.663)/.022);
  const wing=.016*bell((X-.022)/.012)*bell((y-.655)/.011);
  const lip=.019*bell(x/.06)*bell((y-.619)/.035);
  return z-cheekBone-bridge-tip-wing-lip+socket;
}

function features(a:Atelier) {
  a.add(patch(112,108,(p,u,v)=>{
    const angle=tau*u, lat=(v-.5)*Math.PI, x=.169*cos(lat)*sin(angle),y=.693+.201*sin(lat);
    p.set(x,y,cos(angle)>0 ? -.008+.169*cos(lat)*cos(angle) : face(x,y));
  }),skin,F.Skin,(c,p)=>{
    const x=abs(p.x),y=p.y;
    const red=bell((x-.096)/.048)*bell((y-.661)/.029)+bell(x/.03)*bell((y-.66)/.018);
    const eye=bell((x-.065)/.042)*bell((y-.707)/.027);
    c.lerp(cheek,.73*red).lerp(shadow,.54*eye+.46*smoothstep(y,.716,.803));
    c.multiplyScalar(.66+.34*smoothstep(y,.59,.665));
  });
  for(const s of [-1,1]) {
    a.oval(.164*s,.671,-.004,.03,.047,.031,0xe88a63,F.Skin,-.23*s);
    a.oval(.172*s,.673,-.025,.014,.026,.011,0xb0553b,F.Skin,-.23*s);
    a.stroke([[.16*s,.65,-.034,.002],[.18*s,.678,-.034,.006],[.176*s,.696,-.026,.004],[.16*s,.689,-.023,.001]],skin,F.Skin);
    a.oval(.018*s,.652,face(.018,.652)-.001,.007,.003,.003,0x9f4734,F.Skin,-.25*s);
    const brow=(x:number,y:number,r:number)=>[s*x,y,face(x,y)-.003,r];
    a.stroke([brow(.024,.732,.002),brow(.042,.737,.011),brow(.072,.741+.003*s,.01),
      brow(.096,.74,.007),brow(.121,.727,.0004)],umber,F.Curl,.54,16);
    a.stroke([brow(.041,.743,.001),brow(.072,.747+.003*s,.0025),brow(.103,.742,.0002)],0xbf5524,F.Curl);
    // Ochre brush marks along the lower orbit.
    a.stroke([brow(.04,.681,.0003),brow(.067,.679,.002),brow(.097,.685,.0003)],0xcf7650,F.Skin);
    for(const [x,y,r] of [[.077,.664,.002],[.091,.669,.0023],[.106,.66,.0017],[.115,.666,.0018]]) {
      a.oval(x*s,y,face(x,y),r,r*.78,r,0xbb6340,F.Skin);
    }
  }
  a.stroke([[-.048,.621,-.161,.001],[0,.607,-.177,.009],[.048,.621,-.161,.001]],0xe48662,F.Skin,.84);
  a.stroke([[-.048,.623,-.164,.001],[-.027,.616,-.177,.003],[.005,.614,-.184,.0035],
    [.03,.617,-.177,.003],[.049,.625,-.164,.001]],0x642725,F.Skin);
}

function eyes(a:Atelier,head:THREE.Group) {
  for(const s of [-1,1]) {
    const lid=(t:number,v:number)=>{
      const x=.066+.034*t,arc=max(.001,1-t*t)**.72;
      const y=.701+.002*t+arc*(.029*v-.011);
      return [x*s,y,face(x,y)-.002-.008*arc*sin(Math.PI*v)];
    };
    const iris=patch(26,10,(p,u,v)=>{
      const [x,y,z]=lid((1-2*u)*s,v);
      p.set(x,y,z);
    },false);
    const {position,uv}=iris.attributes;
    for(let i=0;i<uv.count;i++) {
      uv.setXY(i,(position.getX(i)-.064*s)/.0165,(position.getY(i)-.703)/.0165);
    }
    a.add(iris,0xffeac6,F.Iris);
    for(const v of [0,1]) {
      const points=Array.from({length:11},(_,i)=>{
        const [x,y,z]=lid(i/5-1,v);
        return [x,y,z-.001,(v ? .0038 : .0014)*(.16+.84*sin(i*Math.PI/10))];
      });
      a.stroke(points,v ? 0x472022 : 0x933f2c,F.Eyes,.93,20);
    }
  }
  const eyes=a.finish(head,'湖蓝虹膜 · 眼睑');
  eyes.geometry.translate(0,-.701,0);
  eyes.position.y=.701;
  return eyes;
}

function coiffure(a:Atelier) {
  a.add(loft([[.578,.084,.065,.063],[.621,.148,.113,.061],[.694,.182,.146,.044],
    [.749,.188,.16,.031],[.808,.168,.153,.018],[.86,.133,.126],[.891,0]]),hair,F.Curl);
  // Two interleaved courses of swept locks, curled out at the nape.
  for(let j=0;j<=16;j++) {
    const t=(j-8)*.202,b=.024*sin(4.7*j),end=.583+b+.049*(t/1.65)**2;
    const lock=(angle:number,y:number,r:number,w:number)=>[r*sin(angle),y,.024+r*cos(angle),w];
    const axis=new THREE.Vector3(cos(t),0,-sin(t));
    a.stroke([lock(t-.22,.784,.132,.012),lock(t-.13,.718,.148,.034),lock(t+.04,.659,.163,.035),
      lock(t+.11,end+.023,.152,.023),lock(t+.03,end,.143,.0005)],locks[j%5],F.Curl,.71,17,10,axis);
    a.stroke([lock(t-.24,.803,.135,.012),lock(t-.11,.739,.177,.038),lock(t+.12,.693+b*.56,.191,.028),
      lock(t+.13,.658+b*.56,.191,.0006)],locks[(j+2)%5],F.Curl,.61,14,9,axis);
  }
  // Beard wraps under the jaw, opening under the lip.
  a.add(loft([[.515,0,0,-.061],[.53,.096,.096,-.049],[.562,.133,.129,-.035],
    [.595,.151,.15,-.018],[.627,.161,.146,-.009],[.665,.155,.098,.011]]),hair,F.Curl);
  for(let j=-10;j<=10;j++) {
    const t=j*.149,k=abs(t)/1.49,top=.599+.095*k*k+.006*sin(7*t),bottom=.504+.071*k*k+.01*sin(13*t);
    const line=(angle:number,y:number,r:number,d:number,w:number)=>[r*sin(angle),y,-d*cos(angle)-.018,w];
    a.stroke([line(t,top,.155,.148,.012),line(t-.027,top-.025,.16,.161,.022),
      line(t+.039,bottom+.041,.147,.154,.024),line(t+.017,bottom+.014,.13,.139,.014),
      line(t-.015,bottom,.119,.116,.0004)],[0xa7441e,0x88331b,0xb74b20,0xa13c19,0xa6421e][(j+12)%5],F.Curl,.73,14,8,new THREE.Vector3(cos(t),0,sin(t)));
  }
  for(const s of [-1,1]) {
    const curl=(points:number[][],color:number,flat=.65)=>a.stroke(points.map(([x,y,z,w])=>[s*x,y,z,w]),color,F.Curl,flat,17,10);
    curl([[.13,.811,-.056,.016],[.158,.76,-.07,.046],[.164,.722,-.065,.036],
      [.151,.668,-.064,.026],[.14,.636,-.094,.001]],0x9c361c);
    curl([[.136,.79,-.075,.019],[.144,.737,-.11,.023],[.151,.695,-.089,.001]],0xcd6126);
    curl([[0,.639,-.195,.007],[.024,.638,-.191,.016],[.049,.631,-.181,.018],
      [.074,.621,-.164,.011],[.092,.628,-.15,.0006]],0x8e3119,.88);
    curl([[.005,.645,-.198,.001],[.03,.646,-.201,.003],[.064,.63,-.179,.001]],0xd5682b);
  }
  for(let i=0;i<4;i++) {
    const x=.045*i-.117;
    a.stroke([[x+.099,.823,-.111,.008],[x+.049,.805,-.149,.035],[x,.78,-.152-.016*i/4,.02],
      [x-.019,.75+.009*i,-.117-.016*i,.0003]],locks[i],F.Curl,.64,16,10);
  }
}

export function* portrait(a:Atelier,head:THREE.Group) {
  features(a);
  yield;
  coiffure(a);
  yield;
  const bust=a.finish(head,'赭石与朱砂 · 肖像');
  // Compress the roots inside the tilted hat, preserving the tips at the nape.
  const p=bust.geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const r=Math.hypot(x,z);
    const k=1-smoothstep(y-.071*x+.058*z,.74,.783)*max(0,1-.184/max(r,.0001));
    p.setXYZ(i,x*k,y,z*k);
  }

  return eyes(a,head);
}
