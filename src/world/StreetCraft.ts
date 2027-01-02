import * as THREE from 'three';
import { Finish } from '../shaders/impasto';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const {PI,sin,cos}=Math;
const iron='#25334a', edge='#526077', brass='#c48c49', bronze='#81533b';
const sides=[-1,1];
type Pair=[number,number];
type Point=[number,number,number];
const turn=(profile:Pair[],segments=20,angle=2*PI)=>
  new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),segments,-angle/2,angle);
const bead=(r:number)=>new THREE.SphereGeometry(r,8,6);
const loop=(r:number,t:number)=>new THREE.TorusGeometry(r,t,6,24);
const rod=(path:Point[],r:number,steps=16)=>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p))),steps,r,6,false);

// Use one indexed mesh for the entire object, including contrasting inlays.
// UV.x names the finish on mixed pieces. No extra draws per rivet or scroll.
class Inlay {
  private parts:THREE.BufferGeometry[]=[];
  add(g:THREE.BufferGeometry,color:string,finish=Finish.Mixed) {
    const n=g.attributes.position.count, tint=new THREE.Color(color);
    const colors=new Float32Array(n*3),uv=new Float32Array(n*2);
    for(let i=0;i<n;i++) {
      tint.toArray(colors,i*3);
      uv[2*i]=finish;
    }
    if(!g.index) g.setIndex(Array.from({length:n},(_,i)=>i));
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    this.parts.push(g);
  }
  bake() {
    const result=mergeGeometries(this.parts);
    this.parts.forEach(g=>g.dispose());
    return result;
  }
}

function oakDoor() {
  const m=new Inlay();
  for(let i=-2;i<=2;i++) {
    const x=i*.18;
    const board=new RoundedBoxGeometry(.174,2.063,.059,1,.009).translate(x,1.0315,0);
    const p=board.attributes.position;
    for(let j=0;j<p.count;j++) {
      if(p.getY(j)>1.7) p.setY(j,p.getY(j)-.982*p.getX(j)**2);
    }
    m.add(board,i%2 ? '#744134' : '#62393a',Finish.UprightOak);
  }
  for(const y of [.46,1.58]) {
    m.add(new RoundedBoxGeometry(.896,.084,.039,1,.013).translate(0,y,.043),'#462d35',Finish.Oak);
    for(let i=-2;i<=2;i++) m.add(bead(.015).scale(1,1,.64).translate(.18*i,y,.065),brass);
    m.add(new THREE.CylinderGeometry(.025,.025,.133,8).translate(-.445,y,.047),iron);
  }
  m.add(bead(.071).scale(.73,1.52,.29).translate(.296,1.045,.036),bronze);
  m.add(bead(.032).translate(.296,1.102,.066),brass);
  m.add(loop(.061,.013).rotateX(-.22).translate(.296,1.043,.086),brass);
  m.add(bead(.018).scale(.72,1,.34).translate(.296,.965,.058),iron);
  return m.bake();
}

function bench() {
  const m=new Inlay();
  const oak=['#a96b44','#8e5141','#b47a51','#955c41'];
  // A shallow cradle under the thighs, then a lumbar roll into the back.
  // Keep the centre of the seat at the height of the folding-paper memory.
  for(let j=0;j<5;j++) {
    const z=(j-2)*.122, y=.479+.36*z*z;
    m.add(new RoundedBoxGeometry(2.27,.064,.112,2,.016).rotateX(-.72*z).translate(0,y,z),oak[j%4],Finish.Oak);
    for(const s of sides) m.add(bead(.016).scale(1,.42,1).translate(s*.918,y+.032,z),brass);
  }
  for(let j=0;j<4;j++) {
    const y=.619+.124*j, z=-.228-.021*j-.006*j*j;
    m.add(new RoundedBoxGeometry(2.25,.115,.061,2,.016).rotateX(-.12-.09*j).translate(0,y,z),oak[3-j],Finish.Oak);
    for(const s of sides) m.add(bead(.017).scale(1,1,.53).translate(s*.918,y,z+.032),brass);
  }
  for(const s of sides) {
    const x=s*.918;
    const scroll=(p:Pair[],r:number,steps=20)=>m.add(rod(p.map(([z,y])=>[x,y,z]),r,steps),iron);
    scroll([[-.371,1.042],[-.292,.743],[-.261,.536],[-.209,.444],[.02,.409],[.226,.436],[.28,.46]],.032);
    scroll([[-.27,-.056],[-.251,.074],[-.147,.245],[-.2,.362],[-.16,.438]],.036);
    scroll([[.276,-.056],[.252,.079],[.156,.241],[.213,.355],[.178,.435]],.036);
    scroll([[-.288,.77],[-.13,.775],[.062,.751],[.224,.687],[.251,.61],[.197,.573],[.15,.606],[.174,.64]],.026);
    scroll([[.183,.444],[.083,.564],[.066,.679],[.135,.708]],.021);
    scroll([[-.146,.251],[-.06,.156],[.034,.152],[.145,.235],[.11,.332],[.028,.339],[.007,.287],[.045,.263]],.016);
    for(const dir of sides) {
      m.add(turn([[0,-.084],[.075,-.084],[.075,.026],[.056,.049],[.033,.065]],10)
        .translate(x,0,dir*.267),iron);
      m.add(bead(.029).translate(x+s*.027,.416,dir*.177),brass);
    }
    m.add(bead(.043).translate(x,1.042,-.371),brass);
  }
  m.add(rod([[-.92,.199,.12],[0,.179,.12],[.92,.199,.12]],.022,8),iron);
  return m.bake();
}

