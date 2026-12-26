/** What every ability shares on the server: sight lines, charges that return, and Cairn's fetch. The abilities themselves are in kits.ts. */
import { CONCUSS, kitOf } from "../../shared/src/agents.js";
import type { Slot } from "../../shared/src/config.js";
import type { Vec } from "../../shared/src/guns.js";
import { bodyHeight, eyeHeight } from "../../shared/src/move.js";
import type { Cast, EntityView, Status } from "../../shared/src/protocol.js";
import { SOLID } from "../../shared/src/world.js";
import type { Actor, Game } from "./game.js";
import { Kits } from "./kits.js";

interface State { refill: Partial<Record<Slot, number>>; kills: Partial<Record<Slot, number>>; passive: number }
const fresh = (): State => ({ refill: {}, kills: {}, passive: 0 });
const BASIC = ["C", "Q", "E"] as const, dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export class Abilities {
  private states = new Map<string, State>();
  readonly kits: Kits;
  constructor(private game: Game) { this.kits = new Kits(game, this); }
  state(id: string) { let s = this.states.get(id); if (!s) this.states.set(id, (s = fresh())); return s; }
  forget(id: string) { this.kits.forget(id); this.states.delete(id); }
  reset() { this.kits.reset(); for (const [id, s] of this.states) this.states.set(id, { ...fresh(), kills: s.kills }); }
  private get now() { return this.game.time; }
  private player(id: string) { return this.game.match.players.get(id)!; }
  living() { return [...this.game.actors.values()].filter((a) => this.player(a.id).alive); }
  eye(a: Actor): Vec { return { x: a.body.x, y: a.body.y + eyeHeight(a.body), z: a.body.z }; }
  middle(a: Actor): Vec { return { x: a.body.x, y: a.body.y + bodyHeight(a.body) / 2, z: a.body.z }; }
  look(yaw: number, pitch: number): Vec { return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) }; }
  ray(o: Vec, d: Vec, far: number) { const { R, world } = this.game.level; return world.castRayAndGetNormal(new R.Ray(o, d), far, true, undefined, 0xffff0000 | SOLID); }
  clear(a: Vec, b: Vec) { const n = dist(a, b); return n < 0.05 || !this.ray(a, { x: (b.x - a.x) / n, y: (b.y - a.y) / n, z: (b.z - a.z) / n }, n - 0.05); }

  cast(id: string, c: Cast): boolean { return this.kits.cast(id, c); }
  /** Cairn's passive: take the dropped charge from afar if it is in plain sight. */
  fetch(id: string): boolean {
    const a = this.game.actors.get(id), p = this.game.match.players.get(id), g = this.game; if (!a || !p?.alive || !g.charge || g.charge.planted || p.team !== g.match.attackers()) return false;
    const tune = kitOf(p.agent)?.passive.tune, s = this.state(id), at = { ...g.charge, y: g.charge.y + 0.3 }; if (!tune?.range || this.now < s.passive || dist(this.eye(a), at) > tune.range || !this.clear(this.eye(a), at)) return false;
    s.passive = this.now + tune.cooldown; g.charge = null; g.match.carrier = id; return true;
  }
  onKill(by: string) {
    this.kits.onKill(by); const p = this.player(by), kit = p && kitOf(p.agent); if (!kit) return; const s = this.state(by);
    for (const k of BASIC) { const a = kit.abilities[k], need = a.refill?.kills; if (!need) continue; s.kills[k] = (s.kills[k] ?? 0) + 1; if (s.kills[k]! >= need) { s.kills[k] = 0; p.charges[k] = Math.min(a.charges, p.charges[k] + 1); } }
  }
  wobble(id: string) { return this.kits.effects.has(id, "concuss") ? CONCUSS.wobble : 0; }
  /** Share of the fire rate left. */
  pull(id: string) { return this.kits.effects.has(id, "concuss") ? CONCUSS.fireRate : 1; }
  shot(o: Vec, d: Vec, end: number, amount: number, by = "") { this.kits.shot(o, d, end, amount, by); }

  tick(dt: number) {
    this.kits.tick(dt);
    const m = this.game.match, live = m.phase === "live" || m.phase === "planted";
    for (const a of this.game.actors.values()) {
      const p = this.player(a.id), s = this.state(a.id), kit = kitOf(p.agent); if (!kit) continue;
      if (!p.alive || !live) { a.body.stuck = 0; continue; }
      if (m.dev?.abilities) {
        // Topped up every tick, so nothing ever runs out; casting rules still apply.
        for (const k of BASIC) if (p.charges[k] < kit.abilities[k].charges) { p.charges[k] = kit.abilities[k].charges; this.game.dirty = true; }
        const full = kit.abilities.X.points!; if (p.ult < full) { p.ult = full; this.game.dirty = true; } this.kits.of(a.id).meter = Infinity; s.refill = {}; continue;
      }
      for (const k of BASIC) { const due = s.refill[k], { charges, refill } = kit.abilities[k]; if (!due || this.now < due) continue; if (p.charges[k] < charges) { p.charges[k]++; this.game.dirty = true; } s.refill[k] = refill?.seconds && p.charges[k] < charges ? this.now + refill.seconds : undefined; }
    }
  }
  view(): EntityView[] { return this.kits.view(); }
  status(id: string): Status { const fx = this.kits.effects; return { blind: fx.left(id, "blind"), concussed: fx.left(id, "concuss"), kit: this.kits.status(id) }; }
}
