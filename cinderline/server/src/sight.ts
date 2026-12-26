/** Who may be told where an enemy is. A client only learns of enemies it could see now or a moment from now, so a modified one gains little. */
import { NET } from "../../shared/src/config.js";
import { eyeHeight } from "../../shared/src/move.js";
import type { Vec } from "../../shared/src/guns.js";
import { SOLID, type Level } from "../../shared/src/world.js";
import type { Actor } from "./game.js";

const { lead, side, hold, retry } = NET.sight;
export class Sight {
  /** Per pair: until when the answer stands. */
  private known = new Map<string, { seen: boolean; until: number }>();
  constructor(private level: Level) {}
  reset() { this.known.clear(); }
  private open(a: Vec, b: Vec) {
    const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, n = Math.hypot(x, y, z); if (n < 0.1) return true; const { R, world } = this.level;
    return world.castRay(new R.Ray(a, { x: x / n, y: y / n, z: z / n }), n - 0.05, true, undefined, 0xffff0000 | SOLID) === null;
  }
  /** Generous on purpose: both may step out by the time the news arrives. */
  private test(a: Actor, o: Actor): boolean {
    const b = a.body, t = o.body, dx = t.x - b.x, dz = t.z - b.z, n = Math.hypot(dx, dz); if (n < 2) return true;
    const rx = -dz / n, rz = dx / n, eye = b.y + eyeHeight(b), eyes: Vec[] = [{ x: b.x, y: eye, z: b.z }, { x: b.x + b.vx * lead, y: eye + 0.2, z: b.z + b.vz * lead }, { x: b.x + rx * side, y: eye, z: b.z + rz * side }, { x: b.x - rx * side, y: eye, z: b.z - rz * side }];
    const tx = t.x + t.vx * lead, tz = t.z + t.vz * lead, marks: Vec[] = [{ x: t.x, y: t.y + 1.7, z: t.z }, { x: tx, y: t.y + 1.2, z: tz }, { x: tx + rx * side, y: t.y + 1.2, z: tz + rz * side }, { x: tx - rx * side, y: t.y + 1.2, z: tz - rz * side }, { x: t.x, y: t.y + 0.25, z: t.z }];
    return eyes.some((e) => marks.some((m) => this.open(e, m)));
  }
  sees(a: Actor, o: Actor, now: number): boolean {
    const key = `${a.id}>${o.id}`, k = this.known.get(key); if (k && now < k.until) return k.seen;
    const seen = this.test(a, o); this.known.set(key, { seen, until: now + (seen ? hold : retry) }); return seen;
  }
}
