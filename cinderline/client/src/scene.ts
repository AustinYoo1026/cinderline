/** Everything drawn: the town, characters, guns and shot effects. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { AGENTS, agent, MOVE, WEAPONS } from "../../shared/src/config.js";
import { MAP, ROOF_TOP } from "../../shared/src/world.js";
import points from "./weapon-points.json";
import { settings } from "./store.js";
type R4 = [number, number, number, number];

const WALLS: Record<string, string> = { Homes: "#e3c9a4", Shops: "#d9a98a", Station: "#a9bccb", Facility: "#c9cfd2", Admin: "#c4b9cf" };
const FLOORS: Record<string, string> = { Pavement: "#a7a39b", Plaza: "#c2b69f", Tile: "#b4bfc2", Concrete: "#9da2a4" };
const LOOKS: Record<string, string> = { Facade: "#8a5f52", Metal: "#4f6673", Planter: "#5f7a4c", Wood: "#a87642", Concrete: "#8b8f92", Landmark: "#e8e2d2", Glass: "#7fb7c4", Rail: "#465762", Tank: "#d7dadb", Train: "#c4553a" };
const tinted = (g: THREE.BufferGeometry, colour: string, shade = 0) => {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(colour), pos = n.attributes.position, nor = n.attributes.normal, a = new Float32Array(pos.count * 3); let low = Infinity;
  for (let i = 0; i < pos.count; i++) low = Math.min(low, pos.getY(i));
  // Darker towards the foot of upright faces: cheap contact shadow that costs nothing at run time.
  for (let i = 0; i < pos.count; i++) { const k = shade && Math.abs(nor.getY(i)) < 0.5 && pos.getY(i) < low + 0.05 ? 1 - shade : 1; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
  n.setAttribute("color", new THREE.BufferAttribute(a, 3)); n.deleteAttribute("uv"); return n;
};
const slab = ([e0, n0, e1, n1]: R4, y0: number, y1: number, yaw = 0) => { const g = new THREE.BoxGeometry(e1 - e0, y1 - y0, n1 - n0); if (yaw) g.rotateY(-yaw * Math.PI / 180); return g.translate((e0 + e1) / 2, (y0 + y1) / 2, -(n0 + n1) / 2); };

export function buildTown(): THREE.Group {
  const parts: THREE.BufferGeometry[] = [], group = new THREE.Group();
  for (const b of MAP.buildings) {
    const r = b.rect as R4, base = WALLS[b.district]; parts.push(tinted(slab(r, -1.6, b.top), base, 0.3));
    const e = (r[2] - r[0]) / 2, n = (r[3] - r[1]) / 2; parts.push(tinted(slab([r[0] - 0.12, r[1] - 0.12, r[2] + 0.12, r[3] + 0.12], b.top, b.top + 0.25), "#6e4a40"));
    if (Math.min(e, n) > 2) parts.push(tinted(slab([r[0] + e * 0.6, r[1] + n * 0.6, r[2] - e * 0.6, r[3] - n * 0.6], b.top + 0.25, b.top + 1.6), "#8f8a84"));
  }
  for (const f of MAP.floors) {
    const r = f.rect as R4;
    if (typeof f.z === "number") parts.push(tinted(slab(r, f.z - (f.z > 1 ? 3 : 0.4), f.z), FLOORS[f.floor]));
    else {
      const [axis, low, high] = f.z as [string, number, number], n = f.stairs ? Math.max(3, Math.round(Math.abs(high - low) / 0.17)) : 24;
      for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, y = low + (high - low) * (t0 + t1) / 2, s: R4 = axis === "e" ? [r[0] + (r[2] - r[0]) * t0, r[1], r[0] + (r[2] - r[0]) * t1, r[3]] : [r[0], r[1] + (r[3] - r[1]) * t0, r[2], r[1] + (r[3] - r[1]) * t1]; parts.push(tinted(slab(s, Math.min(low, high) - 0.4, y), f.stairs && i % 2 ? "#b8b2a6" : FLOORS[f.floor])); }
    }
    if (f.roof !== null) parts.push(tinted(slab(r, f.roof, ROOF_TOP), "#d6d3ca"));
  }
  for (const p of MAP.props) {
    const r = p.rect as R4; parts.push(tinted(slab(r, p.base!, p.base! + p.h, p.yaw), LOOKS[p.look] ?? "#888", 0.25));
    if (p.h > 0.7 && p.h < 4 && !["Rail", "Glass"].includes(p.look)) parts.push(tinted(slab([r[0] - 0.03, r[1] - 0.03, r[2] + 0.03, r[3] + 0.03], p.base! + p.h - 0.07, p.base! + p.h + 0.005, p.yaw), p.look === "Planter" ? "#8bab63" : "#e9d9b0"));
  }
  for (const [, r, z0, z1, look] of MAP.landmarks as unknown as [string, R4, number, number, string][]) parts.push(tinted(slab(r, z0, z1), look === "NeonA" ? "#ee7b35" : look === "NeonB" ? "#3f8fe0" : "#ded9cc"));
  const town = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true })); town.castShadow = town.receiveShadow = true; town.matrixAutoUpdate = false; group.add(town);

  for (const s of MAP.sites) { const r = s.rect as R4, c = s.name === "A" ? "#ee7b35" : "#3f8fe0", line = 0.14; for (const q of [[r[0], r[1], r[2], r[1] + line], [r[0], r[3] - line, r[2], r[3]], [r[0], r[1], r[0] + line, r[3]], [r[2] - line, r[1], r[2], r[3]]] as R4[]) group.add(new THREE.Mesh(slab(q, 0.001, 0.012), new THREE.MeshBasicMaterial({ color: c }))); }
  for (const [text, e, n, up, face, size] of MAP.signs as unknown as [string, number, number, number, number, number][]) {
    const h = size / 100, cv = document.createElement("canvas"), g = cv.getContext("2d")!; g.font = "700 96px system-ui"; cv.width = Math.ceil(g.measureText(text).width) + 24; cv.height = 120; g.font = "700 96px system-ui"; g.fillStyle = "#2b2f36"; g.textBaseline = "middle"; g.fillText(text, 12, 64);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * cv.width / cv.height, h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })), a = face * Math.PI / 180, floor = MAP.areas.find((x) => x.name === "AttackSpawn" && n <= 24 && e >= 12)?.z;
    m.position.set(e + Math.sin(a) * 0.04, up + (typeof floor === "number" && n < 20 ? floor : 0), -(n + Math.cos(a) * 0.04)); m.rotation.y = Math.PI - a; group.add(m);
  }
  return group;
}
export function buildBarriers() { const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: "#ffb55e", transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }); for (const [, r] of MAP.barriers as unknown as [string, R4][]) g.add(new THREE.Mesh(slab(r, -1.5, 3), mat)); return g; }

/** A figure per agent: shared skeleton of pivots, but its own build and gear. Hitboxes do not depend on any of it. */
export interface Figure { root: THREE.Group; animate(o: { speed: number; crouch: number; pitch: number; alive: boolean; ground: boolean; weapon: string }, dt: number): void }
export function buildFigure(id: string, enemy: boolean): Figure {
  const a = agent(id || AGENTS[0].id), root = new THREE.Group(), body = new THREE.Group(), main = new THREE.MeshLambertMaterial({ color: a.look.primary }), trim = new THREE.MeshLambertMaterial({ color: a.look.accent }), dark = new THREE.MeshLambertMaterial({ color: "#26282d" }), skin = new THREE.MeshLambertMaterial({ color: { hush: "#b98d74", vesper: "#8a5a44", fenn: "#c99a78", sorrel: "#6f4836", brack: "#d3a384", tally: "#a87558", quarry: "#7f5a48" }[a.id] });
  const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; to.add(o); return o; }, box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z), tube = (r0: number, r1: number, h: number, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n);
  const wide = { quarry: 1.22, brack: 1.18, fenn: 0.88, hush: 0.94 }[a.id as string] ?? 1; root.add(body);
  const torso = new THREE.Group(); torso.position.y = 0.9; body.add(torso); add(torso, tube(0.2 * wide, 0.16 * wide, 0.52, 8), main, 0, 0.28).scale.z = 0.72; add(torso, tube(0.165 * wide, 0.165 * wide, 0.07, 8), trim, 0, 0.02).scale.z = 0.76;
  const head = new THREE.Group(); head.position.y = 0.74; torso.add(head); add(head, new THREE.SphereGeometry(0.125, 14, 10), skin); 
  const leg = (s: number) => { const p = new THREE.Group(); p.position.set(0.09 * s * wide, 0.9, 0); body.add(p); add(p, tube(0.082 * wide, 0.06, 0.46, 8), dark, 0, -0.22); const k = new THREE.Group(); k.position.y = -0.45; p.add(k); add(k, tube(0.062, 0.052, 0.4, 8), a.id === "fenn" ? main : dark, 0, -0.2); add(k, box(0.11, 0.09, 0.25), trim, 0, -0.4, -0.04); return { p, k }; }, legs = [leg(-1), leg(1)];
  const arms = new THREE.Group(); arms.position.y = 0.46; torso.add(arms); for (const s of [-1, 1]) { add(arms, tube(0.058 * wide, 0.05, 0.34, 8), main, 0.19 * s * wide, -0.1, -0.1, 0.8, 0.15 * s); add(arms, tube(0.045, 0.042, 0.32, 8), skin, 0.12 * s, -0.17, -0.33, 1.45, s * 0.25); }
  const hold = new THREE.Group(); hold.position.set(0.05, -0.12, -0.42); arms.add(hold);
  if (a.id === "hush") { add(head, box(0.2, 0.11, 0.1), dark, 0, -0.05, -0.09); for (const s of [-1, 1]) { add(head, tube(0.05, 0.05, 0.05), trim, 0.13 * s, 0, 0, 0, Math.PI / 2); add(torso, new THREE.TorusGeometry(0.07, 0.022, 6, 14), trim, 0.31 * s, 0.62, 0.16, 1); } add(torso, tube(0.17, 0.2, 0.16, 8), main, 0, 0.6, 0.02); }
  if (a.id === "vesper") { add(torso, tube(0.2, 0.36, 0.72, 9), main, 0, -0.22, 0.03); add(torso, tube(0.018, 0.018, 1.5), dark, 0.16, 0.5, 0.2, 0, -0.12); add(torso, box(0.15, 0.2, 0.15), trim, 0.25, 1.23, 0.2); add(head, tube(0.13, 0.14, 0.1), main, 0, 0.1); }
  if (a.id === "fenn") { add(torso, new THREE.TorusGeometry(0.12, 0.032, 6, 14), trim, 0.22, 0, 0.02, 0, 0.3); add(head, tube(0.03, 0.015, 0.3), dark, 0, -0.08, 0.14, 0.35); add(torso, box(0.05, 0.54, 0.31), trim, 0.09, 0.28); add(torso, box(0.05, 0.54, 0.31), trim, -0.09, 0.28); add(head, new THREE.SphereGeometry(0.135, 12, 8, 0, 7, 0, 1.4), dark); }
  if (a.id === "sorrel") { add(head, tube(0.34, 0.36, 0.025, 18), trim, 0, 0.07); add(head, tube(0.12, 0.15, 0.12), trim, 0, 0.13); add(torso, box(0.13, 0.22, 0.28), dark, -0.25, 0, 0); }
  if (a.id === "brack") { add(torso, new THREE.SphereGeometry(0.25, 12, 9), main, 0, 0.26).scale.z = 0.85; for (const s of [-1, 1]) add(head, tube(0.07, 0.07, 0.06), trim, 0.14 * s, 0, 0, 0, Math.PI / 2); add(head, new THREE.TorusGeometry(0.15, 0.015, 6, 14, Math.PI), dark); for (const s of [-1, 0, 1]) add(torso, tube(0.055, 0.055, 0.5), trim, 0.12 * s, 0.33, 0.27); }
  if (a.id === "tally") { for (const s of [-1, 0, 1]) add(torso, tube(0.015, 0.015, 1.15), dark, 0.22 + s * 0.03, 0.42, 0.18, 0.15 * s, -0.35); add(torso, box(0.12, 0.5, 0.04), trim, -0.08, 0.25, -0.18); add(torso, tube(0.14, 0.15, 0.1), trim, 0, 0.6); add(head, box(0.23, 0.06, 0.12), new THREE.MeshLambertMaterial({ color: "#c79a4a" }), 0, 0.03, -0.08); }
  if (a.id === "quarry") { add(torso, box(0.27, 0.16, 0.32), new THREE.MeshLambertMaterial({ color: "#9a968f", flatShading: true }), 0.28, 0.54, 0, 0, -0.25); add(torso, box(0.32, 0.72, 0.03), trim, 0, -0.08, -0.17); add(head, new THREE.SphereGeometry(0.1, 10, 8), dark, 0, -0.08, -0.05); }
  if (enemy) { const shell = new THREE.MeshBasicMaterial({ color: "#ff4d3d", side: THREE.BackSide }); shell.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position + normalize(normal) * 0.013;"); }; const all: THREE.Mesh[] = []; body.traverse((o) => { if (o instanceof THREE.Mesh) all.push(o); }); for (const o of all) o.add(new THREE.Mesh(o.geometry, shell)); }
  let phase = 0, gone = 0, shown = "";
  return { root, animate(o, dt) {
    phase += o.speed * dt * 2.5; const run = Math.min(1, o.speed / MOVE.run), swing = Math.sin(phase) * 0.75 * run, c = o.crouch; gone += ((o.alive ? 0 : 1) - gone) * Math.min(1, dt * 9);
    legs.forEach((l, i) => { const s = i ? -swing : swing; l.p.rotation.x = o.ground ? s + c * 1.05 : 0.5 - i * 0.7; l.k.rotation.x = -Math.max(0, i ? Math.sin(phase + 0.9) : -Math.sin(phase + 0.9)) * run * 0.9 - c * 1.6 - (o.ground ? 0 : 0.6); });
    body.position.y = -c * 0.42 + Math.abs(Math.cos(phase)) * 0.03 * run; torso.rotation.x = -run * 0.1 - c * 0.12; arms.rotation.x = o.pitch * 0.85; head.rotation.x = o.pitch * 0.6; root.rotation.x = gone * 1.5; root.visible = gone < 0.995 || o.alive; body.rotation.z = gone * 0.2;
    if (o.weapon !== shown) { shown = o.weapon; hold.clear(); void gunModel(o.weapon).then((m) => { if (shown === o.weapon) { hold.clear(); hold.add(m); } }); }
  } };
}

