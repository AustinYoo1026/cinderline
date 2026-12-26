/** Runs the reworked agents. Shared upkeep is here; each ability is a handler, looked up by its `kind`. */
import { altOf, CONCUSS, inHand, KITS, kitOf, lentGun, type Kit, type KitAbility, type KitKind, type Slot } from "../../shared/src/agents.js";
import { weapon } from "../../shared/src/config.js";
import { traceBullet, type Vec } from "../../shared/src/guns.js";
import { ACT, type Cast, type Command, type EntityView, type KitStatus } from "../../shared/src/protocol.js";
import type { Abilities } from "./abilities.js";
import { Effects } from "./effects.js";
import type { Actor, Game } from "./game.js";
import { DYNAMO } from "./kits/dynamo.js";
import { HOLLOW } from "./kits/hollow.js";
import { CAIRN } from "./kits/cairn.js";
import { KESTREL } from "./kits/kestrel.js";
import { COMMON, DEVICES, heal, onKill, saved } from "./kits/common.js";
import { WICK } from "./kits/wick.js";
import type { Player } from "./match.js";

export interface Thing extends EntityView { owner: string; ability: KitAbility; vx: number; vy: number; vz: number; ends: number; health: number; /** Turns left, for things that can be sent elsewhere. */ count?: number; tick?(e: Thing, dt: number): void; /** Shot to pieces by an enemy. */ broke?(by: string): void; /** Taken away, whatever the reason. */ gone?(): void; /** Sets it off now, while it can be. */ go?: () => void; /** Out of order until then. */ off?: number; hurtAt?: number }
/** An ability that lasts, with whatever numbers it needs. */
export interface Active { ability: KitAbility; ends: number; n: Record<string, number>; /** The gun slot asked for when it began. */ slot?: number }
/** One player's running state. Several abilities can last side by side. */
export interface Hands { casting: { ability: KitAbility; ends: number; cast: Cast } | null; active: Active[]; /** Held in the hands until fire is pressed. */ ready: { ability: KitAbility; from: number; turned: boolean; slot?: number } | null; input: Command | null; use: boolean; fire: boolean; aim: boolean; /** Battery, and when it was last drawn on. */ meter: number; drawn: number; /** The latest death this player had a hand in. */ mark: (Vec & { until: number }) | null; /** Until when a fallen player may return; 0 while alive. */ offer: number; /** When something last left the hands. */ thrown: number; /** Who was hit by which ability last. */ struck: Map<string, { key: Slot; at: number }> }
export interface Use { kits: Kits; a: Actor; p: Player; kit: Kit; ability: KitAbility; hands: Hands; cast: Cast; /** This ability, if it is running. */ act?: Active }
export interface Handler {
  /** never: no charge needed to begin. later: one is needed, and the handler spends it when the moment comes. */
  pays?: "never" | "later";
  /** Pressed while something of it is already out. True if that used the press up. */
  recast?(u: Use): boolean;
  /** May it begin? Checked before anything is spent. */
  can?(u: Use): boolean;
  /** Runs once the cast time is over. */
  run(u: Use): void;
  /** Pressed again while active. False if there was nothing to do. */
  again?(u: Use): boolean;
  /** Every input while active, before the body moves. */
  hold?(u: Use, c: Command, pressed: { fire: boolean; aim: boolean }): void;
  end?(u: Use): void;
}
const WICK_KIT = KITS.find((k) => k.id === "wick")!.abilities, WITHER = WICK_KIT.Q.tune, MARK = WICK_KIT.C.tune.window;
/** Abilities that carry their owner somewhere; no use to the rooted. */
const MOVES: ReadonlySet<KitKind> = new Set(["flow", "sprint", "updraft", "stoop", "step", "peal", "dash", "beacon"]);
const HANDLERS: Partial<Record<KitKind, Handler>> = { ...CAIRN, ...DYNAMO, ...KESTREL, ...WICK, ...HOLLOW, ...COMMON };

/** Centimetres are plenty for drawing, and keep packets short. */
const cm = (v: number) => Math.round(v * 100) / 100;

