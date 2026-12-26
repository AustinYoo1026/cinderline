import assert from "node:assert/strict";
import { test } from "node:test";
import { EFFECTS, KITS } from "../shared/src/agents.js";
import { weapon } from "../shared/src/config.js";
import { gunSpeed, newGun } from "../shared/src/guns.js";
import { Btn, Mover, push, speedOf } from "../shared/src/move.js";
import { decodeSnapshot, encodeSnapshot } from "../shared/src/protocol.js";
import { quick } from "../shared/src/quick.js";
import { aimSpot, roomFor, standSpot } from "../shared/src/targeting.js";
import { drag } from "../server/src/kits/cairn.js";
import { Effects } from "../server/src/effects.js";
import RAPIER from "@dimforge/rapier3d-compat";
import { Game } from "../server/src/game.js";
import { newBody } from "../shared/src/move.js";
import type { Slot } from "../shared/src/agents.js";
import { heightAt } from "../shared/src/world.js";
import { at, DT, level, press } from "./helpers.js";

test("thirty kits with four abilities each, all names different, and sane numbers", () => {
  assert.deepEqual(KITS.slice(0, 5).map((k) => k.id), ["cairn", "dynamo", "kestrel", "wick", "hollow"]); assert.equal(KITS.length, 30); assert.equal(new Set(KITS.map((k) => k.id)).size, 30);
  const all = KITS.flatMap((k) => Object.values(k.abilities)); assert.equal(new Set(KITS.slice(0, 5).flatMap((k) => Object.values(k.abilities)).map((a) => a.kind)).size, 20); assert.equal(new Set(all.map((a) => a.id)).size, 120); assert.equal(new Set(all.map((a) => a.name)).size, 120, "the client finds an ability by its name");
  for (const k of KITS) for (const [slot, a] of Object.entries(k.abilities)) {
    assert.equal(a.key, slot); assert.equal(slot === "X", a.points !== undefined, a.id); assert.ok(a.charges >= 1 && a.cast >= 0 && a.moveScale > 0, a.id);
    assert.ok(a.cancel.includes("roundEnd"), `${a.id} must not outlive its round`); if (!a.usableDead) assert.ok(a.cancel.includes("death"), a.id);
  }
  for (const e of Object.values(EFFECTS)) if (e.stack === "add") assert.ok(e.cap);
});

test("a forced dash covers its distance, stops at walls and is the same after a packet", async () => {
  const l = await level(), m = new Mover(l); l.setBarriers(false);
  const b = at(62.5, 47); for (let i = 0; i < 10; i++) m.step(b, press(i), DT); const z = b.z; push(b, { x: 0, y: 0, z: -32 }, 10 / 32, { keep: 0.3 });
  for (let i = 0; i < 20; i++) m.step(b, press(i), DT); assert.ok(Math.abs(z - b.z - 10) < 0.6, `went ${z - b.z}`); assert.equal(b.drive, 0); assert.ok(speedOf(b) < 10);
  const w = at(60, 38); for (let i = 0; i < 10; i++) m.step(w, press(i), DT); push(w, { x: 0, y: 0, z: 60 }, 0.5); for (let i = 0; i < 32; i++) m.step(w, press(i), DT); assert.ok(-w.z > 37.3, `stopped at ${-w.z}`);
  const c = at(62.5, 47); push(c, { x: 0, y: 0, z: -32 }, 0.3, { drag: 7, low: 0.3 }); const g = newGun(weapon("pip")), r = decodeSnapshot(encodeSnapshot({ time: 1, ack: 1, own: { body: c, gun: g, slot: 1 }, others: [] })).own.body;
  for (let i = 0; i < 25; i++) { m.step(c, press(i), DT); } for (let i = 0; i < 25; i++) m.step(r, press(i), DT); assert.ok(Math.abs(c.z - r.z) < 0.01 && c.crouch > 0.3);
});
test("a glide caps the fall only while jump is held", async () => {
  const l = await level(), m = new Mover(l), fall = (glide: number, held: number) => { const b = at(62.5, 47); b.y += 5; b.glide = glide; let n = 0; while (!b.ground && n < 400) m.step(b, press(n++, held), DT); return n * DT; };
  assert.ok(fall(2.2, Btn.jump) > 1.9); assert.ok(fall(2.2, 0) < 0.9); assert.ok(fall(0, Btn.jump) < 0.9);
});
test("effects stack by their rule, expire, and clear on death except where told", () => {
  let t = 0; const e = new Effects(() => t); e.add("a", "blind", 2); e.add("a", "blind", 1); assert.equal(e.left("a", "blind"), 2);
  e.add("a", "decay", 2, 60); assert.equal(e.add("a", "decay", 1, 60).amount, 90); e.add("a", "jammed", 9); t = 1; e.died("a"); assert.deepEqual(e.list("a").map((x) => x.what), ["jammed"]);
  t = 10; assert.ok(!e.has("a", "jammed")); e.add("a", "haste", 5); e.reset(); assert.deepEqual(e.list("a"), []);
});

