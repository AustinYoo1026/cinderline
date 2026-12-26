/** Where a teleport may end. The client draws its marker with this and the server decides with it, so the two agree. */
import { MOVE } from "./config.js";
import type { Vec } from "./guns.js";
import { heightAt, SOLID, type Level } from "./world.js";

const ANY = 0xffff0000 | SOLID;
/** Is there space for a standing body with its feet here? */
export function roomFor({ R, world }: Level, p: Vec): boolean {
  const half = MOVE.height / 2 - MOVE.radius; return world.intersectionWithShape({ x: p.x, y: p.y + MOVE.height / 2 + 0.05, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, new R.Capsule(half, MOVE.radius), undefined, ANY) === null;
}
/** Floor or prop top under a point, if a body can stand there and it belongs to the playable map. */
function settle(level: Level, p: Vec): Vec | null {
  const ground = heightAt(p.x, -p.z); if (ground === null) return null;
  const { R, world } = level, hit = world.castRayAndGetNormal(new R.Ray(p, { x: 0, y: -1, z: 0 }), 30, true, undefined, ANY); if (!hit || hit.normal.y < 0.7 || hit.timeOfImpact < 0.01) return null;
  const at = { x: p.x, y: p.y - hit.timeOfImpact + 0.03, z: p.z }; return at.y > ground - 0.3 && at.y < ground + 4 && roomFor(level, at) ? at : null;
}
/** A spot picked on the town plan: the ground there. */
export function standSpot(level: Level, x: number, z: number): Vec | null { const y = heightAt(x, -z); return y === null ? null : settle(level, { x, y: y + 1.9, z }); }
/** A spot picked by looking at it. A wall in the way brings it to the foot of that wall. */
export function aimSpot(level: Level, eye: Vec, d: Vec, range: number): Vec | null {
  const { R, world } = level, hit = world.castRayAndGetNormal(new R.Ray(eye, d), range, true, undefined, ANY), t = hit?.timeOfImpact ?? range, n = hit?.normal ?? { x: 0, y: 0, z: 0 }, off = MOVE.radius + 0.1;
  // Open air counts only near the ground, so that looking at the sky picks nothing.
  if (!hit && eye.y + d.y * t > (heightAt(eye.x + d.x * t, -(eye.z + d.z * t)) ?? 0) + 5) return null;
  const spot = settle(level, { x: eye.x + d.x * t + n.x * off, y: eye.y + d.y * t + n.y * 0.3, z: eye.z + d.z * t + n.z * off }); return spot && Math.hypot(spot.x - eye.x, spot.z - eye.z) <= range ? spot : null;
}