export class Kits {
  /** Kills in a row, kept between rounds. */ private streaks = new Map<string, number>();
  things: Thing[] = []; effects: Effects; changed = true; private hands = new Map<string, Hands>(); private ids = 1e6;
  constructor(readonly game: Game, readonly world: Abilities) { this.effects = new Effects(() => game.time); }
  get now() { return this.game.time; }
  of(id: string): Hands { let h = this.hands.get(id); if (!h) this.hands.set(id, (h = { casting: null, active: [], ready: null, use: false, input: null, fire: false, aim: false, meter: Infinity, drawn: -Infinity, mark: null, offer: 0, thrown: -Infinity, struck: new Map() })); return h; }
  /** Keeps guns down; the owner sees it in the next snapshot. */
  lock(a: Actor, seconds: number) { const g = a.guns[a.slot]; if (g) { g.equipping = Math.max(g.equipping, seconds); g.reloading = 0; g.burstLeft = 0; } }
  private use(a: Actor, ability: KitAbility, cast: Cast): Use { const p = this.game.match.players.get(a.id)!; return { kits: this, a, p, kit: kitOf(p.agent)!, ability, hands: this.of(a.id), cast, act: this.of(a.id).active.find((x) => x.ability === ability) }; }
  useOf(a: Actor, ability: KitAbility) { return this.use(a, ability, { slot: ability.key, yaw: a.yaw, pitch: a.pitch }); }
  passiveOf(id: string) { return this.game.match.players.get(id)?.agent ?? ""; }
  passive(id: string): Record<string, number> { return kitOf(this.passiveOf(id))?.passive.tune ?? {}; }
  running(id: string, kind: KitKind) { return this.of(id).active.find((x) => x.ability.kind === kind); }

  spawn(u: Use, kind: string, at: Vec, o: Partial<Thing> = {}): Thing {
    const e: Thing = { id: this.ids++, kind, name: u.ability.name, team: u.p.team, x: at.x, y: at.y, z: at.z, r: 0.2, still: true, yaw: u.a.yaw, len: 0, h: 0, by: u.a.index, owner: u.a.id, ability: u.ability, vx: 0, vy: 0, vz: 0, ends: this.now + u.ability.duration, health: Infinity, ...o };
    if (!e.still && kind !== "echo") this.of(u.a.id).thrown = this.now; this.things.push(e); this.changed = true; return e;
  }
  remove(e: Thing) { const i = this.things.indexOf(e); if (i >= 0) { this.things.splice(i, 1); this.changed = true; e.gone?.(); } }

