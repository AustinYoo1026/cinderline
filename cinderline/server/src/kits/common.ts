/** Behaviours shared by many agents. Nothing in here knows a name: what an ability does to people is all in its `tune` (see shared/src/crew.ts).
 *  The few things only one agent has are looked up in the `tune` of that agent's passive. */
import { lentGun, type KitAbility, type KitKind } from "../../../shared/src/agents.js";
import { MOVE, weapon } from "../../../shared/src/config.js";
import type { Vec } from "../../../shared/src/guns.js";
import { Btn, eyeHeight, push, speedOf } from "../../../shared/src/move.js";
import { aimSpot, roomFor } from "../../../shared/src/targeting.js";
import { heightAt, raiseWall, SOLID } from "../../../shared/src/world.js";
import type { Actor } from "../game.js";
import type { Handler, Kits, Thing, Use } from "../kits.js";
import { drag } from "./cairn.js";
import { rail } from "./dynamo.js";

const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), flat = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z);
/** Seconds between two helpings of a lasting patch. */
const BEAT = 0.25;
/** Things on their way that Bailiff's post may knock down. */
const THROWN = new Set(["lob", "flashbulb", "displacement", "suspension", "spark", "seed", "gutter"]);
/** Things that stop working while their owner's line is dead. */
export const DEVICES = new Set(["trap", "turret", "pulser", "ward"]);
const team = (u: Use, o: Actor) => u.kits.game.match.players.get(o.id)!.team, foe = (u: Use, o: Actor) => team(u, o) !== u.p.team;
const meant = (u: Use, o: Actor) => { const h = u.ability.hits; return h === "all" || (h === "foes" ? foe(u, o) : h === "mates" ? !foe(u, o) : h === "self" && o === u.a); };
const boom = (u: Use, kind: string, at: Vec, r: number) => u.kits.game.booms.push({ kind, x: at.x, y: at.y, z: at.z, r, name: u.ability.name });
/** The same ability with other numbers, for a part of it that differs. */
const as = (u: Use, change: Partial<KitAbility>, tune: Record<string, number> = {}): Use => ({ ...u, ability: { ...u.ability, ...change, tune: { ...u.ability.tune, ...tune } } });
const flash = (u: Use) => u.ability.tune.blind > 0;
const own = (u: Use, kind: string) => u.kits.things.filter((e) => e.kind === kind && e.owner === u.a.id && e.ability.key === u.ability.key);
/** Floor or prop top under a point. */
function floor(u: Use, p: Vec): Vec { const hit = u.kits.world.ray({ ...p, y: p.y + 0.1 }, { x: 0, y: -1, z: 0 }, 12), y = hit ? p.y + 0.1 - hit.timeOfImpact : heightAt(p.x, -p.z) ?? p.y; return { x: p.x, y: y + 0.03, z: p.z }; }
const plantAt = ({ kits, a, ability }: Use, yaw = a.yaw, pitch = a.pitch) => aimSpot(kits.game.level, kits.world.eye(a), kits.world.look(yaw, pitch), ability.tune.place ?? ability.range);
const canPlant = (u: Use) => plantAt(u, u.cast.yaw, u.cast.pitch) !== null;
/** Does the owner's crew know where this foe is? */
const spotted = (u: Use, o: Actor) => u.kits.effects.has(o.id, "reveal") || u.kits.world.living().some((m) => !foe(u, m) && u.kits.game.sight.sees(m, o, u.kits.now));

