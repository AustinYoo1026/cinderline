import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENTS, weapon, WEAPONS } from "../shared/src/config.js";
import { applyDamage, hitPlayer, newGun, spreadOf, stepGun, traceBullet, wallsAlong } from "../shared/src/guns.js";
import { Btn, newBody } from "../shared/src/move.js";
import { DT, level, press } from "./helpers.js";

const standing = () => ({ ...newBody(0, 0, 0), ground: true });
test("fire rate is right at 64 and 128 ticks", () => {
  for (const id of ["tern", "loom", "wasp", "bellows"]) for (const rate of [64, 128]) {
    const gun = weapon(id), g = newGun(gun); g.equipping = 0; let n = 0;
    for (let i = 0; i < rate * 1.5; i++) if (stepGun(gun, g, standing(), press(i, Btn.fire), 1 / rate)) n++;
    assert.ok(Math.abs(n - gun.rate * 1.5) <= 1.01, `${id} at ${rate}: ${n}`);
  }
});
test("semi needs a new press, burst fires three, reload refills", () => {
  const semi = weapon("magnate"), a = newGun(semi); a.equipping = 0; let n = 0;
  for (let i = 0; i < 128; i++) if (stepGun(semi, a, standing(), press(i, Btn.fire), DT)) n++;
  assert.equal(n, 1);
  const burst = weapon("cadence"), c = newGun(burst); c.equipping = 0; n = 0;
  for (let i = 0; i < 64; i++) if (stepGun(burst, c, standing(), press(i, i < 2 ? Btn.fire : 0), DT)) n++;
  assert.equal(n, 3);
  for (let i = 0; i < 64 * 3; i++) stepGun(burst, c, standing(), press(i, i < 2 ? Btn.reload : 0), DT);
  assert.deepEqual([c.mag, c.reserve], [27, 78]);
});
test("running and jumping cost accuracy, standing first shot is tight", () => {
  const gun = weapon("tern"), g = newGun(gun), b = standing(), still = spreadOf(gun, g, b, false);
  assert.ok(still < 0.3); assert.ok(spreadOf(gun, g, { ...b, vx: 5.2 }, false) > still + 3); assert.ok(spreadOf(gun, g, { ...b, ground: false }, false) > still + 8);
});
test("head, body and leg are told apart, also from above and crouched", () => {
  const b = standing(), d = { x: 0, y: 0, z: -1 }, from = (y: number) => ({ x: 0, y, z: 10 });
  assert.equal(hitPlayer(from(1.64), d, b)?.part, "head"); assert.equal(hitPlayer(from(1.2), d, b)?.part, "body"); assert.equal(hitPlayer(from(0.4), d, b)?.part, "leg");
  assert.equal(hitPlayer({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, b)?.part, "head");
  assert.equal(hitPlayer(from(1.64), d, { ...b, crouch: 1 }), null); assert.equal(hitPlayer({ x: 0.5, y: 1.2, z: 10 }, d, b), null);
});
test("bullets pass thin cover, lose damage, and stop in buildings", async () => {
  const l = await level(), gun = weapon("meridian"), pistol = weapon("pip");
  // Plaza_Screen: 0.6 m thick, at north 57 to 57.6.
  const o = { x: 55, y: 1.2, z: -54 }, d = { x: 0, y: 0, z: -1 }, target = { id: "t", body: { ...newBody(55, 0, -59.5), ground: true } };
  const walls = wallsAlong(l, o, d, 20, gun.penetration);
  assert.ok(Math.abs(walls[0].t - 3) < 0.02 && Math.abs(walls[0].exit! - 3.6) < 0.02, JSON.stringify(walls));
  const hit = traceBullet(l, gun, o, d, [target]).hits[0];
  assert.ok(hit && hit.amount < 155 * 0.8 && hit.amount > 20, JSON.stringify(hit));
  assert.equal(traceBullet(l, pistol, o, d, [target]).hits.length, 0);
});
test("armour soaks its share until it is gone", () => {
  assert.deepEqual(applyDamage(100, 50, 40), { hp: 86, armour: 24 }); assert.deepEqual(applyDamage(100, 10, 100), { hp: 10, armour: 0 });
});
test("the roster is complete and its data is sane", () => {
  assert.equal(new Set(WEAPONS.map((w) => w.id)).size, 21); assert.equal(AGENTS.length, 7);
  for (const w of WEAPONS) for (const d of w.damage) assert.ok(d.head >= d.body && d.body >= d.leg, w.id);
  for (const a of AGENTS) { assert.deepEqual(Object.keys(a.abilities).sort(), ["C", "E", "Q", "X"]); assert.ok(a.abilities.X.points); }
});
