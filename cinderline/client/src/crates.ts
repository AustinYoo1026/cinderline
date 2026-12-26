/** Crates come in one standard design, in wood or steel, cut to the size the map asks for. Nothing sticks out of the shape bullets and players meet. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAP } from "../../shared/src/world.js";

/** Crate stacks by prop name: what they are made of and how many boxes along east, north and up. */
const STACKS: Record<string, { steel?: true; split?: [number, number, number] }> = {
  BElbow_Crates: {}, AElbow_Crates: {}, MarketLane_Crates: {}, A_Crates: {}, A_CratesStep: {}, B_PlatformCrates: { split: [3, 1, 2] }, A_HeavenCrate: { steel: true },
};
/** Takes a prop's name or its model's. */
export const isCrate = (name: string) => name.replace(/^Cover_/, "") in STACKS;

const box = (x: number, y: number, z: number, w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z);
export interface CrateParts { panel: THREE.BufferGeometry[]; frame: THREE.BufferGeometry[]; metal: THREE.BufferGeometry[]; mark: THREE.BufferGeometry[] }
/** One crate standing on the origin. */
export function crate(w: number, h: number, d: number, stripe: number): CrateParts {
  const beam = Math.min(0.11, h * 0.14), inset = 0.035, x = w / 2 - beam / 2, z = d / 2 - beam / 2, out: CrateParts = { panel: [box(0, h / 2, 0, w - inset * 2, h - inset * 2, d - inset * 2)], frame: [], metal: [], mark: [] };
  for (const sy of [beam / 2, h - beam / 2]) { for (const s of [-1, 1]) { out.frame.push(box(0, sy, z * s, w - beam * 2, beam, beam), box(x * s, sy, 0, beam, beam, d - beam * 2)); } }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { out.frame.push(box(x * sx, h / 2, z * sz, beam, h - beam * 2, beam)); for (const y of [beam / 2, h - beam / 2]) out.metal.push(box(x * sx, y, z * sz, beam, beam, beam)); }
  // A middle batten on each long side, and the same printed mark on all four.
  for (const s of [-1, 1]) {
    if (w > 1.2) out.frame.push(box(0, h / 2, (d / 2 - 0.0275) * s, beam * 0.8, h - beam * 2, 0.015));
    if (d > 1.2) out.frame.push(box((w / 2 - 0.0275) * s, h / 2, 0, 0.015, h - beam * 2, beam * 0.8));
    const size = Math.min(0.42, h * 0.42), y = h * 0.52, side = (wide: number) => (wide > 1.2 ? wide * 0.25 : 0);
    const a = decal(size, stripe); a.rotateY(s > 0 ? 0 : Math.PI); a.translate(side(w) * s, y, (d / 2 - inset + 0.004) * s); const b = decal(size, stripe); b.rotateY(s * Math.PI / 2); b.translate((w / 2 - inset + 0.004) * s, y, -side(d) * s); out.mark.push(a, b);
  }
  return out;
}
/** `stripe` picks the picture: 0 for A's side of town, 1 for B's, 2 for steel. */
const decal = (size: number, stripe: number) => { const g = new THREE.PlaneGeometry(size, size).toNonIndexed(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + stripe) / 3); return g; };

let marks: THREE.MeshLambertMaterial | null = null;
function markings() {
  if (marks) return marks; const cv = document.createElement("canvas"); cv.width = 768; cv.height = 256; const g = cv.getContext("2d")!;
  ["#e2762f", "#3d86d6", "#e7e2d4"].forEach((c, i) => {
    g.save(); g.translate(i * 256, 0); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); g.strokeStyle = g.fillStyle = c; g.lineWidth = 12; g.strokeRect(20, 20, 216, 216);
    // Cinderline's own mark, a flame between two rails, over a lot number.
    g.beginPath(); g.moveTo(128, 48); g.quadraticCurveTo(176, 100, 150, 142); g.quadraticCurveTo(128, 164, 106, 142); g.quadraticCurveTo(84, 110, 118, 92); g.quadraticCurveTo(130, 76, 128, 48); g.fill(); g.fillRect(48, 60, 14, 96); g.fillRect(194, 60, 14, 96);
    g.font = "800 40px system-ui"; g.textAlign = "center"; g.fillText(["LOT A-17", "LOT B-04", "STEEL 09"][i], 128, 212, 190);
    // Rubbed, like ink on wood.
    g.globalCompositeOperation = "destination-out"; for (let k = 0; k < 260; k++) { const r = (n: number) => Math.abs(Math.sin(k * n + i) * 43758.5) % 1; g.globalAlpha = 0.5 + 0.5 * r(3.3); g.fillRect(r(12.9) * 256, r(78.2) * 256, 1 + r(4.1) * 9, 1 + r(9.7) * 3); } g.restore();
  });
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return (marks = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
}
export function crates(material: (slot: string) => THREE.Material): THREE.Group {
  const lots = new Map<THREE.Material, THREE.BufferGeometry[]>(), root = new THREE.Group(), add = (m: THREE.Material, g: THREE.BufferGeometry[]) => lots.set(m, [...(lots.get(m) ?? []), ...g]);
  for (const p of MAP.props) {
    const how = STACKS[p.name]; if (!how) continue; const [e0, n0, e1, n1] = p.rect, [a, b, c] = how.split ?? [1, 1, 1], w = (e1 - e0) / a, d = (n1 - n0) / b, h = p.h / c;
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) for (let k = 0; k < c; k++) {
      const parts = crate(w, h, d, how.steel ? 2 : e0 < 50 ? 1 : 0), move = (g: THREE.BufferGeometry) => g.translate(e0 + w * (i + 0.5), p.base! + h * k, -(n0 + d * (j + 0.5)));
      for (const list of Object.values(parts)) list.forEach(move); add(material(how.steel ? "Container" : "Wood"), parts.panel); add(material(how.steel ? "Trim" : "WoodDark"), parts.frame); add(material("Steel"), parts.metal); add(markings(), parts.mark);
    }
  }
  for (const [m, list] of lots) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = m !== marks; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; root.add(mesh); }
  return root;
}