const loader = new GLTFLoader(), cache = new Map<string, Promise<THREE.Group>>(), METALS: Record<string, [string, number]> = { Metal: ["#59606c", 0.6], Steel: ["#a4abb3", 0.7], Polymer: ["#33373e", 0], Dark: ["#17181b", 0], Accent: ["#ee8a35", 0.1], Wood: ["#8d5a34", 0], Brass: ["#cda24a", 0.7], Glass: ["#79bfd6", 0.2] };
/** The gun with its grip at the origin, pointing along -z, in metres. */
export function gunModel(id: string): Promise<THREE.Group> {
  let p = cache.get(id);
  if (!p) { p = loader.loadAsync(`/models/weapons/${id}.glb`).then((g) => {
    const box = new THREE.Box3().setFromObject(g.scene), size = box.getSize(new THREE.Vector3()), info = (points as any)[id], long = (info.high[1] - info.low[1]) / 100, group = new THREE.Group();
    g.scene.traverse((o) => { if (o instanceof THREE.Mesh) { const [c, m] = METALS[(o.material as THREE.Material).name.split(".")[0]] ?? METALS.Metal; o.material = new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: 0.5 }); } });
    g.scene.scale.multiplyScalar(long / Math.max(size.x, size.y, size.z)); g.scene.rotation.y = Math.PI; group.add(g.scene); return group;
  }); cache.set(id, p); }
  return p.then((g) => g.clone());
}
export const muzzleOf = (id: string) => { const m = (points as any)[id].muzzle; return new THREE.Vector3(0, m[2] / 100, -m[1] / 100); };
export const preloadGuns = () => Promise.all(WEAPONS.map((w) => gunModel(w.id)));

