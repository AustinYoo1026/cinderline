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

/** Nothing but flat ground. */
async function field() { const { default: R } = await import("@dimforge/rapier3d-compat"), world = new R.World({ x: 0, y: 0, z: 0 }); world.createCollider(R.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0)); world.step(); return { R, world, names: new Map(), setBarriers() {} } as never; }

test("air strafing bends a jump without losing speed", async () => {
  await level(); const l = await field();
  const turn = (keys: number, rate: number) => { const m = new Mover(l), b = { ...at(0, 0), x: 0, y: 0.03, z: 0 }; for (let i = 0; i < 40; i++) m.step(b, press(i, Btn.forward), DT); let yaw = 0; m.step(b, press(41, Btn.forward | Btn.jump), DT); while (!b.ground) { yaw += rate * DT; m.step(b, press(42, keys, yaw), DT); } m.dispose(); return { way: Math.atan2(-b.vx, -b.vz), speed: speedOf(b) }; };
  const left = turn(Btn.left, 1.6), still = turn(0, 1.6);
  assert.ok(Math.abs(still.way) < 0.02, "turning the view alone changes nothing"); assert.ok(left.way > 0.7, `turned ${left.way}`); assert.ok(left.speed > MOVE.run * 0.98 && left.speed <= MOVE.run * MOVE.airMost + 1e-6, `speed ${left.speed}`);
  assert.ok(turn(Btn.right, -1.6).way < -0.7, "both ways"); assert.ok(turn(Btn.back, 0).speed < MOVE.run * 0.7, "the opposite key brakes");
});

test("no pattern of hops, keys and turning goes past the speed limit", async () => {
  await level(); const open = await field();
  const m = new Mover(open), limit = MOVE.run * MOVE.airMost + 1e-6; let best = 0;
  for (const rate of [0.5, 1, 1.6, 2.2, 3, 5]) for (const style of ["weave", "circle", "diagonal"]) {
    const b = { ...at(0, 0), x: 0, y: 0.03, z: 0 }; let yaw = 0, side = 1, hops = 0;
    // 60 seconds of perfectly timed hops.
    for (let i = 0; i < 64 * 60; i++) {
      const ready = b.ground && !b.jumpHeld; if (ready) { hops++; if (style === "weave") side = -side; } yaw += side * rate * DT;
      m.step(b, press(i, (side > 0 ? Btn.left : Btn.right) | (style === "diagonal" ? Btn.forward : 0) | (ready ? Btn.jump : 0), yaw), DT); best = Math.max(best, speedOf(b)); assert.ok(speedOf(b) <= limit, `${style} ${rate}: ${speedOf(b)}`);
    }
    assert.ok(hops > 50, `hops ${hops}`);
  }
  assert.ok(best > MOVE.run * 1.05, `strafing gains a little: ${best}`);
  // Speed from a dash is not kept by hopping either.
  const b = { ...at(0, 0), x: 0, y: 0.03, z: 0 }; for (let i = 0; i < 20; i++) m.step(b, press(i), DT); b.vx = 20; m.step(b, press(21, Btn.jump), DT); assert.ok(speedOf(b) <= limit);
});