  cast(id: string, c: Cast): boolean {
    const m = this.game.match, a = this.game.actors.get(id), p = m.players.get(id), kit = p && kitOf(p.agent); if (!a || !p || !kit || (m.phase !== "live" && m.phase !== "planted") || m.action?.by === id) return false;
    const h = this.of(id), ability = kit.abilities[c.slot], how = HANDLERS[ability.kind]; if (!how || (!p.alive && !ability.usableDead)) return false;
    if (this.effects.has(id, "suppress") || (MOVES.has(ability.kind) && this.effects.has(id, "root"))) return false;
    if (h.ready?.ability === ability) { h.ready = null; this.lock(a, 0.2); return true; }
    if (h.active.some((x) => x.ability === ability)) return how.again?.(this.use(a, ability, c)) ?? false;
    if ((p.alive ? a.body.stuck <= 0 : ability.usableDead) && how.recast?.(this.use(a, ability, c))) return true;
    if (h.casting || h.active.some((x) => x.ability.weapon === "replace" && ability.weapon === "replace") || a.body.stuck > 0 || a.body.drive > 0) return false;
    if (c.slot === "X" ? p.ult < ability.points! : how.pays !== "never" && p.charges[c.slot] < 1) return false;
    if (inHand(ability)) { h.ready = { ability, from: this.now + ability.cast, turned: false }; this.lock(a, 0.1); return true; }
    if (how.can && !how.can(this.use(a, ability, c))) return false;
    h.ready = null;
    if (ability.cast > 0) { h.casting = { ability, ends: this.now + ability.cast, cast: c }; this.lock(a, ability.cast + ability.recover); } else this.finish(a, ability, c);
    return true;
  }
  /** Lets go of what is in hand. It leaves once the time to take it out is over. False if it cannot go there. */
  release(a: Actor, alt = false): boolean {
    const h = this.of(a.id), r = h.ready; if (!r) return false; const { ability, from, turned } = r, c: Cast = { slot: ability.key, yaw: a.yaw, pitch: a.pitch, alt, turned }, how = HANDLERS[ability.kind]!; if (how.can && !how.can(this.use(a, ability, c))) return false;
    h.ready = null; h.casting = { ability, ends: Math.max(this.now, from), cast: c }; this.lock(a, Math.max(0, from - this.now) + ability.recover); return true;
  }
  /** F: sets off the placed thing under the crosshair, however far, or picks up one that stands close by. */
  private reach(a: Actor) {
    const eye = this.world.eye(a), d = this.world.look(a.yaw, a.pitch), p = this.game.match.players.get(a.id)!; let best: Thing | null = null, k = Math.cos(9 * Math.PI / 180);
    for (const e of this.things) { if (e.owner !== a.id || !DEVICES.has(e.kind) || e.kind === "pulser" || (e.off ?? 0) > this.now) continue; const x = e.x - eye.x, y = e.y + 0.2 - eye.y, z = e.z - eye.z, n = Math.hypot(x, y, z) || 1, c = (x * d.x + y * d.y + z * d.z) / n; if (c > k && (e.go || (n < 3.5 && e.ability.key !== "X" && !e.ability.tune.manual))) { best = e; k = c; } }
    if (!best) return; if (best.go) { best.go(); return; } const key = best.ability.key as "C"; if (p.charges[key] >= best.ability.charges) return; p.charges[key]++; this.world.state(a.id).refill[key] = undefined; this.game.dirty = true; this.remove(best);
  }
  /** One flash. Full in view, less at the edge of it, a blink from behind; solid things shelter. */
  flash(at: Vec, r: number, seconds: number, by: string, hits: (o: Actor) => boolean = () => true) {
    for (const o of this.world.living()) {
      if (!hits(o)) continue; const eye = this.world.eye(o), n = Math.hypot(eye.x - at.x, eye.y - at.y, eye.z - at.z); if (n > r || !this.world.clear(at, eye)) continue;
      const d = this.world.look(o.yaw, o.pitch), off = n < 0.1 ? 0 : Math.acos(Math.max(-1, Math.min(1, (d.x * (at.x - eye.x) + d.y * (at.y - eye.y) + d.z * (at.z - eye.z)) / n))) * 180 / Math.PI;
      const seen = off <= 55 ? 1 : off <= 85 ? 1 - 0.65 * (off - 55) / 30 : off <= 110 ? 0.35 - 0.23 * (off - 85) / 25 : 0.12;
      this.effects.add(o.id, "blind", seconds * seen * (1 - 0.4 * Math.max(0, n - 10) / Math.max(1, r - 10)), 1, by);
    }
  }
  /** The creature somebody is seeing through, if any. */
  eyesOf(id: string): Thing | undefined { const act = this.hands.get(id)?.active.find((x) => x.ability.kind === "guide" && !x.ability.tune.free); return act && this.things.find((e) => e.kind === "guide" && e.owner === id); }
  /** Being hurt breaks the hold on a creature. */
  hurt(id: string, by: string | null) { const act = by && by !== id && this.running(id, "guide"); if (act && !act.ability.tune.free) this.stop(this.game.actors.get(id)!, act); }
  /** Why a cast came to nothing, where that is worth saying. */
  refusal(id: string, c: Cast): string | null {
    const a = this.game.actors.get(id), p = this.game.match.players.get(id), ability = p?.alive && kitOf(p.agent)?.abilities[c.slot]; if (!a || !ability || this.of(id).casting || this.of(id).active.length || (c.slot === "X" ? p.ult < ability.points! : p.charges[c.slot] < 1)) return null;
    if (this.effects.has(id, "suppress")) return "You are silenced."; const how = HANDLERS[ability.kind]; if (!how?.can || how.can(this.use(a, ability, c))) return null;
    return ability.kind === "ember" || ability.tune.needMark ? "Only right after a kill or assist." : ability.kind === "revive" ? "Look at a fallen mate." : ability.kind === "beacon" ? "Only from the ground." : "Not there.";
  }
  private finish(a: Actor, ability: KitAbility, c: Cast) {
    const u = this.use(a, ability, { ...c, yaw: a.yaw, pitch: a.pitch });
    if (!HANDLERS[ability.kind]!.pays) this.spend(u);
    HANDLERS[ability.kind]!.run(u);
  }
  spend({ a, p, ability }: Use) {
    const s = this.world.state(a.id); if (ability.key === "X") p.ult = 0; else p.charges[ability.key]--;
    if (ability.refill?.seconds && !s.refill[ability.key]) s.refill[ability.key] = this.now + ability.refill.seconds; this.game.dirty = true;
  }
  /** What others see in this player's hands, if it is not their own gun. */
  lent(id: string) { const x = this.of(id).active.find((o) => o.ability.kind === "sidearm"); return x ? lentGun(x.ability.key) : null; }
  /** For animations only. */
  act(a: Actor): number {
    const h = this.hands.get(a.id), kinds = (h?.active ?? []).filter((x) => x.ability.weapon !== "free" && x.ability.kind !== "sidearm"); if (h?.ready) return ACT.prepare; if (h?.casting) return h.casting.ability.key === "X" ? ACT.ultimate : ACT.prepare;
    if (h && this.now < h.thrown + 0.4) return ACT.cast; if (kinds.some((x) => x.ability.kind === "peal")) return ACT.ultimate; if (kinds.some((x) => x.ability.weapon === "replace")) return ACT.prepare; if (kinds.length) return ACT.free;
    return (a.guns[a.slot]?.reloading ?? 0) > 0 ? ACT.reload : ACT.none;
  }
  start(u: Use, seconds: number, n: Record<string, number> = {}) { u.hands.active.push({ ability: u.ability, ends: this.now + seconds, n }); return n; }
  stop(a: Actor, act: Active) {
    const h = this.of(a.id), i = h.active.indexOf(act); if (i < 0) return; h.active.splice(i, 1);
    HANDLERS[act.ability.kind]!.end?.({ ...this.use(a, act.ability, { slot: act.ability.key, yaw: a.yaw, pitch: a.pitch }), act }); if (act.ability.weapon !== "free") this.lock(a, act.ability.recover);
  }

