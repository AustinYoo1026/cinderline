import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { KITS } from "../shared/src/agents.js";

const limits: Record<string, number> = { arms: 8000, body: 12000, far: 3500 };

/** Check the submitted data after decompression. The game culls back faces,
 * which Blender's two-sided preview can hide. */
function inward(path: string) {
  const b = readFileSync(path), n = b.readUInt32LE(12), start = 28 + n;
  const doc = JSON.parse(b.toString("utf8", 20, 20 + n)), bad: string[] = [];
  assert.ok(b.length <= 1_200_000);
  assert.ok(doc.extensionsRequired.includes("EXT_meshopt_compression"));
  assert.ok(doc.images.every((img: { mimeType: string }) => ["image/webp", "image/png"].includes(img.mimeType)));
  assert.deepEqual(doc.meshes.map((m: { name: string }) => m.name).sort(), Object.keys(limits));
  assert.equal(doc.materials.length, 2);
  const hold = doc.nodes.find((node: { name: string }) => node.name === "hold");
  assert.ok(hold.extras.magazines.tern.length);
  const at = (id: number) => {
    const a = doc.accessors[id], v = doc.bufferViews[a.bufferView], ext = v.extensions.EXT_meshopt_compression;
    const data = Buffer.alloc(v.byteLength), offset = start + ext.byteOffset;
    MeshoptDecoder.decodeGltfBuffer(data, ext.count, ext.byteStride, b.subarray(offset, offset + ext.byteLength), ext.mode, ext.filter);
    return { a, data, from: a.byteOffset ?? 0, stride: ext.byteStride };
  };
  for (const mesh of doc.meshes) {
    assert.equal(mesh.primitives.length, 1);
    const p = mesh.primitives[0];
    assert.equal(p.material, mesh.name === "arms" ? 1 : 0);
    const pos = at(p.attributes.POSITION), idx = at(p.indices);
    assert.equal(idx.a.count % 3, 0);
    assert.ok(idx.a.count / 3 <= limits[mesh.name]);
    if (mesh.name === "body") assert.ok(idx.a.count / 3 >= 8000);
    assert.equal(pos.a.componentType, 5126);
    assert.ok([5123, 5125].includes(idx.a.componentType));

    // Reunite UV and hard-normal splits before finding the connected shells.
    const points: number[][] = [], ids = new Map<string, number>(), weld: number[] = [], root: number[] = [];
    for (let i = 0; i < pos.a.count; i++) {
      const o = pos.from + i * pos.stride, q = [0, 4, 8].map(k => pos.data.readFloatLE(o + k));
      assert.ok(q.every(Number.isFinite));
      const key = q.map(x => x.toFixed(5)).join();
      if (!ids.has(key)) {
        ids.set(key, points.length);
        root.push(points.length);
        points.push(q);
      }
      weld.push(ids.get(key)!);
    }
    const find = (x: number) => {
      while (root[x] !== x) x = root[x] = root[root[x]];
      return x;
    };
    const tris: number[][] = [], edges = new Map<number, number>();
    for (let i = 0; i < idx.a.count; i += 3) {
      const t = [0, 1, 2].map(k => {
        const o = idx.from + (i + k) * idx.stride;
        const vertex = idx.a.componentType === 5125 ? idx.data.readUInt32LE(o) : idx.data.readUInt16LE(o);
        assert.ok(vertex < weld.length);
        return weld[vertex];
      });
      tris.push(t);
      root[find(t[1])] = find(t[0]);
      root[find(t[2])] = find(t[0]);
      // A closed piece traverses each edge equally in both directions.
      for (let j = 0; j < 3; j++) {
        const u = t[j], v = t[(j + 1) % 3], key = Math.min(u, v) * points.length + Math.max(u, v);
        edges.set(key, (edges.get(key) ?? 0) + Math.sign(v - u));
      }
    }
    for (const balance of edges.values()) assert.equal(balance, 0, mesh.name + " has an open or reversed seam");
    const volume = new Map<number, number>(), origin = new Map<number, number[]>();
    for (const t of tris) {
      const k = find(t[0]);
      if (!origin.has(k)) origin.set(k, points[t[0]]);
      const o = origin.get(k)!, [x, y, z] = t.map(i => points[i].map((c, j) => c - o[j]));
      const determinant = x[0] * (y[1] * z[2] - y[2] * z[1]) +
        x[1] * (y[2] * z[0] - y[0] * z[2]) + x[2] * (y[0] * z[1] - y[1] * z[0]);
      volume.set(k, (volume.get(k) ?? 0) + determinant / 6);
    }
    for (const [k, v] of volume) if (v < -1e-6) bad.push(`${mesh.name} near ${origin.get(k)!.map(c => c.toFixed(2))}`); // a cubic centimetre
  }
  return bad;
}

for (const k of KITS) test(`no piece of ${k.name} is inside out`, async () => {
  await MeshoptDecoder.ready;
  assert.deepEqual(inward(`client/public/models/agents/${k.id}.glb`), []);
});
