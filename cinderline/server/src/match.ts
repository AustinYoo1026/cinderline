/** Match rules without any networking or physics: phases, economy, the charge, sides and scoring. */
import { AGENTS, ARMOUR, agent, MATCH, ULT, weapon, type Slot } from "../../shared/src/config.js";
import { applyDamage } from "../../shared/src/guns.js";
import type { Dev, DevDoes } from "../../shared/src/protocol.js";

export type Team = 0 | 1;
export type Phase = "lobby" | "buy" | "live" | "planted" | "end" | "over";
export type WinReason = "elimination" | "time" | "detonation" | "defuse" | "ended";
export interface Player {
  id: string; name: string; team: Team; agent: string; locked: boolean; credits: number; hp: number; armour: number; alive: boolean;
  primary: string | null; sidearm: string; charges: Record<Slot, number>; ult: number; lossStreak: number;
  kills: number; deaths: number; assists: number; hurtBy: Map<string, number>;
}
export type MatchEvent =
  | { type: "phase"; phase: Phase } | { type: "round"; round: number; swapped: boolean }
  | { type: "kill"; by: string | null; victim: string; how: string; headshot: boolean; assists: string[] }
  | { type: "planted"; by: string; site: string } | { type: "defused"; by: string } | { type: "roundWon"; team: Team; reason: WinReason } | { type: "matchWon"; team: Team };

export class Match {
  /** Strangers have a countdown to choose; friends start when their host says so. */
  selecting = false; phase: Phase = "lobby"; clock = 0; round = 0; score: [number, number] = [0, 0];
  players = new Map<string, Player>(); events: MatchEvent[] = [];
  site: string | null = null; carrier: string | null = null;
  action: { kind: "plant" | "defuse"; by: string; progress: number; site: string } | null = null;
  dev: Dev | null = null; private flipped = false;
  private defuseSaved = 0; private present: [boolean, boolean] = [false, false]; private planter: string | null = null;

  /** Abilities may soften a hit before armour, make remaining health count for less, and keep a fallen player in the round for a while. */
  /** Did something keep this player from falling? */ saved: (id: string) => boolean = () => false;
  guard: (id: string, amount: number, by: string | null) => number = (_, n) => n; withered: (id: string) => number = () => 0; pending: (id: string) => boolean = () => false;
  constructor(private buyTime: number = MATCH.buyTime) {}
  join(id: string, name: string, team?: Team): Player {
    if (this.players.size >= MATCH.maxPlayers) throw new Error("Match is full");
    const count = (t: Team) => [...this.players.values()].filter((p) => p.team === t).length;
    const side: Team = team ?? (count(0) <= count(1) ? 0 : 1);
    if (count(side) >= MATCH.teamSize) throw new Error("Team is full");
    const p: Player = { id, name, team: side, agent: "", locked: false, credits: MATCH.startCredits, hp: 100, armour: 0, alive: false, primary: null, sidearm: "pip",
      charges: { C: 0, Q: 0, E: 0, X: 0 }, ult: 0, lossStreak: 0, kills: 0, deaths: 0, assists: 0, hurtBy: new Map() };
    this.players.set(id, p); return p;
  }
  leave(id: string) {
    const p = this.players.get(id); if (!p) return;
    this.players.delete(id);
    if (this.action?.by === id) this.action = null;
    if (this.carrier === id) this.carrier = null;
    this.checkElimination();
  }
  pickAgent(id: string, agentId: string): boolean {
    const p = this.players.get(id);
    if (!p || p.locked || this.phase !== "lobby" || !AGENTS.some((a) => a.id === agentId)) return false;
    if (!MATCH.select.duplicates && [...this.players.values()].some((q) => q !== p && q.team === p.team && q.agent === agentId)) return false;
    p.agent = agentId; return true;
  }
  lockAgent(id: string) { const p = this.players.get(id); if (!p?.agent || this.phase !== "lobby") return false; p.locked = true; if (this.selecting && [...this.players.values()].every((q) => q.locked)) this.clock = Math.min(this.clock, MATCH.select.locked); return true; }
  /** Runs while both sides have somebody, and stops if one empties. */
  openSelection() { if (this.phase !== "lobby") return; const both = ([0, 1] as const).every((t) => [...this.players.values()].some((p) => p.team === t)); if (both && !this.selecting) this.clock = MATCH.select.time; else if (both && [...this.players.values()].some((p) => !p.locked)) this.clock = Math.max(this.clock, 15); this.selecting = both; }
  start() {
    if (this.phase !== "lobby" || this.players.size === 0) return false;
    if ([...this.players.values()].some((p) => !p.agent)) return false;
    this.selecting = false; for (const p of this.players.values()) p.locked = true; this.startRound(); return true;
  }

