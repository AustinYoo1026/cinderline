/** Offline camera review. node --import tsx tools/agents/poses.ts .poses */
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { buildAgent, buildArms, loadAgent } from "../../client/src/agent-model.js";
import { gunModel } from "../../client/src/scene.js";
import { weapon, WEAPONS } from "../../shared/src/config.js";
import { KITS } from "../../shared/src/agents.js";
import assert from "node:assert/strict";

const dir = process.argv[2];
mkdirSync(dir, {recursive:true});
// Node supplies transforms only. Blender reads the actual images from each GLB.
Object.assign(globalThis, { self: globalThis, createImageBitmap: async () => ({}) });
GLTFLoader.prototype.loadAsync = function(url: string) {
  return this.parseAsync(Uint8Array.from(readFileSync("client/public"+url)).buffer, "");
};
const pause = () => new Promise(resolve=>setImmediate(resolve));
const files = new Map<T.BufferGeometry, number>();
function geometry(g:T.BufferGeometry, skin:boolean) {
  if (!files.has(g)) {
    const id=files.size;
    files.set(g,id);
    const data = [g.attributes.position, g.attributes.normal, ...(skin ? [g.attributes.uv,g.attributes.skinIndex,g.attributes.skinWeight] : []), g.index!];
    const arrays = data.map(a=>Float32Array.from(a.array));
    writeFileSync(dir+"/"+id+".bin",Buffer.concat([new Float32Array([g.attributes.position.count]), ...arrays].map(a=>Buffer.from(a.buffer))));
  }
  return files.get(g);
}
for (const {id} of KITS.filter(k=>process.argv.length===3 || process.argv.slice(3).includes(k.id))) {
  const a=await loadAgent(id);
  const poses:Record<string,unknown>={};
  const fp=buildArms(id,gunModel), body=buildAgent(id,false,gunModel);
  await pause();
  const save=(name:string,root:T.Group,far=false)=>{
    root.updateMatrixWorld(true);
    const objects:unknown[]=[];
    root.traverseVisible(o=>{
      if (!(o instanceof T.Mesh)) return;
      const skin=o instanceof T.SkinnedMesh;
      if (skin && (o.name==="far")!==far) return;
      if (skin) {
        o.skeleton.update();
        assert.ok(o.skeleton.boneMatrices.every(Number.isFinite));
        assert.equal(o.material.type,"MeshStandardMaterial");
        assert.ok(o.material.map && o.material.normalMap && o.material.aoMap && o.material.emissiveMap);
      }
      objects.push({mesh:geometry(o.geometry,skin),material:skin?o.name:o.material.color.getHexString(),
        matrix:o.matrixWorld.elements.slice(),bones:skin?Array.from(o.skeleton.boneMatrices):null});
    });
    poses[name]=objects;
  };
  const base={speed:0,crouch:0,ground:true,alive:true,pitch:0,weapon:'tern',act:0};
  // Exercise both LOD branches, including the ghost and outline materials.
  const ghost = buildAgent(id, true, gunModel, true);
  await pause();
  ghost.animate(base, .016);
  const camera = new T.PerspectiveCamera(54, 16/9, .02, 80);
  const lod = ghost.root.getObjectByProperty("isLOD", true) as T.LOD;
  ghost.root.updateMatrixWorld(true);
  for (const distance of [17.99, 18.01]) {
    camera.position.z = distance;
    camera.updateMatrixWorld();
    lod.update(camera);
    const visible:T.SkinnedMesh[] = [];
    lod.traverseVisible(o => { if (o instanceof T.SkinnedMesh) visible.push(o); });
    assert.equal(visible.length, 2);
    assert.equal(visible[0].name, distance < 18 ? "body" : "far");
    assert.equal((visible[0].material as T.Material).opacity, .55);
    assert.equal((visible[1].material as T.Material).side, T.BackSide);
  }
  // The last sample selected the far level. Pitch changes should be held
  // for two 60 Hz frames, then applied using the elapsed time of all three.
  const chest = ghost.root.getObjectByName("chest")!;
  const rest = chest.quaternion.clone(), aim = {...base, pitch: .42};
  ghost.animate(aim, 1/60);
  ghost.animate(aim, 1/60);
  assert.ok(chest.quaternion.equals(rest));
  ghost.animate(aim, 1/60);
  assert.ok(chest.quaternion.angleTo(rest) > .2);
  ghost.animate({...base, alive:false}, .9);
  assert.ok(ghost.root.visible);
  ghost.animate({...base, alive:false}, 12);
  assert.ok(!ghost.root.visible);
  ghost.animate(base, .2);
  assert.ok(ghost.root.visible);

  for (const [name, limit] of Object.entries({arms:8000, body:12000, far:3500})) {
    const m = a.scene.getObjectByName(name) as T.SkinnedMesh;
    assert.ok(m.geometry.index!.count <= limit * 3);
    assert.ok(Array.from(m.geometry.attributes.position.array).every(Number.isFinite));
  }
  assert.ok(readFileSync('client/public/models/agents/'+id+'.glb').length <= 1200000);
  for(const w of WEAPONS){
    await gunModel(w.id);
    fp.animate(w.id,0,.01);body.animate({...base,weapon:w.id},.01);
    await pause();
    for(let i=0;i<3;i++) {
      fp.animate(w.id,0,1);
      body.animate({...base,weapon:w.id},1);
    }
    // The wrist offset from the grip must agree across the independent skins.
    for (const side of ["R", "L"]) {
      const rel = (root:T.Group) => {
        const point = root.getObjectByName("hand"+side)!.getWorldPosition(new T.Vector3());
        return root.getObjectByName("hold")!.worldToLocal(point);
      };
      assert.ok(rel(body.root).distanceTo(rel(fp.root)) < .001, id+" "+w.id+" "+side);
    }
    save("gun-"+w.id,fp.root);
    save("body-"+w.id,body.root);
    if(w.id!=="pick"){
      fp.animate(w.id,1,w.reload*.284);
      save('reload-'+w.id,fp.root);
      fp.animate(w.id,0,.3);
    }
  }
  for(const name of ['holdLong','holdShort','holdMelee','equip','reload','inspect','prepare','cast','ultimate','empty','sprint','cancel']){
    const gun=name==='holdShort'?'pip':name==='holdMelee'?'pick':'tern';
    const act=({reload:1,prepare:2,cast:3,ultimate:4,empty:5,sprint:5} as Record<string,number>)[name]??0;
    for(let i=0;i<4;i++)fp.animate(name==='equip'?'pip':gun,name==='cancel'||name==='cast'?2:0,1);
    if(name==='inspect')fp.inspect();
    const duration=name==='reload'?weapon(gun).reload:name==='equip'?weapon(gun).equip:a.high.get(name)!.duration;
    let t=0;
    for(const [k,phase] of (name==="reload"?[.07,.2,.287,.43,.58,.69,.8,.94]:[.12,.36,.61,.87]).entries()){
      const goal=duration*phase;
      while(t<goal-1e-6){
        const dt=Math.min(1/60,goal-t);
        fp.animate(gun,act,dt,name==="sprint");
        t+=dt;
      }
      await pause();
      save(name+k,fp.root);
    }
  }
  for(const [name,props] of Object.entries({idle:{},run:{speed:5},crouch:{crouch:1},strafeL:{side:-3,speed:3},strafeR:{side:3,speed:3},back:{forward:-3,speed:3},hit:{hit:1},death:{alive:false}})){
    for(let i=0;i<(name==='hit'?4:65);i++)body.animate({...base,hit:0,...props},1/60);
    await pause();
    save(name,body.root);
    if(name==='idle')save("far",body.root,true);
  }
  writeFileSync(dir+"/"+id+".json",JSON.stringify(poses));
  console.log(id,Object.keys(poses).length,"poses");
}
