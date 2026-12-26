import * as T from 'three';
import { Atelier, Finish as F, loft, patch, sweep, tau } from '../gameplay/Atelier';
import type { Clue } from '../data/clues';

const {sin,cos,PI}=Math;
const iron=0x37435b, brass=0xb17a42, gilt=0xffd584, ink=0x543726, wood=0x895436;
// Cast from the same profile as the copper bird on the distant steeple.
export function rooster() {
  const outline=new T.Shape();
  outline.moveTo(-.14,.81);outline.bezierCurveTo(-.25,1.09,-.44,1,-.45,.79);
  outline.quadraticCurveTo(-.36,.94,-.29,.88);outline.lineTo(-.4,.73);
  outline.quadraticCurveTo(-.22,.88,-.16,.74);outline.bezierCurveTo(.02,.58,.24,.72,.215,.92);
  outline.lineTo(.305,.95);outline.lineTo(.22,.99);outline.lineTo(.19,1.063);
  outline.lineTo(.146,1.027);outline.lineTo(.1,1.055);outline.lineTo(.088,.96);
  outline.quadraticCurveTo(.036,.82,-.14,.81);
  return new T.ExtrudeGeometry(outline,{depth:.022,bevelSize:.004,bevelThickness:.005,bevelSegments:1});
}

type Height=(x:number,z:number)=>number;