// Local origin is the luminous centre. The same six-sided lamp hangs
// from a wall bracket and from the neck of the free-standing standard.
function lantern(wall:boolean) {
  const m=new Inlay();
  for(const s of sides) {
    const r=.235+.026*s;
    m.add(turn([[0,-.038],[r,-.038],[r+.014,-.019],[r+.014,.017],[r,.036],[0,.036]],6)
      .translate(0,s*.283,0),iron);
    m.add(turn([[r+.014,-.009],[r+.016,.008]],6).translate(0,s*.283,0),brass);
  }
  for(let i=0;i<6;i++) {
    const a=i*PI/3;
    m.add(rod([[0,-.29,.207],[0,.02,.233],[0,.29,.259]],.016,4).rotateY(a),edge);
    m.add(rod([[0,.273,.258],[0,.351,.185],[0,.413,.086]],.011,5).rotateY(a),brass);
    m.add(bead(.023).translate(.207*sin(a),-.319,.207*cos(a)),brass);
  }
  m.add(turn([[0,.31],[.302,.31],[.312,.334],[.208,.357],[.084,.446],[.059,.488],[0,.502]],6),iron);
  m.add(turn([[0,-.419],[.049,-.391],[.073,-.346],[.178,-.32],[0,-.314]],12),iron);
  m.add(bead(.046).translate(0,-.415,0),brass);
  m.add(loop(.057,.014).translate(0,.514,0),brass);
  if(wall) {
    m.add(turn([[0,0],[.179,0],[.189,.045],[.138,.093],[0,.11]],16)
      .scale(1,1,1.87).rotateX(PI/2).translate(0,.206,-.632),iron);
    m.add(rod([[0,.204,-.57],[0,.418,-.485],[0,.592,-.314],[0,.649,-.099],[0,.579,0],[0,.533,0]],.036),iron);
    m.add(rod([[0,.072,-.57],[0,.236,-.396],[0,.442,-.33],[0,.473,-.409],[0,.425,-.449]],.022),brass);
  } else {
    const base=-2.393, z=-.53;
    m.add(turn([[0,-.13],[.208,-.13],[.217,.076],[.205,.114],[.181,.134],[.178,.19],[.141,.235],
      [.124,.39],[.107,.49],[.129,.535],[.116,.565],[.082,.589],[.063,.812],[.05,1.68],
      [.062,1.889],[.091,1.927],[.102,1.976],[.083,2.02],[.067,2.079],[.055,2.43],
      [.062,2.59],[.082,2.64],[.052,2.705],[0,2.718]],24).translate(0,base,z),iron);
    for(const [h,r] of [[.139,.183],[.54,.126],[1.961,.102],[2.641,.082]]) {
      m.add(loop(r,.012).rotateX(PI/2).translate(0,base+h,z),brass);
    }
    for(let j=0;j<10;j++) {
      m.add(rod([[0,.582,.082],[0,.855,.061],[0,1.659,.048],[0,1.911,.067]],.009,6)
        .rotateY(j*PI/5).translate(0,base,z),edge);
    }
    m.add(rod([[0,.192,z],[0,.423,-.5],[0,.622,-.359],[0,.705,-.151],[0,.667,-.021],[0,.569,0],[0,.528,0]],.034),iron);
    m.add(rod([[0,-.14,z],[0,.052,-.402],[0,.262,-.365],[0,.429,-.427],[0,.516,-.36],[0,.49,-.282],[0,.447,-.315]],.021),edge);
    m.add(bead(.047).translate(0,.696,-.125),brass);
  }
  return m.bake();
}

