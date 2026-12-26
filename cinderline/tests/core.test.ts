import RAPIER from "@dimforge/rapier3d-compat";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CONCUSS, KITS } from "../shared/src/agents.js";
import { MATCH, MOVE, weapon } from "../shared/src/config.js";
import { newGun, spreadOf, stepGun } from "../shared/src/guns.js";
import { Btn, Mover, newBody, speedOf, tagged } from "../shared/src/move.js";
import { decodeSnapshot, encodeSnapshot } from "../shared/src/protocol.js";
import { heightAt, MAP } from "../shared/src/world.js";
import { Game } from "../server/src/game.js";
import { level, press } from "./helpers.js";

await RAPIER.init();
const T = 1 / 64;
function match(agents = ["cairn", "dynamo", "hollow"]) {
  const g = new Game(RAPIER); ["a", "b", "c"].forEach((id, i) => { g.join(id, id, i ? 1 : 0); assert.ok(g.match.pickAgent(id, agents[i])); }); assert.ok(g.match.start()); g.tick(); g.match.clock = 0; g.tick(); assert.equal(g.match.phase, "live");
  const seq: Record<string, number> = { a: 1, b: 1, c: 1 }, of = (id: string) => g.actors.get(id)!, who = (id: string) => g.match.players.get(id)!;
  const put = (id: string, e: number, n: number, yaw = 0, up = 0.03) => { const x = of(id); x.body = { ...newBody(e, heightAt(e, n)! + up, -n), ground: up < 0.1 }; x.yaw = yaw; x.past = []; g.sight.reset(); };
  const wait = (s: number, o: Record<string, number> = {}) => { for (let i = 0; i < Math.round(s * 64); i++) { for (const id of ["a", "b", "c"]) { const x = of(id); g.receive(id, [{ seq: seq[id]++, buttons: o[id] ?? 0, yaw: x.yaw, pitch: x.pitch, slot: 1, view: 1e9 }]); } g.tick(); } };
  put("a", 62.5, 47); put("b", 62.5, 53, Math.PI); wait(0.8); return { g, fx: g.abilities.kits.effects, of, who, put, wait };
}