await RAPIER.init();
/** a plays `who`; b stands north of a, facing south; c waits in spawn, so that a kill does not end the round. */
function duel(who: string, gap = 6) {
  const g = new Game(RAPIER); g.join("a", "A", 0); g.join("b", "B", 1); g.join("c", "C", 1); const [y, z] = ["cairn", "dynamo", "hollow"].filter((x) => x !== who); g.match.pickAgent("c", y); g.match.pickAgent("a", who); g.match.pickAgent("b", z); assert.ok(g.match.start()); g.tick(); g.match.clock = 0; g.tick(); assert.equal(g.match.phase, "live");
  const p = g.match.players.get("a")!, q = g.match.players.get("b")!, k = KITS.find((x) => x.id === who)!, A = g.actors.get("a")!, B = g.actors.get("b")!, seq = { a: 1, b: 1 }; p.charges = { C: k.abilities.C.charges, Q: k.abilities.Q.charges, E: k.abilities.E.charges, X: 0 }; p.ult = k.abilities.X.points!;
  const put = (x: typeof A, e: number, n: number, yaw = 0, pitch = 0) => { x.body = { ...newBody(e, heightAt(e, n)! + 0.03, -n), ground: true }; x.yaw = yaw; x.pitch = pitch; x.past = []; };
  const wait = (s: number, o: { a?: number; b?: number } = {}) => { for (let i = 0; i < Math.round(s * 64); i++) { for (const id of ["a", "b"] as const) { const x = g.actors.get(id)!; g.receive(id, [{ seq: seq[id]++, buttons: o[id] ?? 0, yaw: x.yaw, pitch: x.pitch, slot: 1, view: 1e9 }]); } g.tick(); } };
  put(A, 62.5, 47); put(B, 62.5, 47 + gap, Math.PI); wait(0.1);
  return { g, p, q, A, B, put, wait, kits: g.abilities.kits, cast: (slot: Slot, o: object = {}) => { const ok = g.abilities.cast("a", { slot, yaw: A.yaw, pitch: A.pitch, ...o }), k = g.abilities.kits; return ok && (!k.of("a").ready || k.release(A)); } };
}
test("Kestrel: updraft lifts five metres and holding jump glides down", () => { const d = duel("kestrel"); d.put(d.A, 62.5, 50); const y = d.A.body.y; assert.ok(d.cast("Q")); let top = 0; for (let i = 0; i < 70; i++) { d.wait(1 / 64); top = Math.max(top, d.A.body.y - y); } assert.ok(Math.abs(top - 5) < 0.3, `rose ${top}`); d.wait(0.5, { a: Btn.jump }); assert.ok(d.A.body.vy >= -2.21, `falls at ${d.A.body.vy}`); assert.ok(!d.cast("Q"), "one charge"); });
test("Kestrel: the dash is readied, follows the movement keys, holds fire, and returns after two kills", () => {
  const d = duel("kestrel", 14), z = d.A.body.z; assert.ok(d.cast("E")); assert.equal(d.p.charges.E, 0); d.wait(0.1); assert.ok(Math.abs(d.A.body.z - z) < 0.01, "only readied"); d.A.guns[1]!.equipping = 0; const mag = d.A.guns[1]!.mag; assert.ok(d.cast("E")); d.wait(0.31, { a: Btn.fire }); assert.ok(Math.abs(z - d.A.body.z - 10) < 0.8, `went ${z - d.A.body.z}`); assert.equal(d.A.guns[1]!.mag, mag);
  const s = duel("kestrel", 14); const x = s.A.body.x; s.cast("E"); s.wait(0.05, { a: Btn.left }); s.cast("E"); s.wait(0.15); assert.ok(x - s.A.body.x > 3, "sideways"); s.g.abilities.onKill("a"); s.g.abilities.onKill("a"); assert.equal(s.p.charges.E, 1);
});
test("Kestrel: the puff is steered while held and is gone after 2.5 s", () => { const d = duel("kestrel", 14); d.cast("C"); d.wait(0.3, { a: Btn.ability }); d.A.yaw = Math.PI / 2; const x = d.kits.things[0].x; d.wait(0.1, { a: Btn.ability }); assert.ok(d.kits.things[0].x < x - 1, "turned"); d.wait(1.2); assert.equal(d.kits.things[0].kind, "smoke"); d.wait(2.6); assert.equal(d.kits.things.length, 0); });
test("Kestrel: blades hit in the air, a kill refills, a fan does not, and misses can be called back once", () => {
  const d = duel("kestrel"), left = () => d.kits.running("a", "talons")?.n.left; d.A.pitch = -0.08; assert.ok(d.cast("X")); d.wait(0.6); assert.equal(left(), 5); const tap = (b: number) => { d.wait(1 / 64, { a: b }); d.wait(0.4); };
  tap(Btn.fire); assert.equal(d.q.hp, 50); assert.equal(left(), 4); assert.equal(d.A.guns[1]!.mag, 12, "the gun stays silent"); tap(Btn.fire); assert.ok(!d.q.alive); assert.equal(left(), 5, "refilled");
  const m = duel("kestrel"); m.put(m.B, 48, 50); m.cast("X"); m.wait(0.6); m.A.yaw = 0.02; m.wait(1 / 64, { a: Btn.fire }); m.wait(0.4); const n = m.kits.running("a", "talons")!.n; assert.equal(n.left, 4); assert.equal(m.kits.things.filter((e) => e.kind === "blade").length, 1); assert.ok(m.cast("X")); m.wait(2.5); assert.equal(n.left, 5, "came back"); assert.equal(m.kits.things.length, 0);
  m.wait(1 / 64, { a: Btn.aim }); m.wait(0.5); assert.equal(m.kits.running("a", "talons"), undefined, "nothing left to call"); assert.equal(m.p.ult, 0);
});
test("Kestrel: a readied dash survives other casts and works with blades out", () => { const d = duel("kestrel", 14); d.cast("E"); d.cast("X"); d.wait(0.6); d.cast("Q"); d.wait(0.1); assert.ok(d.kits.running("a", "stoop") && d.kits.running("a", "talons")); const z = d.A.body.z; assert.ok(d.cast("E")); d.wait(0.31); assert.ok(z - d.A.body.z > 8); assert.ok(d.kits.running("a", "talons")); assert.ok(!d.cast("X"), "no blades to call"); });
test("Dynamo: rails run forward, stop at solid things, never exceed their range, and fade", () => {
  const d = duel("dynamo", 14); assert.ok(d.cast("C")); d.wait(1.8); const rails = d.kits.things.filter((e) => e.kind === "rail"), side = (right: boolean) => rails.filter((e) => (e.x > 62.5) === right).reduce((n, e) => n + e.len, 0);
  assert.ok(side(true) > 8 && side(true) <= 35.01, `right ${side(true)}`); assert.ok(side(false) < 3, `the bench stops the left one, ${side(false)}`); d.wait(5); assert.equal(d.kits.things.length, 0);
});
test("Dynamo: the spark warns, then concusses where it lands, twice", () => {
  const d = duel("dynamo"); d.A.pitch = -0.27; assert.ok(d.cast("Q")); let zones = new Set<number>(), early = false;
  for (let i = 0; i < 64 * 4; i++) { d.wait(1 / 64); for (const e of d.kits.things) if (e.kind === "shock") { if (!zones.size) early = d.kits.effects.has("b", "concuss"); zones.add(e.id); } if (i === 85) { assert.ok(d.kits.effects.has("b", "concuss")); assert.ok(d.B.body.scale < 1); assert.ok(d.g.abilities.status("b").concussed > 0); } }
  assert.equal(zones.size, 2); assert.ok(!early, "warned first"); d.wait(2.6); assert.ok(!d.kits.effects.has("b", "concuss")); assert.equal(d.B.body.scale, 1); assert.equal(d.q.hp, 100);
});
test("Dynamo: sprint is faster, runs on battery, holds fire, and a slide spends the charge", () => {
  const run = (sprint: boolean) => { const d = duel("dynamo", 14); d.put(d.A, 62.5, 47); const z = d.A.body.z; if (sprint) assert.ok(d.cast("E")); d.wait(0.8, { a: Btn.forward }); return z - d.A.body.z; }, plain = run(false), fast = run(true); assert.ok(fast / plain > 1.3, `${fast} against ${plain}`);
  const d = duel("dynamo", 14), mag = d.A.guns[1]!.mag; d.cast("E"); assert.equal(d.p.charges.E, 1, "sprinting is free"); d.wait(0.3, { a: Btn.forward | Btn.fire }); assert.equal(d.A.guns[1]!.mag, mag); assert.ok(d.kits.meter("a") < 98);
  d.wait(1 / 64, { a: Btn.forward | Btn.aim }); assert.equal(d.p.charges.E, 0); d.wait(0.2, { a: Btn.forward }); assert.ok(d.A.body.crouch > 0.5, "low"); assert.ok(speedOf(d.A.body) > 8); assert.equal(d.kits.running("a", "sprint"), undefined); d.wait(1.5); assert.ok(d.A.body.crouch < 0.1);
  const e = duel("dynamo", 14); e.cast("E"); e.kits.draw("a", 95); e.wait(0.6, { a: Btn.forward }); assert.equal(e.kits.running("a", "sprint"), undefined, "empty"); e.wait(3); assert.ok(e.kits.meter("a") > 15, "recharges"); assert.ok(e.cast("E")); assert.ok(e.cast("E"), "again ends it"); assert.equal(e.kits.running("a", "sprint"), undefined);
});
test("Dynamo: sliding across an own rail charges the battery once", () => { const d = duel("dynamo", 14); d.cast("C"); d.wait(1); d.kits.draw("a", 60); const m = d.kits.meter("a"); push(d.A.body, { x: 11, y: 0, z: 0 }, 0.4, { low: 0.4 }); d.wait(0.5); assert.ok(Math.abs(d.kits.meter("a") - m - 25) < 1, `${m} to ${d.kits.meter("a")}`); });
test("Dynamo: the arc burns while held, works on the run, a kill recharges, and it ends when empty", () => {
  const d = duel("dynamo"); d.A.pitch = -0.08; assert.ok(d.cast("X")); d.wait(0.65); assert.equal(d.q.hp, 100); d.wait(0.25, { a: Btn.fire }); assert.ok(d.q.hp < 100 && d.q.hp > 0, `hp ${d.q.hp}`); assert.equal(d.kits.things.filter((e) => e.kind === "arc").length, 1); d.kits.draw("a", 50); d.wait(1, { a: Btn.fire }); assert.ok(!d.q.alive); assert.ok(d.kits.meter("a") > 85);
  d.wait(0.1); assert.equal(d.kits.things.filter((e) => e.kind === "arc").length, 0); assert.ok(d.cast("E"), "sprint works with it"); d.wait(0.2, { a: Btn.forward }); assert.ok(d.A.body.scale > 1.4); d.kits.draw("a", 99); d.wait(0.6); assert.equal(d.kits.running("a", "beam"), undefined);
});
const T = 1 / 64;
test("Cairn: Flow winds up, hurls to its anchor, hangs first in the air, and stops at walls", () => {
  const d = duel("cairn", 14), z = d.A.body.z; assert.ok(d.cast("C")); d.wait(0.3); assert.ok(Math.abs(d.A.body.z - z) < 0.05, "windup"); d.wait(0.8); const went = z - d.A.body.z; assert.ok(went > 9 && went < 12.6, `went ${went}`);
  const u = duel("cairn", 14); u.A.body.y += 3; u.A.body.ground = false; u.A.pitch = 0.6; const y = u.A.body.y; u.cast("C"); u.wait(0.3); assert.ok(Math.abs(u.A.body.y - y) < 0.15, `hangs, ${u.A.body.y - y}`); u.wait(0.5); assert.ok(u.A.body.y > y + 3, "upwards");
  const w = duel("cairn", 14); w.put(w.A, 62.5, 47, Math.PI); w.cast("C"); w.wait(1.2); assert.ok(-w.A.body.z > 45, "the kiosk stops it");
});
test("Cairn: Flow ends at its anchor and never goes past it, also from a run and in the air", () => {
  for (const [name, air, keys, pitch] of [["standing", 0, 0, 0], ["running", 0, Btn.forward, 0], ["airborne", 3, 0, 0.35], ["airborne and holding forward", 3, Btn.forward, 0.2]] as const) {
    const d = duel("cairn", 14), b = d.A.body; if (air) { b.y += air; b.ground = false; } d.A.pitch = pitch; if (keys) d.wait(0.2, { a: keys }); assert.ok(d.cast("C"));
    const to = { ...d.kits.things.find((e) => e.kind === "anchor")! }; let past = 0, near = Infinity;
    for (let i = 0; i < 64 && d.kits.running("a", "flow"); i++) { d.wait(T, { a: keys }); past = Math.max(past, to.z - b.z); near = Math.min(near, Math.hypot(b.x - to.x, b.y + 1.6 - to.y, b.z - to.z)); }
    assert.ok(past < 0.05, `${name}: ${past.toFixed(2)} m past the anchor`); assert.ok(near < 0.45, `${name}: came within ${near.toFixed(2)} m`); assert.ok(Math.hypot(b.vx, b.vz) < 0.5, `${name}: still moving ${Math.hypot(b.vx, b.vz)}`);
  }
});
test("Cairn: burst charges leave waystones, two at most, and Pull Line reaches one from twice as far", () => {
  const d = duel("cairn", 14), stones = () => d.kits.things.filter((e) => e.kind === "waystone"); d.put(d.B, 55, 90); d.put(d.A, 48, 39); d.A.yaw = -Math.PI / 2;
  d.kits.spawn({ kits: d.kits, a: d.A, p: d.p, kit: KITS[0], ability: KITS[0].abilities.Q, hands: d.kits.of("a"), cast: { slot: "Q", yaw: 0, pitch: 0 } }, "waystone", { x: 65, y: 1.6, z: -39 }, { ends: Infinity });
  const x = d.A.body.x; assert.ok(d.cast("C")); assert.equal(stones().length, 0, "used up"); d.wait(1.4); assert.ok(d.A.body.x - x > 15.5 && d.A.body.x < 65.1, `went ${d.A.body.x - x}`);
  const f = duel("cairn", 14); f.A.pitch = 0.3; for (let i = 0; i < 3; i++) { f.p.charges.Q = 2; f.cast("Q"); f.wait(0.35); f.wait(T, { a: Btn.fire }); f.wait(1.8); } assert.equal(f.kits.things.filter((e) => e.kind === "waystone").length, 2);
});
test("Cairn: Flashbulb is thrown by fire, turned by Q once, and blinds by facing", () => {
  const d = duel("cairn", 14); assert.ok(d.cast("Q")); d.wait(0.35); assert.equal(d.p.charges.Q, 2, "only in hand"); d.wait(T, { a: Btn.fire }); assert.equal(d.p.charges.Q, 1); d.wait(0.1); const e = d.kits.things.find((x) => x.kind === "flashbulb")!; d.A.yaw = Math.PI / 2; assert.ok(d.cast("Q")); assert.ok(e.vx < -15); d.A.yaw = 0; d.cast("Q"); assert.ok(e.vx < -15, "once only"); assert.equal(d.A.guns[1]!.mag, 12);
  for (const [yaw, blind] of [[Math.PI, true], [0, false]] as const) { const f = duel("cairn", 14); f.B.yaw = yaw; f.A.pitch = -0.2; f.cast("Q"); f.wait(0.35); f.wait(T, { a: Btn.aim }); const hung = f.kits.things.find((x) => x.kind === "flashbulb")!; f.wait(0.5); assert.ok(hung.still, "hangs and waits"); assert.ok(f.cast("Q")); let most = 0; for (let i = 0; i < 100; i++) { f.wait(T); most = Math.max(most, f.g.abilities.status("b").blind); } assert.equal(most > 0.5, blind, `blind ${most}`); assert.ok(most <= 2); }
});
test("Cairn: Displacement drags everyone in, a wall concusses, and it returns after two kills", () => {
  const d = duel("cairn", 12); d.cast("E"); d.wait(0.45); d.A.pitch = -0.02; d.wait(T, { a: Btn.fire }); assert.equal(d.p.charges.E, 0); let pulled = 0; const x = d.B.body.x, z = d.B.body.z; for (let i = 0; i < 130; i++) { d.wait(T); pulled = Math.max(pulled, Math.hypot(d.B.body.x - x, d.B.body.z - z)); } assert.ok(pulled > 0.3, `pulled ${pulled}`);
  const w = duel("cairn", 14); w.put(w.A, 62.5, 47.5); const u = { kits: w.kits, a: w.A, p: w.p, kit: KITS[0], ability: KITS[0].abilities.E, hands: w.kits.of("a"), cast: { slot: "E" as const, yaw: 0, pitch: 0 } }; w.put(w.B, 62.5, 46.2); drag(u, { x: 62.5, y: 1, z: -44 }, new Set(["b"])); w.wait(0.4); assert.ok(w.kits.effects.has("b", "concuss"), "hit the kiosk"); assert.ok(-w.B.body.z > 45.1, "not through it");
  d.g.abilities.onKill("a"); d.g.abilities.onKill("a"); assert.equal(d.p.charges.E, 1);
});
test("Cairn: Suspension follows the aim, goes off on demand, holds three seconds, then lets go", () => {
  const d = duel("cairn", 14); d.cast("X"); d.wait(0.75); assert.ok(d.p.ult > 0, "not yet spent"); d.wait(T, { a: Btn.fire }); assert.equal(d.p.ult, 0); const e = d.kits.things.find((x) => x.kind === "suspension")!; d.A.yaw = 0.5; d.wait(0.1); assert.ok(e.vx < -2); d.A.yaw = 0; d.wait(0.9); assert.ok(d.cast("X")); const y = d.B.body.y, x = d.B.body.x;
  d.wait(1, { b: Btn.left | Btn.fire }); assert.ok(d.B.body.y > y + 1.3 && d.B.body.y < y + 1.8, `lifted ${d.B.body.y - y}`); assert.equal(d.B.body.x, x); assert.equal(d.B.guns[1]!.mag, 12, "cannot shoot"); d.wait(1.9); assert.ok(d.B.body.stuck > 0); d.wait(1.5, { b: Btn.left }); assert.ok(d.B.body.x !== x && d.B.body.y < y + 0.5);
});
test("Cairn: Telekinesis fetches what is in plain sight only", () => { const d = duel("cairn"); d.g.match.carrier = null; d.g.charge = { x: 62.5, y: 0, z: -56, planted: false }; assert.ok(d.g.abilities.fetch("a")); assert.equal(d.g.match.carrier, "a"); const e = duel("cairn"); e.g.match.carrier = null; e.g.charge = { x: 62.5, y: 0, z: -40, planted: false }; assert.ok(!e.g.abilities.fetch("a"), "kiosk between"); const f = duel("kestrel"); f.g.match.carrier = null; f.g.charge = { x: 62.5, y: 0, z: -52, planted: false }; assert.ok(!f.g.abilities.fetch("a")); });
test("an equipped charge goes away with a weapon swap and costs nothing", () => { const d = duel("cairn"); d.cast("Q"); d.wait(0.4); assert.ok(d.kits.running("a", "flashbulb")); d.g.receive("a", [{ seq: 900, buttons: 0, yaw: 0, pitch: 0, slot: 2, view: 0 }]); d.g.tick(); assert.equal(d.kits.running("a", "flashbulb"), undefined); assert.equal(d.p.charges.Q, 2); });
test("Hollow: Short Toll steps to a checked spot after a channel, and an echo walks on", () => {
  const d = duel("hollow", 14); d.put(d.A, 62.5, 47); d.A.pitch = -0.2; assert.ok(d.cast("C")); d.wait(0.1); assert.equal(d.p.charges.C, 2); const z = d.A.body.z; d.wait(T, { a: Btn.fire }); assert.equal(d.p.charges.C, 1); d.wait(0.8, { a: Btn.forward }); assert.ok(Math.abs(d.A.body.z - z) < 0.2, "rooted"); d.wait(0.3); assert.ok(z - d.A.body.z > 5, `went ${z - d.A.body.z}`); assert.ok(d.kits.things.some((e) => e.kind === "echo")); assert.ok(d.A.guns[1]!.equipping > 0.3); d.wait(3.2); assert.equal(d.kits.things.length, 0);
});
test("teleport spots are never inside or on top of forbidden places", () => {
  const { level: l } = duel("hollow").g; let good = 0; for (let e = -10; e <= 130; e += 2.3) for (let n = -10; n <= 130; n += 2.3) { const s = standSpot(l, e, -n); if (!s) continue; good++; assert.ok(roomFor(l, s)); assert.ok(heightAt(e, n) !== null); } assert.ok(good > 200, `${good} spots`);
  assert.equal(standSpot(l, 54, -47), null, "inside the beacon"); assert.equal(standSpot(l, -500, 0), null); assert.equal(aimSpot(l, { x: 62.5, y: 1.6, z: -47 }, { x: 0, y: 1, z: 0 }, 15), null, "the sky");
});
test("Hollow: the knell passes walls and dims everyone on its way", () => { const d = duel("hollow"); d.put(d.A, 62.5, 40); d.put(d.B, 62.5, 50); d.cast("Q"); d.wait(1.6); assert.ok(d.kits.effects.has("b", "nearsight") && d.kits.effects.has("b", "deafen"), "through the kiosk"); assert.ok(!d.kits.effects.has("a", "nearsight")); d.wait(3); assert.ok(!d.kits.effects.has("b", "nearsight")); });
test("Hollow: jars go to a chosen height, return over time, and refuse bad places", () => { const d = duel("hollow"); assert.ok(!d.cast("E", { target: { x: 500, z: 0, y: 1 } })); assert.ok(!d.cast("E", { target: { x: 60, z: -60, y: 60 } })); assert.ok(d.cast("E", { target: { x: 60, z: -60, y: 6 } })); d.wait(1.5); const s = d.kits.things.find((e) => e.kind === "smoke")!; assert.equal(s.y, 6); assert.equal(d.p.charges.E, 1); d.cast("E", { target: { x: 66, z: -60, y: 6 }, alt: true }); d.wait(1.5); assert.ok(d.kits.things.some((e) => e.kind === "smoke" && e.y < 3), "settled"); d.wait(39); assert.ok(d.p.charges.E >= 1, "refilled"); assert.equal(d.kits.things.length, 0); });
test("Hollow: Last Peal crosses the map, jams enemy maps, and breaks with its image or on request", () => {
  const go = () => { const d = duel("hollow"); d.put(d.B, 62.5, 60); assert.ok(!d.cast("X", { target: { x: 54, z: -47 } })); assert.ok(d.cast("X", { target: { x: 62.5, z: -54 } })); d.wait(1.1); return d; };
  const d = go(), z = d.A.body.z; assert.ok(d.kits.effects.has("b", "jammed")); assert.ok(!d.kits.effects.has("a", "jammed")); assert.ok(Math.abs(d.A.body.z - z) < 0.1); d.wait(3); assert.ok(Math.abs(d.A.body.z + 54) < 0.3); assert.equal(d.kits.running("a", "peal"), undefined);
  const b = go(); for (let i = 0; i < 3; i++) b.g.abilities.shot({ x: 62.5, y: 1.2, z: -58 }, { x: 0, y: 0, z: 1 }, 20, 30, "a"); assert.ok(b.kits.running("a", "peal"), "own shots pass"); for (let i = 0; i < 2; i++) b.g.abilities.shot({ x: 62.5, y: 1.2, z: -58 }, { x: 0, y: 0, z: 1 }, 20, 30, "b"); assert.equal(b.kits.running("a", "peal"), undefined); b.wait(3.5); assert.ok(Math.abs(b.A.body.z + 47) < 0.3, "stayed");
  const c = go(); assert.ok(c.cast("X")); assert.ok(!c.kits.things.some((e) => e.kind === "image")); c.wait(3); assert.ok(Math.abs(c.A.body.z + 47) < 0.3); assert.equal(c.p.ult, 0);
});
test("Wick: Ember Share needs a recent kill or assist, and borrowed health soaks damage, then goes", () => {
  const d = duel("wick"); assert.ok(!d.cast("C")); d.g.damage("b", "a", 999, "Test"); d.wait(0.1); assert.ok(d.cast("C")); d.wait(1.3); const extra = d.kits.effects.get("a", "overheal")!; assert.ok(extra.amount > 95 && extra.amount <= 100, `${extra.amount}`); d.wait(0.1); assert.ok(d.A.body.scale > 1.1);
  d.g.damage("a", "c", 60, "Test"); assert.equal(d.p.hp, 100); d.g.damage("a", "c", 60, "Test"); assert.ok(d.p.hp > 70 && d.p.hp < 85, `${d.p.hp}`); d.wait(3); assert.equal(d.A.body.scale, 1); const e = duel("wick"); e.g.damage("b", "a", 999, "Test"); e.wait(0.1); e.cast("C"); e.wait(10); assert.ok(!e.kits.effects.has("a", "overheal")); assert.equal(e.p.hp, 100);
});
test("Wick: Gutter withers without killing, lowers what a hit must do, and wears off", () => {
  const d = duel("wick", 9); d.A.pitch = 0.1; d.q.hp = 40; assert.ok(d.cast("Q")); d.wait(1.4); assert.ok(d.kits.withered("b") > 80, `${d.kits.withered("b")}`); assert.ok(d.q.alive); assert.equal(d.q.hp, 40); d.g.damage("b", "a", 2, "Test"); assert.ok(!d.q.alive, "two damage is enough");
  const e = duel("wick", 9); e.A.pitch = 0.1; e.cast("Q"); e.wait(1.4); e.g.damage("b", "a", 5, "Test"); assert.ok(e.q.alive && e.q.hp === 95); e.wait(5); assert.equal(e.kits.withered("b"), 0); e.g.damage("b", "a", 90, "Test"); assert.ok(e.q.alive);
});
test("Wick: Snuff works after death, around the place of death, until the round ends", () => {
  const d = duel("wick"); d.g.join("d", "D", 0); d.g.match.players.get("d")!.alive = true; d.p.charges.E = 0; d.g.damage("a", "b", 999, "Test"); assert.ok(!d.p.alive); assert.equal(d.g.match.phase, "live"); assert.ok(!d.cast("Q")); assert.ok(!d.cast("E", { target: { x: 62.5, z: 20 } }), "too far"); assert.ok(d.cast("E", { target: { x: 62.5, z: -50 } })); d.wait(1.3); assert.ok(d.kits.things.some((e) => e.kind === "smoke" && e.r === 4)); d.p.charges.E = 1; d.g.match.phase = "end"; assert.ok(!d.cast("E", { target: { x: 62.5, z: -50 } }));
});
/** Wick plants a lantern, walks off and falls. */
const fallen = () => { const d = duel("wick", 12); d.A.pitch = -0.6; assert.ok(d.cast("X")); d.wait(1); const l = d.kits.lantern("a")!; assert.ok(l); assert.equal(d.p.ult, 0); d.put(d.A, 62.5, 54); d.wait(0.1); d.g.damage("a", "b", 999, "Test"); assert.ok(!d.p.alive); return { ...d, l }; };
test("Wick: the lantern brings them back, helpless at first; a kill keeps them, the clock takes them", () => {
  const d = fallen(); d.wait(1); assert.equal(d.g.match.phase, "live", "the round waits for them"); const { x, z } = d.l; assert.ok(d.cast("X")); d.wait(0.1); assert.ok(d.p.alive); assert.ok(Math.hypot(d.A.body.x - x, d.A.body.z - z) < 0.3); d.g.damage("a", "b", 50, "Test"); assert.equal(d.p.hp, 100, "untouchable"); const mag = d.A.guns[1]!.mag; d.wait(0.5, { a: Btn.fire }); assert.equal(d.A.guns[1]!.mag, mag); const z2 = d.A.body.z; d.wait(0.5, { a: Btn.forward }); assert.ok(Math.abs(d.A.body.z - z2) > 1, "can move"); d.wait(1); d.g.damage("a", "b", 20, "Test"); assert.equal(d.p.hp, 80);
  d.g.damage("b", "a", 999, "Test"); d.wait(14); assert.ok(d.p.alive); const t = fallen(); t.cast("X"); t.wait(13.5); assert.ok(t.p.alive); t.wait(0.8); assert.ok(!t.p.alive); assert.equal(t.g.match.phase, "end"); assert.ok(!t.cast("X"));
});
test("Wick: no lantern, a broken one, or waiting too long ends it", () => {
  const n = duel("wick"); n.g.damage("a", "b", 999, "Test"); assert.equal(n.g.match.phase, "end", "no lantern, no wait"); const w = fallen(); w.wait(5.5); assert.equal(w.g.match.phase, "live"); w.wait(0.7); assert.equal(w.g.match.phase, "end"); assert.ok(!w.cast("X"));
  const b = fallen(), o = { x: b.l.x, y: b.l.y + 0.4, z: b.l.z - 3 }; for (let i = 0; i < 3; i++) b.g.abilities.shot(o, { x: 0, y: 0, z: 1 }, 5, 25, "b"); assert.equal(b.kits.lantern("a"), undefined); assert.equal(b.g.match.phase, "end"); assert.ok(!b.cast("X"));
});
test("quick moves give the client the same path as the server", () => {
  for (const [who, slot, bit] of [["kestrel", "E", Btn.quickE], ["kestrel", "Q", Btn.quickQ], ["dynamo", "E", Btn.quickE]] as const) {
    const d = duel(who, 14); if (slot === "E") d.cast("E"); d.wait(0.3, { a: Btn.forward }); const mine = { ...d.A.body }, m = new Mover(d.g.level); const walk = [Btn.forward | bit, ...Array<number>(12).fill(Btn.forward)], w = weapon("pip"); const scale = mine.scale;
    for (const b of walk) { quick(who, mine, b, 0); m.step(mine, press(1, b), T, gunSpeed(w, d.A.guns[1]!, b)); } for (const b of walk) d.wait(T, { a: b }); m.dispose();
    const off = Math.hypot(mine.x - d.A.body.x, mine.y - d.A.body.y, mine.z - d.A.body.z); assert.ok(off < 0.35, `${who} ${slot} off by ${off.toFixed(3)}, scale ${scale}`); assert.ok(slot === "Q" ? d.p.charges.Q === 0 : d.kits.running("a", who === "kestrel" ? "stoop" : "sprint") === undefined);
  }
  const no = duel("kestrel", 14), z = no.A.body.z; no.wait(T, { a: Btn.quickE }); no.wait(0.2); assert.ok(Math.abs(no.A.body.z - z) < 0.01, "not readied, no dash");
});
test("nothing of a kit outlives death or the round", () => { const d = duel("kestrel"); d.cast("X"); d.wait(0.6); d.g.damage("a", "b", 999, "Test"); assert.equal(d.kits.running("a", "talons"), undefined); const e = duel("kestrel", 14); e.cast("C"); e.wait(0.3); e.g.abilities.reset(); assert.equal(e.kits.things.length, 0); });