// A single baked mesh per still life. Only the working parts (hands, pointer,
// bristles…) move separately. Use the same UV brush grain as the traveller.
export function makeClue(clue:Clue, garden:boolean, floor:Height,tower?:T.Vector3) {
  const {id,name,x,z,yaw}=clue;
  const root=new T.Group(), pivot=new T.Group();
  root.name=name;
  root.position.set(x,floor(x,z),z);
  root.rotation.y=yaw;
  root.add(pivot);
  const a=new Atelier(), setting=new Atelier();
  const local=(u:number,v:number)=>floor(x+u*cos(yaw)+v*sin(yaw),z+v*cos(yaw)-u*sin(yaw))-root.position.y;
  // Bake a shallow contact shadow into the stone under each object.
  // These vertices already share one draw, including the pond reflection.
  const shade=(u:number,v:number)=>1-.37*Math.exp(-u*u*8-v*v*17);
  const rock=(u:number,v:number,r:number,h:number,colour=garden?0x74846c:0x525877)=>{
    const shape=loft([[-.24,r*.72],[0,r],[.6*h,r*.86],[h,r*.58],[h,.001]],9,
      (p,s,t)=>{p.x*=1+.13*cos(3*tau*s);p.z*=.72+.08*sin(4*tau*s);p.y+=local(u+p.x,v+p.z)*Math.max(0,1-1.5*t)+.023*sin(3*tau*s)*sin(t*PI)*(t<.75?1:0);});
    setting.add(shape.translate(u,0,v),colour,F.Canvas,(c,p,s,t)=>c.multiplyScalar((.68+.42*t+.09*sin(57*s))*shade(p.x,p.z)));
  };
  // Low masonry: level upper face, skirt sampled on the actual terrain even
  // across triangle seams. No position comes from an assumed water level.
  const slab=(h:number,w:number,d:number,v=0)=>{
    const geo=new T.BoxGeometry(w,h+.1,d,8,1,6).translate(0,(h-.1)/2,v);
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++) {
      const u=p.getX(i),q=p.getZ(i);
      if(p.getY(i)<0) p.setY(i,local(u,q)-.05);
      else {p.setX(i,u*.96);p.setZ(i,q*.98);}
    }
    geo.computeVertexNormals();
    setting.add(geo,garden?0x8a9278:0x717698,F.Canvas,(c,p)=>c.multiplyScalar((.82+.11*sin(p.x*32+p.z*23))*shade(p.x,p.z)));
  };
  let animate=(t:number,k:number)=>{}, height=.3;
  function band(y:number,r:number,thick:number,col=brass) {
    a.add(new T.TorusGeometry(r,thick,6,32).rotateX(PI/2).translate(0,y,0),col,F.Brass);
  }
  function twig(u:number,v:number,h:number,colour:number) {
    const y=local(u,v);
    setting.stroke([[u,y-.04,v,.012],[u+.01,y+h*.56,v,.02],[u+.14*sin(46*u),y+h,v,.001]],colour,F.Straw,.34,6,4);
  }
  switch(id) {
    case 'bars':
      rock(-.38,.02,.29,.38);rock(.28,-.03,.34,.26);rock(.13,.12,.13,.13);
      for(const u of [-.23,0,.23]) {
        const h=1.03+.1*sin(u*8);
        a.box(u,h/2,0,.052,h,.055,.008,iron,F.Hide);
        for(const y of [.28,.78]) {
          a.box(u,y,0,.081,.083,.087,.01,0x5b5054,F.Hide);
          a.oval(u,y,.049,.014,.014,.008,0xb99669,F.Brass);
        }
      }
      for(const y of [.28,.78]) a.box(0,y,0,.72,.046,.043,.008,iron,F.Hide);
      height=.95;
      animate=(t,k)=>{pivot.rotation.z=-.12+.053*sin(t*53)*k;};
      break;
    case 'key':
      slab(.14,1.24,.7);slab(.26,1.39,.36,-.48);
      pivot.position.y=.19;
      for(const [u,v,r] of [[-.185,0,.115],[-.146,-.083,.064],[-.146,.083,.064]]) {
        a.add(new T.TorusGeometry(r,.02,9,32).rotateX(PI/2).translate(u,0,v),gilt,F.Brass);
      }
      a.add(new T.CylinderGeometry(.024,.034,.42,12).rotateZ(PI/2).translate(.116,0,0),brass,F.Brass);
      for(const u of [-.06,-.025,.214]) a.add(new T.CylinderGeometry(.044,.044,.023,16).rotateZ(PI/2).translate(u,0,0),gilt,F.Brass);
      for(const u of [.247,.308]) a.box(u,0,.052,.037,.046,u>.3?.15:.12,.004,gilt,F.Brass);
      animate=(t,k)=>{pivot.rotation.y=.32+1.9*k;pivot.position.y=.185+.63*k;pivot.rotation.x=k*.56;};
      break;
    case 'wheat':
      for(let i=0;i<9;i++){
        const u=.34*sin(i*2.4),v=.22*cos(i*2.4),h=.78+.22*cos(i*4);
        a.stroke([[u*.3,-.05,v*.32,.011],[0,.29,0,.009],[u,h,v,.006],[u*1.38,h+.37,v*1.38,.001]],0xeab854,F.Straw,1,10,5);
        for(let j=0;j<12;j++) {
          const s=j%2?1:-1,y=j*.02;
          a.oval(u*(1+y)+s*.02,h+y,v*(1+y),.021,.05,.02,j%3?0xffdb7c:0xc8812d,F.Straw,-s*.55);
        }
      }
      for(const y of [.25,.27,.3]) band(y,.046,.011,0x9c4e31);
      for(const u of [-.17,.17]) twig(u,.08,.24,0x8c9046);
      height=1.09;
      animate=(t,k)=>{pivot.rotation.z=.06+.19*k*sin(6*t);};
      break;
    case 'vane': {
      rock(0,0,.23,.16);
      setting.add(new T.CylinderGeometry(.016,.028,.76,10).translate(0,.38,0),brass,F.Brass);
      a.box(0,.59,0,.92,.029,.034,.007,brass,F.Brass);
      a.add(new T.ConeGeometry(.079,.18,4).rotateZ(-PI/2).translate(.44,.59,0),gilt,F.Brass);
      a.box(-.4,.59,0,.11,.136,.027,.003,0x659683,F.Oil);
      a.oval(0,.61,0,.055,.074,.055,gilt,F.Brass);
      a.add(rooster(),0xc07734,F.Brass);
      a.oval(.164,.976,.028,.012,.012,.007,iron);
      a.oval(.004,.8,.026,.097,.043,.012,0x699078,F.Oil,.25);
      for(const u of [-.048,.045]) a.box(u,.66,0,.018,.15,.02,.003,brass,F.Brass);
      height=1.02;
      animate=t=>{pivot.rotation.y=(2*PI+Math.atan2(z-(tower?.z??z),(tower?.x??x+1)-x)-yaw)*T.MathUtils.smootherstep(t,0,1.58);};
      break;
    }
    case 'watch': {
      rock(-.97,-.56,.69,.98);rock(0,0,.48,.26);
      pivot.position.y=.26;
      a.add(loft([[0,.21],[.027,.25],[.067,.256],[.094,.231],[.094,0]]),brass,F.Brass);
      band(.087,.237,.017,gilt);
      a.add(new T.CircleGeometry(.222,48).rotateX(-PI/2).translate(0,.096,0),0xffedc7);
      for(let i=0;i<60;i++) {
        const r=tau*i/60;
        a.add(new T.BoxGeometry(i%5?.003:.011,.003,i%5?.009:.033).translate(0,.1,-.195).rotateY(r),ink);
      }
      a.oval(0,.113,0,.019,.017,.019,brass,F.Brass);
      a.add(new T.BoxGeometry(.014,.012,.158).translate(0,.106,.069).rotateY(PI/6),ink,F.Hide);
      const hand=new Atelier();
      hand.box(0,.116,-.071,.014,.009,.19,.004,iron,F.Hide);
      const needle=hand.finish(pivot,'分针');
      const cover=new Atelier();
      cover.add(loft([[0,0],[0,.22],[.014,.24],[.034,.2],[.04,.001]]).translate(0,0,-.23),brass,F.Brass);
      for(const r of [.095,.19,.217]) cover.add(new T.TorusGeometry(r,.005,6,42).rotateX(PI/2).translate(0,.039,-.23),gilt,F.Brass);
      const lid=cover.finish(pivot,'表盖');
      lid.position.set(0,.081,-.22);
      height=.53;
      animate=(t,k)=>{lid.rotation.x=PI-(PI-1.24)*T.MathUtils.smoothstep(k,0,.6);needle.rotation.y=.20944-.10472*(+(t>.12)+ +(t>.58));};
      break;
    }
    case 'receipt':
    case 'ticket':
    case 'petition': {
      const torn=id==='receipt', ticket=id==='ticket';
      const w=torn?.54:ticket?.6:.63,d=ticket?.32:.45,base=torn?.068:ticket?.47:.165;
      if(ticket) { rock(-.49,-.14,.23,.31);rock(.47,.1,.19,.27);rock(0,0,.49,base); }
      else if(torn) slab(base,.69,.51);
      else rock(0,0,.53,base);
      const surface=(u:number,v:number)=>{
        const curl=(u-.5)**2*.28+(v-.42)**2*.13;
        const wrinkles=.026*Math.abs(sin(u*13+v*4))+.038*Math.abs(sin(v*12-u*3));
        return curl+(id==='petition'?wrinkles:0);
      };
      const paper=patch(30,18,(p,u,v)=>p.set((u-.5)*w,surface(u,v),(v-.5)*d-(torn&&v===1?.048*(1+sin(172*u)):0)),false);
      paper.computeBoundingBox();
      const rest=base-paper.boundingBox!.min.y+.003;
      // The paper's V axis runs towards the viewer. Face the painted side up
      // so the ink and the folds share the same skylight.
      const index=paper.getIndex()!;
      for(let j=0;j<index.count;j+=3) {
        const b=index.getX(j+1);
        index.setX(j+1,index.getX(j+2));
        index.setX(j+2,b);
      }
      paper.computeVertexNormals();
      a.add(paper,ticket?0xeab67b:0xe5d1a6,F.Canvas,(c,_,u,v)=>c.multiplyScalar(.91+.075*sin(24*u+37*v)));
      const line=(x0:number,y0:number,x1:number,y1:number,r=.005,col=ink)=>{
        a.stroke(Array.from({length:21},(_,j)=>{
          const u=T.MathUtils.lerp(x0,x1,j/20),v=T.MathUtils.lerp(y0,y1,j/20);
          return [(u-.5)*w,surface(u,v)+.005,(v-.5)*d,r];
        }),col,F.Canvas,.8,20,4);
      };
      if(ticket){
        for(const v of [.09,.91]) line(.04,v,.96,v,.007,0x783e35);
        for(let j=0;j<6;j++) line(.82,.12+j*.13,.82,.18+j*.13);
        ['bc','abcdefg','abcdefg','abcdg'].forEach((digits,i)=>{
          const u=.1+.18*i;
          [[0,0,1,0],[1,0,1,1],[1,1,1,2],[0,2,1,2],[0,1,0,2],[0,0,0,1],[0,1,1,1]].forEach(([l,m,n,o],j)=>{
            if(digits.includes('abcdefg'[j])) line(u+l*.107,.29+m*.21,u+n*.107,.29+o*.21,.008);
          });
        });
      } else {
        for(let i=0;i<5;i++) line(.11,.13+i*.107,.53+.31*Math.abs(cos(i)),.13+i*.107);
        if(torn) {line(.1,.68,.87,.11,.012);line(.23,.17,.79,.63,.009);}
        else for(let i=0;i<6;i++) line(.1+.13*i,.84,.22+.115*i,.68+.086*sin(i*4),.007);
      }
      let spark:T.MeshBasicMaterial|undefined;
      if(torn) {
        const mark=sweep(Array.from({length:21},(_,j)=>{
          const u=.1+.77*j/20,v=.68-.57*j/20;
          return [(u-.5)*w,surface(u,v)+.013,(v-.5)*d,.009];
        }),.72,20,5);
        spark=new T.MeshBasicMaterial({color:0xffdf98,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
        pivot.add(new T.Mesh(mark,spark));
      }
      height=base+.23;
      animate=(t,k)=>{
        if(spark) spark.opacity=k;
        pivot.rotation.z=k*(ticket?.09*sin(t*36):torn?.96:.16);
        pivot.position.y=rest+k*(torn?.31:.13);
      };
      break;
    }
    case 'brush': {
      // Lift the brush above the reeds without moving the bridge or its beds.
      const rest=.465;
      rock(0,0,.52,rest-.039);
      height=rest+.11;
      a.stroke([[-.42,0,0,.024],[-.36,0,0,.051],[-.09,0,0,.037],[.04,0,0,.106]],wood,F.Walnut,.44,14,10,new T.Vector3(0,0,1));
      a.box(.076,0,0,.145,.077,.238,.011,0xb78f62,F.Brass);
      for(const v of [-.076,.076]) a.oval(.044,.04,v,.011,.005,.011,iron);
      for(let j=0;j<19;j++) {
        const v=(j-9)*.012;
        a.stroke([[.13,0,v,.015],[.245,.003,v*1.05,.014],[.36+.022*sin(j),.016,v*1.08,.011]],
          j===1?0xa44734:j%3?0x46a281:0x94d390,F.Oil,1.6,5,5);
      }
      const target=new T.Vector3(4-x,1.38-root.position.y,-z).applyAxisAngle(new T.Vector3(0,1,0),-yaw);
      animate=(t,k)=>{
        const stroke=T.MathUtils.smoothstep(t,.16,1.87);
        const advance=k*stroke;
        pivot.rotation.y=-.3+k*(.3+Math.atan2(-target.z,target.x));
        pivot.rotation.z=k*(.51-.94*stroke);
        pivot.position.copy(target).multiplyScalar(advance);
        pivot.position.y+=rest+k*(.48+1.47*sin(PI*stroke));
      };
      break;
    }
    case 'bucket': {
      const post=local(-.81,-.31);
      setting.add(new T.CylinderGeometry(.071,.093,.98,11).translate(-.81,post+.38,-.31),wood,F.Walnut);
      for(let i=0;i<4;i++) setting.add(new T.TorusGeometry(.086,.015,5,17).rotateX(PI/2)
        .translate(-.81,post+.59+i*.026,-.31),0xc3a072,F.Straw);
      setting.stroke([[-.81,post+.62,-.31,.014],[-.53,.33,-.23,.014],[-.23,.37,0,.014]],0xddb775,F.Straw);

      a.add(loft([[0,.195],[.46,.246],[.46,.214],[.05,.172],[.05,.001]]),wood,F.Walnut,
        (c,_,u)=>c.multiplyScalar(.76+.42*Math.abs(sin(18*PI*u))));
      for(const y of [.07,.385,.46]) band(y,.197+y*.11,.013,0x79644b);
      for(let i=0;i<18;i++){
        const u=i*tau/18;
        a.stroke([[sin(u)*.197,0,cos(u)*.197,.004],[sin(u)*.247,.46,cos(u)*.247,.004]],ink,F.Walnut,1,2,4);
      }
      a.stroke([[-.24,.35,0,.013],[-.2,.58,0,.012],[0,.69,0,.014],[.2,.58,0,.012],[.24,.35,0,.013]],iron,F.Hide);
      a.stroke([[-.13,.07,.05,.028],[.44,1.34,.06,.021]],0xd39a59,F.Walnut);
      a.box(.44,1.34,.06,.32,.17,.183,.065,0xefcb78,F.Straw);
      for(let i=0;i<17;i++) a.oval(.44+.129*sin(i*2.3),1.34+.054*cos(i*4),.147,.009,.014,.008,0xb18448);
      height=1.4;
      animate=(t,k)=>{pivot.rotation.y=-.18*k*sin(5*t);};
      break;
    }
    case 'tar':
      for(const u of [-1.2,0,1.2]) {
        const y=local(u,-.48);
        setting.box(u,y+.45,-.48,.128,1.02,.132,.015,0x796044,F.Walnut);
      }
      for(const h of [.33,.79]) setting.stroke([-1.26,0,1.26].map(u=>[u,local(u,-.48)+h,-.405,.052]),0x937656,F.Walnut,.72,12,5);
      a.add(loft([[-.045,.29],[.08,.354],[.226,.23],[.29,0]],9,
        (p,s,v)=>{p.z*=.7;p.x+=.06*sin(s*tau*4+v);}),0x222031,F.Hide);
      for(let j=0;j<46;j++){
        const r=.285*Math.abs(sin(j*45)),u=r*cos(j*2.4),v=r*sin(j*2.4)*.63;
        a.add(new T.DodecahedronGeometry(.014+.018*Math.abs(sin(73*j))).translate(u,.276-r*.49,v),j%3?0x514d50:0x7d7468,F.Hide);
      }
      height=.37;
      break;
    case 'stove':
      slab(.21,.92,.74);
      pivot.position.y=.21;
      for(const u of [-.17,.17]) for(const v of [-.12,.12]) a.box(u,.07,v,.054,.14,.06,.012,iron,F.Hide);
      a.add(loft([[.1,.225],[.15,.264],[.57,.238],[.62,.293],[.718,.14],[.72,.075],[.89,.076],[.89,.06],[.7,.06]]),0x413438,F.Hide);
      for(const [y,r] of [[.137,.26],[.556,.238],[.615,.29],[.88,.077]]) band(y,r,.014,0x92644a);
      a.box(0,.338,.233,.28,.299,.049,.034,0x241e25,F.Hide);
      for(let j=-2;j<=2;j++) a.box(j*.045,.325,.261,.019,.163,.01,.004,0xbe6135,F.Oil);
      a.oval(.131,.34,.279,.028,.027,.032,brass,F.Brass);
      height=1.11;
      break;
  }
  if(['bucket','vane','tar'].includes(id)) for(let i=0;i<23;i++) {
    const u=.42+.17*sin(i*2.3);
    twig(i%2?u:-u,.25*cos(i*2.4),.26+.23*sin(i),garden?0x759555:0x617447);
  }
  setting.finish(root,'藏处');
  const body=a.finish(pivot,name);
  // Keep the underside seated on steep banks, without tilting upright props.
  if(['bucket','tar','wheat','bars'].includes(id)) {
    const {position:p,color}=body.geometry.attributes;
    for(let i=0;i<p.count;i++) {
      const y=p.getY(i);
      const value=.62+.38*T.MathUtils.smoothstep(y,0,.22);
      color.setXYZ(i,color.getX(i)*value,color.getY(i)*value,color.getZ(i)*value);
      p.setY(i,y+local(p.getX(i),p.getZ(i))*(1-T.MathUtils.smoothstep(y,0,.33)));
    }
    body.geometry.computeVertexNormals();
  }
  root.traverse(o=>{
    if(!(o instanceof T.Mesh)) return;
    if(!(o.material instanceof T.ShaderMaterial)) return;
    const u=o.material.uniforms;
    u.uLily={value:+garden};u.uDye={value:1};
    if(garden) o.layers.enable(1);
  });
  animate(0,0);
  return {root,height,animate};
}
