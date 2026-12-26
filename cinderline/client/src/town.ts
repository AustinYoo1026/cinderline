/** The town: solid walls and floors that match the collision, dressed with the packed models of tools/pack_town.py. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BOTTOM, MAP } from "../../shared/src/world.js";
import { crates, isCrate } from "./crates.js";
import { settings } from "./store.js";
import art from "./town-materials.json";

type R4 = [number, number, number, number];
type Surface = { tex: string; tint: number[]; mean: number[]; tile: number; rough: number; metal: number; bump: number; joint: number[]; dark: number; detail: number };
const surfaces = art.surface as unknown as Record<string, Surface>, ink = art.ink as Record<string, number>, glows = art.glow as unknown as Record<string, [number[], number]>, rooms = art.room as unknown as Record<string, [number[], number, number, number, number, number]>;

/* ---------- materials ---------- */
const loader = new THREE.TextureLoader(), textures = new Map<string, THREE.Texture>();
function texture(name: string, kind: "Color" | "NormalDX") {
  const key = `${name}_${kind}`; let t = textures.get(key);
  if (!t) { t = loader.load(`/textures/${key}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = settings.quality === "low" ? 2 : 8; if (kind === "Color") t.colorSpace = THREE.SRGBColorSpace; textures.set(key, t); }
  return t;
}
// Every surface is mapped from its place in the world, so walls of any size share one scale and nothing needs unwrapping.
// The maths works in the art's own axes: north, east, up.
const VERTEX = "varying vec3 vPlace; varying vec3 vFacing;";
const SPACE = /* glsl */ `
varying vec3 vPlace; varying vec3 vFacing;
vec3 plan(vec3 v) { return vec3(-v.z, v.x, v.y); }
vec2 metres(vec3 p, vec3 n) { vec3 a = abs(n); return a.z > 0.7 ? p.xy : (a.x > a.y ? vec2(p.y * sign(n.x), -p.z) : vec2(-p.x * sign(n.y), -p.z)); }
float hash1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float stain(vec2 uv) { vec2 q = uv * 0.37; float sum = 0.0; for (int o = 0; o < 2; o++) { vec2 c = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); sum += mix(mix(hash1(c), hash1(c + vec2(1, 0)), f.x), mix(hash1(c + vec2(0, 1)), hash1(c + vec2(1, 1)), f.x), f.y) * (o == 1 ? 0.35 : 0.65); q = q * 3.7 + 11.0; } return sum; }
`;
const SURFACE_HEAD = /* glsl */ `${SPACE}
uniform sampler2D grainMap; uniform sampler2D bumpMap2; uniform vec3 tint; uniform vec3 mean; uniform vec3 joint; uniform vec4 look; uniform vec2 rough;
float wear = 0.0;
`;
const SURFACE_COLOUR = /* glsl */ `
{ vec3 n = normalize(plan(vFacing)); vec2 uv = metres(plan(vPlace), n); vec3 tex = texture2D(grainMap, uv / look.x).rgb; float noise = stain(uv);
  vec3 base = tint * mix(vec3(1.0), clamp(tex / max(mean, 0.01), 0.25, 1.9), look.z) * (0.86 + 0.28 * noise);
  float grain = clamp(tex.g / max(mean.g, 0.01) - 0.54, 0.0, 1.0), damp = clamp((0.45 - noise) * 3.4, 0.0, 1.0) * (1.0 - grain) * look.z, line = 0.0, edge = 0.0, worn = 0.0;
  if (joint.x > 0.0) { vec2 g = abs(fract(uv / joint.xy + 0.5) - 0.5) * joint.xy, wide = fwidth(uv) + 0.0001, l = (1.0 - smoothstep(vec2(0.006), 0.006 + wide, g)) * clamp(0.03 / wide, 0.0, 1.0); line = max(l.x, l.y) * look.w; edge = (1.0 - smoothstep(0.004, 0.042, min(g.x, g.y))) * max(0.0, look.w); }
  if (joint.z != 0.0) { float across = (joint.z > 0.0 ? uv.y : uv.x) - abs(joint.z); worn = (1.0 - smoothstep(0.27, 1.52, abs(across + 0.46 * (noise - 0.5)))) * (0.42 + 0.45 * grain); }
  diffuseColor.rgb = base * (1.0 - line - damp * 0.23 - edge * (0.34 - grain * 0.56) + 0.091 * worn); wear = (noise - 0.5) * 0.12 - damp * 0.12 - 0.14 * worn; }
`;
const SURFACE_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{ vec3 n = normalize(plan(vFacing)), a = abs(n), t = a.z > 0.7 ? vec3(1, 0, 0) : (a.x > a.y ? vec3(0, sign(n.x), 0) : vec3(-sign(n.y), 0, 0)), b = a.z > 0.7 ? vec3(0, 1, 0) : vec3(0, 0, -1);
  vec2 d = texture2D(bumpMap2, metres(plan(vPlace), n) / look.x).xy * 2.0 - 1.0; n = normalize(n + (t * d.x + b * d.y) * look.y); normal = normalize((viewMatrix * vec4(n.y, n.z, -n.x, 0.0)).xyz); }
`;
const PLACE = "#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = mat3(modelMatrix) * normal;";
const made = new Map<string, THREE.Material>();
/** Reflections for metal and glass: a plain sky over a dull ground. Set by the stage. */
let sky: THREE.Texture | null = null;
export function reflect(t: THREE.Texture) { sky = t; for (const m of made.values()) if (m instanceof THREE.MeshStandardMaterial) { m.envMap = t; m.needsUpdate = true; } }
export function material(slot: string): THREE.Material {
  const old = made.get(slot); if (old) return old; let m: THREE.Material; const s = surfaces[slot], cheap = settings.quality === "low";
  if (s) {
    const o = { color: "#ffffff" }, full = cheap ? new THREE.MeshLambertMaterial(o) : new THREE.MeshStandardMaterial({ ...o, roughness: Math.min(1, s.rough * 0.85), metalness: s.metal, envMap: sky, envMapIntensity: 0.55 }), vec = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]);
    full.onBeforeCompile = (p) => {
      Object.assign(p.uniforms, { grainMap: { value: texture(s.tex, "Color") }, tint: { value: vec(s.tint) }, mean: { value: vec(s.mean) }, joint: { value: vec(s.joint) }, look: { value: new THREE.Vector4(s.tile, s.bump, s.detail, s.dark) }, ...(cheap ? {} : { bumpMap2: { value: texture(s.tex, "NormalDX") } }) });
      p.vertexShader = `${VERTEX}\n${p.vertexShader}`.replace("#include <begin_vertex>", PLACE); p.fragmentShader = `${SURFACE_HEAD}\n${p.fragmentShader}`.replace("#include <map_fragment>", SURFACE_COLOUR);
      if (!cheap) p.fragmentShader = p.fragmentShader.replace("#include <normal_fragment_maps>", SURFACE_NORMAL).replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(roughness + wear, 0.05, 1.0);");
    };
    full.customProgramCacheKey = () => `town${cheap}`; m = full;
  } else if (slot in ink) m = ink[slot] ? new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setScalar(1.25) }) : cheap ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15, envMap: sky, envMapIntensity: 0.55 });
  else if (glows[slot]) { const [c, k] = glows[slot]; m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] * k, c[1] * k, c[2] * k) }); }
  else if (rooms[slot]) {
    const [c, light, w, h, d, blind] = rooms[slot];
    m = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), wall: { value: new THREE.Vector3(...(c as [number, number, number])) }, room: { value: new THREE.Vector3(w, h, d) }, light: { value: light }, blind: { value: blind } }, fog: true,
      vertexShader: `${VERTEX} varying vec2 vPane; varying float vSeed; attribute vec3 color; \n#include <fog_pars_vertex>\nvoid main() { vPane = uv; vSeed = color.r; #include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = normal; vec4 mvPosition = viewMatrix * vec4(vPlace, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`.replace("#include <begin_vertex>", "\n"),
      // A box room behind every pane: the ray from the eye meets a wall, the floor, the ceiling, shelves or a blind.
      fragmentShader: `${SPACE} varying vec2 vPane; varying float vSeed; uniform vec3 wall; uniform vec3 room; uniform float light; uniform float blind;\n#include <common>\n#include <fog_pars_fragment>\n
void main() {
  vec3 n = normalize(plan(vFacing)), v = normalize(plan(vPlace - cameraPosition)), t = abs(n.z) > 0.95 ? vec3(1, 0, 0) : normalize(cross(vec3(0, 0, 1), n)), d = vec3(dot(v, t), v.z, max(dot(v, -n), 0.05));
  vec2 cell = vec2(vPane.x / room.x + 0.5, -vPane.y / room.y), id = floor(cell), q = fract(cell) * room.xy; float h = fract(sin(dot(id + vSeed * 17.3, vec2(41.3, 289.1))) * 43758.5);
  vec3 s = vec3(d.x > 0.0 ? (room.x - q.x) / max(d.x, 1e-4) : q.x / max(-d.x, 1e-4), d.y > 0.0 ? (room.y - q.y) / max(d.y, 1e-4) : q.y / max(-d.y, 1e-4), room.z / d.z); float hit = min(s.x, min(s.y, s.z)); vec3 w = vec3(q, 0.0) + d * hit;
  float shade = (hit == s.z ? 0.8 : (hit == s.y ? (d.y > 0.0 ? 1.15 : 0.42) : 0.62)) * (0.55 + 0.45 * clamp(w.y / room.y + 0.2, 0.0, 1.0)); vec3 c = wall * shade;
  if (hit == s.z && room.z > 1.0) { float row = w.y / 0.46, spot = w.x * 5.5, goods = fract(sin(dot(vec2(floor(spot), floor(row)) + id * 7.0 + vSeed * 9.0, vec2(12.9898, 78.233))) * 43758.5);
    float on = step(fract(row), 0.25 + 0.6 * goods) * step(0.08, fract(spot)) * step(0.12, fract(row)) * step(w.y, room.y * 0.8); c = mix(c, wall * mix(vec3(0.55, 0.62, 0.70), vec3(1.0, 0.78, 0.55), fract(goods * 7.7)) * (0.55 + 0.35 * fract(goods * 3.1)), on * 0.8) * (fract(row) < 0.12 ? 0.62 : 1.0); }
  float to = blind >= 1.0 ? 0.0 : (h < blind * 2.0 ? 0.25 + h : 1.0); if (q.y / room.y > to) c = wall * (0.75 + 0.12 * step(0.25, fract(q.y * 12.0)));
  gl_FragColor = vec4(c * light + 0.02, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}` });
  } else if (slot === "Mountain") m = new THREE.MeshLambertMaterial({ color: "#8fa3a8", emissive: "#6d8794", emissiveIntensity: 0.55, fog: false });
  else m = new THREE.MeshBasicMaterial({ color: "#eef3f6" });
  made.set(slot, m); return m;
}

