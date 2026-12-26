// EXT_meshopt_compression with a virtual fallback buffer. Leave animation
// accessors alone: many are shared, and shorter than an extension record.
import { MeshoptEncoder } from "meshoptimizer/encoder";
import { readFileSync, writeFileSync } from "node:fs";

await MeshoptEncoder.ready;
const raw = readFileSync(0), n = raw.readUInt32LE(12);
const doc = JSON.parse(raw.toString("utf8",20,20+n));
const ext = "EXT_meshopt_compression", webp = "EXT_texture_webp";
doc.extensionsRequired = doc.extensionsUsed = [ext,webp];
for (const t of doc.textures) {
  t.extensions = {[webp]: {source:t.source}};
  delete t.source;
}
let size = 0, virtual = 0;
const chunks = [], modes = new Map();
for (const {primitives} of doc.meshes) {
  for (const p of primitives) {
    for (const i of Object.values(p.attributes)) modes.set(i,"ATTRIBUTES");
    modes.set(p.indices,"TRIANGLES");
  }
}
const compress = new Map();
for (const [i, mode] of modes) {
  const {bufferView,count} = doc.accessors[i];
  compress.set(bufferView,{count,mode});
}
for (const [i,v] of doc.bufferViews.entries()) {
  const from = 28+n+v.byteOffset;
  let data = raw.subarray(from,from+v.byteLength);
  if (compress.has(i)) {
    const {count, mode} = compress.get(i);
    const byteStride = v.byteLength/count;
    data = MeshoptEncoder.encodeGltfBuffer(data,count,byteStride,mode);
    v.extensions = {[ext]: {buffer:0,byteLength:data.length,byteOffset:size,byteStride,count,mode}};
    v.buffer = 1;
    v.byteOffset = virtual;
    virtual += (v.byteLength+3)&~3;
  } else v.byteOffset = size;
  const padding = (-data.length)&3;
  chunks.push(data, Buffer.alloc(padding));
  size += data.length + padding;
}
doc.buffers = [{byteLength:size},{byteLength:virtual,extensions:{[ext]:{fallback:true}}}];
const json = Buffer.from(JSON.stringify(doc));
const len = (json.length+3)&~3;
const words = (...array) => Buffer.from(new Uint32Array(array).buffer);
writeFileSync(1,Buffer.concat([words(0x46546c67,2,28+len+size,len,0x4e4f534a),json,Buffer.alloc(len-json.length,32),words(size,0x004e4942),...chunks]));
