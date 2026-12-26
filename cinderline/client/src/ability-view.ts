/** Draws what abilities leave in the world, and keeps raised walls in the local collision so prediction agrees with the server. */
import type RAPIER_NS from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { EntityView } from "../../shared/src/protocol.js";
import { addWall, type Level } from "../../shared/src/world.js";
import * as audio from "./audio.js";
const TINT: Record<string, string> = { "Banked Fog": "#5c6b80", "Lights Out": "#3b4659", "Chalk Cloud": "#e9e4d6", Grit: "#a08b70", "Low Oil": "#f0922e", "Burr Patch": "#6c8a3c", Poultice: "#e9dba4", Flashbulb: "#efe3ff", Magnesium: "#fff6d8", "Wick Flare": "#ffc25a", Displacement: "#8b6fb8", Suspension: "#a98bdc", Flow: "#8b6fb8", Grapnel: "#ff7a45", "Half Wall": "#8f8a82", "Briar Hedge": "#55742f", "Slack Line": "#ff7a45", "Plumb Bob": "#2f9bd0", Keystone: "#c98a5a", "Core Charge": "#f0d060", "Rubble Roll": "#a8482f", "Second Growth": "#b9d07a" };
interface Shown { root: THREE.Object3D; to: THREE.Vector3; size: number; collider?: RAPIER_NS.Collider; e: EntityView }
export class AbilityView {
  private shown = new Map<number, Shown>(); private rings: { mesh: THREE.Mesh; life: number; r: number }[] = [];
  constructor(private scene: THREE.Scene) {}
  get count() { return this.shown.size; }
  private build(e: EntityView): THREE.Object3D {
    const c = TINT[e.name] ?? "#ddd", lit = (o = 1) => new THREE.MeshLambertMaterial({ color: c, transparent: o < 1, opacity: o }), glow = (o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o === 1 }), g = new THREE.Group(), add = (geo: THREE.BufferGeometry, m: THREE.Material, y = 0) => { const x = new THREE.Mesh(geo, m); x.position.y = y; g.add(x); return x; };
    // Smoke is opaque from both sides on every graphics preset, so nobody gains sight by lowering settings.
    if (e.kind === "smoke") { add(new THREE.IcosahedronGeometry(1, 4), new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, emissive: c, emissiveIntensity: 0.25 })); return g; }
    if (e.kind === "wall") {
      if (e.name === "Slack Line") { add(new THREE.BoxGeometry(e.len, 0.025, 0.025), glow(), 0.4); for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.55, 0.06), lit(), 0.27).position.x = s * e.len / 2; }
      else if (e.name === "Briar Hedge") for (let i = 0; i < 34; i++) { const s = 0.28 + (i * 37 % 10) / 40, m = add(new THREE.IcosahedronGeometry(s, 0), lit(), 0.25 + (i * 53 % 100) / 100 * (e.h - 0.45)); m.position.x = ((i * 0.618) % 1 - 0.5) * (e.len - 0.4); m.position.z = ((i * 29 % 10) / 10 - 0.5) * 0.2; m.rotation.set(i, i * 2, 0); }
      else for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(e.len / 4 - 0.03, e.h - (i % 2) * 0.05, 0.36), lit(), e.h / 2 - (i % 2) * 0.025).position.x = (i - 1.5) * e.len / 4;
      return g;
    }
    if (e.kind === "zone" || e.kind === "heal") { const d = add(new THREE.CircleGeometry(1, 36), glow(0.4), 0.03); d.rotation.x = -Math.PI / 2; const r = add(new THREE.RingGeometry(0.95, 1, 40), glow(), 0.04); r.rotation.x = -Math.PI / 2; for (let i = 0; i < 16; i++) { const m = add(e.name === "Low Oil" ? new THREE.ConeGeometry(0.05, 0.16, 5) : new THREE.OctahedronGeometry(0.035), e.name === "Low Oil" ? glow() : lit(), 0.09), k = Math.sqrt((i + 0.5) / 16) * 0.9; m.position.x = Math.cos(i * 2.4) * k; m.position.z = Math.sin(i * 2.4) * k; } return g; }
    if (e.kind === "sensor") { add(e.name === "Keystone" ? new THREE.DodecahedronGeometry(0.28) : new THREE.ConeGeometry(0.1, 0.26, 8), lit(), 0.2); return g; }
    if (e.kind === "scan" || e.kind === "rally") return g;
    if (e.name === "Rubble Roll") { add(new THREE.CylinderGeometry(0.3, 0.3, 0.6, 12), lit()).rotation.z = Math.PI / 2; return g; }
    add(e.kind === "pull" ? new THREE.TorusKnotGeometry(0.16, 0.05, 48, 6) : new THREE.IcosahedronGeometry(e.kind === "suspend" ? 0.3 : 0.13, 1), glow()); add(new THREE.IcosahedronGeometry(0.32, 1), glow(0.25)); return g;
  }
  private drop(id: number, level: Level) { const s = this.shown.get(id)!; this.scene.remove(s.root); s.root.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); if (s.collider) { level.world.removeCollider(s.collider, false); level.world.step(); } this.shown.delete(id); }
  /** `hidden`: enemy traps that must not be drawn. */
  sync(list: EntityView[], level: Level, team: number | undefined) {
    const ids = new Set(list.map((e) => e.id)); for (const id of [...this.shown.keys()]) if (!ids.has(id)) this.drop(id, level);
    for (const e of list) {
      let s = this.shown.get(e.id); if (!s) { s = { root: this.build(e), to: new THREE.Vector3(e.x, e.y, e.z), size: 0.05, e }; s.root.position.copy(s.to); s.root.rotation.y = e.kind === "wall" ? e.yaw : 0; if (e.blocks) s.collider = addWall(level, e); if (e.name === "Plumb Bob" && e.team !== team) s.root.traverse((o) => { if (o instanceof THREE.Mesh) { o.material.transparent = true; o.material.opacity = 0.18; } }); this.scene.add(s.root); this.shown.set(e.id, s); audio.cast(e.kind, e); }
      s.to.set(e.x, e.y, e.z); s.e = e;
    }
  }
  clear(level: Level) { for (const id of [...this.shown.keys()]) this.drop(id, level); }
  boom(b: { kind: string; x: number; y: number; z: number; r: number }) {
    const c = { flash: "#fffbe8", pull: "#8b6fb8", suspend: "#a98bdc", scan: "#5fc0ea", blast: "#ff9d42" }[b.kind] ?? "#fff", flat = b.kind === "scan", m = new THREE.Mesh(flat ? new THREE.CylinderGeometry(1, 1, 1.6, 48, 1, true) : new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.position.set(b.x, b.y, b.z); this.scene.add(m); this.rings.push({ mesh: m, life: 1, r: b.kind === "flash" ? 1.5 : b.r }); audio.boom(b.kind, b);
  }
  update(dt: number, t: number) {
    for (const s of this.shown.values()) { s.root.position.lerp(s.to, Math.min(1, dt * 25)); const e = s.e; if (["smoke", "zone", "heal"].includes(e.kind)) { s.size += (e.r - s.size) * Math.min(1, dt * 7); s.root.scale.set(s.size, e.kind === "smoke" ? s.size : 1, s.size); } if (e.kind === "wall") { s.size = Math.min(1, s.size + dt * 4); s.root.scale.y = s.size; } if (!e.still) { s.root.rotation.x += dt * 5; s.root.rotation.y += dt * 7; } else if (e.kind === "smoke") s.root.rotation.y = t * 0.08; }
    for (const r of this.rings) { r.life -= dt * (r.r > 15 ? 1.3 : 3.2); const k = 1 - Math.max(0, r.life); r.mesh.scale.set(r.r * k + 0.01, r.r > 15 ? 1 : r.r * k + 0.01, r.r * k + 0.01); (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, r.life) * 0.55; if (r.life <= 0) { this.scene.remove(r.mesh); r.mesh.geometry.dispose(); (r.mesh.material as THREE.Material).dispose(); } } this.rings = this.rings.filter((r) => r.life > 0);
  }
}