  /** Battery left, and drawing on it. Drawing puts off the recharge. */
  meter(id: string) { const max = kitOf(this.game.match.players.get(id)?.agent ?? "")?.resource?.max ?? 0; return Math.min(max, this.of(id).meter); }
  draw(id: string, amount: number) { const h = this.of(id); h.meter = Math.max(0, this.meter(id) - amount); h.drawn = this.now; return h.meter; }
  charge(id: string, amount: number) { this.of(id).meter = this.meter(id) + amount; }
  onKill(by: string) { const r = kitOf(this.game.match.players.get(by)?.agent ?? "")?.resource; if (r) this.charge(by, r.perKill); this.streaks.set(by, this.streak(by) + 1); onKill(this, by); }
  streak(id: string) { return this.streaks.get(id) ?? 0; }
  saved(id: string) { return saved(this, id); }
  /** One hitscan ray with an ability's own damage. */
  strike(u: Use, yaw: number, pitch: number) {
    const { a, p, ability } = u, g = this.game, d = this.world.look(yaw, pitch), { head, body, leg, falloff } = ability.damage!;
    const bands = (falloff.length ? falloff : [{ to: ability.range, keep: 1 }]).map((f) => ({ to: f.to, head: head * f.keep, body: body * f.keep, leg: leg * f.keep }));
    const t = traceBullet(g.level, weapon("pick"), this.world.eye(a), d, g.targetsFor(a, p, u.hands.input?.view ?? g.time), { bands, range: ability.range, power: 0 }), hit = t.hits[0];
    const end = { x: t.from.x + d.x * (t.end - 0.05), y: t.from.y + d.y * (t.end - 0.05), z: t.from.z + d.z * (t.end - 0.05) }; this.world.shot(t.from, d, t.end, body);
    if (hit) { g.hits.push({ by: a.id, victim: hit.id, part: hit.part, amount: hit.amount }); g.damage(hit.id, a.id, hit.amount, ability.name, hit.part === "head"); }
    return { end, far: t.end, hit: hit !== undefined, killed: hit !== undefined && !g.match.players.get(hit.id)!.alive };
  }