/* ---------- solid parts ---------- */
const slab = ([e0, n0, e1, n1]: R4, y0: number, y1: number, yaw = 0) => { const g = new THREE.BoxGeometry(e1 - e0, y1 - y0, n1 - n0); if (yaw) g.rotateY(-yaw * Math.PI / 180); return g.translate((e0 + e1) / 2, (y0 + y1) / 2, -(n0 + n1) / 2); };
export interface Solid { name: string; slot: string; geometry: THREE.BufferGeometry }
/** Walls, floors and roofs exactly where the collision has them. All reach down to the same depth, so no step or platform leaves a gap to see under. */
export function solids(): Solid[] {
  const out: Solid[] = [], add = (name: string, slot: string, geometry: THREE.BufferGeometry) => out.push({ name, slot, geometry });
  MAP.buildings.forEach((b, i) => add(b.name, art.solid.buildings[i], slab(b.rect as R4, BOTTOM, b.top)));
  MAP.floors.forEach((f, i) => {
    const r = f.rect as R4, slot = art.solid.floors[i];
    if (typeof f.z === "number") add(f.name, slot, slab(r, BOTTOM, f.z));
    else {
      const [axis, low, high] = f.z as [string, number, number], full = f.area as R4, along = axis === "e", at = (v: number) => low + (high - low) * (along ? (v - full[0]) / (full[2] - full[0]) : (v - full[1]) / (full[3] - full[1]));
      if (f.stairs) {
        const n = Math.max(6, Math.round(Math.abs(high - low) / 0.165)), a = along ? full[0] : full[1], size = (along ? full[2] - full[0] : full[3] - full[1]) / n;
        for (let k = 0; k < n; k++) { const t0 = Math.max(a + size * k, along ? r[0] : r[1]), t1 = Math.min(a + size * (k + 1), along ? r[2] : r[3]); if (t1 > t0 + 1e-6) add(f.name, slot, slab(along ? [t0, r[1], t1, r[3]] : [r[0], t0, r[2], t1], BOTTOM, at(a + size * (k + 0.5)))); }
      } else { const g = slab(r, BOTTOM, 0), p = g.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) > BOTTOM + 0.01) p.setY(k, at(along ? p.getX(k) : -p.getZ(k))); g.computeVertexNormals(); add(f.name, slot, g); }
    }
    if (f.roof !== null) add(`Roof_${f.name}`, art.solid.roofs[i], slab(r, f.roof, art.solid.roofTops[i]!));
  });
  return out;
}

