import assert from "node:assert/strict";
import { test } from "node:test";
import { Btn, Mover } from "../shared/src/move.js";
import { findPath } from "../shared/src/nav.js";
import { MAP } from "../shared/src/world.js";
import { at, DT, level, press } from "./helpers.js";

/** Seconds a real character took in the Unreal version: docs/vanguard/MEASUREMENTS.md of the fps project, 2026-12-23. */
const MEASURED: Record<string, number> = { DefendMid: 4.92, DefendAHeaven: 8.43, DefendBBack: 9.4, AttackMid: 10.77, DefendABack: 11.35, AttackBMarket: 17.38, AttackBMain: 17.52, AttackAMain: 17.65, AttackBAlley: 17.98, AttackAShort: 19.27 };

test("a real body runs every route in about the time measured in Unreal", async (t) => {
  const l = await level(); l.setBarriers(false); const m = new Mover(l), wrong: string[] = [];
  assert.deepEqual(Object.keys(MAP.routes).sort(), Object.keys(MEASURED).sort());
  for (const [name, route] of Object.entries(MAP.routes)) {
    const marks = (route as unknown as [string, string, [number, number][]])[2], points: [number, number][] = [marks[0]];
    for (let i = 1; i < marks.length; i++) { const leg = findPath(marks[i - 1], marks[i]); assert.ok(leg, `${name}: no way to ${marks[i]}`); points.push(...leg.slice(1)); }
    const b = at(...points[0]); let i = 1, ticks = 0;
    while (i < points.length && ticks < 64 * 40) {
      const dx = points[i][0] - b.x, dz = -points[i][1] - b.z;
      if (Math.hypot(dx, dz) < 0.3) { i++; continue; }
      m.step(b, press(ticks++, Btn.forward, Math.atan2(-dx, -dz)), DT);
    }
    const took = ticks * DT, off = took / MEASURED[name] - 1;
    t.diagnostic(`${name}: ${took.toFixed(2)} s, Unreal ${MEASURED[name]} s (${(off * 100).toFixed(1)}%)`);
    if (i < points.length) wrong.push(`${name} stuck at ${b.x.toFixed(1)}, ${(-b.z).toFixed(1)}, height ${b.y.toFixed(2)}, heading for ${points[i]}`);
    else if (Math.abs(off) > 0.08) wrong.push(`${name} is ${(off * 100).toFixed(1)}% off`);
  }
  assert.deepEqual(wrong, []);
});
