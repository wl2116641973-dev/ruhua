import * as T from 'three';
import { patch,loft,tau } from '../gameplay/Atelier';

const {sin,cos,PI,pow}=Math;
// Radial ripples die away towards the sinus. Fold the last ring back over
// itself for a waxy rolled edge with a highlight visible at water level.
export function floatingLeaf(fine=true) {
  const rings=fine?[.003,.44,.79,.935,.99,1,.99]:[.003,.86,1];
  return patch(fine?48:21,rings.length-1,(p,u,v)=>{
    const a=.102+u*(tau-.204),r=rings[Math.round(v*(rings.length-1))];
    const f=r*(1+.029*sin(a*5)+.017*cos(a*9)+.009*sin(a*18))*(1-.114*cos(a));
    const lip=.046+.031*sin(a*3)+.016*cos(a*7)+.014*sin(a*15);
    p.set(f*cos(a),.006+.017*r+lip*r**5-.019*(v===1?1:0),-f*sin(a));
  },false);
}

export function petal(fine=true) {
  return patch(fine?6:2,fine?10:5,(p,s,t)=>{
    const a=2*s-1,b=sin(PI*t),w=a*(.018+.55*b**.65*(.73+.55*t));
    const rim=a*a*(.092*b+.023*sin(t*PI*3)*b);
    p.set(w+.038*sin(PI*t)*t,.012+.19*t*t+.11*t**6+1.4*rim+.013*cos(a*PI)*b,t);
  },false);
}
export function anther(fine=true) {
  return loft([[-1,.21],[-.34,.39],[.14,.52],[.32,.89],[.7,.78],[.94,.42],[1,.01]],fine?9:4,
    (p,u,v)=>{p.z+=.54*v*v;p.x*=1+.118*cos(3*tau*u)});
}
export function floret() {
  return patch(10,5,(p,u,t)=>{
    const a=tau*u,r=.048+sin(t*PI)**.58*(1.35-.77*t);
    p.set(sin(a)*r,.96-1.95*t+.28*sin(3*a)*t*t,.67*cos(a)*r+.45*t*t+.27*cos(2*a)*r);
  });
}
export function rosette() {
  // A continuous rolled petal winds inwards, shading the throat.
  return patch(39,3,(p,u,v)=>{
    const a=tau*u*2.8,wave=cos(5*a+u);
    const r=(.043+.96*u**.73)*(.26+.75*v)+.106*wave*v;
    p.set(r*sin(a),-.55+.66*v+.72*(1-u)+.16*wave*v,r*cos(a));
  },false);
}
export function hydrangea() {
  return patch(12,1,(p,u,v)=>{
    const a=tau*u,r=(.102+v)*(.72+.36*cos(4*a));
    p.set(r*sin(a),.072+.45*v*v+.22*sin(4*a)*v,r*cos(a));
  });
}
export function boulder() {
  return patch(16,9,(p,u,v)=>{
    const a=tau*u,h=PI*(v-.5),r=pow(Math.max(0,cos(h)),.78)*(.94+.12*sin(3*a+v)+.06*cos(5*a-4*v));
    p.set(r*sin(a)+.12*sin(h),sin(h)*(.89+.079*cos(4*a)*r)+.06*r*sin(2*a),r*cos(a));
  });
}