/* ---------- dressing ---------- */
type Part = [vertices: number, indices: number, pos: number, nor: number, uv: number, idx: number];
interface Pack { meshes: Record<string, Part[]>; batches: [mesh: string, slots: string[], shadow: boolean, places: number[]][] }
/** Joins every copy of every model into one mesh per material: few draw calls, no matter how many pieces. */
function dress(pack: Pack, bin: ArrayBuffer, group: THREE.Group) {
  const lots = new Map<string, { slot: string; shadow: boolean; v: number; i: number; uses: [Part, number[]][] }>();
  for (const [mesh, slots, shadow, places] of pack.batches) {
    if (isCrate(mesh)) continue;
    pack.meshes[mesh].forEach((part, k) => { const key = `${slots[k]}|${shadow}`, lot = lots.get(key) ?? { slot: slots[k], shadow, v: 0, i: 0, uses: [] }, n = places.length / 7; lot.v += part[0] * n; lot.i += part[1] * n; lot.uses.push([part, places]); lots.set(key, lot); });
  }
  for (const { slot, shadow, v, i, uses } of lots.values()) {
    const pos = new Float32Array(v * 3), nor = new Int8Array(v * 4), idx = new Uint32Array(i), pane = !!rooms[slot], uvs = pane ? new Float32Array(v * 2) : null, painted = slot in ink || pane, col = painted ? new Float32Array(v * 3) : null; let av = 0, ai = 0;
    for (const [part, places] of uses) {
      const [n, count] = part, p = new Float32Array(bin, part[2], n * 3), q = new Int8Array(bin, part[3], n * 3), u = new Float32Array(bin, part[4], n * 2), x = new Uint32Array(bin, part[5], count);
      for (let o = 0; o < places.length; o += 7) {
        const [e, north, up, yaw, sx, sy, sz] = places.slice(o, o + 7), a = yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), seed = Math.abs(Math.sin(e * 12.9898 + north * 78.233 + up * 3.7) * 43758.5) % 1;
        for (let k = 0; k < n; k++) {
          // Model axes are x out of the face, z along it; the plan is east, north.
          const lx = p[k * 3] * sx, ly = p[k * 3 + 2] * sy, w = av + k; pos[w * 3] = e + lx * s + ly * c; pos[w * 3 + 1] = up + p[k * 3 + 1] * sz; pos[w * 3 + 2] = -(north + lx * c - ly * s);
          let nx = q[k * 3] / sx, ny = q[k * 3 + 2] / sy, nz = q[k * 3 + 1] / sz; const l = 127 / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l; nor[w * 4] = nx * s + ny * c; nor[w * 4 + 1] = nz; nor[w * 4 + 2] = -(nx * c - ny * s);
          if (uvs) { uvs[w * 2] = u[k * 2]; uvs[w * 2 + 1] = u[k * 2 + 1]; }
          if (col) { if (pane) col[w * 3] = seed; else { const ix = Math.floor(u[k * 2]), iy = Math.floor(u[k * 2 + 1]), hx = ix >> 3, hy = iy >> 3, r = hx / 31, g = ((ix - 8 * hx) * 4 + ((iy - 8 * hy) >> 1)) / 31, b = hy / 31; col[w * 3] = r * r; col[w * 3 + 1] = g * g; col[w * 3 + 2] = b * b; } }
        }
        const mirrored = sx * sy * sz < 0; for (let k = 0; k < count; k += 3) { idx[ai + k] = av + x[k]; idx[ai + k + 1] = av + x[k + (mirrored ? 2 : 1)]; idx[ai + k + 2] = av + x[k + (mirrored ? 1 : 2)]; } av += n; ai += count;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true)); if (uvs) g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2)); if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    put(group, g, material(slot), shadow && slot !== "Mountain");
  }
}
function put(group: THREE.Group, g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean) { const mesh = new THREE.Mesh(g, m); mesh.castShadow = shadow; mesh.receiveShadow = !(m instanceof THREE.MeshBasicMaterial); mesh.matrixAutoUpdate = false; group.add(mesh); return mesh; }

