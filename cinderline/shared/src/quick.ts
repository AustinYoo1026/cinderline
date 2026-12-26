/** Movement abilities that start on the very input that asks for them. The server decides whether they are allowed; the client runs the same lines at once. */
import { KITS } from "./agents.js";
import { MOVE } from "./config.js";
import { Btn, push, type Body } from "./move.js";
const of = (id: string) => KITS.find((k) => k.id === id)!.abilities, KESTREL = of("kestrel"), DYNAMO = of("dynamo");
export function updraft(b: Body) { b.vy = Math.sqrt(2 * MOVE.gravity * KESTREL.Q.tune.height); b.ground = false; }
/** Along the movement keys, or forward without any. Returns how long guns stay down. */
export function stoop(b: Body, buttons: number, yaw: number): number {
  const a = KESTREL.E, on = (bit: number) => Number((buttons & bit) !== 0), side = on(Btn.right) - on(Btn.left), ahead = on(Btn.forward) - on(Btn.back) || (side === 0 ? 1 : 0), n = Math.hypot(ahead, side), sin = Math.sin(yaw), cos = Math.cos(yaw), v = a.speed / n, time = a.range / a.speed;
  push(b, { x: (side * cos - ahead * sin) * v, y: b.ground ? 0 : 0.01, z: (-side * sin - ahead * cos) * v }, time, { keep: a.tune.exit }); return time + a.recover;
}
export const canSlide = (b: Body) => b.ground && Math.hypot(b.vx, b.vz) > 1;
export function slide(b: Body): number { const t = DYNAMO.E.tune, speed = Math.hypot(b.vx, b.vz); push(b, { x: b.vx / speed * t.slideSpeed, y: 0, z: b.vz / speed * t.slideSpeed }, t.slideTime, { drag: t.slideDrag, low: t.slideTime }); return DYNAMO.E.recover; }
/** What a quick button does for an agent. Null if it means nothing to them. */
export function quick(agent: string, b: Body, buttons: number, yaw: number): number | null {
  if (b.stuck > 0 || b.drive > 0) return null; if (agent === "kestrel" && buttons & Btn.quickE) return stoop(b, buttons, yaw); if (agent === "kestrel" && buttons & Btn.quickQ) { updraft(b); return 0; } if (agent === "dynamo" && buttons & Btn.quickE && canSlide(b)) return slide(b); return null;
}
