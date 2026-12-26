/** Timed status effects per player. Rules for stacking are in shared/src/agents.ts; what an effect does is up to whoever asks. */
import { EFFECTS, type EffectId } from "../../shared/src/agents.js";

export interface Effect { ends: number; amount: number; by: string | null }
export class Effects {
  private all = new Map<string, Map<EffectId, Effect>>();
  constructor(private now: () => number) {}
  private of(id: string) { let m = this.all.get(id); if (!m) this.all.set(id, (m = new Map())); return m; }
  /** Somebody else's harm does not take hold of the warded. */
  warded(id: string, by: string | null, what: EffectId) { return by !== null && by !== id && !EFFECTS[what].good && what !== "ward" && this.has(id, "ward"); }
  add(id: string, what: EffectId, seconds: number, amount = 1, by: string | null = null): Effect {
    if (this.warded(id, by, what)) return { ends: 0, amount: 0, by };
    const rule = EFFECTS[what], old = this.get(id, what), ends = this.now() + seconds;
    const e: Effect = !old || rule.stack === "replace" ? { ends, amount, by }
      : rule.stack === "add" ? { ends: Math.max(old.ends, ends), amount: old.amount + amount, by }
      : { ends: Math.max(old.ends, ends), amount: Math.max(old.amount, amount), by: ends >= old.ends ? by : old.by };
    if (rule.cap) e.amount = Math.min(rule.cap, e.amount);
    this.of(id).set(what, e); return e;
  }
  get(id: string, what: EffectId): Effect | null { const e = this.all.get(id)?.get(what); return e && e.ends > this.now() ? e : null; }
  has(id: string, what: EffectId) { return this.get(id, what) !== null; }
  left(id: string, what: EffectId) { return Math.max(0, (this.get(id, what)?.ends ?? 0) - this.now()); }
  end(id: string, what: EffectId) { this.all.get(id)?.delete(what); }
  list(id: string) { return [...(this.all.get(id) ?? [])].filter(([, e]) => e.ends > this.now()).map(([what, e]) => ({ what, left: e.ends - this.now(), amount: e.amount })); }
  died(id: string) { const m = this.all.get(id); if (m) for (const what of [...m.keys()]) if (!EFFECTS[what].keepDead) m.delete(what); }
  forget(id: string) { this.all.delete(id); }
  reset() { this.all.clear(); }
}