/** Every sign and shop name in one picture and one mesh. */
function writing(group: THREE.Group) {
  type Sign = [text: string, e: number, n: number, up: number, facing: number, size: number];
  const floorOf = (e: number, n: number) => { const a = [...MAP.areas].reverse().find(({ rect: r }) => e >= r[0] && e <= r[2] && n >= r[1] && n <= r[3]); return typeof a?.z === "number" ? a.z : 0; };
  const plates: THREE.BufferGeometry[] = [], all: { s: Sign; out: number; colour: string }[] = [];
  for (const s of MAP.signs as unknown as Sign[]) {
    const a = s[4] * Math.PI / 180, x = Math.sin(a), y = Math.cos(a), up = s[3] + floorOf(s[1] + x * 0.5, s[2] + y * 0.5), wide = Math.max(1.2, s[0].length * s[5] * 0.0062 + 0.3), g = new THREE.BoxGeometry(wide, s[5] * 0.0125, 0.1); g.rotateY(Math.PI - a); g.translate(s[1] + x * 0.06, up, -(s[2] + y * 0.06)); plates.push(g); all.push({ s: [s[0], s[1], s[2], up, s[4], s[5]], out: 0.12, colour: "#f5f5f0" });
  }
  for (const s of art.texts as unknown as Sign[]) all.push({ s, out: 0.02, colour: s[5] < 26 ? "#ffedbf" : "#eee8dc" });
  put(group, mergeGeometries(plates), material("SignDark"), false);
  const cv = document.createElement("canvas"); cv.width = cv.height = 2048; const g = cv.getContext("2d")!, spots = new Map<string, [number, number, number]>(), row = 46; let x = 4, y = 0; g.font = "700 34px system-ui"; g.textBaseline = "middle";
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const { s: [text, e, n, up, facing, size], out, colour } of all) {
    const key = text + colour; let at = spots.get(key); if (!at) { const w = Math.min(2000, Math.ceil(g.measureText(text).width) + 8); if (x + w > 2044) { x = 4; y += row; } at = [x, y, w]; g.fillStyle = colour; g.fillText(text, x + 4, y + row / 2, w); spots.set(key, at); x += w + 6; }
    const h = size / 100 * 1.25, half = h * at[2] / row / 2, a = facing * Math.PI / 180, sx = Math.sin(a), sy = Math.cos(a), base = pos.length / 3;
    // Seen from in front, reading goes from the left: against the clock from the way it faces.
    for (const [k, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(e + sx * out - sy * half * k, up + v * h / 2, -(n + sy * out + sx * half * k)); uv.push((at[0] + (k > 0 ? at[2] : 0)) / 2048, 1 - (at[1] + (v > 0 ? 0 : row)) / 2048); } idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(idx); const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  put(group, q, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }), false);
}

export interface Town { root: THREE.Group; /** Resolves once the models are in. */ ready: Promise<void>; }
export function buildTown(): Town {
  const root = new THREE.Group(), byslot = new Map<string, THREE.BufferGeometry[]>(); root.name = "town";
  for (const s of solids()) byslot.set(s.slot, [...(byslot.get(s.slot) ?? []), s.geometry]);
  for (const [slot, parts] of byslot) put(root, mergeGeometries(parts), material(slot), true);
  root.add(crates(material)); writing(root);
  // Plain blocks stand in for cover until its models have arrived, so nothing solid is ever invisible.
  const spare = put(root, mergeGeometries(MAP.props.filter((p) => !isCrate(p.name)).map((p) => slab(p.rect as R4, p.base!, p.base! + p.h, p.yaw))), material("Panel"), true);
  const ready = Promise.all([fetch("/models/town.json"), fetch("/models/town.bin")]).then(async ([a, b]) => { if (!a.ok || !b.ok) throw new Error("town models missing"); dress(await a.json(), await b.arrayBuffer(), root); root.remove(spare); spare.geometry.dispose(); }).catch((e) => console.warn(e));
  return { root, ready };
}
