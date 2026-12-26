/** Vanguard as collision. Plan metres (east, north, up) become three.js axes: x = east, y = up, z = -north. */
import type RAPIER_NS from "@dimforge/rapier3d-compat";
import map from "./vanguard.json" with { type: "json" };

type Rapier = typeof RAPIER_NS;
type Rect = [number, number, number, number];
export const MAP = map;
export const BOTTOM = -3;
/** Everything roofed is solid from its ceiling up to here, which also closes the wall above doorways. */
export const ROOF_TOP = 8;

/** Collision groups: high half is membership, low half is what it meets. */
export const SOLID = 0x0001, BARRIER = 0x0002, PLAYER = 0x0004, /** Stops bullets and nothing else. */ GLASS = 0x0008;
const groups = (member: number, meets: number) => (member << 16) | meets;

export interface Level {
  R: Rapier; world: RAPIER_NS.World;
  names: Map<number, string>;
  setBarriers(closed: boolean): void;
}

/** A wall somebody put up, as the server and every client need it. Returns what takes it down. mode 0 stops everything, 1 people, 2 bullets. */
export function raiseWall({ R, world, names }: Level, mode: number, w: { x: number; y: number; z: number; yaw: number; len: number; h: number }): () => void {
  const c = world.createCollider(R.ColliderDesc.cuboid(w.len / 2, w.h / 2, 0.15).setTranslation(w.x, w.y + w.h / 2, w.z).setRotation({ x: 0, y: Math.sin(w.yaw / 2), z: 0, w: Math.cos(w.yaw / 2) }).setCollisionGroups(groups([SOLID, BARRIER, GLASS][mode] ?? SOLID, 0xffff)));
  const { handle } = c; names.set(handle, ["Raised", "Net", "Glass"][mode] + handle); world.step(); return () => { names.delete(handle); world.removeCollider(c, false); world.step(); };
}
export const toWorld = (e: number, n: number, up = 0) => ({ x: e, y: up, z: -n });

export function heightAt(e: number, n: number): number | null {
  for (let i = map.areas.length - 1; i >= 0; i--) {
    const a = map.areas[i], [e0, n0, e1, n1] = a.rect as Rect;
    if (e < e0 || e > e1 || n < n0 || n > n1) continue;
    if (typeof a.z === "number") return a.z;
    const [axis, low, high] = a.z as [string, number, number];
    const t = axis === "e" ? (e - e0) / (e1 - e0) : (n - n0) / (n1 - n0);
    return low + (high - low) * t;
  }
  return null;
}

export function buildLevel(R: Rapier): Level {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  const names = new Map<number, string>();
  const add = (name: string, desc: RAPIER_NS.ColliderDesc | null, member = SOLID) => {
    if (!desc) throw new Error(`No collision shape for ${name}`);
    const c = world.createCollider(desc.setCollisionGroups(groups(member, 0xffff)));
    names.set(c.handle, name);
    return c;
  };
  const box = ([e0, n0, e1, n1]: Rect, y0: number, y1: number, yaw = 0) => {
    const half = -yaw * Math.PI / 360;
    return R.ColliderDesc.cuboid((e1 - e0) / 2, (y1 - y0) / 2, (n1 - n0) / 2)
      .setTranslation((e0 + e1) / 2, (y0 + y1) / 2, -(n0 + n1) / 2)
      .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
  };

  for (const f of map.floors) {
    const rect = f.rect as Rect, [e0, n0, e1, n1] = rect;
    if (typeof f.z === "number") add(`Floor_${f.name}`, box(rect, BOTTOM, f.z));
    else {
      const [axis, low, high] = f.z as [string, number, number], full = f.area as Rect;
      const top = (e: number, n: number) => low + (high - low) * (axis === "e" ? (e - full[0]) / (full[2] - full[0]) : (n - full[1]) / (full[3] - full[1]));
      const pts: number[] = [];
      for (const [e, n] of [[e0, n0], [e1, n0], [e0, n1], [e1, n1]]) pts.push(e, BOTTOM, -n, e, top(e, n), -n);
      add(`Floor_${f.name}`, R.ColliderDesc.convexHull(new Float32Array(pts)));
    }
    if (f.roof !== null) add(`Roof_${f.name}`, box(rect, f.roof, ROOF_TOP));
  }
  for (const b of map.buildings) add(b.name, box(b.rect as Rect, BOTTOM, b.top));
  for (const p of map.props) add(p.name, box(p.rect as Rect, p.base!, p.base! + p.h, p.yaw));
  const barriers = map.barriers.map(([name, rect]) => {
    const [e0, n0, e1, n1] = rect as Rect;
    return add(`Barrier_${name}`, box(rect as Rect, BOTTOM, heightAt((e0 + e1) / 2, (n0 + n1) / 2)! + 6), BARRIER);
  });
  world.step(); // builds the query structure
  return {
    R, world, names,
    setBarriers(closed) { for (const b of barriers) b.setEnabled(closed); world.step(); },
  };
}