  /** Rounds finished so far decide sides: a swap at half time, then every round of overtime. */
  attackers(): Team {
    const done = this.score[0] + this.score[1] - (this.phase === "end" || this.phase === "over" ? 1 : 0), half = MATCH.half;
    const side = done < half ? 0 : done < half * 2 ? 1 : (done - half * 2) % 2; return (this.flipped ? 1 - side : side) as Team;
  }
  /** Buying is for the buy phase, or for any time with endless credits. */
  canBuy() { return this.phase === "buy" || (!!this.dev?.credits && (this.phase === "live" || this.phase === "planted")); }
  /** Practice help. Whether this player may ask for it is the room's business. */
  devDo(id: string, does: DevDoes): boolean {
    if (does === "on") { this.dev ??= { credits: true, abilities: true }; return true; }
    if (!this.dev) return false; if (does === "off") { this.dev = null; return true; }
    if (does === "credits" || does === "abilities") { this.dev[does] = !this.dev[does]; return true; }
    const p = this.players.get(id); if (!p || !["buy", "live", "planted"].includes(this.phase)) return false;
    if (does === "win" || does === "lose") this.win(does === "win" ? p.team : (1 - p.team) as Team, "ended");
    else if (does === "skipBuy") { if (this.phase !== "buy") return false; this.clock = 0; }
    else { if (does === "sides") this.flipped = !this.flipped; this.round--; this.startRound(); }
    return true;
  }
  isOvertime() { return this.score[0] >= MATCH.half && this.score[1] >= MATCH.half; }
  private set(phase: Phase, seconds: number) { this.phase = phase; this.clock = seconds; this.events.push({ type: "phase", phase }); }

  private startRound() {
    const before = this.round, done = this.score[0] + this.score[1], swapped = done > 0 && (done === MATCH.half || done >= MATCH.half * 2);
    this.round++; this.set("buy", this.buyTime);
    this.site = null; this.action = null; this.defuseSaved = 0; this.planter = null; this.present = [false, false];
    for (const p of this.players.values()) {
      if (swapped) { p.credits = this.isOvertime() ? MATCH.overtimeCredits : MATCH.startCredits; p.lossStreak = 0; }
      if (swapped || !p.alive) { p.primary = null; p.sidearm = "pip"; p.armour = 0; }
      p.hp = 100; p.alive = true; p.hurtBy.clear(); this.present[p.team] = true;
      const kit = agent(p.agent || AGENTS[0].id).abilities;
      for (const k of ["C", "Q", "E"] as const) {
        if (before === 0 || swapped) p.charges[k] = 0;
        if (kit[k].cost === 0) p.charges[k] = Math.max(p.charges[k], 1);
      }
    }
    const side = [...this.players.values()].filter((p) => p.team === this.attackers());
    this.carrier = side.length ? side[(this.round - 1) % side.length].id : null;
    this.events.push({ type: "round", round: this.round, swapped });
  }

  /** item: a weapon id, "weave", "plate", or "C" / "Q" / "E" for one ability charge. */
  buy(id: string, item: string): boolean {
    const p = this.players.get(id); if (!p || !p.alive || !this.canBuy()) return false;
    const pay = (cost: number) => { if (this.dev?.credits) return true; if (cost > p.credits) return false; p.credits -= cost; return true; };
    if (item === "weave" || item === "plate") {
      const a = ARMOUR[item]; if (p.armour >= a.points || !pay(a.cost)) return false;
      p.armour = a.points; return true;
    }
    if (item === "C" || item === "Q" || item === "E") {
      const a = agent(p.agent).abilities[item]; if (a.cost === 0 || p.charges[item] >= a.charges || !pay(a.cost)) return false;
      p.charges[item]++; return true;
    }
    let gun; try { gun = weapon(item); } catch { return false; }
    if (gun.class === "melee" || p.primary === item || p.sidearm === item || !pay(gun.cost)) return false;
    if (gun.class === "sidearm") p.sidearm = item; else p.primary = item;
    return true;
  }

  hurt(victimId: string, by: string | null, amount: number, how: string, headshot = false, absorb?: number) {
    const v = this.players.get(victimId), a = by ? this.players.get(by) : null;
    if (!v || !v.alive || (this.phase !== "live" && this.phase !== "planted")) return;
    if (a && a !== v && a.team === v.team) return;
    const raw = amount; amount = this.guard(victimId, raw, by); if (by && by !== victimId && raw > amount) v.hurtBy.set(by, (v.hurtBy.get(by) ?? 0) + raw - amount); if (amount <= 0) return;
    const before = v.hp + v.armour, left = applyDamage(v.hp, v.armour, amount, absorb); if (v.hp - left.hp >= Math.max(1, v.hp - this.withered(victimId))) left.hp = 0; v.hp = left.hp; v.armour = left.armour;
    if (by && by !== victimId) v.hurtBy.set(by, (v.hurtBy.get(by) ?? 0) + before - v.hp - v.armour);
    if (v.hp > 0) return; if (this.saved(v.id)) { v.hp = 100; return; }
    v.alive = false; v.deaths++; v.ult = this.ultCap(v, ULT.perDeath);
    if (this.action?.by === v.id) this.stopAction(v.id);
    if (this.carrier === v.id) this.carrier = null;
    const assists = [...v.hurtBy].filter(([k, d]) => k !== by && d >= 30 && this.players.has(k)).map(([k]) => k);
    for (const k of assists) this.players.get(k)!.assists++;
    if (a && a !== v) {
      a.kills++; a.ult = this.ultCap(a, ULT.perKill);
      let reward = 200; try { reward = weapon(how).killReward; } catch { /* ability */ }
      a.credits = Math.min(MATCH.maxCredits, a.credits + reward);
    }
    this.events.push({ type: "kill", by, victim: victimId, how, headshot, assists }); this.checkElimination();
  }
  private ultCap(p: Player, n: number) { return Math.min(agent(p.agent).abilities.X.points!, p.ult + n); }

