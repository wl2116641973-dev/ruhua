export function sanitizePngFilename(filename:string):string {
  const stem=filename.replace(/\.png$/i,'')
    .replace(/[\s·\\/:*?"<>|]+/g,'-')
    .replace(/-+/g,'-')
    .replace(/^-+|-+$/g,'');
  return (stem || '星夜回廊')+'.png';
}

/** Encode a canvas to a validated, non-empty PNG blob. */
export async function canvasToValidPngBlob(canvas:HTMLCanvasElement):Promise<Blob|null> {
  if(typeof document==='undefined' || !canvas.width || !canvas.height) return null;
  try {
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob || blob.type!=='image/png' || blob.size<45) return null;
    const header=new DataView(await blob.slice(0,24).arrayBuffer());
    if(header.getUint32(0)!==0x89504e47 || header.getUint32(4)!==0x0d0a1a0a ||
       header.getUint32(12)!==0x49484452 || !header.getUint32(16) || !header.getUint32(20)) return null;
    return blob;
  } catch {
    return null;
  }
}

/** Hand an already-encoded PNG blob to the browser download flow. */
export function triggerBlobDownload(blob:Blob, filename:string):boolean {
  if(typeof document==='undefined' || !blob.size) return false;
  const link=document.createElement('a');
  const url=URL.createObjectURL(blob);
  try {
    link.download=sanitizePngFilename(filename);
    link.href=url;
    link.rel='noopener';
    document.body.appendChild(link);
    link.click();
    return true;
  } catch {
    return false;
  } finally {
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60_000);
  }
}

/** Resolve after the browser has been handed a non-empty PNG. */
export async function downloadCanvasAsPng(canvas:HTMLCanvasElement, filename:string):Promise<boolean> {
  const blob=await canvasToValidPngBlob(canvas);
  return blob ? triggerBlobDownload(blob,filename) : false;
}