function barrel(bucket=false) {
  const m=new Inlay();
  const profile:Pair[]=bucket ?
    [[0,0],[.151,0],[.165,.09],[.194,.291],[.192,.324],[.169,.324],[.145,.039],[0,.039]] :
    [[0,0],[.19,0],[.205,.039],[.228,.144],[.236,.255],[.227,.384],[.202,.487],
     [.193,.516],[.173,.516],[.172,.492],[0,.492]];
  m.add(turn(profile,32),'#925539',Finish.UprightOak);
  for(let i=0;i<16;i++) {
    const path:Point[]=profile.slice(1,bucket ? 5 : 8).map(([r,h])=>[0,h,r]);
    m.add(rod(path,.0036,8).rotateY(i*PI/8),'#442c31');
  }
  for(const [y,r] of (bucket ? [[.056,.163],[.267,.195]] : [[.085,.223],[.427,.224]])) {
    const tilt=bucket || y<.2 ? .004 : -.004;
    m.add(turn([[r-.01,-.022],[r-tilt,-.022],[r+.004-tilt,-.017],[r+.004+tilt,.017],
      [r+tilt,.022],[r-.01,.022]],24).translate(0,y,0),iron);
    for(let i=0;i<8;i++) m.add(bead(.009).translate(r*sin(i*PI/4),y,r*cos(i*PI/4)),brass);
  }
  if(bucket) {
    m.add(rod([[-.198,.269,0],[-.175,.423,0],[0,.529,0],[.175,.423,0],[.198,.269,0]],.011),edge);
  }
  return m.bake();
}

function windowBox() {
  const m=new Inlay();
  const body=new RoundedBoxGeometry(1.105,.208,.316,1,.031);
  const p=body.attributes.position;
  for(let i=0;i<p.count;i++) {
    const y=p.getY(i);
    p.setXYZ(i,p.getX(i)*(.97+.29*y),y,p.getZ(i)*(.91+.87*y));
  }
  m.add(body,'#964b38');
  m.add(new RoundedBoxGeometry(1.15,.058,.355,1,.023).translate(0,.087,0),'#c8774d');
  m.add(new RoundedBoxGeometry(1.06,.033,.287,1,.013).translate(0,-.092,0),'#693733');
  m.add(new RoundedBoxGeometry(1.07,.02,.268,1,.009).translate(0,.114,0),'#402c30');
  for(const s of sides) {
    const x=s*.365;
    m.add(rod([[x,-.237,-.137],[x,-.17,-.085],[x,-.124,.122],[x,-.062,.159],
      [x,-.018,.174],[x,.012,.169]],.016,11),iron);
    m.add(bead(.022).translate(x,.011,.17),brass);
  }
  return m.bake();
}

function pot() {
  const m=new Inlay();
  m.add(turn([[0,0],[.108,0],[.116,.013],[.114,.036],[.16,.184],[.171,.27],[.169,.287],
    [.195,.29],[.201,.307],[.199,.333],[.19,.348],[.164,.349],[.157,.338],[.149,.289],[0,.26]],28),'#aa523c');
  m.add(loop(.184,.012).rotateX(PI/2).translate(0,.34,0),'#ea9a62');
  m.add(loop(.165,.007).rotateX(PI/2).translate(0,.253,0),'#db804d');
  m.add(new THREE.CylinderGeometry(.156,.15,.031,24).translate(0,.314,0),'#342431');
  return m.bake();
}

