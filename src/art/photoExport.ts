import { canvasToValidPngBlob, sanitizePngFilename, triggerBlobDownload } from './downloadCanvas';

export type PhotoMode='full'|'cinema'|'framed';
export interface Photograph {
  readonly mode:PhotoMode;
  readonly title:string;
  readonly date:string;
  readonly time:number;
}
export interface PhotoExportResult {
  readonly ok:boolean;
  readonly blob?:Blob;
  readonly filename?:string;
}

// Use the limiting edge, including on displays wider than the cinema gate.
// Keep the source rectangle fractional so the two mattes are always equal.
function cinema(w:number,h:number) {
  const scale=Math.min(w/239,h/100);
  return {x:(w-239*scale)/2,y:(h-100*scale)/2,width:239*scale,height:100*scale,scale};
}

function mat(ctx:CanvasRenderingContext2D,shot:Photograph) {
  const {width:w,height:h}=ctx.canvas;
  const short=Math.min(w,h);
  const side=Math.round(short*.05),foot=Math.round(short*.13);
  const rim=Math.round(short*.016),line=Math.max(1,Math.round(short*.0014));
  const paper='#EFE6D1',ink='#111B32',gold='#B79B62';
  // Paint rings instead of clearing the photograph. The same transparent
  // aperture also works on the live overlay, without reading back WebGL.
  function ring(color:string,inset:number,left:number,bottom=left) {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.rect(inset,inset,w-2*inset,h-2*inset);
    ctx.rect(left,left,w-2*left,h-left-bottom);
    ctx.fill('evenodd');
  }
  ring(ink,0,rim);
  ring(gold,rim-line,rim);
  ring(paper,rim,side,foot);
  ring(gold,rim+3*line,rim+4*line);
  ctx.strokeStyle=gold;
  ctx.lineWidth=line;
  ctx.strokeRect(side-1.5*line,side-1.5*line,w-2*side+3*line,h-side-foot+3*line);

  const y=h-(foot+rim+4*line)/2;
  ctx.textBaseline='middle';
  ctx.fillStyle=ink;
  ctx.font=Math.round(short*.053)+'px "Long Cang", KaiTi, serif';
  ctx.fillText(shot.title,side,y,w*.64);
  ctx.textAlign='right';
  ctx.font=Math.round(short*.024)+'px Georgia, serif';
  ctx.fillStyle='#594529';
  ctx.fillText(shot.date,w-side,y,w*.23);
  ctx.textAlign='left';
}

export function preview(overlay:HTMLCanvasElement,source:HTMLCanvasElement,shot:Photograph) {
  const {width:w,height:h}=source;
  overlay.width=w;
  overlay.height=h;
  const ctx=overlay.getContext('2d');
  if(!ctx) return;
  if(shot.mode==='framed') mat(ctx,shot);
  else if(shot.mode==='cinema') {
    const {x,y,width,height}=cinema(w,h);
    ctx.fillStyle='#050810';
    ctx.beginPath();
    ctx.rect(0,0,w,h);
    ctx.rect(x,y,width,height);
    ctx.fill('evenodd');
  }
}

export async function exportPhoto(snapshot:HTMLCanvasElement,shot:Photograph):Promise<PhotoExportResult> {
  const filename=sanitizePngFilename(shot.title+'-'+shot.time+'.png');
  let output=snapshot;
  try {
    if(shot.mode==='cinema') {
      const {x,y,width,height,scale}=cinema(snapshot.width,snapshot.height);
      const print=document.createElement('canvas');
      output=print;
      // Integer multiples give an exact 239:100 PNG even at odd resolutions.
      const units=Math.max(1,Math.round(scale));
      print.width=239*units;
      print.height=100*units;
      const ctx=print.getContext('2d');
      if(!ctx) return {ok:false};
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(snapshot,x,y,width,height,0,0,print.width,print.height);
    } else if(shot.mode==='framed') {
      let timeout:number|undefined;
      try {
        await Promise.race([document.fonts.load('36px "Long Cang"',shot.title),
          new Promise(resolve=>{timeout=window.setTimeout(resolve,1200);})]);
      } catch { /* The local fallback font is sufficient for the print. */ }
      finally { window.clearTimeout(timeout); }
      const ctx=snapshot.getContext('2d');
      if(!ctx) return {ok:false};
      mat(ctx,shot);
    }
    const blob=await canvasToValidPngBlob(output);
    if(!blob) return {ok:false};
    return {ok:triggerBlobDownload(blob,filename),blob,filename};
  } finally {
    if(output!==snapshot) output.width=output.height=0;
  }
}
