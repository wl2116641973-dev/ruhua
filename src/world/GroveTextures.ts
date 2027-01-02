import * as T from 'three';

// Shared source and sampler state are both required for a single GL upload.
function load() {
  const textures:T.Texture[]=[];
  const loads:Promise<void>[]=[];
  const tile=(name:string,leaf=false)=>{
    const map=new T.Texture();
    textures.push(map);
    map.name='ez-tree/'+name;
    map.wrapS=map.wrapT=leaf ? T.ClampToEdgeWrapping : T.RepeatWrapping;
    map.premultiplyAlpha=leaf;
    if(typeof Image!=='undefined') loads.push(new Promise<void>(resolve=>{
      const img=new Image();
      img.onload=()=>{ map.image=img;map.needsUpdate=true;resolve(); };
      img.onerror=()=>{
        if(typeof ImageData!=='undefined') {
          map.image=new ImageData(new Uint8ClampedArray([128,128,128,255]),1,1);
          map.needsUpdate=true;
        }
        console.warn('本地纹理加载失败',map.name);
        resolve();
      };
      img.src=new URL('./textures/'+map.name,document.baseURI).href;
    }));
    return map;
  };
  const bark=tile('oak.jpg');
  const leaves={ash:tile('ash.png',true),oak:tile('oak.png',true),aspen:tile('aspen.png',true)};
  return {bark,leaves,textures,ready:Promise.all(loads),users:0};
}
let shared:ReturnType<typeof load>|undefined;
export function acquireGrove() {
  const entry=shared??=load();
  entry.users++;
  let held=true;
  return {...entry,release(){
    if(!held) return;
    held=false;
    if(--entry.users===0) {
      entry.textures.forEach(map=>map.dispose());
      shared=undefined;
    }
  }};
}