function well() {
  const m=new Inlay();
  const sector=2*PI/15;
  for(let row=0;row<3;row++) for(let j=0;j<15;j++) {
    const lip=row===2;
    const profile:Pair[]=lip ?
      [[.792,0],[1.192,0],[1.24,.04],[1.249,.088],[1.247,.231],[1.233,.275],[1.19,.306],
        [.819,.306],[.77,.282],[.754,.241],[.755,.035],[.792,0]] :
      [[.85,0],[1.16,0],[1.193,.035],[1.193,.26],[1.163,.301],[.846,.301],[.821,.267],[.821,.032],[.85,0]];
    const stone=turn(profile,6,sector-.009);
    // Close the two cut faces of each voussoir so the mortar gaps stay dark.
    const cap=new THREE.ShapeGeometry(new THREE.Shape(profile.map(([r,h])=>new THREE.Vector2(r,h))));
    for(const s of sides) {
      const end=cap.clone().rotateY(-PI/2+s*(sector-.009)/2);
      if(s>0) {
        const indices=end.index!.array;
        for(let i=0;i<indices.length;i+=3) [indices[i],indices[i+1]]=[indices[i+1],indices[i]];
        end.computeVertexNormals();
      }
      m.add(end.rotateY(sector*(j+row*.5)).translate(0,row*.31-.014,0),'#414055',Finish.Stone);
    }
    cap.dispose();
    m.add(stone.rotateY(sector*(j+row*.5)).translate(0,row*.31-.014,0),
      lip ? (j%2 ? '#b6a68f' : '#a89b89') : ['#717283','#807887','#656f84'][(j+row)%3],Finish.Stone);
  }
  m.add(turn([[1.13,-.24],[1.13,.884],[.863,.884],[.863,-.24]],48),'#343650',Finish.Stone);
  for(const s of sides) {
    m.add(turn([[0,.9],[.114,.9],[.111,1.02],[.08,1.064],[.054,1.25],[.047,2.19],[.086,2.24],[.062,2.31],[0,2.32]])
      .translate(s,0,0),iron);
    for(const y of [1.05,2.24]) m.add(loop(.081,.014).rotateX(PI/2).translate(s,y,0),brass);
    m.add(rod([[s,1.69,0],[s*.78,2.04,0],[s*.74,2.34,0],[s*.84,2.421,0],[s*.908,2.355,0],[s*.871,2.302,0]],.026),edge);
    m.add(rod([[s,2.28,0],[s*.94,2.56,0],[s*.66,2.812,0],[s*.31,2.942,0],[0,2.966,0]],.056),iron);
    m.add(rod([[s*.77,2.707,0],[s*.469,2.576,0],[s*.322,2.665,0],[s*.389,2.777,0],[s*.463,2.728,0]],.02),edge);
  }
  m.add(bead(.097).translate(0,2.966,0),brass);
  m.add(rod([[0,2.946,0],[0,2.68,0],[0,2.56,0]],.039,4),iron);
  for(const s of sides) m.add(loop(.161,.027).translate(0,2.569,s*.034),bronze);
  for(let i=0;i<6;i++) m.add(rod([[0,0,0],[0,.08,0],[0,.16,0]],.014,2).rotateZ(i*PI/3).translate(0,2.569,0),brass);
  m.add(new THREE.CylinderGeometry(.047,.047,.167,12).rotateX(PI/2).translate(0,2.569,0),brass);
  m.add(rod([[-1,1.605,0],[-.209,2.483,0],[-.142,2.632,0],[0,2.721,0],[.143,2.64,0],
    [.173,2.51,0],[.173,1.49,0]],.016,42),'#dca860');
  for(let i=0;i<3;i++) m.add(loop(.061,.013).rotateX(PI/2).translate(-1,1.578+i*.024,0),'#b7864a');
  for(let i=0;i<4;i++) m.add(loop(.026,.009).rotateX(PI/2).translate(.173,1.498+i*.019,0),'#af804d');
  const pail=barrel(true).translate(.173,.974,0);
  const g=m.bake();
  const result=mergeGeometries([g,pail]);
  g.dispose(); pail.dispose();
  return result;
}

function pierCap() {
  const m=new Inlay();
  for(const [w,y,h,r,color] of [[.61,-.137,.092,.019,'#807c81'],[.693,-.063,.09,.024,'#b6a48c'],
    [.624,.002,.084,.039,'#c2af95']] as const) {
    m.add(new RoundedBoxGeometry(w,h,w,2,r).translate(0,y,0),color,Finish.Stone);
  }
  return m.bake();
}