export function heal(kits: Kits, id: string, amount: number, by: string | null) {
  const p = kits.game.match.players.get(id); if (!p?.alive || amount <= 0) return; const n = Math.min(100 - p.hp, amount), over = amount - n; if (n > 0) { p.hp += n; kits.game.dirty = true; }
  const extra = by ? kits.passive(by).time : undefined; if (over > 0 && extra && kits.passiveOf(by!) === "balm") kits.effects.add(id, "overheal", extra, over, by);
}
/** Everything one helping of an ability does to one person. `k` is the share of its damage left at that distance. */
function touch(u: Use, o: Actor, from: Vec, k = 1, share = 1) {
  const { kits, a, ability: { tune: t, name } } = u, fx = kits.effects, id = o.id, hostile = foe(u, o), passive = u.kit.passive.tune, add = (what: Parameters<typeof fx.add>[1], s: number, n = 1) => fx.add(id, what, s, n, a.id);
  if (!hostile && t.heal) heal(kits, id, t.heal, a.id); if (!meant(u, o)) return false;
  const harm = (t.damage ?? 0) * k + (t.dps ?? 0) * share; if (harm > 0 && (hostile || o === a)) { if (hostile) kits.game.hits.push({ by: a.id, victim: id, part: "body", amount: harm, from: { x: from.x, z: from.z } }); kits.game.damage(id, a.id, harm, name); if (!kits.game.match.players.get(id)!.alive) return true; }
  if (t.concuss) add("concuss", t.concuss); if (t.slow) add("slow", u.kit.id === "farrier" && t.zone ? passive.linger : t.slowTime, t.slow); if (t.expose) add("vulnerable", t.exposeTime, t.expose);
  if (t.near) { add("nearsight", t.nearTime, t.near); } if (t.deaf) add("deafen", t.deaf); if (t.reveal) add("reveal", t.reveal); if (t.wither) kits.wither(id, a.id, t.wither);
  if (t.root || t.hold) add("root", Math.max(t.root ?? 0, t.hold ?? 0)); if (t.disarm || t.hold) add("disarm", Math.max(t.disarm ?? 0, t.hold ?? 0));
  if (t.silence || t.hold) { add("suppress", Math.max(t.silence ?? 0, t.hold ?? 0)); if (u.kit.id === "breaker") for (const e of kits.things) if (e.owner === id && DEVICES.has(e.kind)) e.off = kits.now + passive.off; }
  if (t.haste) add("haste", t.hasteTime, t.haste); if ((t.push || t.lift) && !fx.has(id, "ward")) { const m = kits.world.middle(o), dx = m.x - from.x, dz = m.z - from.z, n = Math.hypot(dx, dz) || 1, v = (t.push ?? 0) * Math.max(0.4, k); push(o.body, { x: dx / n * v, y: t.lift ?? v * 0.55, z: dz / n * v }, 0.25, { keep: 0.5 }); add("forced", 0.25); }
  if (hostile && u.kit.id === "sluice") add("reveal", passive.seen);
  if (hostile && u.kit.id === "maul") { const last = u.hands.struck.get(id); if (last && last.key !== u.ability.key && kits.now - last.at < passive.within) add("root", passive.root); u.hands.struck.set(id, { key: u.ability.key, at: kits.now }); }
  return true;
}
/** Once, to everyone in reach of a point. Solid things shelter, unless `walls` says otherwise. */
function burst(u: Use, at: Vec, quiet = false) {
  const { kits, a, ability } = u, t = ability.tune, r = ability.radius; let found = 0; const from = { x: at.x, y: at.y + 0.15, z: at.z }; if (!quiet) boom(u, flash(u) ? "flash" : "burst", at, flash(u) ? 2 : r);
  if (flash(u)) { kits.flash(from, r, t.blind, a.id, (o) => meant(u, o)); return 0; }
  for (const o of kits.world.living()) {
    const m = kits.world.middle(o), n = Math.min(dist(m, from), dist({ x: o.body.x, y: o.body.y + 0.2, z: o.body.z }, from)); if (n > r || !(t.walls || kits.world.clear(from, m) || kits.world.clear(from, kits.world.eye(o)))) continue;
    if (o === a && t.pushSelf) { const dx = m.x - at.x, dz = m.z - at.z, w = Math.hypot(dx, dz) || 1, v = t.push; push(a.body, { x: dx / w * v * 0.7, y: v * 0.75, z: dz / w * v * 0.7 }, 0.28, { keep: 0.6 }); continue; }
    if (touch(u, o, at, 1 - (1 - (t.edge ?? 1)) * n / r) && foe(u, o)) found++;
  }
  // Fathom: news travels fast.
  const due = kits.world.state(a.id).refill, sooner = u.kit.id === "fathom" && ability.key === "E" ? u.kit.passive.tune.sooner : 0; if (sooner && due.E) due.E -= found * sooner;
  // Tamp: one charge sets off the next.
  const reach = u.kit.passive.tune.reach; if (reach && t.damage) for (const e of [...kits.things]) if (e.owner === a.id && (e.kind === "lob" || e.kind === "seeker") && dist(e, at) < reach && e.go && e.len > 0.1) { const go = e.go; e.go = undefined; go(); }
  return found;
}
/** A patch on the ground, or a cloud, that keeps doing it. */
function patch(u: Use, at: Vec, kind: "zone" | "smoke") {
  const { kits, a, ability } = u, r = ability.radius, mend = u.kit.passive.tune.mend, works = ["dps", "slow", "wither", "near", "expose", "haste", "mine"].some((k) => ability.tune[k]); let next = kits.now;
  kits.spawn(u, kind, at, { r, tick: (e) => {
    if (kits.now < next || (!works && !mend)) return; next = kits.now + BEAT;
    for (const o of kits.world.living()) {
      const m = kits.world.middle(o); if (kind === "smoke" ? dist(m, e) > r : flat(m, e) > r || o.body.y < e.y - 0.6 || o.body.y > e.y + 1.5) continue;
      if (o === a) { if (ability.tune.mine) heal(kits, o.id, ability.tune.mine * BEAT, a.id); if (u.kit.id === "tannin") heal(kits, o.id, mend * BEAT, a.id); } touch(u, o, e, 1, BEAT);
    }
  } });
}
/** What a thrown or placed thing turns into. */
function open(u: Use, at: Vec) {
  const { kits, ability } = u, t = ability.tune;
  if (t.smoke) { patch(u, at, "smoke"); boom(u, "open", at, 1); } else if (t.zone) { patch(u, floor(u, at), "zone"); boom(u, "open", at, 1); }
  else if (t.pulses) { let left = t.pulses, next = kits.now; const e = kits.spawn(u, "pulser", at, { r: ability.radius, h: 0.5, health: t.health ?? Infinity, ends: Infinity, tick: () => { if (kits.now < next) return; next = kits.now + t.every; burst(u, e); if (--left <= 0) { kits.remove(e); home(u, e); } } }); e.y -= 0.1; }
  else { burst(u, at); home(u, at); if (t.split) for (let i = 0; i < t.split; i++) { const turn = (i + 0.5) / t.split * Math.PI * 2; lob(as(u, { radius: ability.radius * 0.6 }, { split: 0, damage: t.damage / 2, fuse: 0.7, bounces: 1 }), { ...at, y: at.y + 0.2 }, { x: Math.sin(turn) * 5, y: 4.5, z: Math.cos(turn) * 5 }); } }
}
/** Burrow: the animal leaves its basket behind. */
function home(u: Use, at: Vec) {
  const { kits, a, ability } = u, t = u.kit.passive.tune; if (!ability.tune.home || !t.life) return; const from = kits.now + t.rest;
  kits.spawn(u, "basket", floor(u, at), { r: 0.5, ends: kits.now + t.life, tick: (e) => { const { charges } = u.p; if (kits.now < from || !u.p.alive || dist(a.body, e) > 1.3 || charges[ability.key as "C"] >= ability.charges) return; charges[ability.key as "C"]++; kits.game.dirty = true; kits.remove(e); boom(u, "open", e, 1); } });
}
/** Something in the air: falls by `grav`, bounces, sticks or lies there until its fuse is out. */
function lob(u: Use, at: Vec, v: Vec, bend = 0) {
  const { kits, ability } = u, t = ability.tune; let bounces = t.bounces ?? 0, due = t.fuse;
  const e = kits.spawn(u, "lob", at, { still: false, vx: v.x, vy: v.y, vz: v.z, ends: Infinity, tick: (_, dt) => {
    e.len += dt; if (e.len >= due) { e.go!(); return; } if (e.still) return; e.vy -= MOVE.gravity * (t.grav ?? 0) * dt;
    if (t.curve && bend) { const w = bend * t.curve * dt, c = Math.cos(w), n = Math.sin(w), vx = e.vx; e.vx = vx * c + e.vz * n; e.vz = e.vz * c - vx * n; } const speed = Math.hypot(e.vx, e.vy, e.vz); if (speed < 1e-6) return; const way = { x: e.vx / speed, y: e.vy / speed, z: e.vz / speed }, hit = kits.world.ray(e, way, speed * dt + 0.12), go = hit ? Math.max(0, hit.timeOfImpact - 0.12) : speed * dt;
    e.x += way.x * go; e.y += way.y * go; e.z += way.z * go; if (!hit) return;
    if (bounces-- > 0) { const n = hit.normal, k = 2 * (e.vx * n.x + e.vy * n.y + e.vz * n.z); e.vx = (e.vx - k * n.x) * 0.6; e.vy = (e.vy - k * n.y) * 0.6; e.vz = (e.vz - k * n.z) * 0.6; return; }
    if (t.contact) { e.go!(); return; } if (t.stick) { e.still = true; due = e.len + t.stick; return; }
    // Off a wall it drops; on the ground it stays.
    if (hit.normal.y > 0.6) e.still = true; else { const n = hit.normal, k = e.vx * n.x + e.vz * n.z; e.vx = (e.vx - k * n.x) * 0.3; e.vz = (e.vz - k * n.z) * 0.3; e.vy = Math.min(e.vy, 0); }
  } });
  e.go = () => { e.go = undefined; kits.remove(e); if (t.wait) { const till = kits.now + t.wait; kits.spawn(u, "mark", e, { r: ability.radius, ends: Infinity, tick: (m) => { if (kits.now >= till) { kits.remove(m); open(u, m); } } }); } else open(u, e); };
  return e;
}
/** The first free place behind the wall in view, or this side of it. */
function behind(u: Use): Vec {
  const { kits, a, ability } = u, { R, world } = kits.game.level, eye = kits.world.eye(a), d = kits.world.look(a.yaw, a.pitch), hit = kits.world.ray(eye, d, ability.range), near = hit?.timeOfImpact ?? ability.range, at = (t: number) => ({ x: eye.x + d.x * t, y: eye.y + d.y * t, z: eye.z + d.z * t });
  if (hit) for (let s = 0.3; s <= ability.tune.through; s += 0.2) { const p = at(near + s); if (heightAt(p.x, -p.z) !== null && !world.intersectionWithShape(p, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(0.15), undefined, 0xffff0000 | SOLID)) return p; } return at(Math.max(0.2, near - 0.2));
}
/** Stands on the spot once nobody is in the way. mode 0: stops everything, 1: people only, 2: shots only. */
export function wall(u: Use, at: Vec, yaw: number, seconds: number) {
  const { kits, ability } = u, t = ability.tune, along = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) }, mid = { x: at.x, y: at.y + 1, z: at.z }, reach = (s: number) => Math.min(t.len / 2, kits.world.ray(mid, { x: along.x * s, y: 0, z: along.z * s }, t.len / 2)?.timeOfImpact ?? Infinity);
  const l = reach(-1), r = reach(1), len = l + r, x = at.x + along.x * (r - l) / 2, z = at.z + along.z * (r - l) / 2, full = t.wallHealth ?? t.health, ends = kits.now + seconds; let up: (() => void) | null = null;
  const e: Thing = kits.spawn(u, "wall", { x, y: at.y, z }, { yaw, len, h: t.high, r: t.mode, still: false, health: Infinity, ends, gone: () => up?.(), tick: (_, dt) => {
    if (!up) { if (t.mode !== 2 && kits.world.living().some((o) => { const dx = o.body.x - x, dz = o.body.z - z; return Math.abs(dx * along.x + dz * along.z) < len / 2 + 0.4 && Math.abs(dx * along.z - dz * along.x) < 0.6 && Math.abs(o.body.y - at.y) < t.high; })) return; up = raiseWall(kits.game.level, t.mode, e); e.still = true; e.health = full; kits.changed = true; }
    const p = u.kit.passive.tune; if (p.mend && u.kit.id === "trawl" && kits.now - (e.hurtAt ?? 0) > p.rest) e.health = Math.min(full, e.health + p.mend * dt);
  }, broke: (by) => { boom(u, "broke", { x, y: at.y + 1, z }, len / 2); if (u.kit.passive.tune.seen && u.kit.id === "pane") kits.effects.add(by, "reveal", u.kit.passive.tune.seen, 1, u.a.id); } });
  return e;
}
/** The nearest living foe a thing can see. */
function nearest(u: Use, from: Vec, far: number, through = false, not: Set<string> = new Set(), ahead?: Vec): Actor | null {
  let best: Actor | null = null, near = far; for (const o of u.kits.world.living()) { if (!foe(u, o) || not.has(o.id) || u.kits.effects.has(o.id, "unseen")) continue; const m = u.kits.world.middle(o), n = dist(m, from); if (n < near && (!ahead || (m.x - from.x) * ahead.x + (m.z - from.z) * ahead.z > 0) && (through || u.kits.world.clear(from, m))) { best = o; near = n; } } return best;
}
/** One step over the ground. False if something is in the way. */
function walk(u: Use, e: Thing, yaw: number, go: number, up = 0): boolean {
  const d = u.kits.world.look(yaw, 0), x = e.x + d.x * go, z = e.z + d.z * go, y = heightAt(x, -z); if (y === null || Math.abs(y + up - e.y) > 0.6 || u.kits.world.ray({ x: e.x, y: e.y + 0.45, z: e.z }, d, go + 0.35)) return false; e.x = x; e.y = y + up; e.z = z; e.yaw = yaw; return true;
}
function arrive(u: Use, to: Vec, safe: number) {
  const { kits, a } = u, b = a.body; boom(u, "leave", b, 1); kits.teleport(a, to); boom(u, "arrive", to, 1); if (safe) kits.effects.add(a.id, "invulnerable", safe); kits.lock(a, 0.35);
  const p = u.kit.passive.tune; if (u.kit.id === "glint") for (const o of kits.world.living()) if (!foe(u, o) && flat(o.body, to) < p.radius) kits.effects.add(o.id, "haste", p.time, p.haste, a.id);
  if (u.kit.id === "porter") a.guns.forEach((g, i) => { const id = a.ids[i]; if (!g || !id) return; const n = Math.min(g.reserve, weapon(id).mag - g.mag); g.mag += n; g.reserve -= n; });
}
/** A shot of something that is not a gun in somebody's hands; seen and heard by everyone. */
const tracer = (u: Use, sound: string, from: Vec, at: Vec, hit: boolean) => u.kits.game.shots.push({ by: -1, weapon: sound, from, ends: [{ at, hit }] });
const muzzle = (u: Use): Vec => { const e = u.kits.world.eye(u.a), d = u.kits.world.look(u.a.yaw, u.a.pitch), r = { x: Math.cos(u.a.yaw), z: -Math.sin(u.a.yaw) }; return { x: e.x + d.x * 0.6 + r.x * 0.16, y: e.y + d.y * 0.6 - 0.14, z: e.z + d.z * 0.6 + r.z * 0.16 }; };
/** A blow along a line, through walls. */
function pierce(u: Use, yaw: number, pitch: number) {
  const { kits, a, ability } = u, t = ability.tune, o = kits.world.eye(a), d = kits.world.look(yaw, pitch), hit: { o: Actor; far: number }[] = [];
  for (const x of kits.world.living()) { if (x === a || !meant(u, x) || kits.effects.has(x.id, "unseen")) continue; const m = kits.world.middle(x), far = (m.x - o.x) * d.x + (m.y - o.y) * d.y + (m.z - o.z) * d.z; if (far > 0 && far < ability.range && dist(m, { x: o.x + d.x * far, y: o.y + d.y * far, z: o.z + d.z * far }) < ability.radius + 0.4) hit.push({ o: x, far }); }
  hit.sort((x, y) => x.far - y.far); for (const h of t.first ? hit.slice(0, 1) : hit) { touch(u, h.o, a.body); if (t.haul && !kits.effects.has(h.o.id, "ward")) { const n = flat(h.o.body, a.body) || 1; push(h.o.body, { x: (a.body.x - h.o.body.x) / n * t.haul, y: 1.5, z: (a.body.z - h.o.body.z) / n * t.haul }, Math.max(0.1, (n - 1.8) / t.haul), { keep: 0.1 }); } }
  // Drawn as a line: `yaw` and, in `h`, the pitch.
  kits.spawn(u, "lance", muzzle(u), { yaw, h: pitch, len: ability.range, r: ability.radius, ends: kits.now + 0.45 }); boom(u, "burst", o, 0.8);
}
const planned = (u: Use): Vec | null => { const { a, ability, cast: { target: t } } = u, y = t && heightAt(t.x, -t.z); return t && y !== null && y !== undefined && Math.hypot(t.x - a.body.x, t.z - a.body.z) <= ability.range ? { x: t.x, y, z: t.z } : null; };
/** Lets a held thing go, or puts it away unused. */
const putAway = (u: Use) => { const { act, p, ability } = u; if (act!.n.left === ability.tune.count) { if (ability.key === "X") p.ult = ability.points!; else p.charges[ability.key]++; u.kits.game.dirty = true; } u.kits.stop(u.a, act!); return true; };

