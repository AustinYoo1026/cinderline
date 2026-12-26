/** Firing, spread, recoil, hit tests and penetration. Shared, with seeded randomness, so predicted tracers match the server. */
import { ARMOUR_ABSORB, damageAt, MOVE, type Accuracy, type Band, type Trigger, type Weapon } from "./config.js";
import { Btn, bodyHeight, eyeHeight, speedOf, tagged, type Body, type Input } from "./move.js";
import { RESIST, surfaceOf, type Surface } from "./surface.js";
import { GLASS, SOLID, type Level } from "./world.js";

/** `aim` runs from 0 at the hip to 1 with sights up; `ramped` counts shots without a pause. */
export interface GunState { mag: number; reserve: number; cooldown: number; reloading: number; equipping: number; heat: number; idle: number; aim: number; ramped: number; held: boolean; altHeld: boolean; burstLeft: number }
export const newGun = (gun: Weapon): GunState => ({ mag: gun.mag, reserve: gun.reserve, cooldown: 0, reloading: 0, equipping: gun.equip, heat: 0, idle: 9, aim: 0, ramped: 0, held: false, altHeld: false, burstLeft: 0 });
/** Puts a gun in the hands: whatever it was doing before starts over. */
export const drawGun = (gun: Weapon, g: GunState) => { Object.assign(g, { equipping: gun.equip, reloading: 0, burstLeft: 0, heat: 0, aim: 0, ramped: 0 }); };
export type Vec = { x: number; y: number; z: number };
/** With a `slug`, that flies first and the pellets start where it bursts. */
export interface Shot { origin: Vec; dirs: Vec[]; alt: boolean; slug?: Vec }

