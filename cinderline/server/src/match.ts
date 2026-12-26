/** Match rules without any networking or physics: phases, economy, the charge, sides and scoring. */
import { AGENTS, ARMOUR, agent, MATCH, ULT, weapon, type Slot } from "../../shared/src/config.js";
import { applyDamage } from "../../shared/src/guns.js";

export type Team = 0 | 1;
export type Phase = "lobby" | "buy" | "live" | "planted" | "end" | "over";
export type WinReason = "elimination" | "time" | "detonation" | "defuse";
export interface Player {
  id: string; name: string; team: Team; agent: string; credits: number; hp: number; armour: number; alive: boolean;
  primary: string | null; sidearm: string; charges: Record<Slot, number>; ult: number; lossStreak: number;
  kills: number; deaths: number; assists: number; hurtBy: Map<string, number>;
}
export type MatchEvent =
  | { type: "phase"; phase: Phase } | { type: "round"; round: number; swapped: boolean }
  | { type: "kill"; by: string | null; victim: string; how: string; headshot: boolean; assists: string[] }
  | { type: "planted"; by: string; site: string } | { type: "defused"; by: string } | { type: "roundWon"; team: Team; reason: WinReason } | { type: "matchWon"; team: Team };

export class Match {
  phase: Phase = "lobby"; clock = 0; round = 0; score: [number, number] = [0, 0];
  players = new Map<string, Player>(); events: MatchEvent[] = [];
  site: string | null = null; carrier: string | null = null;
  action: { kind: "plant" | "defuse"; by: string; progress: number; site: string } | null = null;
  private defuseSaved = 0; private present: [boolean, boolean] = [false, false]; private planter: string | null = null;

  constructor(private buyTime: number = MATCH.buyTime) {}
  join(id: string, name: string, team?: Team): Player {
    if (this.players.size >= MATCH.maxPlayers) throw new Error("Match is full");
    const count = (t: Team) => [...this.players.values()].filter((p) => p.team === t).length;
    const side: Team = team ?? (count(0) <= count(1) ? 0 : 1);
    if (count(side) >= MATCH.teamSize) throw new Error("Team is full");
    const p: Player = { id, name, team: side, agent: "", credits: MATCH.startCredits, hp: 100, armour: 0, alive: false, primary: null, sidearm: "pip",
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
    if (!p || this.phase !== "lobby" || !AGENTS.some((a) => a.id === agentId)) return false;
    if ([...this.players.values()].some((q) => q !== p && q.team === p.team && q.agent === agentId)) return false;
    p.agent = agentId; return true;
  }
  start() {
    if (this.phase !== "lobby" || this.players.size === 0) return false;
    if ([...this.players.values()].some((p) => !p.agent)) return false;
    this.startRound(); return true;
  }

  /** Rounds finished so far decide sides: a swap at half time, then every round of overtime. */
  attackers(): Team {
    const done = this.score[0] + this.score[1] - (this.phase === "end" || this.phase === "over" ? 1 : 0), half = MATCH.half;
    if (done < half) return 0;
    if (done < half * 2) return 1;
    return ((done - half * 2) % 2) as Team;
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
    const p = this.players.get(id); if (!p || !p.alive || this.phase !== "buy") return false;
    const pay = (cost: number) => { if (cost > p.credits) return false; p.credits -= cost; return true; };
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

  hurt(victimId: string, by: string | null, amount: number, how: string, headshot = false) {
    const v = this.players.get(victimId), a = by ? this.players.get(by) : null;
    if (!v || !v.alive || (this.phase !== "live" && this.phase !== "planted")) return;
    if (a && a !== v && a.team === v.team) return;
    const before = v.hp + v.armour, left = applyDamage(v.hp, v.armour, amount); v.hp = left.hp; v.armour = left.armour;
    if (by && by !== victimId) v.hurtBy.set(by, (v.hurtBy.get(by) ?? 0) + before - v.hp - v.armour);
    if (v.hp > 0) return;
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

  private checkElimination() {
    if (this.phase !== "live" && this.phase !== "planted") return;
    const alive = (t: Team) => [...this.players.values()].some((p) => p.team === t && p.alive), att = this.attackers(), def = (1 - att) as Team;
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
    else if (this.phase === "planted") this.win(this.attackers(), "detonation");
    else if (this.phase === "end") this.startRound();
  }
  drain(): MatchEvent[] { const e = this.events; this.events = []; return e; }
}