// A dark, splayed wood reveal. Its origin is the glass plane, up to 17 cm
// behind the leading edge. All four sides share one instance per window.
function reveal() {
  const m=new Inlay();
  for(const s of sides) {
    m.add(new THREE.BoxGeometry(.062,1.036,.182).translate(.367*s,0,.073),'#302339',Finish.UprightOak);
    m.add(new THREE.BoxGeometry(.734,.052,.182).translate(0,.504*s,.073),'#38263a',Finish.Oak);
    m.add(new THREE.BoxGeometry(.018,.996,.029).translate(.341*s,0,.141),'#9b6941');
    m.add(new THREE.BoxGeometry(.688,.016,.032).translate(0,.484*s,.141),'#775138');
  }
  return m.bake();
}

// Alternating limestone voussoirs with a projecting keystone. The ring and
// the deep intrados share the very same opening, even when viewed from below.
function archivolt(m:Inlay,r:number,width:number,y:number,z:number,depth:number,count:number) {
  const step=PI/count;
  for(let i=0;i<count;i++) {
    const key=i===(count-1)/2,a=step*i+.008,b=step*(i+1)-.008;
    const outer=r+width*(key ? 1.26 : 1);
    const arc=new THREE.Shape();
    arc.absarc(0,0,r,a,b,false);
    arc.absarc(0,0,outer,b,a,true);
    arc.closePath();
    const piece=new THREE.ExtrudeGeometry(arc,{depth:depth+(key ? .052 : 0),curveSegments:3,
      bevelSize:.005,bevelThickness:.008,bevelSegments:1});
    m.add(piece.translate(0,y,z),key ? '#c5a373' : i%2 ? '#84828a' : '#696d81',Finish.Stone);
  }
}

function lancet() {
  const m=new Inlay();
  const r=.381,spring=.921;
  // Vault head closes the spandrels above the round window.
  const cap=new THREE.Shape();
  cap.moveTo(-r,.55);
  cap.lineTo(-r,0);
  cap.absarc(0,0,r,PI,0,true);
  cap.lineTo(r,.55);
  cap.closePath();
  m.add(new THREE.ExtrudeGeometry(cap,{depth:.32,bevelEnabled:false})
    .translate(0,spring,-.06),'#485673',Finish.Stone);
  archivolt(m,r,.166,spring,-.01,.392,11);
  for(const s of sides) {
    m.add(new THREE.BoxGeometry(.153,2.27,.357).translate(s*.458,-.207,.178),'#666a7d',Finish.Stone);
    m.add(new THREE.CylinderGeometry(.049,.052,2.141,12).translate(s*.429,-.229,.38),'#a6a0a1',Finish.Stone);
    for(const y of [-1.221,.871])
      m.add(new RoundedBoxGeometry(.227,.122,.451,1,.012).translate(s*.461,y,.196),'#a69a87',Finish.Stone);
    m.add(new THREE.BoxGeometry(.024,2.186,.049).translate(s*.354,-.205,.071),bronze);
  }
  m.add(new RoundedBoxGeometry(1.307,.139,.571,1,.014).translate(0,-1.359,.224),'#a19383',Finish.Stone);
  m.add(new THREE.BoxGeometry(1.074,.118,.39).translate(0,-1.462,.151),'#656677',Finish.Stone);
  for(const y of [-.76,-.14,.365])
    m.add(new THREE.BoxGeometry(.76,.031,.068).translate(0,y,.043),iron);
  m.add(new THREE.BoxGeometry(.039,1.68,.069).translate(0,-.467,.046),bronze);
  m.add(loop(.284,.019).translate(0,.712,.06),bronze);
  return m.bake();
}

