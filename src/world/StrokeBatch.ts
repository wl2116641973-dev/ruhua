import * as T from 'three';

// A loaded, pinched filbert. Two asymmetric cross sections and two tips
// enclose a solid (10 vertices, 16 triangles). Local X follows the stroke,
// Y spans the brush and +Z lifts the ridge off its support.
function filbert() {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    -.5,-.07,0,
    -.32,.43,0, -.29,.06,.41, -.37,-.39,0, -.32,0,-.35,
     .22,.49,0,  .18,.13,.55,  .31,-.32,0,  .25,0,-.42,
     .5,.04,0,
  ],3));
  const indices:number[]=[];
  for(let i=1;i<=4;i++){
    const j=i%4+1;
    indices.push(0,j,i, i,j,i+4, j,j+4,i+4, i+4,j+4,9);
  }
  g.setIndex(indices);
  return g;
}

interface Finish {
  uniforms:Record<string,T.IUniform>;
  declarations:string;
  // Deform centre, basis, pigment and load in the support's local frame.
  vertex:string;
  dome?:boolean;
  fragment?:string;
}

export class StrokeBatch {
  private matrices:number[]=[];
  private colours:number[]=[];
  private data:number[]=[];
  private x=new T.Vector3();
  private y=new T.Vector3();
  private z=new T.Vector3();
  private colour=new T.Color();
  private frame=new T.Matrix4();

  constructor(private seed:number) {}
  random=()=>((this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296);

  dab(p:T.Vector3,tangent:T.Vector3,normal:T.Vector3,length:number,width:number,
      depth:number,colour:T.ColorRepresentation,a=0,b=0,c=0,d=0) {
    const x=this.x.copy(tangent).normalize();
    const y=this.y.crossVectors(normal,x).normalize();
    const z=this.z.crossVectors(x,y);
    this.frame.makeBasis(x.multiplyScalar(length),y.multiplyScalar(width),z.multiplyScalar(depth))
      .setPosition(p).toArray(this.matrices,this.matrices.length);
    this.colour.set(colour).toArray(this.colours,this.colours.length);
    this.data.push(a,b,c,d);
  }

  bake(name:string,finish:Finish) {
    const geo=filbert();
    geo.setAttribute('mark',new T.InstancedBufferAttribute(new Float32Array(this.data),4));
    const material=new T.ShaderMaterial({
      // The dome is painted last at far depth in stable index order.
      // Leave the depth texture intact for the aerial perspective pass.
      name,uniforms:finish.uniforms,depthWrite:!finish.dome,
      vertexShader:/* glsl */`
        attribute vec4 mark;
        varying vec3 paint,relief;
        ${finish.declarations}
        void main(){
          vec3 centre=instanceMatrix[3].xyz;
          mat3 basis=mat3(instanceMatrix);
          vec3 pigment=instanceColor;
          float load=1.;
          relief=position;
          ${finish.vertex}
          ${finish.dome?'':`
            float proximity=length((modelViewMatrix*vec4(centre,1.)).xyz);
            load*=smoothstep(.47,1.78,proximity);
          `}
          vec3 point=centre+basis*position*load;
          paint=pigment;
          ${finish.dome?`
            gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*point,1.);
            gl_Position.z=gl_Position.w;
          `:`
            gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
          `}
        }`,
      fragmentShader:/* glsl */`
        varying vec3 paint,relief;
        ${finish.fragment??''}
        void main(){
          ${finish.fragment?'reserveCanvas();':''}
          // Filter the bristle striations while the solid outline recedes.
          float fibre=relief.y*38.+4.*relief.x*relief.x;
          float rib=sin(fibre)*(1.-smoothstep(1.,3.,fwidth(fibre)));
          float light=.82+.58*relief.z+.47*relief.y+.14*rib;
          gl_FragColor=vec4(paint*light,1.);
          #include <colorspace_fragment>
        }`,
    });
    // The complete transforms are already packed. Avoid filling thousands
    // of identity matrices only to overwrite them in the same frame.
    const mesh=new T.InstancedMesh(geo,material,0);
    mesh.name=name;
    mesh.instanceMatrix=new T.InstancedBufferAttribute(new Float32Array(this.matrices),16);
    mesh.count=mesh.instanceMatrix.count;
    mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(this.colours),3);
    mesh.frustumCulled=!finish.dome;
    this.matrices=[];this.colours=[];this.data=[];
    return mesh;
  }
}
