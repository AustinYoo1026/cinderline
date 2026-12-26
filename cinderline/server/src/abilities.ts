/** All ability behaviour, on the server. Clients send a key and an aim; everything else is decided here. */
import type RAPIER_NS from "@dimforge/rapier3d-compat";
import { agent, MOVE, type Ability, type Slot } from "../../shared/src/config.js";
import type { Vec } from "../../shared/src/guns.js";
import { bodyHeight, eyeHeight } from "../../shared/src/move.js";
import type { Cast, EntityView, Status } from "../../shared/src/protocol.js";
import { addWall, heightAt, SOLID } from "../../shared/src/world.js";
import type { Actor, Game } from "./game.js";

interface Entity extends EntityView { owner: string; ability: Ability; slot: Slot; vx: number; vy: number; vz: number; born: number; ends: number; health: number; redirects: number; lob?: boolean; count: number; next: number; collider?: RAPIER_NS.Collider; touched: Set<string> }
interface State extends Status { drive: { to: Vec; speed: number; until: number; start: number; hover: number } | null; casting: { slot: Slot; ends: number; cast: Cast } | null; pulled: number; concussFor: number; surge: { kind: "climb" | "stone"; until: number } | null; refill: Partial<Record<Slot, number>>; kills: Partial<Record<Slot, number>>; passive: number; slowed: number }
const fresh = (): State => ({ blind: 0, concussed: 0, revealed: 0, drive: null, casting: null, pulled: 0, concussFor: 0, surge: null, refill: {}, kills: {}, passive: 0, slowed: 1 });
const GRAVITY = 14, dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export class Abilities {
  entities: Entity[] = []; changed = true; private states = new Map<string, State>(); private ids = 1;
  constructor(private game: Game) {}
  state(id: string) { let s = this.states.get(id); if (!s) this.states.set(id, (s = fresh())); return s; }
  forget(id: string) { this.states.delete(id); for (const e of this.entities.filter((x) => x.owner === id)) this.remove(e); }
  reset() { for (const e of [...this.entities]) this.remove(e); for (const [id, s] of this.states) this.states.set(id, { ...fresh(), kills: s.kills }); this.changed = true; }
  private get now() { return this.game.time; }
  private player(id: string) { return this.game.match.players.get(id)!; }
  private living() { return [...this.game.actors.values()].filter((a) => this.player(a.id).alive); }
  private foes(e: Entity) { return this.living().filter((a) => this.player(a.id).team !== e.team); }
  private eye(a: Actor): Vec { return { x: a.body.x, y: a.body.y + eyeHeight(a.body), z: a.body.z }; }
  private middle(a: Actor): Vec { return { x: a.body.x, y: a.body.y + bodyHeight(a.body) / 2, z: a.body.z }; }
  private look(yaw: number, pitch: number): Vec { return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) }; }
  private ray(o: Vec, d: Vec, far: number) { const { R, world } = this.game.level; return world.castRayAndGetNormal(new R.Ray(o, d), far, true, undefined, 0xffff0000 | SOLID); }
  clear(a: Vec, b: Vec) { const n = dist(a, b); return n < 0.05 || !this.ray(a, { x: (b.x - a.x) / n, y: (b.y - a.y) / n, z: (b.z - a.z) / n }, n - 0.05); }
  /** Where an aimed throw comes to rest: along the view, then down to the ground. */
  private reach(a: Actor, c: Cast, far: number): Vec {
    const o = this.eye(a), d = this.look(c.yaw, c.pitch), t = Math.max(0, (this.ray(o, d, far)?.timeOfImpact ?? far) - 0.35), p = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
    return { ...p, y: p.y - (this.ray(p, { x: 0, y: -1, z: 0 }, 20)?.timeOfImpact ?? 0) };
  }

  /** A key press: recasting steers or sets off what is already out; otherwise a new cast begins. */
  cast(id: string, c: Cast): boolean {
    const a = this.game.actors.get(id), p = this.game.match.players.get(id), m = this.game.match; if (!a || !p?.alive || (m.phase !== "live" && m.phase !== "planted") || m.action?.by === id) return false;
    const s = this.state(id), ability = agent(p.agent).abilities[c.slot], out = this.entities.find((e) => e.owner === id && e.slot === c.slot && ["flash", "pull", "suspend"].includes(e.kind) && !e.still);
    if (out) {
      if (out.kind === "suspend") { this.burst(out); return true; }
      if (out.redirects <= 0) return false; const d = this.look(c.yaw, c.pitch), v = ability.params.speed; out.redirects--; out.lob = false; out.vx = d.x * v; out.vy = d.y * v; out.vz = d.z * v; return true;
    }
    if (s.casting || s.drive || a.body.stuck > 0) return false;
    if (c.slot === "X" ? p.ult < ability.points! : p.charges[c.slot] < 1) return false;
    if (ability.kind === "smoke" && ability.params.range > 20) { if (!c.target || heightAt(c.target.x, -c.target.z) === null || Math.hypot(c.target.x - a.body.x, c.target.z - a.body.z) > ability.params.range) return false; }
    if (ability.kind === "grapple" && !this.ray(this.eye(a), this.look(c.yaw, c.pitch), ability.params.range)) return false;
    if (ability.kind === "wall" && !this.wallSpot(a, c, ability)) return false;
    s.casting = { slot: c.slot, ends: this.now + ability.cast, cast: c }; const gun = a.guns[a.slot]; if (gun) { gun.equipping = Math.max(gun.equipping, ability.cast + 0.15); gun.reloading = 0; } return true;
  }
  /** Hush's passive: take the dropped charge from afar if it is in plain sight. */
  fetch(id: string): boolean {
    const a = this.game.actors.get(id), p = this.game.match.players.get(id), g = this.game; if (!a || !p?.alive || !g.charge || g.charge.planted || p.team !== g.match.attackers()) return false;
    const passive = agent(p.agent).passive, s = this.state(id), at = { ...g.charge, y: g.charge.y + 0.3 }; if (!passive || this.now < s.passive || dist(this.eye(a), at) > passive.range || !this.clear(this.eye(a), at)) return false;
    s.passive = this.now + passive.cooldown; g.charge = null; g.match.carrier = id; return true;
  }
  onKill(by: string) { const p = this.player(by); if (!p?.agent) return; const s = this.state(by); for (const k of ["C", "Q", "E"] as const) { const a = agent(p.agent).abilities[k], need = a.refill?.kills; if (!need) continue; s.kills[k] = (s.kills[k] ?? 0) + 1; if (s.kills[k]! >= need) { s.kills[k] = 0; p.charges[k] = Math.min(a.charges, p.charges[k] + 1); } } }

  private spawn(a: Actor, slot: Slot, ability: Ability, at: Vec, o: Partial<Entity> = {}): Entity {
    const e: Entity = { id: this.ids++, kind: ability.kind, name: ability.name, team: this.player(a.id).team, x: at.x, y: at.y, z: at.z, r: ability.params.radius ?? 0.2, still: true, yaw: a.yaw, len: 0, h: 0, owner: a.id, ability, slot, vx: 0, vy: 0, vz: 0, born: this.now, ends: this.now + (ability.params.life ?? 1), health: ability.params.health ?? Infinity, redirects: ability.params.redirects ?? 0, count: 1, next: 0, touched: new Set(), ...o };
    this.entities.push(e); this.changed = true; return e;
  }
  private remove(e: Entity) { const i = this.entities.indexOf(e); if (i < 0) return; this.entities.splice(i, 1); if (e.collider) { this.game.level.world.removeCollider(e.collider, false); this.game.level.world.step(); } this.changed = true; }
  private wallSpot(a: Actor, c: Cast, ability: Ability): Vec | null {
    const at = this.reach(a, c, 6), across = { x: Math.cos(c.yaw), z: -Math.sin(c.yaw) }, half = ability.params.length / 2;
    if (Math.abs(at.y - a.body.y) > 1.6) return null;
    for (const side of [-1, 0, 1]) { const y = heightAt(at.x + across.x * half * side * 0.6, -(at.z + across.z * half * side * 0.6)); if (y === null || Math.abs(y - at.y) > 1) return null; }
    if (ability.params.blocks) for (const o of this.living()) { const dx = o.body.x - at.x, dz = o.body.z - at.z, along = Math.abs(dx * across.x + dz * across.z), off = Math.abs(dx * across.z - dz * across.x); if (along < half + MOVE.radius && off < 0.2 + MOVE.radius && Math.abs(o.body.y - at.y) < 2) return null; }
    return at;
  }

  private run(a: Actor, slot: Slot, c: Cast) {
    const p = this.player(a.id), s = this.state(a.id), ab = agent(p.agent).abilities[slot], v = ab.params, aim = { ...c, yaw: a.yaw, pitch: a.pitch }, d = this.look(a.yaw, a.pitch), eye = this.eye(a);
    const throwIt = (up = 0, speed = v.speed) => this.spawn(a, slot, ab, { x: eye.x + d.x * 0.4, y: eye.y + d.y * 0.4, z: eye.z + d.z * 0.4 }, { still: false, vx: d.x * speed, vy: d.y * speed + up, vz: d.z * speed, ends: this.now + (v.fuse ?? v.life ?? 2), r: 0.2 }), foot = { x: a.body.x, y: a.body.y, z: a.body.z };
    let at: Vec | null = foot;
    switch (ab.kind) {
      case "dash": { const t = Math.max(0, (this.ray(eye, d, v.range)?.timeOfImpact ?? v.range) - 0.6), to = { x: eye.x + d.x * t, y: eye.y + d.y * t - 1, z: eye.z + d.z * t }; s.drive = { to, speed: v.speed, start: this.now + v.delay, until: this.now + v.delay + v.range / v.speed + 0.1, hover: v.hover }; this.spawn(a, slot, ab, to, { ends: this.now + v.delay + 0.7, r: 0.3 }); break; }
      case "grapple": { const h = this.ray(eye, d, v.range); if (!h) return; const t = h.timeOfImpact, to = { x: eye.x + d.x * t, y: eye.y + d.y * t - 0.9, z: eye.z + d.z * t }; s.drive = { to, speed: v.speed, start: this.now, until: this.now + v.maxTime, hover: 0 }; this.spawn(a, slot, ab, { ...to, y: to.y + 0.9 }, { ends: this.now + v.maxTime, r: 0.15 }); break; }
      case "flash": if (v.speed) throwIt(c.alt ? 5 : 0, c.alt ? v.speed * 0.6 : v.speed).lob = c.alt; else { at = this.reach(a, aim, v.throw); this.spawn(a, slot, ab, { ...at, y: at.y + 1.5 }, { ends: this.now + 25, next: this.now + v.fuse, r: 0.2 }); } break;
      case "pull": throwIt().ends = this.now + 1.4; break;
      case "suspend": throwIt(); break;
      case "smoke": if (v.length) this.spawn(a, slot, ab, foot, { r: 0, ends: this.now + v.length / v.front + 0.1, count: Math.round(v.length / 5), next: this.now }); else { if (c.target && v.range > 20) at = { x: c.target.x, y: heightAt(c.target.x, -c.target.z)!, z: c.target.z }; else if (v.range) at = this.reach(a, aim, v.range); this.spawn(a, slot, ab, { ...at!, y: at!.y + 1 }, { born: this.now + v.delay, ends: this.now + v.delay + v.life }); } break;
      case "zone": case "heal": this.spawn(a, slot, ab, this.reach(a, aim, v.throw)); break;
      case "sensor": this.spawn(a, slot, ab, this.reach(a, aim, v.throw)); break;
      case "wall": { at = this.wallSpot(a, aim, ab); if (!at) return; const e = this.spawn(a, slot, ab, at, { len: v.length, h: v.height, r: 0 }); if (v.blocks) { e.solid = ab.name === "Half Wall"; e.blocks = true; e.collider = addWall(this.game.level, e); } break; }
      case "blast": if (v.count) this.spawn(a, slot, ab, foot, { count: v.count, next: this.now + v.fuse, ends: this.now + v.fuse * (v.count + 1), r: 0 }); else if (v.fuse === 0) this.explode(this.spawn(a, slot, ab, foot)); else if (ab.name === "Rubble Roll") throwIt(1, 9).r = 0.35; else this.spawn(a, slot, ab, this.stick(eye, d, v.throw), { ends: this.now + v.fuse, r: 0.2 }); break;
      case "surge": s.surge = { kind: v.immovable ? "stone" : "climb", until: this.now + v.life }; if (v.armour) p.armour = Math.max(p.armour, v.armour); s.refill.E = this.now + (v.grapnelEvery ?? 0); break;
      case "scan": this.spawn(a, slot, ab, eye, { count: v.pulses ?? 1, next: this.now, ends: this.now + (v.pulses ?? 1) * (v.every ?? 0.3) + 0.3, r: v.range }); break;
      case "rally": for (const o of this.living()) { const q = this.player(o.id); if (q.team !== p.team || dist(o.body, a.body) > v.radius) continue; q.hp = Math.min(100, q.hp + v.health); q.armour = Math.max(q.armour, Math.min(50, q.armour + v.armour)); const kit = agent(q.agent).abilities, k = (["E", "Q", "C"] as const).find((x) => q.charges[x] < kit[x].charges); if (k) q.charges[k] += v.charges; } this.spawn(a, slot, ab, foot, { ends: this.now + 0.8, r: v.radius }); break;
    }
    if (slot === "X") p.ult = 0; else p.charges[slot]--;
    if (ab.refill?.seconds && !s.refill[slot]) s.refill[slot] = this.now + ab.refill.seconds; this.game.dirty = true;
  }
  private stick(eye: Vec, d: Vec, far: number): Vec { const t = Math.max(0, (this.ray(eye, d, far)?.timeOfImpact ?? far) - 0.05); return { x: eye.x + d.x * t, y: eye.y + d.y * t, z: eye.z + d.z * t }; }

  private shove(a: Actor, dir: Vec, force: number) { if (this.state(a.id).surge?.kind === "stone") return; a.body.vx += dir.x * force; a.body.vy = Math.max(a.body.vy, dir.y * force); a.body.vz += dir.z * force; a.body.ground = false; }
  explode(e: Entity) {
    const v = e.ability.params, at = { x: e.x, y: e.y + 0.4, z: e.z };
    for (const a of this.living()) {
      const mid = this.middle(a), n = dist(at, mid); if (n > e.r + 0.3 && n > v.radius) continue; const seen = this.clear(at, mid) || (v.through && n < v.radius && this.thin(at, mid, v.through)); if (!seen) continue;
      if (v.push) this.shove(a, { x: (mid.x - at.x) / (n || 1), y: Math.max(0.55, (mid.y - at.y) / (n || 1)), z: (mid.z - at.z) / (n || 1) }, v.push);
      if (v.damage) this.game.damage(a.id, e.owner, Math.round(v.damage * (1 - 0.6 * Math.min(1, n / v.radius))), e.ability.name);
    }
    this.game.booms.push({ kind: "blast", x: e.x, y: e.y, z: e.z, r: v.radius }); this.remove(e);
  }
  /** Core Charge reaches through walls up to `most` metres thick. */
  private thin(a: Vec, b: Vec, most: number) { const n = dist(a, b), d = { x: (b.x - a.x) / n, y: (b.y - a.y) / n, z: (b.z - a.z) / n }, go = this.ray(a, d, n), back = this.ray(b, { x: -d.x, y: -d.y, z: -d.z }, n); return !go || !back || n - go.timeOfImpact - back.timeOfImpact <= most; }
  private burst(e: Entity) {
    const v = e.ability.params, at = { x: e.x, y: e.y, z: e.z };
    if (e.kind === "flash") { for (const a of this.living()) { const eye = this.eye(a), n = dist(at, eye), d = this.look(a.yaw, a.pitch), facing = n < 0.1 ? 1 : (d.x * (at.x - eye.x) + d.y * (at.y - eye.y) + d.z * (at.z - eye.z)) / n; if (n > v.radius || facing < 0.17 || !this.clear(at, eye)) continue; const s = this.state(a.id); s.blind = Math.max(s.blind, this.now + v.blind * (facing > 0.6 ? 1 : 0.55)); } }
    if (e.kind === "pull") for (const a of this.foes(e)) { const mid = this.middle(a), n = dist(at, mid); if (n > v.radius || n < 0.2 || !this.clear(at, mid)) continue; this.shove(a, { x: (at.x - mid.x) / n, y: 0.35, z: (at.z - mid.z) / n }, v.force); const s = this.state(a.id); s.pulled = this.now + 0.7; s.concussFor = v.concuss; }
    if (e.kind === "suspend") for (const a of this.foes(e)) { if (dist(at, this.middle(a)) > v.radius || !this.clear(at, this.middle(a)) || this.state(a.id).surge?.kind === "stone") continue; a.body.stuck = v.hold; a.body.vx = a.body.vz = a.body.vy = 0; this.state(a.id).drive = null; }
    this.game.booms.push({ kind: e.kind, x: e.x, y: e.y, z: e.z, r: v.radius }); this.remove(e);
  }

  /** Before a body moves: pulls it along dashes and hooks. Returns its speed factor. */
  before(a: Actor): number {
    const s = this.state(a.id), b = a.body, g = s.drive;
    if (g && this.now >= g.start) { const to = { x: g.to.x - b.x, y: g.to.y - b.y, z: g.to.z - b.z }, n = Math.hypot(to.x, to.y, to.z); if (n < 0.7 || this.now > g.until || b.stuck > 0) { s.drive = null; if (g.hover) { b.vx *= 0.25; b.vz *= 0.25; b.vy = 0; b.hover = g.hover; } } else { b.vx = to.x / n * g.speed; b.vy = to.y / n * g.speed + 0.2; b.vz = to.z / n * g.speed; b.ground = false; } }
    return s.slowed * (s.surge?.kind === "stone" ? 0.75 : 1) * (this.now < s.concussed ? 0.7 : 1);
  }
  /** After a body moved: being stopped short by a wall or another player while pulled concusses. */
  after(a: Actor, speed: number) { const s = this.state(a.id); if (this.now > s.pulled) return; const crash = speed > 5 && Math.hypot(a.body.vx, a.body.vz) < speed * 0.55, bump = this.living().some((o) => o !== a && this.now < this.state(o.id).pulled + 0.3 && dist(o.body, a.body) < 0.75); if (crash || bump) { s.concussed = this.now + s.concussFor; s.pulled = 0; } }
  steady(id: string) { return this.state(id).surge?.kind === "climb"; }
  wobble(id: string) { return this.now < this.state(id).concussed ? 0.05 : 0; }

  /** Bullets against things that can break. */
  shot(o: Vec, d: Vec, end: number, amount: number) {
    for (const e of [...this.entities]) {
      if (!Number.isFinite(e.health)) continue; let t = Infinity;
      if (e.collider) { const { R } = this.game.level, hit = e.collider.castRay(new R.Ray(o, d), end + 0.1, true); if (hit >= 0) t = hit; }
      else if (e.kind === "wall") { const nx = Math.sin(e.yaw), nz = Math.cos(e.yaw), k = ((e.x - o.x) * nx + (e.z - o.z) * nz) / (d.x * nx + d.z * nz), y = o.y + d.y * k - e.y, along = (o.x + d.x * k - e.x) * nz - (o.z + d.z * k - e.z) * nx; if (k > 0 && y > 0 && y < e.h && Math.abs(along) < e.len / 2) t = k; }
      else { const r = 0.3, c = { x: o.x - e.x, y: o.y - e.y - 0.15, z: o.z - e.z }, b = c.x * d.x + c.y * d.y + c.z * d.z, q = b * b - (c.x * c.x + c.y * c.y + c.z * c.z - r * r); if (q >= 0) t = -b - Math.sqrt(q); }
      if (t < 0 || t > end + 0.1) continue; e.health -= amount; if (e.health <= 0) { if (e.kind === "blast") this.explode(e); else this.remove(e); }
    }
  }

  tick(dt: number) {
    const m = this.game.match, live = m.phase === "live" || m.phase === "planted";
    for (const a of this.game.actors.values()) {
      const p = this.player(a.id), s = this.state(a.id); s.slowed = 1; if (!p.agent) continue;
      if (!p.alive || !live) { s.casting = null; s.drive = null; s.surge = null; a.body.stuck = 0; continue; }
      if (s.casting && this.now >= s.casting.ends) { const c = s.casting; s.casting = null; if (a.body.stuck <= 0) this.run(a, c.slot, c.cast); }
      if (s.surge && this.now > s.surge.until) s.surge = null;
      const kit = agent(p.agent).abilities; for (const k of ["C", "Q", "E"] as const) { const due = s.refill[k]; if (!due || this.now < due) continue; const every = k === "E" && s.surge?.kind === "climb" ? kit.X.params.grapnelEvery : kit[k].refill?.seconds; if (p.charges[k] < kit[k].charges) { p.charges[k]++; this.game.dirty = true; } s.refill[k] = every && (p.charges[k] < kit[k].charges || s.surge) ? this.now + every : undefined; }
    }
    for (const e of [...this.entities]) {
      const v = e.ability.params, owner = this.game.actors.get(e.owner);
      if (!e.still) this.fly(e, owner, dt); if (!this.entities.includes(e)) continue;
      const near = (r: number) => (a: Actor) => Math.hypot(a.body.x - e.x, a.body.z - e.z) < r && Math.abs(a.body.y - e.y) < 1.8;
      if (e.kind === "zone") for (const a of this.living().filter(near(e.r))) { if (v.slow) this.state(a.id).slowed = Math.min(this.state(a.id).slowed, v.slow); if (v.dps && this.now >= e.next) this.game.damage(a.id, e.owner, Math.round(v.dps / 4), e.ability.name); }
      if (e.kind === "heal" && this.now >= e.next) for (const a of this.living().filter(near(e.r))) { const p = this.player(a.id); if (p.hp < 100) { p.hp = Math.min(100, p.hp + v.rate / 4); this.game.dirty = true; } }
      if ((e.kind === "zone" || e.kind === "heal") && this.now >= e.next) e.next = this.now + 0.25;
      if (e.kind === "wall" && !v.blocks) for (const a of this.foes(e)) { const dx = a.body.x - e.x, dz = a.body.z - e.z, off = Math.abs(dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)), along = Math.abs(dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw)); if (off < 0.6 && along < e.len / 2 && Math.abs(a.body.y - e.y) < 0.5) { this.state(a.id).slowed = v.slow; if (!e.touched.has(a.id)) { e.touched.add(a.id); this.state(a.id).revealed = this.now + 1; } } }
      if (e.kind === "sensor" && this.now > e.born + 0.8) for (const a of this.foes(e).filter(near(e.r))) { if (v.slow) this.state(a.id).slowed = Math.min(this.state(a.id).slowed, v.slow); if (v.reveal && Math.hypot(a.body.vx, a.body.vz) > MOVE.run * MOVE.silentBelow) this.state(a.id).revealed = this.now + v.reveal; }
      if (e.kind === "flash" && e.still && this.now > e.next) for (const a of this.foes(e)) { const eye = this.eye(a), n = dist(e, eye), d = this.look(a.yaw, a.pitch); if (n < v.watch && (d.x * (e.x - eye.x) + d.y * (e.y - eye.y) + d.z * (e.z - eye.z)) / n > 0.8 && this.clear(e, eye)) { this.burst(e); break; } }
      if (e.kind === "scan" && e.count > 0 && this.now >= e.next) { e.count--; e.next = this.now + (v.every ?? 1); this.game.booms.push({ kind: "scan", x: e.x, y: e.y, z: e.z, r: v.range }); const d = this.look(e.yaw, 0), wide = Math.cos(v.angle / 2 * Math.PI / 180); for (const a of this.foes(e)) { const mid = this.middle(a), n = Math.hypot(mid.x - e.x, mid.z - e.z); if (n > v.range || (v.angle < 360 && (d.x * (mid.x - e.x) + d.z * (mid.z - e.z)) / n < wide)) continue; if (v.movingOnly && (Math.hypot(a.body.vx, a.body.vz) < MOVE.run * MOVE.silentBelow || !this.clear(e, mid))) continue; this.state(a.id).revealed = this.now + v.reveal; } }
      if (e.count > 0 && this.now >= e.next && ((e.kind === "smoke" && v.length) || (e.kind === "blast" && v.count)) && owner) { const total = e.kind === "smoke" ? Math.round(v.length / 5) : v.count, i = total - e.count + 1, gap = e.kind === "smoke" ? 5 : v.spacing, x = e.x - Math.sin(e.yaw) * i * gap, z = e.z - Math.cos(e.yaw) * i * gap, y = heightAt(x, -z); e.count--; e.next = this.now + (e.kind === "smoke" ? 5 / v.front : v.fuse); if (e.kind === "smoke") { if (y !== null) this.spawn(owner, e.slot, e.ability, { x, y: y + 1, z }, { ends: this.now + v.life, count: 0 }); } else if (y === null || Math.abs(y - e.y) > 1.6) e.count = 0; else this.explode(this.spawn(owner, e.slot, e.ability, { x, y, z }, { count: 0, r: v.radius })); }
      if (this.now >= e.ends && this.entities.includes(e)) { if (e.kind === "flash" && !e.still) this.burst(e); else if (e.kind === "pull" || e.kind === "suspend") this.burst(e); else if (e.kind === "blast" && !v.count) this.explode(e); else this.remove(e); }
    }
  }
  private fly(e: Entity, owner: Actor | undefined, dt: number) {
    if (e.kind === "suspend" && owner) { const d = this.look(owner.yaw, owner.pitch), v = e.ability.params.speed; e.vx = d.x * v; e.vy = d.y * v; e.vz = d.z * v; }
    if (e.kind === "blast" || e.lob || e.ability.name === "Magnesium") e.vy -= GRAVITY * dt;
    const speed = Math.hypot(e.vx, e.vy, e.vz); if (speed < 0.01) return; const d = { x: e.vx / speed, y: e.vy / speed, z: e.vz / speed }, hit = this.ray(e, d, speed * dt + 0.12);
    if (!hit) { e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; if (e.kind === "pull" && this.foes(e).some((a) => dist(e, this.middle(a)) < 0.7)) this.burst(e); return; }
    if (e.kind === "pull") { this.burst(e); return; } if (e.kind === "suspend") return; // rests against the wall until steered away
    const n = hit.normal, k = e.vx * n.x + e.vy * n.y + e.vz * n.z, keep = e.kind === "blast" ? (n.y > 0.6 ? 0.98 : 0.6) : 0.7; if (k < 0) { e.vx = (e.vx - 1.6 * k * n.x) * keep; e.vy = (e.vy - 1.6 * k * n.y) * keep; e.vz = (e.vz - 1.6 * k * n.z) * keep; }
  }
  view(): EntityView[] { return this.entities.filter((e) => e.r > 0 || e.kind === "wall").map(({ id, kind, name, team, x, y, z, r, still, yaw, len, h, solid, blocks, born }) => ({ id, kind, name, team, x, y, z, r: born > this.now ? 0.15 : r, still, yaw, len, h, solid, blocks })); }
  status(id: string): Status { const s = this.state(id); return { blind: Math.max(0, s.blind - this.now), concussed: Math.max(0, s.concussed - this.now), revealed: Math.max(0, s.revealed - this.now) }; }
  revealedTo(id: string) { const team = this.player(id).team; return this.living().filter((a) => this.player(a.id).team !== team && this.state(a.id).revealed > this.now).map((a) => ({ index: a.index, x: a.body.x, z: a.body.z })); }
}