function belfry() {
  const m=new Inlay();
  const radius=.914;
  // Origin at the bell sill. Only the spandrels and piers are solid.
  const cap=new THREE.Shape();
  cap.moveTo(-radius,1.101);
  cap.lineTo(-radius,0);
  cap.absarc(0,0,radius,PI,0,true);
  cap.lineTo(radius,1.101);
  cap.closePath();
  const head=new THREE.ExtrudeGeometry(cap,{depth:.56,bevelEnabled:false,curveSegments:20});
  m.add(head.translate(0,.957,.965),'#454e68',Finish.Stone);
  archivolt(m,radius,.219,.957,1.277,.396,15);
  for(const s of sides) {
    const x=s*1.201;
    m.add(new THREE.BoxGeometry(.576,2.05,.579).translate(x,1.025,1.235),'#485673',Finish.Stone);
    m.add(new THREE.BoxGeometry(.576,2.05,.579).translate(x,1.025,-1.235),'#485673',Finish.Stone);
    m.add(new THREE.CylinderGeometry(.096,.107,.938,14).translate(s*1.013,.484,1.558),'#838698',Finish.Stone);
    for(const y of [.075,.893]) {
      m.add(new RoundedBoxGeometry(.322,.145,.397,1,.016).translate(s*1.032,y,1.513),'#a59a85',Finish.Stone);
    }
    for(let i=0;i<6;i++) {
      m.add(new THREE.BoxGeometry(i%2 ? .291 : .193,.313,.373)
        .translate(s*(i%2 ? 1.37 : 1.416),.175+i*.34,1.365),i%2 ? '#67667a' : '#7c757f',Finish.Stone);
    }
    m.add(new THREE.BoxGeometry(.15,.174,1.68).translate(.781*s,1.483,.72),umberWood,Finish.Oak);
    m.add(new THREE.BoxGeometry(.105,.76,.098).rotateZ(-s*.39).translate(.732*s,1.099,1.005),umberWood,Finish.UprightOak);
  }
  m.add(new RoundedBoxGeometry(1.87,.154,.207,1,.016).translate(0,1.482,.926),'#8b5841',Finish.Oak);
  for(const s of sides) {
    m.add(new RoundedBoxGeometry(.082,.238,.249,1,.018).translate(s*.286,1.464,.926),iron);
    m.add(bead(.035).translate(s*.286,1.461,1.061),brass);
  }
  m.add(new THREE.BoxGeometry(2.49,.12,2.95).translate(0,1.965,0),'#1a2337',Finish.Oak);
  return m.bake();
}

const umberWood='#653e32';

// A hollow flared casting, including the dark return up the inside of the
// skirt. The clapper remains visible from the bench below the tower.
function bell() {
  const m=new Inlay();
  const metal=Finish.Bronze;
  const curve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(.566,.013,0),new THREE.Vector3(.539,.073,0),
    new THREE.Vector3(.437,.187,0),new THREE.Vector3(.344,.415,0),
    new THREE.Vector3(.302,.698,0),new THREE.Vector3(.274,.801,0),
    new THREE.Vector3(.184,.854,0),new THREE.Vector3(.091,.878,0),
  ]);
  const profile:Pair[]=curve.getPoints(36).map(v=>[v.x,v.y]);
  m.add(turn([[.48,.008],[.557,-.018],...profile,[.012,.89]],64),'#bd8243',metal);
  m.add(turn([[0,.723],[.228,.673],[.274,.381],[.387,.113],[.48,.008]],48),'#49302a',metal);
  for(const [r,y,t] of [[.557,.008,.023],[.49,.131,.014],[.454,.169,.01],
    [.317,.616,.011],[.308,.684,.014],[.292,.758,.014],[.187,.852,.015]]) {
    m.add(new THREE.TorusGeometry(r,t,8,64).rotateX(PI/2).translate(0,y,0),'#ecc171',metal);
  }
  for(let i=0;i<14;i++) {
    const angle=i*PI/7;
    m.add(bead(.027).scale(.78,1.76,.64).rotateZ(PI/4)
      .translate(0,.293,.384).rotateY(angle),'#cf994e',metal);
  }
  m.add(turn([[.012,-.071],[.057,.012],[.028,.306],[.038,.62]],16),bronze,metal);
  m.add(new THREE.SphereGeometry(.097,18,12).scale(1,1.3,1).translate(0,-.073,0),'#ab673b',metal);
  for(const s of sides) {
    m.add(loop(.081,.029).scale(1,1.22,.86).translate(s*.105,.93,0),'#a06535',metal);
  }
  m.add(new THREE.BoxGeometry(.439,.067,.137).translate(0,1.015,0),iron);
  return m.bake();
}

export const craft={
  reveal,lancet,belfry,bell,
  bench,oakDoor,windowBox,standard:()=>lantern(false),sconce:()=>lantern(true),barrel:()=>barrel(),pot,well,pierCap,
};
export type CraftShape=keyof typeof craft;