export class Effects {
  private tracers: { mesh: THREE.Mesh; life: number }[] = []; private sparks: THREE.Mesh[] = []; private next = 0; private light = new THREE.PointLight("#ffc46b", 0, 9);
  constructor(scene: THREE.Scene) {
    const g = new THREE.BoxGeometry(0.018, 0.018, 1); for (let i = 0; i < 48; i++) { const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: "#ffdf9a", transparent: true, depthWrite: false })); mesh.visible = false; scene.add(mesh); this.tracers.push({ mesh, life: 0 }); }
    for (let i = 0; i < 64; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.045, 7), new THREE.MeshBasicMaterial({ color: "#30343a", side: THREE.DoubleSide })); m.visible = false; scene.add(m); this.sparks.push(m); } scene.add(this.light);
  }
  shot(from: THREE.Vector3, to: THREE.Vector3, hit: boolean) { const t = this.tracers[this.next % 48], s = this.sparks[this.next++ % 64], len = from.distanceTo(to); t.mesh.position.lerpVectors(from, to, 0.5); t.mesh.lookAt(to); t.mesh.scale.z = len; t.mesh.visible = true; t.life = 0.07; this.light.position.copy(from); this.light.intensity = 9; if (!hit && len < 119) { s.position.copy(to).lerp(from, 0.012 / Math.max(0.1, len)); s.lookAt(from); s.visible = true; } }
  update(dt: number) { this.light.intensity *= Math.exp(-dt * 38); for (const t of this.tracers) if (t.mesh.visible) { t.life -= dt; (t.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, t.life / 0.07) * 0.8; t.mesh.visible = t.life > 0; } }
}
export function buildStage(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality !== "low", powerPreference: "high-performance" }); renderer.shadowMap.enabled = settings.quality !== "low"; renderer.shadowMap.autoUpdate = settings.quality === "high"; renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#b9d3df"); scene.fog = new THREE.Fog("#c9d9dd", 70, 190); scene.add(new THREE.HemisphereLight("#e6f0f7", "#a18f78", 2.1));
  const sun = new THREE.DirectionalLight("#ffe7bf", 2.4); sun.position.set(90, 85, -10); sun.target.position.set(55, 0, -50); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 220 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.normalBias = 0.12; scene.add(sun, sun.target); return { renderer, scene };
}
