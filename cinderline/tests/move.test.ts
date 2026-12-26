import assert from "node:assert/strict";
import { test } from "node:test";
import { MOVE } from "../shared/src/config.js";
import { Btn, Mover, speedOf } from "../shared/src/move.js";
import { at, DT, level, press } from "./helpers.js";

test("run speed, stopping, walking and crouching", async () => {
  const l = await level(); l.setBarriers(false); const m = new Mover(l), b = at(55, 88);
  for (let i = 0; i < 20; i++) m.step(b, press(i), DT);
  assert.ok(b.ground, "stands on the floor");
  for (let i = 0; i < 30; i++) m.step(b, press(i, Btn.right), DT);
  assert.ok(Math.abs(speedOf(b) - MOVE.run) < 0.05, `run ${speedOf(b)}`);
  let ticks = 0; while (speedOf(b) > 0.01 && ticks < 64) { m.step(b, press(ticks++), DT); }
  assert.ok(ticks * DT < 0.25, `stops in ${ticks * DT}`);
  for (let i = 0; i < 40; i++) m.step(b, press(i, Btn.left | Btn.walk), DT);
  assert.ok(Math.abs(speedOf(b) - MOVE.run * MOVE.walk) < 0.05);
  for (let i = 0; i < 30; i++) m.step(b, press(i, Btn.right | Btn.crouch), DT);
  assert.ok(Math.abs(speedOf(b) - MOVE.run * MOVE.crouch) < 0.05);
});

test("jump height is about 95 cm and holding the key does not repeat it", async () => {
  const l = await level(), m = new Mover(l), b = at(55, 88);
  for (let i = 0; i < 20; i++) m.step(b, press(i), DT);
  const y = b.y; let top = 0, takeoffs = 0, was: boolean = b.ground;
  for (let i = 0; i < 128; i++) { m.step(b, press(i, Btn.jump), DT); top = Math.max(top, b.y - y); if (was && !b.ground) takeoffs++; was = b.ground; }
  assert.ok(top > 0.85 && top < 1.05, `height ${top}`); assert.equal(takeoffs, 1);
});

test("closed barriers hold players in spawn", async () => {
  const l = await level(), m = new Mover(l), b = at(55, 88);
  l.setBarriers(true);
  for (let i = 0; i < 400; i++) m.step(b, press(i, Btn.right), DT);
  assert.ok(b.x < 69.5, `x ${b.x}`);
  // The spawn wall is in the way at this height, so also try the west gate directly.
  const c = at(49, 90); for (let i = 0; i < 300; i++) m.step(c, press(i, Btn.left), DT);
  assert.ok(c.x > 46.9, `x ${c.x}`);
  l.setBarriers(false); for (let i = 0; i < 64; i++) m.step(c, press(i, Btn.left), DT);
  assert.ok(c.x < 46, "opens afterwards");
});

test("the same inputs give the same path", async () => {
  const run = async () => { const l = await level(); l.setBarriers(false); const m = new Mover(l), b = at(50, 40); for (let i = 0; i < 400; i++) m.step(b, press(i, i % 90 < 60 ? Btn.forward | Btn.right : Btn.jump | Btn.left, i / 70), DT); return b; };
  assert.deepEqual(await run(), await run());
});
