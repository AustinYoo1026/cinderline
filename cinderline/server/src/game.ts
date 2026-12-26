/** One match in motion: bodies, guns, rewind and the charge, on top of the rules in match.ts. No networking in here. */
import type RAPIER_NS from "@dimforge/rapier3d-compat";
import { NET, weapon, type Weapon } from "../../shared/src/config.js";
import { newGun, stepGun, traceBullet, type GunState, type Vec } from "../../shared/src/guns.js";
import { Btn, Mover, newBody, type Body } from "../../shared/src/move.js";
import type { Command, MatchView, Snapshot } from "../../shared/src/protocol.js";
import { buildLevel, heightAt, MAP, type Level } from "../../shared/src/world.js";
import { Abilities } from "./abilities.js";
import { Match, type MatchEvent, type Player, type Team } from "./match.js";

export interface Actor { id: string; index: number; body: Body; mover: Mover; guns: (GunState | null)[]; ids: (string | null)[]; slot: number; queue: Command[]; ack: number; allowance: number; yaw: number; pitch: number; past: { time: number; body: Body; alive: boolean }[] }
export interface ShotReport { by: number; weapon: string; from: Vec; ends: { at: Vec; hit: boolean }[] }
export interface HitReport { by: string; victim: string; part: string; amount: number }

export class Game {
  abilities = new Abilities(this); booms: { kind: string; x: number; y: number; z: number; r: number }[] = []; dirty = false;
  match: Match; time = 0; level: Level; actors = new Map<string, Actor>();
  shots: ShotReport[] = []; hits: HitReport[] = []; charge: (Vec & { planted: boolean }) | null = null;
  constructor(R: typeof RAPIER_NS, readonly rate: number = NET.tickRate, buyTime?: number) { this.level = buildLevel(R); this.match = new Match(buyTime); }

  join(id: string, name: string, team?: Team) {
    this.match.join(id, name, team);
    const used = new Set([...this.actors.values()].map((a) => a.index)); let index = 0; while (used.has(index)) index++;
    this.actors.set(id, { id, index, body: newBody(55, 0.05, -86), mover: new Mover(this.level), guns: [null, null, null], ids: [null, null, null], slot: 1, queue: [], ack: 0, allowance: 0, yaw: 0, pitch: 0, past: [] });
  }
  leave(id: string) {
    const a = this.actors.get(id); if (!a) return;
    if (this.match.carrier === id) this.drop(a.body);
    this.abilities.forget(id); a.mover.dispose(); this.actors.delete(id); this.match.leave(id);
  }
  receive(id: string, commands: Command[]) {
    const a = this.actors.get(id); if (!a) return;
    // Packets repeat recent inputs to survive loss; keep only new ones, in order.
    let last = a.queue.length ? a.queue[a.queue.length - 1].seq : a.ack;
    for (const c of commands) if (c.seq > last && c.seq < last + 1000) { a.queue.push(c); last = c.seq; }
    if (a.queue.length > 32) a.queue.splice(0, a.queue.length - 32);
  }
  buy(id: string, item: string) {
    const ok = this.match.buy(id, item), a = this.actors.get(id);
    if (ok && a) { const had = a.ids[0]; this.equip(a, this.match.players.get(id)!); if (!had && a.ids[0]) a.slot = 0; }
    return ok;
  }
  private equip(a: Actor, p: Player, refill = false) {
    [p.primary, p.sidearm, "pick"].forEach((id, i) => { if (refill || a.ids[i] !== id) { a.ids[i] = id; a.guns[i] = id ? newGun(weapon(id)) : null; } });
    if (!a.guns[a.slot]) a.slot = 1;
  }
  private drop(b: Body) { this.match.carrier = null; this.charge = { x: b.x, y: b.y, z: b.z, planted: false }; }