  /** Damage left after borrowed health took its share. */
  guard(id: string, amount: number, by: string | null = null) {
    if (this.effects.has(id, "invulnerable")) return 0; if (by !== id && this.effects.has(id, "plate")) { this.effects.end(id, "plate"); const b = this.game.actors.get(id)!.body; this.game.booms.push({ kind: "broke", x: b.x, y: b.y + 1, z: b.z, r: 0.8, name: "Safety Glass" }); if (by) this.effects.add(by, "reveal", this.passive(id).seen ?? 0.1, 1, id); return 0; } amount *= 1 + (this.effects.get(id, "vulnerable")?.amount ?? 0); const e = this.effects.get(id, "overheal"); if (!e) return amount;
    const took = Math.min(e.amount, amount); e.amount -= took; if (e.amount <= 0) this.effects.end(id, "overheal"); return amount - took;
  }
  /** Health that does not count at the moment. It comes back at a steady rate as the effect runs out. */
  withered(id: string) { const e = this.effects.get(id, "decay"); return e ? Math.min(e.amount, (e.ends - this.now) * WITHER.restore) : 0; }
  wither(id: string, by: string, amount = WITHER.amount) { if (this.effects.warded(id, by, "decay")) return; const total = Math.min(WITHER.amount, this.withered(id) + amount); this.effects.end(id, "decay"); this.effects.add(id, "decay", WITHER.hold + total / WITHER.restore, total, by); }
  lantern(id: string) { return this.things.find((e) => e.kind === "lantern" && e.owner === id); }
  pending(id: string) { const h = this.hands.get(id); return h !== undefined && (h.offer === 0 || this.now < h.offer) && this.lantern(id) !== undefined; }
  /** Somebody fell; these players had a hand in it. */
  fell(victim: string, by: (string | null)[]) {
    const b = this.game.actors.get(victim)?.body; if (!b) return;
    for (const id of new Set(by)) if (id && id !== victim && this.game.actors.has(id)) { this.of(id).mark = { x: b.x, y: b.y + 1, z: b.z, until: this.now + MARK }; const act = this.running(id, "lantern"); if (act) { act.n.won = 1; this.stop(this.game.actors.get(id)!, act); } }
  }