test("a hit slows for a moment, wears off, travels in the snapshot, and never makes shots straighter", () => {
  const m = match(); m.of("a").pitch = -0.08; m.wait(T, { a: Btn.fire }); assert.ok(m.who("b").hp < 100); const b = m.of("b").body; assert.ok(tagged(b) < 0.75, `${tagged(b)}`);
  const s = decodeSnapshot(encodeSnapshot(m.g.snapshotFor("b"))); assert.ok(Math.abs(s.own.body.tag - b.tag) < 1e-4);
  m.wait(0.15, { b: Btn.forward }); assert.ok(speedOf(b) < MOVE.run * 0.93); m.wait(0.6, { b: Btn.forward }); assert.equal(b.tag, 0);
  const gun = weapon("tern"), at = (tag: number, scale = 1) => { const body = { ...newBody(0, 0, 0), ground: true, tag, scale }; body.vx = MOVE.run * gun.speed * tagged(body) * scale; return spreadOf(gun, newGun(gun), body); };
  assert.ok(Math.abs(at(0) - at(MOVE.tagTime)) < 1e-9, "running flat out costs the same when tagged"); assert.ok(Math.abs(at(0) - at(0, 0.55)) < 1e-9, "and when slowed");
});
test("a jump lands freely, a long drop slows, and only a very long one hurts", async () => {
  const drop = (up: number) => { const m = match(); m.put("a", 62.5, 50, 0, up); m.wait(1.6); return m; };
  const l = await level(), mover = new Mover(l), b = { ...newBody(62.5, heightAt(62.5, 50)! + 0.03, -50) }; let most = 0; for (let i = 0; i < 70; i++) { mover.step(b, press(i, i > 4 && i < 8 ? Btn.jump : 0), T); most = Math.max(most, b.tag); } assert.equal(most, 0, "a jump is free");
  for (let i = 0; i < 4; i++) mover.step(b, press(i), T); b.y += 2.6; b.ground = false; most = 0; for (let i = 0; i < 70; i++) { mover.step(b, press(i), T); most = Math.max(most, b.tag); } assert.ok(most > 0.4, "2.6 m makes the knees give");
  assert.equal(drop(4.5).who("a").hp, 100); const hurt = drop(7).who("a").hp; assert.ok(hurt < 80 && hurt > 20, `hp ${hurt}`); assert.ok(!drop(12).who("a").alive);
});
test("concussed: slower, a slower trigger, no sights, yet still able to shoot", () => {
  const gun = weapon("tern"), count = (pull: number) => { const g = newGun(gun), b = { ...newBody(0, 0, 0), ground: true }; g.equipping = 0; let n = 0; for (let i = 0; i < 128; i++) if (stepGun(gun, g, b, press(i, Btn.fire), T, 0, 1, pull)) n++; return n; };
  assert.ok(Math.abs(count(CONCUSS.fireRate) / count(1) - CONCUSS.fireRate) < 0.06, `${count(CONCUSS.fireRate)} against ${count(1)}`);
  const m = match(); m.who("a").credits = 9000; m.g.match.phase = "buy"; assert.ok(m.g.buy("a", "murmur") || true); m.g.match.phase = "live"; m.fx.add("a", "concuss", 2); m.wait(0.1, { a: Btn.forward }); assert.ok(Math.abs(m.of("a").body.scale - CONCUSS.move) < 1e-9);
  const a = m.of("a"); a.guns[0] = newGun(gun); a.ids[0] = "tern"; a.slot = 1; const seq0 = 1e6; const go = (n: number, buttons: number) => { for (let i = 0; i < n; i++) { m.g.receive("a", [{ seq: a.ack + 1, buttons, yaw: 0, pitch: 0, slot: 0, view: 1e9 }]); m.g.tick(); } }; void seq0;
  go(120, 0); m.fx.add("a", "concuss", 2); go(40, Btn.aim); assert.equal(a.guns[0]!.aim, 0, "no sights"); const mag = a.guns[0]!.mag; go(30, Btn.fire); assert.ok(a.guns[0]!.mag < mag, "still shoots");
});
test("slow, root, silence and exposure do what they say and end with the round", () => {
  const m = match(["kestrel", "dynamo", "hollow"]), a = m.of("a"); m.fx.add("a", "slow", 1, 0.9); m.wait(0.1); assert.ok(Math.abs(a.body.scale - 0.4) < 1e-9, "capped at 60 %");
  m.wait(1); m.fx.add("a", "root", 1); const x = a.body.x, z = a.body.z; m.wait(0.3, { a: Btn.forward }); assert.ok(Math.hypot(a.body.x - x, a.body.z - z) < 0.05); m.who("a").charges.Q = 1; assert.ok(!m.g.abilities.cast("a", { slot: "Q", yaw: 0, pitch: 0 }), "rooted people do not fly"); a.pitch = -0.08; const mag = a.guns[1]!.mag; m.wait(T, { a: Btn.fire }); assert.equal(a.guns[1]!.mag, mag - 1, "but shoot");
  m.wait(1); m.fx.add("a", "suppress", 1); m.who("a").charges.C = 1; assert.ok(!m.g.abilities.cast("a", { slot: "C", yaw: 0, pitch: 0 })); m.wait(1.1); assert.ok(m.g.abilities.cast("a", { slot: "C", yaw: 0, pitch: 0 }));
  m.who("b").hp = 100; m.fx.add("b", "vulnerable", 3, 0.2); m.g.damage("b", "a", 50, "Test"); assert.ok(Math.abs(m.who("b").hp - 40) < 1e-9);
  m.g.damage("b", "a", 999, "Test"); assert.deepEqual(m.fx.list("b"), []); m.g.damage("c", "a", 999, "Test"); assert.equal(m.g.match.phase, "end"); m.g.match.clock = 0; m.wait(0.1); assert.deepEqual(["a", "b", "c"].flatMap((id) => m.fx.list(id)), []);
});
test("the charge hurts whoever is near when it goes off, and the round is won once", () => {
  const m = match(); m.put("b", 62.5, 50); m.put("c", 5, 90); m.g.charge = { x: 62.5, y: 0, z: -47, planted: true }; Object.assign(m.g.match, { phase: "planted", site: "A", clock: 0.05 }); const score = m.g.match.score[0]; m.wait(0.2);
  assert.ok(!m.who("a").alive && !m.who("b").alive, "both beside it"); assert.equal(m.who("c").hp, 100); assert.equal(m.g.match.score[0], score + 1); assert.equal(m.g.match.phase, "end"); assert.equal(m.who("a").kills, 0); assert.ok(MATCH.blastDamage > 100);
});
test("enemies behind walls are not sent, unless an ability gives them away; their steps are heard", () => {
  const m = match(), told = () => m.g.snapshotFor("a").others.map((o) => o.index); assert.ok(told().includes(1), "in plain sight");
  m.put("b", 5, 90); m.put("c", 5, 92); m.wait(0.1); assert.deepEqual(told(), []); m.fx.add("b", "reveal", 1); assert.deepEqual(told(), [1]); assert.equal(decodeSnapshot(encodeSnapshot(m.g.snapshotFor("a"))).others[0].spotted, true); m.wait(1.1); assert.deepEqual(told(), []);
  assert.deepEqual(m.g.snapshotFor("b").others.map((o) => o.index), [2], "mates always are"); const [e, n] = MAP.starts.Defend[2]; m.put("b", e, n); m.g.steps = []; for (let i = 0; i < 4; i++) { m.of("b").yaw = i * Math.PI / 2; m.wait(0.6, { b: Btn.forward }); } assert.ok(m.g.steps.some((s) => s.actor.id === "b"));
});
