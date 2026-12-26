import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENTS, weapon, WEAPONS } from "../shared/src/config.js";
import { applyDamage, gunSpeed, hitPlayer, newGun, recoilAt, spreadOf, stepGun, traceBullet, traceShot, wallsAlong } from "../shared/src/guns.js";
import { Btn, newBody } from "../shared/src/move.js";
import { DT, level, press } from "./helpers.js";

const standing = () => ({ ...newBody(0, 0, 0), ground: true });
/** Holds or taps buttons for a while and returns the times of the shots. */
function shoot(id: string, seconds: number, o: { rate?: number; buttons?: number; tap?: boolean; endless?: boolean; aim?: number } = {}) {
  const { rate = 64, buttons = Btn.fire, tap = false, endless = true, aim = 0 } = o, gun = weapon(id), g = newGun(gun), at: number[] = []; g.equipping = 0; g.aim = aim;
  for (let i = 0; i < rate * seconds; i++) { if (endless && gun.mag) g.mag = gun.mag; const now = tap && i % 2 ? buttons & ~(Btn.fire | (gun.alt ? Btn.aim : 0)) : buttons; if (stepGun(gun, g, standing(), press(i, now), 1 / rate)) at.push(i / rate); }
  return { at, g, gun };
}
const close = (a: number, b: number, off: number, what = "") => assert.ok(Math.abs(a - b) <= off, `${what}: ${a}, expected ${b}`);
test("every trigger of every gun keeps its rate at 64 and 128 ticks", () => {
  for (const gun of WEAPONS) for (const rate of [64, 128]) for (const [name, t, buttons, aim] of [["main", gun.trigger, Btn.fire, 0], ["aimed", gun.aimedTrigger, Btn.fire | Btn.aim, 1], ["second", gun.alt?.trigger, Btn.aim, 0]] as const) {
    if (!t || t.rampRate) continue; const n = 40, { at } = shoot(gun.id, n / t.rate * 1.3 + 1, { rate, buttons, aim, tap: t.mode !== "auto" });
    const whole = t.burst ? n - n % t.burst : n; close((at[whole] - at[0]) / whole, 1 / t.rate, (t.mode === "auto" ? 1 : whole * 2) / whole / rate, `${gun.name} ${name} at ${rate}`);
  }
});
test("the Odin speeds up from 12 to 15.6 shots a second", () => { const { at } = shoot("bellows", 6); close(at[1] - at[0], 1 / 12, 1 / 64); close((at[60] - at[20]) / 40, 1 / 15.6, 0.001); });
test("semi needs a new press; the aimed Bulldog fires three per press", () => {
  assert.equal(shoot("magnate", 2).at.length, 1);
  const gun = weapon("cadence"), g = newGun(gun); g.equipping = 0; g.aim = 1; let n = 0;
  for (let i = 0; i < 64; i++) if (stepGun(gun, g, standing(), press(i, Btn.aim | (i < 2 ? Btn.fire : 0)), DT)) n++;
  assert.equal(n, 3);
});
test("a magazine counts from its credit time, shells one by one, and firing breaks shell loading off", () => {
  const reload = (id: string, mag: number, seconds: number, then = 0) => { const gun = weapon(id), g = newGun(gun); g.equipping = 0; g.mag = mag; for (let i = 0; i < seconds * 64; i++) stepGun(gun, g, standing(), press(i, i ? 0 : Btn.reload), DT); if (then) stepGun(gun, g, standing(), press(999, then), DT); return [g.mag, g.reserve, g.reloading > 0]; };
  assert.deepEqual(reload("tern", 5, 1.7), [5, 50, true]); assert.deepEqual(reload("tern", 5, 1.8), [25, 30, true]); assert.deepEqual(reload("tern", 5, 2.55), [25, 30, false]);
  assert.deepEqual(reload("gravel", 1, 1.55), [4, 7, true]); assert.deepEqual(reload("gravel", 1, 1.1, Btn.fire), [2, 8, false]);
  assert.deepEqual(reload("twinpeak", 0, 2.25), [0, 10, true]); assert.deepEqual(reload("twinpeak", 0, 2.35), [1, 9, true]); assert.deepEqual(reload("twinpeak", 0, 3.85), [2, 8, false]);
});
test("the Classic's second shot is three pellets for three rounds, fewer when short", () => {
  const gun = weapon("pip"), g = newGun(gun); g.equipping = 0; const s = stepGun(gun, g, standing(), press(1, Btn.aim), DT)!; assert.deepEqual([s.alt, s.dirs.length, g.mag], [true, 3, 9]);
  const h = newGun(gun); h.equipping = 0; h.mag = 2; assert.equal(stepGun(gun, h, standing(), press(1, Btn.aim), DT)!.dirs.length, 2); assert.equal(h.mag, 0);
});
test("the Bucky's canister hits whole up close and breaks into five further out", async () => {
  const l = await level(), gun = weapon("gravel"), g = newGun(gun); g.equipping = 0; const s = stepGun(gun, g, standing(), press(1, Btn.aim), DT)!; assert.ok(s.slug); assert.equal(s.dirs.length, 5);
  const north = { x: 0, y: 0, z: -1 }, shot = { origin: { x: 62.5, y: 1.2, z: -46 }, dirs: Array(5).fill(north), alt: true, slug: north }, foe = (n: number) => [{ id: "t", body: { ...newBody(62.5, 0, -n), ground: true } }];
  assert.deepEqual(traceShot(l, gun, shot, foe(51)).flatMap((t) => t.hits.map((h) => h.amount)), [20]); assert.deepEqual(traceShot(l, gun, shot, foe(56)).flatMap((t) => t.hits.map((h) => h.amount)), [13, 13, 13, 13, 13]);
});
test("the knife does 50, or 75 with the heavy blow, double from behind, and has a short reach", async () => {
  const l = await level(), gun = weapon("pick"), cut = (alt: boolean, gap: number, yaw: number) => traceShot(l, gun, { origin: { x: 62.5, y: 1.4, z: -50 }, dirs: [{ x: 0, y: 0, z: -1 }], alt }, [{ id: "t", yaw, body: { ...newBody(62.5, 0, -50 - gap), ground: true } }])[0].hits[0]?.amount;
  assert.equal(cut(false, 1.5, Math.PI), 50); assert.equal(cut(false, 1.5, 0), 100); assert.equal(cut(true, 1.5, Math.PI), 75); assert.equal(cut(true, 1.5, 0), 150); assert.equal(cut(false, 2.4, 0), undefined); assert.equal(cut(true, 2.1, 0), undefined);
});
test("aiming takes time, tightens the cone and slows the player", () => {
  const { g, gun } = shoot("tern", 0.07, { buttons: Btn.aim }); assert.ok(g.aim > 0 && g.aim < 0.5); const done = shoot("tern", 0.25, { buttons: Btn.aim }).g; assert.equal(done.aim, 1);
  close(spreadOf(gun, newGun(gun), standing()), 0.25, 1e-9); close(spreadOf(gun, done, standing()), 0.157, 1e-9); close(gunSpeed(gun, done, 0) * 5.4, 5.4, 1e-9); close(gunSpeed(gun, done, Btn.aim) * 5.4, 5.4 * 0.76, 1e-9); close(gunSpeed(weapon("pick"), newGun(weapon("pick")), 0) * 5.4, 6.75, 1e-9);
});
test("a spray climbs, and comes back down after a rest", () => {
  const { g, gun } = shoot("tern", 1); assert.ok(recoilAt(gun, g, standing()).up > 6); for (let i = 0; i < 64; i++) stepGun(gun, g, standing(), press(i), DT); assert.deepEqual(recoilAt(gun, g, standing()), { side: 0, up: 0 });
});
test("running and jumping cost accuracy, standing first shot is tight", () => {
  const gun = weapon("tern"), g = newGun(gun), b = standing(), still = spreadOf(gun, g, b);
  assert.ok(still < 0.3); assert.ok(spreadOf(gun, g, { ...b, vx: 5.2 }) > still + 3); assert.ok(spreadOf(gun, g, { ...b, ground: false }) > still + 8);
});
test("head, body and leg are told apart, also from above and crouched", () => {
  const b = standing(), d = { x: 0, y: 0, z: -1 }, from = (y: number) => ({ x: 0, y, z: 10 });
  assert.equal(hitPlayer(from(1.64), d, b)?.part, "head"); assert.equal(hitPlayer(from(1.2), d, b)?.part, "body"); assert.equal(hitPlayer(from(0.4), d, b)?.part, "leg");
  assert.equal(hitPlayer({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, b)?.part, "head");
  assert.equal(hitPlayer(from(1.64), d, { ...b, crouch: 1 }), null); assert.equal(hitPlayer({ x: 0.5, y: 1.2, z: 10 }, d, b), null);
});
import { RESIST, surfaceNamed } from "../shared/src/surface.js";
test("bullets pass thin cover, lose damage, and stop in thicker walls", async () => {
  const l = await level(), gun = weapon("meridian"), north = { x: 0, y: 0, z: -1 };
  // A_HeavenRailSouth: 0.3 m thick, at north 69 to 69.3, on a floor at 3 m.
  const o = { x: 78, y: 3.4, z: -66 }, target = { id: "t", body: { ...newBody(78, 3, -72), ground: true } }, walls = wallsAlong(l, o, north, 5, gun.penetration);
  assert.ok(Math.abs(walls[0].t - 3) < 0.02 && Math.abs(walls[0].exit! - 3.3) < 0.02, JSON.stringify(walls));
  const hit = traceBullet(l, gun, o, north, [target]).hits[0]; assert.equal(hit.part, "leg"); close(hit.amount, 120 * (1 - 0.6 * 0.3 * RESIST.metal / 0.5), 0.5);
  assert.equal(traceBullet(l, weapon("tern"), o, north, [target]).hits.length, 0);
  // Plaza_Screen, 0.6 m, is too thick for every gun.
  assert.equal(wallsAlong(l, { x: 55, y: 1.2, z: -54 }, north, 20, gun.penetration)[0].exit, null);
});
test("material counts: the same power goes further through wood than stone, and least through metal", async () => {
  assert.deepEqual(["A_Crates", "B_Train", "Plaza_PlanterSouth", "Bldg_00_0", "Floor_x"].map(surfaceNamed), ["wood", "metal", "stone", "stone", "stone"]);
  const l = await level(), o = { x: 78, y: 3.4, z: -66 }, north = { x: 0, y: 0, z: -1 }, w = wallsAlong(l, o, north, 5, 0.45)[0]; assert.equal(w.surface, "metal"); close(w.cost, 0.3 * RESIST.metal, 0.02);
  assert.equal(wallsAlong(l, o, north, 5, 0.35)[0].exit, null, "0.3 m of metal needs 0.39");
});
test("armour soaks its share until it is gone", () => {
  assert.deepEqual(applyDamage(100, 50, 40), { hp: 86, armour: 24 }); assert.deepEqual(applyDamage(100, 10, 100), { hp: 10, armour: 0 });
  // A gun lets 34 % past: a Vandal needs four body shots through full armour.
  let v = { hp: 100, armour: 50 }, shots = 0; const gun = weapon("tern"); while (v.hp > 0) { v = applyDamage(v.hp, v.armour, gun.damage[0].body, 1 - gun.armourPass); shots++; } assert.equal(shots, 4);
});
test("the roster is complete and its data is sane", () => {
  assert.equal(new Set(WEAPONS.map((w) => w.id)).size, 21); assert.equal(AGENTS.length, 30);
  for (const w of WEAPONS) for (const d of w.damage) assert.ok(d.head >= d.body && d.body >= d.leg, w.id);
  for (const a of AGENTS) { assert.deepEqual(Object.keys(a.abilities).sort(), ["C", "E", "Q", "X"]); assert.ok(a.abilities.X.points); }
});