const random = (seed: number) => {
  let t = (seed + 0x6d2b79f5) | 0;
  return () => { t = (t + 0x6d2b79f5) | 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
};
const RAD = Math.PI / 180, AIMED_FROM = 0.5;
const share = (v: number, from: number, to: number) => Math.max(0, Math.min(1, (v - from) / Math.max(0.01, to - from)));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Against the speed possible right now: being slowed by a hit must not make anyone shoot straighter. */
const paceOf = (gun: Weapon, b: Body) => speedOf(b) / (MOVE.run * gun.speed * tagged(b) * Math.max(0.3, Math.min(1, b.scale)));

export const isAiming = (gun: Weapon, g: GunState, buttons: number) => gun.aim !== undefined && (buttons & Btn.aim) !== 0 && g.reloading <= 0 && g.equipping <= 0;
export const sightsUp = (g: GunState) => g.aim >= AIMED_FROM;
/** Share of MOVE.run this gun allows right now. */
export const gunSpeed = (gun: Weapon, g: GunState, buttons: number) => gun.speed * (isAiming(gun, g, buttons) ? gun.aim!.speed : 1);
/** Fast enough to be heard. Walking never is, however light the weapon. */
export const isLoud = (gun: Weapon, speed: number) => speed > MOVE.run * gun.speed * MOVE.silentBelow;

export function spreadOf(gun: Weapon, g: GunState, b: Body, alt = false, airShare = 1): number {
  const s: Accuracy = alt ? gun.alt!.accuracy : gun.accuracy, pace = paceOf(gun, b);
  const spray = s.sprayMax !== 0 ? Math.max(0, Math.min(1, g.heat * s.perShot / s.sprayMax)) : 0;
  const still = Math.max(0, mix(s.hip, s.aimed, g.aim) + spray * mix(s.sprayMax, s.aimedSprayMax, g.aim));
  if (!b.ground) return still + s.air * airShare; // crouching in the air earns nothing
  // Still sliding from a run costs what running costs.
  if (b.crouch > 0.5) return still * mix(s.crouch, s.aimedCrouch, g.aim) + s.crouchWalk * share(pace, s.free, MOVE.crouch) + Math.max(0, s.run - s.crouchWalk) * share(pace, MOVE.crouch + 0.05, 1);
  return still + s.walk * share(pace, s.free, MOVE.walk) + (s.run - s.walk) * share(pace, MOVE.walk, 1);
}
/** Where the spray has climbed to, in degrees. */
export function recoilAt(gun: Weapon, g: GunState, b: Body): { up: number; side: number } {
  const { pattern, loop, runPitch } = gun.recoil, last = pattern.length - 1; if (last < 0) return { up: 0, side: 0 };
  // Past the end of the pattern it keeps swinging sideways while the height holds.
  const at = (i: number) => i <= last ? pattern[i] : [pattern[last][0] + loop * Math.sin((i - last) * 0.7), pattern[last][1]];
  const n = Math.floor(g.heat), from = at(n), to = at(n + 1), k = mix(1, 0.85, g.aim) * (b.crouch > 0.5 && b.ground ? 0.85 : 1);
  return { side: mix(from[0], to[0], g.heat - n) * k, up: mix(from[1], to[1], g.heat - n) * k * mix(1, runPitch, share(paceOf(gun, b), 0.3, 1)) };
}

/** Seconds until the next shot, inside a burst or in steady fire. */
const interval = (t: Trigger, ramped: number) => 1 / (t.mode === "burst" ? t.burstRate! : t.rampRate ? mix(t.rate, t.rampRate, Math.min(1, ramped / t.rampShots!)) : t.rate);
/** Seconds from the last shot of a burst to the next burst, so that whole bursts average the rate. */
const pause = (t: Trigger) => Math.max(interval(t, 0), t.burst! / t.rate - (t.burst! - 1) * interval(t, 0));
const wants = (t: Trigger, held: boolean, pressed: boolean) => pressed || (held && t.mode === "auto");

/** `along` turned by a random amount inside a cone, in radians. */
function scatter(along: Vec, cone: number, rnd: () => number): Vec {
  const r = Math.tan(cone) * Math.sqrt(rnd()), a = rnd() * Math.PI * 2, flat = Math.hypot(along.x, along.z);
  const right = { x: -along.z / flat, z: along.x / flat }, up = { x: -right.z * along.y, y: flat, z: right.x * along.y };
  const c = Math.cos(a) * r, s = Math.sin(a) * r, x = along.x + right.x * c + up.x * s, y = along.y + up.y * s, z = along.z + right.z * c + up.z * s, n = Math.hypot(x, y, z);
  return { x: x / n, y: y / n, z: z / n };
}

function stepReload(gun: Weapon, g: GunState, dt: number) {
  const was = g.reloading, load = (n: number) => { g.mag += n; g.reserve -= n; }; g.reloading -= dt;
  if (gun.byRound) {
    if (g.reloading > 1e-9) return;
    load(1); g.reloading = g.mag < gun.mag && g.reserve > 0 ? g.reloading + gun.byRound.each : 0; return;
  }
  const left = gun.reload - gun.credit; // rounds are in, hands are not back yet
  if (was > left && g.reloading <= left) load(Math.min(gun.mag - g.mag, g.reserve));
  g.reloading = Math.max(0, g.reloading);
}

/** `airShare` is the part of the airborne penalty that applies, `pull` the share of the fire rate. */
export function stepGun(gun: Weapon, g: GunState, b: Body, input: Input, dt: number, wobble = 0, airShare = 1, pull = 1): Shot | null {
  const fire = (input.buttons & Btn.fire) !== 0, second = gun.alt !== undefined && (input.buttons & Btn.aim) !== 0, pressed = fire && !g.held, altPressed = second && !g.altHeld;
  g.held = fire; g.altHeld = second;
  const rested = g.idle; g.idle += dt;
  g.heat = Math.max(0, g.heat - Math.max(0, g.idle - Math.max(rested, gun.recoil.delay)) * gun.recoil.rate);
  g.cooldown = Math.max(-dt, g.cooldown - dt); g.equipping = Math.max(0, g.equipping - dt);
  if (g.reloading > 0) {
    if (gun.byRound && g.mag > 0 && (pressed || altPressed)) g.reloading = 0; else stepReload(gun, g, dt);
  } else if (((input.buttons & Btn.reload) || (g.mag === 0 && g.cooldown <= 0)) && g.mag < gun.mag && g.reserve > 0 && g.equipping === 0) { g.reloading = gun.byRound ? gun.byRound.start + gun.byRound.each : gun.reload; g.burstLeft = 0; }
  if (gun.aim) g.aim = Math.max(0, Math.min(1, g.aim + (isAiming(gun, g, input.buttons) ? dt : -dt) / gun.aim.time));
  if (g.reloading > 0 || g.equipping > 0 || g.cooldown > 1e-9) return null;

  const main = gun.aimedTrigger && sightsUp(g) ? gun.aimedTrigger : gun.trigger;
  if (main.mode !== "burst") g.burstLeft = 0; // moving the sights ends a burst
  const alt = second && !pressed && g.burstLeft === 0 && wants(gun.alt!.trigger, second, altPressed), t = alt ? gun.alt!.trigger : main;
  if (!alt && g.burstLeft === 0 && !wants(t, fire, pressed)) return null;
  if (gun.mag > 0 && g.mag <= 0) { g.burstLeft = 0; return null; }

  const cone = spreadOf(gun, g, b, alt, airShare) * RAD + wobble, kick = recoilAt(gun, g, b), rnd = random(input.seq), burstAt = alt ? gun.alt!.burstAt : undefined;
  const yaw = input.yaw - kick.side * RAD, pitch = Math.max(-89 * RAD, Math.min(89 * RAD, input.pitch + kick.up * RAD));
  const along = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
  // With fewer rounds than a shot takes it fires what there is, with pellets in proportion.
  const rounds = gun.mag > 0 ? Math.min(g.mag, t.ammo) : 0, pellets = gun.mag > 0 && t.ammo > 1 ? Math.max(1, Math.floor(t.pellets * rounds / t.ammo)) : t.pellets;
  const dirs = Array.from({ length: pellets }, () => scatter(along, cone, rnd));
  g.mag -= rounds;

  g.ramped = g.idle <= interval(t, g.ramped) / pull + 0.1 ? Math.min(255, g.ramped + 1) : 0;
  let gap = interval(t, g.ramped);
  if (t.mode === "burst") { g.burstLeft = (g.burstLeft || t.burst!) - 1; if (g.burstLeft === 0) gap = pause(t); }
  // Carry the fraction of a tick over in steady fire, so the rate does not depend on the tick rate. A gun that has rested owes nothing.
  g.cooldown = gap / pull + (g.cooldown > -dt + 1e-6 ? g.cooldown : 0); g.heat++; g.idle = 0;
  return { origin: { x: b.x, y: b.y + eyeHeight(b), z: b.z }, dirs, alt, slug: burstAt ? along : undefined };
}

export type Part = "head" | "body" | "leg";
/** Distance to a player along a ray, or null. Shapes shrink with crouching. `grow` thickens the ray. */
export function hitPlayer(o: Vec, d: Vec, b: Body, grow = 0): { t: number; part: Part } | null {
  const h = bodyHeight(b), headY = b.y + h - 0.16, ox = o.x - b.x, oz = o.z - b.z;
  let best: { t: number; part: Part } | null = null;
  const offer = (t: number, part: Part) => { if (t >= 0 && (!best || t < best.t)) best = { t, part }; };
  const oy = o.y - headY, hb = ox * d.x + oy * d.y + oz * d.z, hd = hb * hb - (ox * ox + oy * oy + oz * oz - (0.15 + grow) ** 2);
  if (hd >= 0) offer(-hb - Math.sqrt(hd), "head");
  const hip = b.y + h * 0.47, neck = b.y + h - 0.3, a = d.x * d.x + d.z * d.z;
  for (const [y0, y1, r, part] of [[hip, neck + grow, 0.27 + grow, "body"], [b.y - grow, hip, 0.22 + grow, "leg"]] as const) {
    if (a > 1e-9) {
      const q = ox * d.x + oz * d.z, disc = q * q - a * (ox * ox + oz * oz - r * r);
      if (disc >= 0) { const t = (-q - Math.sqrt(disc)) / a, y = o.y + d.y * t; if (y >= y0 && y <= y1) offer(t, part); }
    }
    if (Math.abs(d.y) > 1e-9) { const t = ((d.y > 0 ? y0 : y1) - o.y) / d.y; if (Math.hypot(ox + d.x * t, oz + d.z * t) <= r) offer(t, part); }
  }
  return best;
}

export interface Wall { t: number; exit: number | null; surface: Surface; /** Penetration it used up. */ cost: number }
/** Walls along a bullet. `power` is metres of stone it can pass; the last wall has no exit. */
export function wallsAlong(level: Level, o: Vec, d: Vec, range: number, power: number): Wall[] {
  const { R, world } = level, out: Wall[] = [];
  let from = 0, left = power;
  for (let i = 0; i < 6 && from < range; i++) {
    const at = (t: number) => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
    const hit = world.castRay(new R.Ray(at(from), d), range - from, true, undefined, 0xffff0000 | SOLID | GLASS);
    if (!hit) break;
    const t = from + hit.timeOfImpact, surface = surfaceOf(level, hit.collider.handle), hard = RESIST[surface], far = left / hard + 0.01;
    const back = hit.collider.castRay(new R.Ray(at(t + far), { x: -d.x, y: -d.y, z: -d.z }), far, true);
    if (back <= 1e-6) { out.push({ t, exit: null, surface, cost: left }); break; }
    const exit = t + far - back;
    const cost = (exit - t) * hard; out.push({ t, exit, surface, cost }); left -= cost; from = exit + 1e-3;
  }
  return out;
}
export interface Damage { id: string; part: Part; amount: number; distance: number }
export interface Target { id: string; body: Body; yaw?: number }
export interface Trace { from: Vec; dir: Vec; hits: Damage[]; end: number; walls: Wall[]; keep: number }
/** Share of the damage a bullet gives up in walls that take all it can pass. */
const WALL_LOSS = 0.6;
/** `flown` is what lies behind it already, `keep` the damage it still has. */
export function traceBullet(level: Level, gun: Weapon, from: Vec, dir: Vec, targets: Target[], o: { bands?: Band[]; range?: number; flown?: number; power?: number; keep?: number } = {}): Trace {
  const { bands = gun.damage, range = gun.range, flown = 0, power = gun.penetration, keep = 1 } = o, walls = wallsAlong(level, from, dir, range, power);
  const last = walls[walls.length - 1], end = last && last.exit === null ? last.t : range, after = (t: number) => walls.reduce((k, w) => w.exit !== null && w.exit <= t ? k * (1 - WALL_LOSS * w.cost / power) : k, keep);
  let best: Damage | null = null;
  for (const target of targets) {
    const h = hitPlayer(from, dir, target.body);
    if (!h || h.t > end || (best && h.t >= best.distance)) continue;
    best = { id: target.id, part: h.part, amount: damageAt(bands, flown + h.t, h.part) * after(h.t), distance: h.t };
  }
  return { from, dir, hits: best ? [best] : [], end: best ? best.distance : end, walls, keep: after(end) };
}
/** A thick, short sweep. Cover stops the same width that reaches for people. */
function traceSwing(level: Level, gun: Weapon, from: Vec, dir: Vec, targets: Target[], bands: Band[], range: number): Trace {
  const { radius, back, backArc } = gun.melee!, reach = range - radius, { R, world } = level;
  const cover = world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, dir, new R.Ball(radius), 0, reach, true, undefined, 0xffff0000 | SOLID | GLASS), clear = cover ? cover.time_of_impact : reach;
  let best: Damage | null = null;
  for (const target of targets) {
    const h = hitPlayer(from, dir, target.body, radius);
    if (!h || h.t > clear || (best && h.t >= best.distance)) continue;
    const flat = Math.hypot(dir.x, dir.z) || 1, behind = target.yaw !== undefined && (-Math.sin(target.yaw) * dir.x - Math.cos(target.yaw) * dir.z) / flat >= Math.cos(backArc / 2 * RAD);
    best = { id: target.id, part: h.part, amount: damageAt(bands, h.t, h.part) * (behind ? back : 1), distance: h.t };
  }
  return { from, dir, hits: best ? [best] : [], end: best ? best.distance : cover ? clear + radius : range, walls: [], keep: 1 };
}
/** Everything one shot does, pellet by pellet. */
export function traceShot(level: Level, gun: Weapon, shot: Shot, targets: Target[]): Trace[] {
  const alt = shot.alt ? gun.alt : undefined, bands = alt?.damage ?? gun.damage, range = alt?.range ?? gun.range;
  if (gun.melee) return shot.dirs.map((d) => traceSwing(level, gun, shot.origin, d, targets, bands, range));
  if (!shot.slug) return shot.dirs.map((d) => traceBullet(level, gun, shot.origin, d, targets, { bands, range }));
  // Whatever the slug meets before it bursts takes it whole. What a thin panel took out of it is missing from every pellet.
  const flown = alt!.burstAt!, s = shot.slug, slug = traceBullet(level, gun, shot.origin, s, targets, { bands, range: flown });
  if (slug.hits.length || slug.end < flown) return [slug];
  const from = { x: shot.origin.x + s.x * flown, y: shot.origin.y + s.y * flown, z: shot.origin.z + s.z * flown }, power = gun.penetration * (1 - (1 - slug.keep) / WALL_LOSS);
  return [slug, ...shot.dirs.map((d) => traceBullet(level, gun, from, d, targets, { bands, range, flown, power, keep: slug.keep }))];
}
export function applyDamage(hp: number, armour: number, amount: number, absorb: number = ARMOUR_ABSORB): { hp: number; armour: number } {
  const soaked = Math.min(armour, amount * absorb), left = hp - (amount - soaked);
  return { hp: left < 1e-6 ? 0 : left, armour: armour - soaked };
}
