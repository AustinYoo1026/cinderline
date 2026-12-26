import assert from "node:assert/strict";
import { test } from "node:test";
import { MOVE } from "../shared/src/config.js";
import { Btn, Mover, speedOf } from "../shared/src/move.js";
import { at, level, press } from "./helpers.js";

test("no tick loses speed on open floor, at any heading or tick rate", async () => {
  const l = await level(), m = new Mover(l); let short = 0, all = 0, worst = 1;
  for (const rate of [64, 128]) for (const [e, n] of [[64.5, 89], [64.1, 88.7], [64.83, 89.21]]) for (let h = 0; h < 120; h++) {
    const b = at(e, n), yaw = h * Math.PI / 60, dt = 1 / rate; // over 4 m from the spawn wall and the building edge
    for (let i = 0; i < rate / 4; i++) m.step(b, press(i), dt);
    for (let i = 0; i < rate * 0.5; i++) {
      const x = b.x, z = b.z; m.step(b, press(i, Btn.forward, yaw), dt);
      const real = Math.hypot(b.x - x, b.z - z) / dt; if (i > rate / 6) { all++; worst = Math.min(worst, real / MOVE.run); if (real < MOVE.run * 0.97) short++; }
      assert.ok(b.ground, "stays on the ground");
    }
  }
  assert.equal(short, 0, `${short} of ${all} ticks short, worst ${worst.toFixed(2)}`);
});
test("a wall stops a body but keeps speed along it", async () => {
  const l = await level(), m = new Mover(l), b = at(60, 40.95 - 3.3); l.setBarriers(false);
  // Plaza's south wall at north 37: run into it at 45 degrees.
  for (let i = 0; i < 48; i++) m.step(b, press(i, Btn.forward, Math.PI * 0.75), 1 / 64);
  assert.ok(-b.z > 37.3 && -b.z < 37.4, `north ${-b.z}`);
  assert.ok(speedOf(b) > 1 && Math.abs(b.vz) < 1, `speed ${speedOf(b)}, into wall ${b.vz}`);
});