  private spawn() {
    const places = { Attack: [...MAP.starts.Attack], Defend: [...MAP.starts.Defend] }, attackers = this.match.attackers(); this.charge = null;
    for (const p of this.match.players.values()) {
      const a = this.actors.get(p.id)!, [e, n, yaw] = places[p.team === attackers ? "Attack" : "Defend"].shift()!;
      a.body = newBody(e, heightAt(e, n)! + 0.03, -n); a.yaw = -yaw * Math.PI / 180; a.pitch = 0; a.past = [];
      this.equip(a, p, true); a.slot = a.guns[0] ? 0 : 1;
    }
  }
  private react(events: MatchEvent[]) {
    for (const e of events) {
      if (e.type === "round") { this.abilities.reset(); this.spawn(); }
      if (e.type === "kill" && e.by && e.by !== e.victim && this.actors.has(e.by)) this.abilities.onKill(e.by);
      if (e.type === "phase") this.level.setBarriers(e.phase === "buy");
      if (e.type === "planted") { const b = this.actors.get(e.by)!.body; this.charge = { x: b.x, y: b.y, z: b.z, planted: true }; }
    }
  }
  private siteAt(b: Body) { return MAP.sites.find((s) => b.x >= s.rect[0] && b.x <= s.rect[2] && -b.z >= s.rect[1] && -b.z <= s.rect[3])?.name ?? null; }

  /** Advances one tick and returns what happened. */
  tick(): MatchEvent[] {
    const dt = 1 / this.rate, before = this.match.drain(); this.react(before);
    this.time += dt; this.match.tick(dt); const during = this.match.drain(); this.react(during);
    this.abilities.tick(dt);
    for (const a of this.actors.values()) {
      // One input per tick, plus saved time after a hiccup. Sending faster gains nothing.
      a.allowance = Math.min(a.allowance + 1, 8);
      for (let n = 0; n < 3 && a.allowance >= 1 && a.queue.length; n++) { a.allowance--; this.command(a, a.queue.shift()!, dt); }
      // Out of saved time and still behind: skip stale inputs, or that delay would stay for good.
      if (a.allowance < 1 && a.queue.length > 4) a.queue.splice(0, a.queue.length - 2);
    }
    for (const a of this.actors.values()) {
      a.past.push({ time: this.time, body: { ...a.body }, alive: this.match.players.get(a.id)!.alive });
      while (a.past.length > 2 && a.past[0].time < this.time - NET.maxRewind - 0.1) a.past.shift();
    }
    const after = this.match.drain(); this.react(after);
    return [...before, ...during, ...after];
  }

  private command(a: Actor, c: Command, dt: number) {
    const p = this.match.players.get(a.id)!, m = this.match; a.ack = c.seq; a.yaw = c.yaw; a.pitch = c.pitch;
    if (!p.alive || m.phase === "lobby") return;
    this.interact(a, p, c);
    const busy = m.action?.by === a.id, input = busy ? { ...c, buttons: c.buttons & Btn.crouch } : { ...c };
    if (!busy && c.slot !== a.slot && a.guns[c.slot]) {
      a.slot = c.slot; const g = a.guns[c.slot]!; g.equipping = weapon(a.ids[c.slot]!).equip; g.reloading = 0; g.burstLeft = 0; g.heat = 0;
    }
    const gun = weapon(a.ids[a.slot]!), state = a.guns[a.slot]!;
    const factor = this.abilities.before(a), speed = Math.hypot(a.body.vx, a.body.vz);
    a.mover.step(a.body, input, dt, gun.speed * factor); this.abilities.after(a, speed);
    if (m.phase === "buy") input.buttons &= ~Btn.fire;
    const shot = stepGun(gun, state, a.body, input, dt, this.abilities.wobble(a.id), this.abilities.steady(a.id));
    if (shot) this.fire(a, p, gun, shot.origin, shot.dirs, c.view);
  }

  private interact(a: Actor, p: Player, c: Command) {
    const m = this.match, attacking = p.team === m.attackers(), use = (c.buttons & Btn.use) !== 0, near = (r: number) => this.charge !== null && Math.hypot(this.charge.x - a.body.x, this.charge.y - a.body.y, this.charge.z - a.body.z) < r;
    if (this.charge && !this.charge.planted && attacking && !m.carrier && near(1.1)) { m.carrier = a.id; this.charge = null; }
    if (m.action?.by === a.id) { if (!use || (m.action.kind === "defuse" && !near(2.2))) m.stopAction(a.id); return; }
    if (!use || !a.body.ground) return;
    const site = this.siteAt(a.body);
    if (attacking && site) m.beginAction(a.id, "plant", site);
    else if (!attacking && m.site && near(2)) m.beginAction(a.id, "defuse", m.site);
  }