  /** Before the body moves. Returns the buttons left for walking and guns. */
  input(a: Actor, c: Command, buttons: number, Btn: { fire: number; aim: number; quickE: number; quickQ: number }): number {
    const h = this.of(a.id), fire = (buttons & Btn.fire) !== 0, aim = (buttons & Btn.aim) !== 0, pressed = { fire: fire && !h.fire, aim: aim && !h.aim }; h.fire = fire; h.aim = aim; h.input = c;
    const who = this.game.match.players.get(a.id)!.agent; if (who === "kestrel") { if (buttons & Btn.quickE && this.running(a.id, "stoop")) this.cast(a.id, { slot: "E", yaw: c.yaw, pitch: c.pitch }); if (buttons & Btn.quickQ) this.cast(a.id, { slot: "Q", yaw: c.yaw, pitch: c.pitch }); }
    const kit = kitOf(this.game.match.players.get(a.id)!.agent); a.body.glide = kit?.id === "kestrel" ? kit.passive.tune.fall : 0;
    const raw = { ...c, buttons }, e = this.effects; if (e.has(a.id, "invulnerable") || e.has(a.id, "disarm")) buttons &= ~1024; if (e.has(a.id, "disarm")) { this.lock(a, 0.1); raw.buttons = buttons &= ~(Btn.fire | Btn.aim); pressed.fire = pressed.aim = false; }
    const use = (buttons & 1024) !== 0; if (use && !h.use) this.reach(a); h.use = use;
    if (h.ready) {
      const r = h.ready; r.slot ??= c.slot; if (r.slot !== c.slot || a.body.stuck > 0) h.ready = null;
      else if (pressed.aim && r.ability.kind === "barrier") r.turned = !r.turned; else if (pressed.fire || (pressed.aim && altOf(r.ability))) this.release(a, !pressed.fire);
      this.lock(a, h.ready ? 0.1 : r.ability.recover); raw.buttons = buttons &= ~(Btn.fire | Btn.aim); pressed.fire = pressed.aim = false;
    }
    // Too dizzy for sights. A second trigger on the same button still works.
    if (e.has(a.id, "concuss") && weapon(a.ids[a.slot]!).aim) buttons &= ~Btn.aim;
    for (const act of [...h.active]) {
      if (a.body.stuck > 0 && act.ability.cancel.includes("suspend")) { this.stop(a, act); continue; }
      act.slot ??= c.slot; if (act.slot !== c.slot && act.ability.cancel.includes("swap") && !act.n.busy) { this.stop(a, act); continue; }
      HANDLERS[act.ability.kind]!.hold?.(this.use(a, act.ability, { slot: act.ability.key, yaw: c.yaw, pitch: c.pitch }), raw, pressed); if (!h.active.includes(act)) continue;
      if (act.ability.weapon !== "free") { this.lock(a, 0.1); buttons &= ~(Btn.fire | Btn.aim); }
    }
    a.body.scale = (h.active.some((x) => x.n.root) || e.has(a.id, "root") ? 0 : 1) * (1 - (e.get(a.id, "slow")?.amount ?? 0)) * h.active.reduce((k, x) => k * x.ability.moveScale, 1) * (e.has(a.id, "concuss") ? CONCUSS.move : 1) * (e.get(a.id, "haste")?.amount ?? 1);
    return buttons;
  }
  tick(dt: number) {
    const m = this.game.match, live = m.phase === "live" || m.phase === "planted";
    for (const a of this.game.actors.values()) {
      const r = kitOf(m.players.get(a.id)!.agent)?.resource; if (r && this.now >= this.of(a.id).drawn + r.regenDelay) this.of(a.id).meter = Math.min(r.max, this.meter(a.id) + r.regen * dt);
      const h = this.of(a.id), alive = m.players.get(a.id)!.alive;
      if (!live || this.effects.has(a.id, "suppress") || (!alive && h.casting && !h.casting.ability.usableDead)) h.casting = null; if (!live || !alive || this.effects.has(a.id, "suppress")) h.ready = null;
      for (const act of [...h.active]) if (!live || !alive || this.now >= act.ends) this.stop(a, act);
      if (h.casting && this.now >= h.casting.ends) { const c = h.casting; h.casting = null; if (a.body.stuck <= 0) this.finish(a, c.ability, c.cast); }
    }
    for (const [id, h] of this.hands) if (h.offer && this.now >= h.offer && !m.players.get(id)?.alive) { const e = this.lantern(id); h.offer = Infinity; if (e) this.remove(e); m.checkElimination(); }
    for (const e of [...this.things]) { if (!this.things.includes(e)) continue; if (this.now >= e.ends) this.remove(e); else if (!DEVICES.has(e.kind) || (e.off ?? 0) <= this.now) e.tick?.(e, dt); }
    for (const a of this.world.living()) { const e = this.effects.get(a.id, "regen"); if (e) heal(this, a.id, e.amount * dt, e.by); }
  }
  /** Things that can be broken: a standing body's shape, or a small ball. Friends' shots pass. */
  shot(o: Vec, d: Vec, end: number, amount: number, by: string) {
    const team = this.game.match.players.get(by)?.team;
    for (const e of [...this.things]) {
      if (!Number.isFinite(e.health) || e.team === team) continue;
      if (e.kind === "wall") {
        // In the wall's own axes: along it, up, and across.
        const c = Math.cos(e.yaw), s = Math.sin(e.yaw), dx = o.x - e.x, dz = o.z - e.z, across = dx * s + dz * c, way = d.x * s + d.z * c, t = -across / (way || 1e-9), y = o.y + d.y * t, along = (dx + d.x * t) * c - (dz + d.z * t) * s;
        if (t < 0 || t > end + 0.4 || Math.abs(along) > e.len / 2 || y < e.y || y > e.y + e.h) continue; e.hurtAt = this.now; e.health -= amount; if (e.health <= 0) { this.remove(e); e.broke?.(by); } continue;
      }
      const r = 0.35, flat = d.x * d.x + d.z * d.z, x = o.x - e.x, z = o.z - e.z, b = x * d.x + z * d.z, q = b * b - flat * (x * x + z * z - r * r); if (q < 0 || flat < 1e-6) continue;
      const t = (-b - Math.sqrt(q)) / flat, y = o.y + d.y * t; if (t < 0 || t > end + 0.1 || y < e.y || y > e.y + e.h) continue;
      e.health -= amount; if (e.health <= 0) { this.remove(e); e.broke?.(by); }
    }
  }
  /** Puts a player somewhere the server has checked. Nobody can be hit along the way. */
  teleport(a: Actor, to: Vec) { Object.assign(a.body, { x: to.x, y: to.y, z: to.z, vx: 0, vy: 0, vz: 0, drive: 0, low: 0, hover: 0, ground: false }); a.past = []; }
  died(id: string) { this.streaks.delete(id); const a = this.game.actors.get(id); this.effects.died(id); if (a) { const h = this.of(id); h.casting = h.ready = null; for (const act of [...h.active]) this.stop(a, act); a.body.drive = a.body.low = 0; if (this.lantern(id)) this.of(id).offer = this.now + WICK_KIT.X.tune.offer; const p = this.game.match.players.get(id)!, again = WICK_KIT.E.tune.deadCharges; if (p.agent === "wick") p.charges.E = Math.max(p.charges.E, again); } }
  forget(id: string) { this.streaks.delete(id); this.hands.delete(id); this.effects.forget(id); for (const e of this.things.filter((x) => x.owner === id)) this.remove(e); }
  reset() { for (const e of [...this.things]) { e.ends = Infinity; this.remove(e); } this.things = []; this.changed = true; this.effects.reset(); this.hands.clear(); }
  view(): EntityView[] { return this.things.map(({ id, kind, name, team, x, y, z, r, still, yaw, len, h, by }) => ({ id, kind, name, team, x: cm(x), y: cm(y), z: cm(z), r: cm(r), still, yaw: cm(yaw), len: cm(len), h, by })); }
  /** Things out there that answer to their key. */
  private waiting(id: string) { const seen = new Set(this.of(id).active.map((x) => x.ability.key as string)); return this.things.filter((e) => e.owner === id && (e.kind === "beacon" || (e.go && (e.ability.tune.manual || e.ability.tune.remote))) && !seen.has(e.ability.key) && seen.add(e.ability.key)).map((e) => ({ slot: e.ability.key, left: e.kind === "beacon" && e.ends - this.now < 60 ? e.ends - this.now : null, count: null })); }
  status(id: string): KitStatus | undefined {
    const kit = kitOf(this.game.match.players.get(id)?.agent ?? ""), effects = this.effects.list(id).map((e) => e.what === "decay" ? { ...e, amount: this.withered(id) } : e), offer = this.hands.get(id)?.offer ?? 0; if (!kit && !effects.length) return undefined;
    const due = this.world.state(id).refill, refill = Object.fromEntries(Object.entries(due).filter(([, at]) => at && at > this.now).map(([k, at]) => [k, at! - this.now]));
    const r = this.hands.get(id)?.ready; return { act: this.act(this.game.actors.get(id)!), ready: r ? { slot: r.ability.key, turned: r.turned } : null, effects, refill, meter: kit?.resource ? this.meter(id) : null, active: [...(offer > this.now && offer !== Infinity ? [{ slot: "offer", left: offer - this.now, count: null }] : []), ...this.of(id).active.map((x) => ({ slot: x.ability.key, left: Number.isFinite(x.ends) ? x.ends - this.now : null, count: x.n.left ?? null })), ...this.waiting(id)] };
  }
}