export const COMMON: Partial<Record<KitKind, Handler>> = {
  lob: {
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, d = kits.world.look(a.yaw, a.pitch), eye = kits.world.eye(a); if (t.through) { const e = lob(u, behind(u), { x: 0, y: 0, z: 0 }); e.still = true; return; }
      const free = Math.max(0, Math.min(0.4, (kits.world.ray(eye, d, 0.55)?.timeOfImpact ?? 0.55) - 0.15)); const alt = u.cast.alt === true, v = ability.speed * (alt && !t.curve ? 0.45 : 1), side = t.curve ? (alt ? -1 : 1) : 0, out = -side * (t.curve ?? 0) * 0.22, c = Math.cos(out), n = Math.sin(out), dx = d.x * c + d.z * n, dz = d.z * c - d.x * n;
      // A curving one sets out to the other side first, so that it swings round what is ahead.
      lob(u, { x: eye.x + d.x * free, y: eye.y + d.y * free, z: eye.z + d.z * free }, { x: dx * v, y: d.y * v + (alt && !t.curve ? 2.5 : t.grav ? 1.5 : 0), z: dz * v }, side);
    },
    recast(u) { if (!u.ability.tune.remote) return false; const e = own(u, "lob").pop(); if (!e?.go) return false; e.go(); return true; },
  },
  wave: {
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, d = kits.world.look(a.yaw, a.pitch), met = new Set([a.id]); if (t.selfHaste) kits.effects.add(a.id, "haste", t.selfTime, t.selfHaste, a.id);
      kits.spawn(u, "wave", kits.world.eye(a), { still: false, r: ability.radius, ends: kits.now + ability.range / ability.speed, tick: (e, dt) => {
        const behindIt = { x: e.x - d.x * 3, y: e.y, z: e.z - d.z * 3 }; e.x += d.x * ability.speed * dt; e.y += d.y * ability.speed * dt; e.z += d.z * ability.speed * dt;
        for (const o of kits.world.living()) if (!met.has(o.id) && dist(kits.world.middle(o), e) < ability.radius + 0.35) { met.add(o.id); touch(u, o, behindIt); }
      } });
    },
  },
  area: {
    can: (u) => planned(u) !== null,
    run(given) {
      let u = given; const { kits, a } = u, at = planned(u); if (!at) return; const p = u.kit.passive.tune, more = u.kit.id === "orrery" && kits.things.some((e) => e.kind === "smoke" && e.owner === a.id && flat(e, at) < p.near) ? p.more : 1; if (more > 1) u = as(u, { radius: u.ability.radius * more });
      const { ability } = u, t = ability.tune, known = u.kit.id === "semaphore" && !t.steps && kits.world.living().some((o) => foe(u, o) && flat(o.body, at) < p.near && spotted(u, o)), n = Math.hypot(at.x - a.body.x, at.z - a.body.z) || 1, d = { x: (at.x - a.body.x) / n, z: (at.z - a.body.z) / n };
      for (let i = 0; i < (t.steps ?? 1); i++) {
        const x = at.x + d.x * i * (t.gap ?? 0), z = at.z + d.z * i * (t.gap ?? 0), y = heightAt(x, -z); if (y === null) continue; const due = kits.now + t.delay * (known ? p.faster : 1) + i * (t.each ?? 0), spot = { x, y: y + 0.05, z };
        kits.spawn(u, "mark", spot, { r: ability.radius, ends: Infinity, tick: (e) => {
          if (kits.now < due) return; kits.remove(e); const high = { ...spot, y: spot.y + 1 };
          if (t.pull) { boom(u, "pull", high, ability.radius); drag(u, high, new Set(kits.world.living().filter((o) => meant(u, o) && !kits.effects.has(o.id, "ward") && o.body.stuck <= 0 && dist(kits.world.middle(o), high) < ability.radius && kits.world.clear(high, kits.world.middle(o))).map((o) => o.id))); }
          else if (t.zone) open(u, high); else burst(u, high);
        } });
      }
    },
  },
  curtain: { run(u) {
    // It begins a little ahead, so that nobody is blinded by their own wall.
    const { kits, a, ability } = u, d = kits.world.look(a.yaw, 0), wall = kits.world.ray(kits.world.middle(a), d, 1.6)?.timeOfImpact, go = Math.max(0, (wall ?? 1.6) - 0.1), x = a.body.x + d.x * go, z = a.body.z + d.z * go;
    rail(u, { x, y: heightAt(x, -z) ?? a.body.y, z }, d, kits.now + ability.duration, (o) => { if (o !== a) touch(u, o, o.body); }, ability.tune.bend ? () => u.p.alive && (u.hands.input?.buttons ?? 0) & Btn.fire ? kits.world.look(a.yaw, 0) : null : undefined);
  } },
  trap: {
    can: canPlant,
    recast(u) { if (!u.ability.tune.manual || u.p.charges[u.ability.key as "C"] > 0) return false; const e = own(u, "trap").find((x) => x.go); if (!e || (e.off ?? 0) > u.kits.now) return false; e.go!(); return true; },
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, at = plantAt(u) ?? { x: a.body.x, y: a.body.y, z: a.body.z }, out = own(u, "trap"); for (const e of out.slice(0, Math.max(0, out.length + 1 - ability.charges))) kits.remove(e);
      const placed = kits.now; let ready = placed + t.arm, next = ready;
      const e = kits.spawn(u, "trap", at, { r: t.trip ?? 0.4, h: 0.45, health: t.health, ends: Infinity, broke: () => boom(u, "broke", at, 0.6), tick: () => {
        if (kits.now < ready) return; if (t.manual) { e.go ??= () => { e.go = undefined; kits.remove(e); open(u, { ...at, y: at.y + 0.5 }); }; return; }
        if (t.fuse) { if (kits.now >= next) { next = kits.now + 1; boom(u, "tick", at, ability.radius); } if (kits.now >= placed + t.fuse) { kits.remove(e); open(u, { ...at, y: at.y + 0.5 }); } return; }
        if (t.watch) { if (kits.now >= next) { next = kits.now + t.watch; burst(u, { ...at, y: at.y + 0.9 }, true); } return; }
        const by = kits.world.living().find((o) => foe(u, o) && flat(o.body, at) < t.trip && Math.abs(o.body.y - at.y) < 1.5 && !kits.effects.has(o.id, "unseen") && (!t.loud || speedOf(o.body) > MOVE.run * 0.7) && kits.world.clear({ ...at, y: at.y + 0.3 }, kits.world.middle(o))); if (!by) return;
        if (t.wall) wall(u, at, Math.atan2(-by.body.vx, -by.body.vz), ability.duration); else open(u, { ...at, y: at.y + 0.4 });
        const again = u.kit.id === "tumbler" ? u.kit.passive.tune.again : 0; if (again) { ready = kits.now + again; e.off = ready; } else kits.remove(e);
      } });
    },
  },
  turret: {
    can: canPlant,
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, p = u.kit.passive.tune, at = plantAt(u) ?? a.body; for (const e of own(u, "turret")) kits.remove(e); let next = kits.now + 1, on: string | null = null; const front = kits.world.look(a.yaw, 0);
      const e = kits.spawn(u, "turret", { x: at.x, y: at.y, z: at.z }, { h: 1, r: 0.35, health: t.health, ends: Infinity, broke: () => boom(u, "broke", at, 0.8), tick: () => {
        if (kits.now < next) return; const eye = { x: e.x, y: e.y + 0.85, z: e.z }, o = nearest(u, eye, ability.range, false, undefined, front); if (!o) { next = kits.now + 0.1; on = null; return; }
        const m = kits.world.middle(o); e.yaw = Math.atan2(eye.x - m.x, eye.z - m.z); if (on !== o.id) { on = o.id; next = kits.now + 0.5; return; } // a moment to take aim
        next = kits.now + 1 / (t.rate * (u.p.alive && dist(a.body, e) < p.near ? p.faster : 1)); tracer(u, "pip", eye, m, true); touch(u, o, e);
      } });
    },
  },
  seeker: {
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, up = t.fly ? 1.2 : 0, track = t.track ?? u.kit.passive.tune.track ?? 0, taken = new Set<string>(), count = t.count ?? 1;
      for (let i = 0; i < count; i++) {
        let yaw = a.yaw + (i - (count - 1) / 2) * 0.6, on: Actor | null = null, gone = 0; const b = a.body, finish = (at: Vec) => { burst(u, { ...at, y: at.y + 0.4 }); home(u, at); };
        const e = kits.spawn(u, "seeker", { x: b.x, y: (heightAt(b.x, -b.z) ?? b.y) + up, z: b.z }, { still: false, yaw, h: 0.8, r: 0.35, health: t.health, broke: () => boom(u, "broke", e, 0.6), gone: () => { if (kits.now >= e.ends && t.damage) finish(e); }, tick: (_, dt) => {
          const eye = { x: e.x, y: e.y + 0.6, z: e.z }; e.len += dt; if (on && (!kits.game.match.players.get(on.id)?.alive || !foe(u, on))) on = null;
          if (!on) { on = nearest(u, eye, 14, false, taken) ?? (track ? kits.world.living().filter((o) => foe(u, o) && !taken.has(o.id) && dist(o.body, e) < track && (t.track || spotted(u, o)))[0] ?? null : null); if (on) taken.add(on.id); }
          if (on) { if (dist(kits.world.middle(on), eye) < 1.4) { kits.remove(e); finish(e); return; } yaw = Math.atan2(e.x - on.body.x, e.z - on.body.z); }
          const go = ability.speed * dt; gone += go; if (!on && gone > ability.range) { e.ends = kits.now; return; }
          for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) if (walk(u, e, yaw + turn, go, up)) { if (!on) yaw += turn; return; }
        } });
      }
    },
  },
  /** A creature led by its owner's eyes. Those not `free` are seen through, while the owner stands still; being hurt breaks that. */
  guide: {
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, d = kits.world.look(a.yaw, a.pitch), eye = kits.world.eye(a); kits.start(u, ability.duration, t.free ? {} : { root: 1 }); const act = kits.running(a.id, "guide")!;
      const e = kits.spawn(u, "guide", t.ground ? { x: a.body.x, y: heightAt(a.body.x, -a.body.z) ?? a.body.y, z: a.body.z } : { x: eye.x + d.x * 0.3, y: eye.y + d.y * 0.3, z: eye.z + d.z * 0.3 }, { still: false, ends: Infinity, h: t.ground ? 0.8 : 0.4, health: t.health ?? Infinity, broke: () => { boom(u, "broke", e, 0.6); kits.stop(a, act); } });
    },
    /** The free ones go off; the others are called back for nothing. */
    again(u) { u.kits.stop(u.a, u.act!); return true; },
    hold(u, c, pressed) {
      const { kits, ability } = u, t = ability.tune, n = u.act!.n, e = own(u, "guide")[0], dt = 1 / kits.game.rate; if (!e) { kits.stop(u.a, u.act!); return; }
      const off = () => { n.go = 1; kits.stop(u.a, u.act!); }; if (pressed.fire && !n.leap) { if (!t.leap) { off(); return; } n.leap = kits.now + t.leap; }
      if (n.leap) { const from = { x: e.x, y: e.y + 0.4, z: e.z }; if (kits.now >= n.leap || kits.world.living().some((o) => foe(u, o) && dist(kits.world.middle(o), from) < 1.4) || !walk(u, e, e.yaw, 15 * dt)) off(); return; }
      const go = ability.speed * dt; if (t.ground) { if (!walk(u, e, c.yaw, go)) e.yaw = c.yaw; return; }
      let d = kits.world.look(c.yaw, c.pitch); if (!t.free) { const on = (b: number) => Number((c.buttons & b) !== 0), f = on(Btn.forward) - on(Btn.back), s = on(Btn.right) - on(Btn.left), up = on(Btn.jump) - on(Btn.crouch), v = { x: d.x * f + Math.cos(c.yaw) * s, y: d.y * f + up, z: d.z * f - Math.sin(c.yaw) * s }, k = Math.hypot(v.x, v.y, v.z); e.yaw = c.yaw; if (k < 0.01) return; d = { x: v.x / k, y: v.y / k, z: v.z / k }; }
      const hit = kits.world.ray(e, d, go + 0.25), x = e.x + d.x * go, z = e.z + d.z * go, ground = heightAt(x, -z); if (hit || ground === null || e.y + d.y * go > ground + 9) return; e.x = x; e.y += d.y * go; e.z = z; e.yaw = c.yaw;
    },
    end(u) { const t = u.ability.tune; for (const e of own(u, "guide")) { u.kits.remove(e); if (u.p.alive && (t.free || u.act?.n.go)) burst(u, { x: e.x, y: e.y + (t.ground ? 0.4 : 0), z: e.z }); else if (!t.free) boom(u, "broke", e, 0.4); } },
  },
  dash: {
    run(u) { const { kits, a, ability } = u, b = a.body, d = kits.world.look(a.yaw, a.pitch), v = ability.speed, time = ability.range / v; push(b, { x: d.x * v, y: b.ground ? Math.max(0.5, d.y * v) : d.y * v, z: d.z * v }, time, { keep: ability.tune.keep }); kits.lock(a, time + ability.recover); boom(u, "leave", b, 0.8); },
  },
  beacon: {
    can: (u) => u.a.body.ground,
    recast(u) {
      const { kits, a, ability } = u, t = ability.tune; if (!u.p.alive || a.body.drive > 0) return false;
      const twin = kits.things.find((e) => e.kind === "echo" && e.owner === a.id && !e.count); if (twin && u.kit.id === "ditto") { const to = { x: twin.x, y: twin.y + 0.03, z: twin.z }, b = a.body; if (!roomFor(kits.game.level, to)) return false; Object.assign(twin, { x: b.x, y: b.y, z: b.z, count: 1 }); arrive(u, to, t.safe); return true; }
      const e = own(u, "beacon").pop(); if (!e || dist(a.body, e) > ability.range || !roomFor(kits.game.level, e)) return false; kits.remove(e); arrive(u, e, t.safe); return true;
    },
    run(u) { const { kits, a, ability } = u; for (const e of own(u, "beacon")) kits.remove(e); kits.spawn(u, "beacon", { x: a.body.x, y: a.body.y + 0.02, z: a.body.z }, { r: 0.5, h: 1, ends: kits.now + ability.duration }); boom(u, "open", a.body, 0.8); },
  },
  second: {
    run(u) { const { kits, a, ability } = u, b = a.body; kits.start(u, ability.duration, { x: b.x, y: b.y, z: b.z }); kits.spawn(u, "beacon", b, { r: 0.5, h: 1, ends: kits.now + ability.duration }); boom(u, "open", b, 1.5); },
    end(u) { for (const e of own(u, "beacon")) u.kits.remove(e); },
  },
  mend: {
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, eye = kits.world.eye(a), d = kits.world.look(a.yaw, a.pitch); let who = a, best = u.cast.alt ? 2 : Math.cos(10 * Math.PI / 180);
      for (const o of kits.world.living()) { if (o === a || foe(u, o)) continue; const m = kits.world.middle(o), n = dist(m, eye), k = ((m.x - eye.x) * d.x + (m.y - eye.y) * d.y + (m.z - eye.z) * d.z) / n; if (n < ability.range && k > best && kits.world.clear(eye, m)) { who = o; best = k; } }
      kits.effects.add(who.id, "regen", ability.duration, t.heal * (who === a ? t.self : 1) / ability.duration, a.id); boom(u, "open", kits.world.middle(who), 1);
    },
  },
  boost: {
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, fx = kits.effects, near = kits.world.living().filter((o) => !foe(u, o) && dist(o.body, a.body) < ability.radius); boom(u, "open", a.body, 1.2);
      if (t.field) { patch(as(u, {}, { hasteTime: 0.6 }), floor(u, a.body), "zone"); return; } if (t.plate) fx.add(a.id, "plate", ability.duration, 1, a.id);
      if (ability.hits === "mates" && t.regen) { for (const o of near) { if (t.notSelf && o === a) continue; fx.add(o.id, "regen", ability.duration, t.regen, a.id); if (u.kit.id === "bramble") for (const what of ["slow", "decay", "concuss"] as const) fx.end(o.id, what); } return; }
      kits.start(u, ability.duration, { next: 0, pulses: t.pulses ?? 0 });
    },
    hold(u) {
      const { kits, a, ability } = u, t = ability.tune, n = u.act!.n, fx = kits.effects, near = ability.hits === "mates" ? kits.world.living().filter((o) => !foe(u, o) && dist(o.body, a.body) < ability.radius) : [a];
      if (t.haste) for (const o of near) fx.add(o.id, "haste", 0.3, t.haste + (u.kit.id === "busker" ? u.kit.passive.tune.each * (near.length - 1) : 0), a.id); if (t.regen) fx.add(a.id, "regen", 0.3, t.regen, a.id); if (t.ward) fx.add(a.id, "ward", 0.3, 1, a.id);
      if (n.pulses > 0 && kits.now >= n.next) { n.pulses--; n.next = kits.now + t.every; burst(as(u, {}, { haste: 0 }), kits.world.middle(a)); }
    },
  },
  veil: {
    can: ({ kits, ability, hands }) => !ability.tune.needMark || (hands.mark !== null && kits.now < hands.mark.until),
    run(u) { const { kits, a, ability } = u, t = ability.tune, s = ability.duration, fx = kits.effects; if (t.needMark) u.hands.mark = null; fx.add(a.id, "invulnerable", s); fx.add(a.id, "disarm", s); fx.add(a.id, "haste", s, t.haste, a.id); if (t.unseen) fx.add(a.id, "unseen", s); kits.start(u, s); boom(u, "leave", a.body, 1.2); },
    again(u) { u.kits.stop(u.a, u.act!); return true; },
    end(u) { const { kits, a, ability } = u; for (const what of ["invulnerable", "disarm", "haste", "unseen"] as const) kits.effects.end(a.id, what); kits.lock(a, ability.recover); boom(u, "arrive", a.body, 1.2); },
  },
  barrier: { can: canPlant, run(u) { const { kits, a, ability } = u, at = plantAt(u); if (at) wall(u, at, a.yaw + (u.cast.turned ? Math.PI / 2 : 0), ability.duration); else { const s = kits.world.state(a.id); if (ability.key !== "X") { u.p.charges[ability.key]++; s.refill[ability.key] = undefined; } } } },
  sidearm: {
    run(u) { u.kits.start(u, Infinity, { left: u.ability.tune.count, next: 0 }); }, again: putAway,
    hold(u, c, pressed) {
      const { kits, a, ability } = u, t = ability.tune, n = u.act!.n; if (!pressed.fire || kits.now < n.next || a.body.stuck > 0) return; n.next = kits.now + 1 / t.rate; n.left--; const s = kits.strike(u, c.yaw, c.pitch); tracer(u, lentGun(ability.key), muzzle(u), s.end, s.hit);
      if (s.killed && t.patch) patch(as(u, { radius: t.patchR, duration: t.patch, hits: "foes" }), floor(u, s.end), "zone"); if (n.left <= 0) kits.stop(a, u.act!);
    },
  },
  lance: {
    run(u) { const t = u.ability.tune; if (t.count) u.kits.start(u, u.ability.duration, { left: t.count, next: 0 }); else pierce(u, u.a.yaw, u.a.pitch); },
    hold(u, c, pressed) { const { kits, a, ability } = u, n = u.act!.n; if (!pressed.fire || kits.now < n.next) return; n.next = kits.now + ability.tune.rate; n.left--; pierce(u, c.yaw, c.pitch); if (n.left <= 0) kits.stop(a, u.act!); },
  },
  revive: {
    can: (u) => fallen(u, u.cast.yaw, u.cast.pitch) !== null,
    run(u) {
      const { kits, a, p, ability } = u, o = fallen(u, a.yaw, a.pitch); if (!o || !kits.game.match.revive(o.id)) { p.ult = ability.points!; return; }
      kits.of(o.id).offer = 0; const l = kits.lantern(o.id); if (l) kits.remove(l); kits.teleport(o, { x: o.body.x, y: o.body.y + 0.03, z: o.body.z }); o.body.crouch = 0; o.body.scale = 1; kits.effects.add(o.id, "invulnerable", 1); kits.effects.add(o.id, "disarm", 1.2); boom(u, "open", kits.world.middle(o), 2); kits.game.dirty = true;
    },
  },
  track: {
    run(u) { u.kits.start(u, u.ability.tune.pulses * u.ability.tune.every, { next: 0, left: u.ability.tune.pulses }); },
    hold(u) { const { kits, a, ability } = u, t = ability.tune, n = u.act!.n; if (kits.now < n.next) return; n.next = kits.now + t.every; n.left--; boom(u, "open", a.body, 3); for (const o of kits.world.living()) if (foe(u, o)) kits.effects.add(o.id, "reveal", t.reveal, 1, a.id); if (n.left <= 0) kits.stop(a, u.act!); },
  },
  decoy: {
    run(u) { const { kits, a, ability } = u, t = ability.tune, b = a.body, yaw = a.yaw; const e = kits.spawn(u, "echo", { x: b.x, y: heightAt(b.x, -b.z) ?? b.y, z: b.z }, { yaw, h: 1.8, still: false, health: t.health, broke: () => burst(u, { x: e.x, y: e.y + 1.4, z: e.z }), tick: (_, dt) => { if (u.cast.alt) e.still = true; if (!e.still && !walk(u, e, yaw, t.speed * dt)) e.still = true; } }); },
  },
  ward: {
    can: canPlant,
    run(u) {
      const { kits, a, p, ability } = u, t = ability.tune, at = plantAt(u) ?? a.body; for (const e of own(u, "ward")) kits.remove(e); let left = t.stops;
      const post = kits.spawn(u, "ward", { x: at.x, y: at.y, z: at.z }, { h: 1.1, r: ability.radius, health: t.health, ends: Infinity, broke: () => boom(u, "broke", at, 0.8), tick: () => {
        const top = { x: post.x, y: post.y + 1, z: post.z }; for (const e of kits.things.filter((x) => x.team !== p.team && !x.still && THROWN.has(x.kind) && dist(x, top) < ability.radius && kits.world.clear(top, x))) { kits.remove(e); boom(u, "broke", e, 0.6); p.ult = Math.min(u.kit.abilities.X.points!, p.ult + u.kit.passive.tune.points); kits.game.dirty = true; if (--left <= 0) { kits.remove(post); return; } }
      } });
    },
  },
};
/** The fallen mate somebody is looking at. */
function fallen(u: Use, yaw: number, pitch: number): Actor | null {
  const { kits, a, p, ability } = u, eye = kits.world.eye(a), d = kits.world.look(yaw, pitch); let best: Actor | null = null, k = Math.cos(14 * Math.PI / 180);
  for (const o of kits.game.actors.values()) { const q = kits.game.match.players.get(o.id)!; if (q.alive || q.team !== p.team || o === a) continue; const m = { x: o.body.x, y: o.body.y + 0.4, z: o.body.z }, n = dist(m, eye), c = ((m.x - eye.x) * d.x + (m.y - eye.y) * d.y + (m.z - eye.z) * d.z) / n; if (n < ability.range && c > k && kits.world.clear(eye, m)) { best = o; k = c; } } return best;
}
/** Stoker: a fatal hit only sends them back. True if it did. */
export function saved(kits: Kits, id: string): boolean {
  const act = kits.running(id, "second"), a = kits.game.actors.get(id); if (!act || !a) return false; const u = kits.useOf(a, act.ability), t = u.kit.passive.tune, left = { x: a.body.x, y: a.body.y, z: a.body.z }, to = { x: act.n.x, y: act.n.y + 0.03, z: act.n.z };
  if (roomFor(kits.game.level, to)) arrive(u, to, 0.5); else kits.effects.add(id, "invulnerable", 0.5); kits.stop(a, act); patch(as(u, { radius: t.radius, duration: t.burn, hits: "foes" }, { dps: t.dps }), floor(u, left), "zone"); return true;
}
/** Somebody brought someone down: what that does for those with something running. */
export function onKill(kits: Kits, by: string) {
  const a = kits.game.actors.get(by); if (!a) return;
  for (const act of kits.of(by).active) if (act.ability.kind === "boost") { const t = act.ability.tune; if (t.renew) kits.effects.add(by, "plate", Math.max(0.1, act.ends - kits.now), 1, by); if (t.extend) act.ends += t.extend; }
  const mine = kits.game.match.players.get(by)!.team; for (const e of kits.things) if (e.kind === "zone" && e.ability.tune.field && e.team === mine && flat(a.body, e) < e.r) e.ends += kits.passive(e.owner).more ?? 0;
}
