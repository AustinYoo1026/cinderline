/** Firing, spread, recoil, hit tests and penetration. Shared, with seeded randomness, so predicted tracers match the server. */
import { ARMOUR_ABSORB, damageAt, MOVE, type Weapon } from "./config.js";
import { Btn, bodyHeight, eyeHeight, speedOf, type Body, type Input } from "./move.js";
import { SOLID, type Level } from "./world.js";

export interface GunState { mag: number; reserve: number; cooldown: number; reloading: number; equipping: number; heat: number; idle: number; held: boolean; burstLeft: number }
export const newGun = (gun: Weapon): GunState => ({ mag: gun.mag, reserve: gun.reserve, cooldown: 0, reloading: 0, equipping: gun.equip, heat: 0, idle: 9, held: false, burstLeft: 0 });
export type Vec = { x: number; y: number; z: number };
export interface Shot { origin: Vec; dirs: Vec[] }

const random = (seed: number) => {
  let t = (seed + 0x6d2b79f5) | 0;
  return () => { t = (t + 0x6d2b79f5) | 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
};
const RAD = Math.PI / 180;

export function spreadOf(gun: Weapon, state: GunState, b: Body, aimed: boolean): number {
  const s = gun.spread, base = aimed && s.aimed !== undefined ? s.aimed : s.first;
  const heat = Math.min(s.max, Math.max(Math.min(base, 0.4), base + s.perShot * state.heat));
  const share = speedOf(b) / (MOVE.run * gun.speed);
  const moving = Math.max(0, Math.min(1, (share - 0.27) / 0.6)); // slow drift stays accurate
  return heat * (b.crouch > 0.5 ? 0.85 : 1) + s.run * moving + (b.ground ? 0 : s.air);
}
/** Where the spray has climbed to, in degrees. Rises, then wanders sideways once it is steady. */
export function recoilAt(gun: Weapon, heat: number): { up: number; side: number } {
  const n = gun.recoil.steadyAfter, climb = Math.min(heat, n), late = Math.max(0, heat - n);
  return { up: gun.recoil.rise * climb * (1 - 0.35 * climb / (n + 1)), side: gun.recoil.sway * (Math.sin(heat * 0.9) * Math.min(1, heat / n) + 3 * Math.sin(late * 0.42)) };
}

export function stepGun(gun: Weapon, g: GunState, b: Body, input: Input, dt: number, wobble = 0, steady = false): Shot | null {
  const fire = (input.buttons & Btn.fire) !== 0, pressed = fire && !g.held;
  g.held = fire; g.idle += dt;
  g.cooldown = Math.max(-dt, g.cooldown - dt); g.equipping = Math.max(0, g.equipping - dt);
  if (g.idle > gun.recoil.recover * 0.5) g.heat = Math.max(0, g.heat - dt / gun.recoil.recover * gun.recoil.steadyAfter);
  if (g.reloading > 0) {
    if (gun.shellReload && pressed && g.mag > 0) g.reloading = 0;
    else if ((g.reloading -= dt) <= 0) {
      const n = Math.min(gun.shellReload ? 1 : gun.mag - g.mag, g.reserve);
      g.mag += n; g.reserve -= n;
      g.reloading = gun.shellReload && g.mag < gun.mag && g.reserve > 0 ? gun.reload : 0;
    }
  } else if (((input.buttons & Btn.reload) || g.mag === 0) && g.mag < gun.mag && g.reserve > 0 && g.equipping === 0 && g.cooldown <= 0) { g.reloading = gun.reload; g.burstLeft = 0; }
  if (g.reloading > 0 || g.equipping > 0 || g.cooldown > 1e-9) return null;
  if (gun.mode === "burst" && pressed && g.burstLeft === 0) g.burstLeft = gun.burst!;
  const go = gun.mode === "auto" ? fire : gun.mode === "semi" ? pressed : g.burstLeft > 0;
  if (!go || g.mag <= 0) { if (g.mag <= 0) g.burstLeft = 0; return null; }

  const aimed = (input.buttons & Btn.aim) !== 0 && gun.zoom !== undefined;
  const cone = (spreadOf(gun, g, steady ? { ...b, ground: true } : b, aimed) + (steady && !b.ground ? gun.spread.air * 0.25 : 0)) * RAD + wobble, kick = recoilAt(gun, g.heat), rnd = random(input.seq);
  const yaw = input.yaw - kick.side * RAD, pitch = Math.min(89 * RAD, input.pitch + kick.up * RAD);
  const dirs: Vec[] = [];
  for (let i = 0; i < (gun.pellets ?? 1); i++) {
    const r = Math.sqrt(rnd()) * cone, a = rnd() * Math.PI * 2, p = pitch + Math.sin(a) * r, y = yaw + Math.cos(a) * r / Math.max(0.2, Math.cos(pitch));
    dirs.push({ x: -Math.sin(y) * Math.cos(p), y: Math.sin(p), z: -Math.cos(y) * Math.cos(p) });
  }
  if (gun.class !== "melee") g.mag--;
  // Carry the fraction of a tick over, so fire rate does not depend on tick rate.
  const gap = gun.mode === "burst" && g.burstLeft === 1 ? 0.32 : 1 / gun.rate;
  if (g.burstLeft > 0) g.burstLeft--;
  g.cooldown += gap; g.heat++; g.idle = 0;
  return { origin: { x: b.x, y: b.y + eyeHeight(b), z: b.z }, dirs };
}

export type Part = "head" | "body" | "leg";
/** Distance to a player along a ray, or null. Shapes shrink with crouching. */
export function hitPlayer(o: Vec, d: Vec, b: Body): { t: number; part: Part } | null {
  const h = bodyHeight(b), headY = b.y + h - 0.16, ox = o.x - b.x, oz = o.z - b.z;
  let best: { t: number; part: Part } | null = null;
  const offer = (t: number, part: Part) => { if (t >= 0 && (!best || t < best.t)) best = { t, part }; };
  const oy = o.y - headY, hb = ox * d.x + oy * d.y + oz * d.z, hd = hb * hb - (ox * ox + oy * oy + oz * oz - 0.15 * 0.15);
  if (hd >= 0) offer(-hb - Math.sqrt(hd), "head");
  const hip = b.y + h * 0.47, neck = b.y + h - 0.3, a = d.x * d.x + d.z * d.z;
  for (const [y0, y1, r, part] of [[hip, neck, 0.27, "body"], [b.y, hip, 0.22, "leg"]] as const) {
    if (a > 1e-9) {
      const q = ox * d.x + oz * d.z, disc = q * q - a * (ox * ox + oz * oz - r * r);
      if (disc >= 0) { const t = (-q - Math.sqrt(disc)) / a, y = o.y + d.y * t; if (y >= y0 && y <= y1) offer(t, part); }
    }
    if (Math.abs(d.y) > 1e-9) { const t = ((d.y > 0 ? y0 : y1) - o.y) / d.y; if (Math.hypot(ox + d.x * t, oz + d.z * t) <= r) offer(t, part); }
  }
  return best;
}

export interface Wall { t: number; exit: number | null }
/** Walls along a bullet. `power` is metres of material it can pass; the last wall has no exit. */
export function wallsAlong(level: Level, o: Vec, d: Vec, range: number, power: number): Wall[] {
  const { R, world } = level, out: Wall[] = [];
  let from = 0, left = power;
  for (let i = 0; i < 6 && from < range; i++) {
    const at = (t: number) => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
    const hit = world.castRay(new R.Ray(at(from), d), range - from, true, undefined, 0xffff0000 | SOLID);
    if (!hit) break;
    const t = from + hit.timeOfImpact, far = left + 0.01;
    const back = hit.collider.castRay(new R.Ray(at(t + far), { x: -d.x, y: -d.y, z: -d.z }), far, true);
    if (back <= 1e-6) { out.push({ t, exit: null }); break; }
    const exit = t + far - back;
    out.push({ t, exit }); left -= exit - t; from = exit + 1e-3;
  }
  return out;
}
export interface Damage { id: string; part: Part; amount: number; distance: number }
export function traceBullet(level: Level, gun: Weapon, o: Vec, d: Vec, targets: { id: string; body: Body }[]): { hits: Damage[]; end: number; walls: Wall[] } {
  const range = gun.class === "melee" ? gun.damage[0].to : 120, walls = wallsAlong(level, o, d, range, gun.penetration);
  const last = walls[walls.length - 1], end = last && last.exit === null ? last.t : range;
  let best: Damage | null = null;
  for (const target of targets) {
    const h = hitPlayer(o, d, target.body);
    if (!h || h.t > end || (best && h.t >= best.distance)) continue;
    const through = walls.reduce((sum, w) => sum + (w.exit !== null && w.exit <= h.t ? w.exit - w.t : 0), 0);
    const keep = through > 0 ? Math.max(0.2, 0.8 * (1 - through / (gun.penetration + 0.01))) : 1;
    best = { id: target.id, part: h.part, amount: Math.max(1, Math.round(damageAt(gun, h.t, h.part) * keep)), distance: h.t };
  }
  return { hits: best ? [best] : [], end: best ? (best as Damage).distance : end, walls };
}
export function applyDamage(hp: number, armour: number, amount: number): { hp: number; armour: number } {
  const soaked = Math.min(armour, Math.floor(amount * ARMOUR_ABSORB));
  return { hp: Math.max(0, hp - (amount - soaked)), armour: armour - soaked };
}