  /** The room has already checked position; site is where the player stands. */
  beginAction(id: string, kind: "plant" | "defuse", site: string): boolean {
    const p = this.players.get(id); if (!p?.alive || this.action) return false;
    const attacking = p.team === this.attackers();
    if (kind === "plant" ? this.phase !== "live" || !attacking || this.carrier !== id : this.phase !== "planted" || attacking || site !== this.site) return false;
    this.action = { kind, by: id, progress: kind === "defuse" ? this.defuseSaved : 0, site }; return true;
  }
  stopAction(id: string) {
    if (this.action?.by !== id) return;
    if (this.action.kind === "defuse" && this.action.progress >= MATCH.defuseCheckpoint) this.defuseSaved = MATCH.defuseCheckpoint;
    this.action = null;
  }

  /** Back into the round, with nothing but what they carried. */
  revive(id: string) { const p = this.players.get(id); if (!p || p.alive || (this.phase !== "live" && this.phase !== "planted")) return false; p.alive = true; p.hp = 100; p.armour = 0; p.hurtBy.clear(); return true; }
  /** Hurts whoever stands near the charge. The game knows where that is. */
  blast: () => void = () => {}; private settled = false;
  checkElimination() {
    if (this.settled || this.phase !== "live" && this.phase !== "planted") return;
    const alive = (t: Team) => [...this.players.values()].some((p) => p.team === t && (p.alive || this.pending(p.id))), att = this.attackers(), def = (1 - att) as Team;
    // A side that started the round empty cannot be eliminated, so short-handed and solo matches still play out.
    if (this.present[def] && !alive(def)) this.win(att, "elimination");
    else if (this.present[att] && !alive(att) && this.phase === "live") this.win(def, "elimination");
  }
  private win(team: Team, reason: WinReason) {
    const planted = this.planter; this.action = null; this.score[team]++;
    for (const p of this.players.values()) {
      const won = p.team === team;
      const pay = won ? MATCH.win : MATCH.loss[Math.min(p.lossStreak, MATCH.loss.length - 1)];
      p.lossStreak = won ? 0 : p.lossStreak + 1;
      p.credits = Math.min(MATCH.maxCredits, p.credits + pay + (planted && this.players.get(planted)?.team === p.team ? MATCH.plant : 0));
    }
    this.events.push({ type: "roundWon", team, reason });
    const [a, b] = this.score, top = Math.max(a, b), lead = Math.abs(a - b);
    const over = top >= MATCH.roundsToWin && (Math.min(a, b) < MATCH.half || lead >= MATCH.overtimeLead);
    this.set(over ? "over" : "end", MATCH.endTime);
    if (over) this.events.push({ type: "matchWon", team });
  }

  tick(dt: number) {
    if (this.dev?.credits) for (const p of this.players.values()) p.credits = MATCH.maxCredits;
    if (this.phase === "lobby" && this.selecting && (this.clock -= dt) <= 0) {
      // Whoever has not chosen gets somebody who is still free.
      for (const p of this.players.values()) if (!p.agent) AGENTS.some((a) => this.pickAgent(p.id, a.id)); this.start(); return;
    }
    if (this.phase === "lobby" || this.phase === "over") return;
    if (this.action) {
      this.action.progress += dt;
      const p = this.players.get(this.action.by)!;
      if (this.action.kind === "plant" && this.action.progress >= MATCH.plantTime) {
        this.site = this.action.site; this.planter = p.id; this.carrier = null; this.action = null; p.ult = this.ultCap(p, ULT.perPlant);
        this.events.push({ type: "planted", by: p.id, site: this.site }); this.set("planted", MATCH.chargeTime); return;
      }
      if (this.action.kind === "defuse" && this.action.progress >= MATCH.defuseTime) { this.events.push({ type: "defused", by: p.id }); this.win(p.team, "defuse"); return; }
    }
    this.clock -= dt; if (this.clock > 1e-9) return;
    if (this.phase === "buy") { this.set("live", MATCH.roundTime); this.checkElimination(); }
    else if (this.phase === "live") { if (this.action?.kind !== "plant") this.win((1 - this.attackers()) as Team, "time"); else this.clock = 0; }
    else if (this.phase === "planted") { this.settled = true; this.blast(); this.settled = false; this.win(this.attackers(), "detonation"); }
    else if (this.phase === "end") this.startRound();
  }
  drain(): MatchEvent[] { const e = this.events; this.events = []; return e; }
}
