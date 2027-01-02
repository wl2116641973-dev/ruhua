import { MathUtils,PerspectiveCamera } from 'three';
import { monetCues,monetGate,openMonet,type FilmFrame } from './filmCues';
export { monetCues,monetGate,openMonet };

const {cos,sin,tan,atan,PI}=Math;
const {lerp}=MathUtils;
// Evaluate close to the nearest endpoint. Expanding the quintic near one
// can overshoot by an ulp after accumulating dt at e.g. 60 or 120 Hz.
const smootherstep=(t:number,a:number,b:number)=>t<=(a+b)/2
  ? MathUtils.smootherstep(t,a,b) : 1-MathUtils.smootherstep(b-t,0,b-a);
const aspect=1200/968, pitch=.125, eye=2.14, distance=14.6, half=.314;
export const front=1.16;

// Invert the pinhole projection at the front rail. Work in pixels of the
// uncropped NGA plate so the carpentry and the camera cannot drift apart.
export function railY(pixel:number,z=front) {
  const v=(1-2*pixel/968)*half;
  return eye+(distance-z)*(v-tan(pitch))/(1+v*tan(pitch));
}
export function railX(pixel:number) {
  // On a sloping rail, y (and therefore projected depth) depends on x.
  const k=(2*pixel/1200-1)*half*aspect;
  const depth=(distance-front)*cos(pitch)-(railY(49)-eye)*sin(pitch);
  return 2*k*depth/(1+Math.sqrt(1-4*k*k*depth*.0305*sin(pitch)));
}
// Invert the same camera on the water plane for the bands of floating
// paint in the last shot. At registration these project onto the plate
// independently of screen aspect ratio.
export function waterMark(px:number,py:number,y=.091) {
  const v=(1-2*py/968)*half;
  const t=(eye-y)/(sin(pitch)-v*cos(pitch));
  return {x:(2*px/1200-1)*half*aspect*t,y,z:distance-t*(cos(pitch)+v*sin(pitch))};
}
export const arch=(x:number)=>railY(237)-.0305*x*x;
export const railHeight=railY(49)-arch(0);
const c=monetCues;

// Metres, then unwrapped YXZ angles in degrees and vertical field of view.
// The look swings independently of the dolly. Keep the window in shot as
// the camera cranes up, and let the punt lead the eye back to the bridge.
type Key=[number,number,number,number,number,number,number,number];
const keys:Key[]=[
  // t        x     y      z     tilt   pan    roll  lens
  [0,       45.2, 5.24, -37.2,   13,   -35,    1,   47],
  [1.65,    47.5, 6.38, -38.3,   18,   -29,    2,   46],
  [c.studio,53.8,11.15, -39.4,    9,    -1,   -1,   48],
  [5.15,    58.8,14.72, -39.7,   -7,    34,   -4,   51],
  [c.rise,  57.1,21.7,  -40.4,  -20,    76,   -6,   56],
  [8.45,    35,  46,    -54,    -36,   125,   -4,   60],
  [c.summit, 0,  68,    -65,    -46,   158,    0,   62],
  [12.6,   -27,  50,    -58,    -45,   135,    5,   59],
  [14,     -43,  21,    -49,    -32,    85,    7,   55],
  [15,     -54,   6.15, -47.6,  -12,    46,    4,   48],
  [c.pavilion,-62,2.18, -46.9,    5,    12,    1,   47],
  [16.7,   -65,   1.48, -44.8,    4,   -19,   -4,   46],
  [18.1,   -59,   2.56, -38.2,   -4,   -69,   -6,   51],
  [19.4,   -43,   9.6,  -37.4,  -19,   -94,   -2,   56],
  [20.9,   -21,  15.1,  -39,    -29,  -114,    4,   59],
  [c.river, -5.6, 7.1,  -32.4,  -21,  -151,    7,   58],
  [23.15,   -2.6, 2.56, -22.3,  -10,  -172,    3,   54],
  [c.skim,   -.46,2.04, -14.2,   -9,  -183,   -2,   50],
  [25.1,      .74, .83,  -5.8,    5,  -184,   -2,   53],
  [c.arch,    .54, .84,   0,      2,  -197,    1,   57],
  [26.85,     .08, .94,   4.6,  -12,  -228,    4,   54],
  [c.boat,    .24,1.38,   8.1,  -10,  -268,    4,   48],
  [28.65,     .93,1.87,  11.9,   -7,  -320,    1,   45],
  [29.95,     .48,2.24,  14,     -6,  -354,   -1,   40],
  [c.registered,0,eye,distance,-pitch*180/PI,-360,0,360*atan(half)/PI],
];

export const monetKnots:readonly number[]=keys.map(k=>k[0]);

// Solve the clamped cubic spline on the actual (uneven) time intervals.
// Share velocity AND acceleration at every knot, using quintics for the
// first and last spans so even acceleration matches the two static holds.
function channel(col:number) {
  const p=keys.map(k=>k[col]),n=p.length-1;
  const dt=keys.slice(1).map((k,i)=>k[0]-keys[i][0]);
  const slope=dt.map((h,i)=>(p[i+1]-p[i])/h);
  const a:number[]=[],upper:number[]=[];
  for(let i=0;i<=n;i++) {
    const l=dt[i-1]??0,r=dt[i]??0;
    const diagonal=2*(l+r)-l*(upper[i-1]??0);
    upper.push(r/diagonal);
    a.push((6*((slope[i]??0)-(slope[i-1]??0))-l*(a[i-1]??0))/diagonal);
  }
  for(let i=n-1;i>=0;i--) a[i]-=upper[i]*a[i+1];
  const v=dt.map((h,i)=>slope[i]-h*(2*a[i]+a[i+1])/6);
  v.push(0);
  a[0]=a[n]=0;
  return dt.map((h,i)=>{
    const b=h*v[i],d=.5*h*h*a[i];
    const x=p[i+1]-p[i]-b-d,y=h*v[i+1]-b-2*d,z=.5*h*h*a[i+1]-d;
    const e=10*x-4*y+z,f=-15*x+7*y-2*z,g=6*x-3*y+z;
    return (u:number)=>p[i]+u*(b+u*(d+u*(e+u*(f+g*u))));
  });
}
const [x,y,z,tilt,pan,roll,fov]=[1,2,3,4,5,6,7].map(channel);
function expose(camera:PerspectiveCamera,t:number) {
  let i=0;
  while(i<keys.length-2 && t>keys[i+1][0]) i++;
  const u=Math.min(1,(t-keys[i][0])/(keys[i+1][0]-keys[i][0])),rad=PI/180;
  camera.position.set(x[i](u),y[i](u),z[i](u));
  camera.rotation.set(tilt[i](u)*rad,pan[i](u)*rad,roll[i](u)*rad,'YXZ');
  camera.fov=fov[i](u);
  const portrait=Math.min(1,Math.pow(camera.aspect,.72));
  camera.zoom=lerp(portrait,monetGate(camera.aspect).height,smootherstep(t,c.boat,c.registered));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export class MonetCG {
  private time=0;
  constructor(private camera:PerspectiveCamera) {}
  update(dt:number):FilmFrame {
    const t=this.time=Math.min(c.end,this.time+Math.max(0,dt));
    expose(this.camera,t);
    return {time:t,registration:smootherstep(t,c.boat,c.registered),
      melt:MathUtils.clamp((t-c.registered)/(c.dry-c.registered),0,1),
      mount:smootherstep(t,c.frame,c.mounted),plaque:smootherstep(t,c.title,c.held),done:t>=c.end};
  }
}
