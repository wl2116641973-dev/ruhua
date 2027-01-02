import assert from 'node:assert/strict';

// Use Three flags across the bundled test realm. Textures are independently
// owned, including shader samplers, unlike geometry and material references.
export function watchDisposal(group,extra=[],borrowed=[]) {
  const owned=new Set(extra);
  const textures=new Set();
  const sample=value=>{
    if(value?.isTexture) textures.add(value);
    else if(Array.isArray(value)) value.forEach(sample);
  };
  group.traverse(obj=>{
    if(obj.isInstancedMesh) owned.add(obj);
    if(obj.geometry) owned.add(obj.geometry);
    if(!obj.material) return;
    for(const mat of [obj.material].flat()) {
      owned.add(mat);
      for(const prop of Object.values(mat)) sample(prop);
      for(const uniform of Object.values(mat.uniforms??{})) sample(uniform.value);
    }
  });
  const exempt=new Set(borrowed);
  for(const texture of textures) if(!exempt.has(texture)) owned.add(texture);
  const counts=new Map();
  for(const resource of [...owned,...exempt]) {
    counts.set(resource,0);
    resource.addEventListener('dispose',()=>counts.set(resource,counts.get(resource)+1));
  }
  return ()=>{
    assert.equal(group.children.length,0);
    assert.equal(group.parent,null);
    const errors=[];
    for(const [r,n] of counts) if(n!==(exempt.has(r)?0:1)) {
      errors.push([r.type,r.name,r.uuid,n,exempt.has(r)?'borrowed':'owned']);
    }
    assert.deepEqual(errors,[]);
    console.log('Disposal OK',group.name,owned.size,'resources,',textures.size,'sampled textures');
  };
}