  private bodyAt(a: Actor, time: number): Body | null {
    const past = a.past; if (!past.length) return a.body;
    let i = past.length - 1; while (i > 0 && past[i].time > time) i--;
    const from = past[i], to = past[Math.min(i + 1, past.length - 1)]; if (!from.alive) return null;
    const k = to === from ? 0 : Math.max(0, Math.min(1, (time - from.time) / (to.time - from.time))), mix = (x: number, y: number) => x + (y - x) * k;
    return { ...from.body, x: mix(from.body.x, to.body.x), y: mix(from.body.y, to.body.y), z: mix(from.body.z, to.body.z), crouch: mix(from.body.crouch, to.body.crouch) };
  }
  private fire(a: Actor, p: Player, gun: Weapon, from: Vec, dirs: Vec[], view: number) {
    const seen = Math.max(this.time - NET.maxRewind, Math.min(this.time, view)), targets: { id: string; body: Body }[] = [];
    for (const o of this.actors.values()) {
      const q = this.match.players.get(o.id)!; if (o === a || !q.alive || q.team === p.team) continue;
      const body = this.bodyAt(o, seen); if (body) targets.push({ id: o.id, body });
    }
    const totals = new Map<string, { amount: number; part: string }>(), ends: ShotReport["ends"] = [];
    for (const d of dirs) {
      const { hits, end } = traceBullet(this.level, gun, from, d, targets);
      ends.push({ at: { x: from.x + d.x * end, y: from.y + d.y * end, z: from.z + d.z * end }, hit: hits.length > 0 });
      for (const h of hits) { const t = totals.get(h.id) ?? { amount: 0, part: h.part }; t.amount += h.amount; if (h.part === "head") t.part = "head"; totals.set(h.id, t); }
    }
    this.shots.push({ by: a.index, weapon: gun.id, from, ends });
    dirs.forEach((d, i) => { const e = ends[i].at; this.abilities.shot(from, d, Math.hypot(e.x - from.x, e.y - from.y, e.z - from.z), gun.damage[0].body); });
    for (const [id, t] of totals) { this.hits.push({ by: a.id, victim: id, part: t.part, amount: t.amount }); this.damage(id, a.id, t.amount, gun.id, t.part === "head"); }
  }
  /** The one way to hurt a player, so a dying carrier always drops the charge. */
  damage(id: string, by: string, amount: number, how: string, head = false) {
    const carried = this.match.carrier === id; this.match.hurt(id, by, amount, how, head); this.dirty = true;
    if (carried && !this.match.players.get(id)!.alive) this.drop(this.actors.get(id)!.body);
  }

  snapshotFor(id: string): Snapshot {
    const a = this.actors.get(id)!;
    return { time: this.time, ack: a.ack, own: { body: a.body, gun: a.guns[a.slot] ?? newGun(weapon("pip")), slot: a.slot },
      others: [...this.actors.values()].filter((o) => o !== a).map((o) => { const p = this.match.players.get(o.id)!; return { index: o.index, x: o.body.x, y: o.body.y, z: o.body.z, yaw: o.yaw, pitch: o.pitch, crouch: o.body.crouch, ground: o.body.ground, alive: p.alive, weapon: o.ids[o.slot] ?? "pip", hp: p.team === this.match.players.get(id)!.team ? p.hp : 0 }; }) };
  }
  viewFor(id: string): MatchView {
    const m = this.match, me = m.players.get(id), attack = me?.team === m.attackers();
    return { phase: m.phase, clock: m.clock, round: m.round, score: m.score, attackers: m.attackers(), site: m.site, charge: this.charge && (attack || this.charge.planted) ? this.charge : null,
      action: m.action && { kind: m.action.kind, by: m.action.by, progress: m.action.progress },
      players: [...m.players.values()].map((p) => ({ id: p.id, index: this.actors.get(p.id)!.index, name: p.name, team: p.team, agent: p.agent, alive: p.alive, kills: p.kills, deaths: p.deaths, assists: p.assists, ult: p.ult, credits: p.team === me?.team ? p.credits : null, carrier: attack && m.carrier === p.id })),
      you: me ? { credits: me.credits, armour: me.armour, hp: me.hp, primary: me.primary, sidearm: me.sidearm, charges: me.charges } : null };
  }
}
