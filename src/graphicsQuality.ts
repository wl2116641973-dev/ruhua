import type { WebGLRenderer } from 'three';

export type Quality = 'standard' | 'smooth';
const preference='ruhua:graphics:v1';
const smoothRenderers=new WeakSet<WebGLRenderer>();

export function isSmooth(renderer:WebGLRenderer) {
  return smoothRenderers.has(renderer);
}

export function setQuality(renderer:WebGLRenderer,quality:Quality,remember=true) {
  if(quality==='smooth') smoothRenderers.add(renderer);
  else smoothRenderers.delete(renderer);
  if(remember) {
    try { localStorage.setItem(preference,quality); } catch { /* Session only. */ }
  }
}

export function initQuality(renderer:WebGLRenderer) {
  let saved:string|null=null;
  try { saved=localStorage.getItem(preference); } catch { /* Restricted storage. */ }
  if(saved==='standard' || saved==='smooth') return setQuality(renderer,saved,false);
  const gl=renderer.getContext();
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  const device=gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  const software=/SwiftShader|llvmpipe|Software|Basic Render Driver|WARP/i.test(device);
  setQuality(renderer,software?'smooth':'standard',false);
}
