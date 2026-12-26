import RAPIER from "@dimforge/rapier3d-compat";
import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENTS, type Slot } from "../shared/src/config.js";
import { readCast } from "../shared/src/protocol.js";
import { Game } from "../server/src/game.js";
await RAPIER.init();
function duel(who: string) {
  const g = new Game(RAPIER); g.join("a", "A", 0); g.join("b", "B", 1); assert.ok(g.match.pickAgent("a", who)); assert.ok(g.match.pickAgent("b", who)); assert.ok(g.match.start()); g.tick(); g.match.clock = 0; g.tick(); assert.equal(g.match.phase, "live");
  const p = g.match.players.get("a")!; p.charges = { C: 1, Q: 1, E: 1, X: 0 }; return { g, p, q: g.match.players.get("b")!, cast: (slot: Slot) => g.abilities.cast("a", { slot, yaw: 0, pitch: 0 }) };
}
test("no charge, no cast; nothing while dead or in the buy phase", () => {
  const d = duel("kestrel"); d.p.charges.Q = 0; assert.ok(!d.cast("Q")); d.p.ult = 3; assert.ok(!d.cast("X")); d.p.alive = false; assert.ok(!d.cast("C")); d.p.alive = true; d.g.match.phase = "buy"; assert.ok(!d.cast("C")); d.g.match.phase = "live"; assert.ok(d.cast("C"));
});
test("a full crew can field five different agents, and nobody else can be picked", () => {
  assert.deepEqual(AGENTS.slice(0, 5).map((a) => a.id), ["cairn", "dynamo", "kestrel", "wick", "hollow"]);
  const g = new Game(RAPIER); for (let i = 0; i < 10; i++) { g.join(`p${i}`, "P", (i % 2) as 0 | 1); assert.ok(!g.match.pickAgent(`p${i}`, "vesper")); assert.ok(g.match.pickAgent(`p${i}`, AGENTS[i >> 1].id)); } assert.ok(g.match.start());
});
test("a kill drops the charge and pays", () => { const d = duel("dynamo"); d.g.match.carrier = "a"; d.g.damage("a", "b", 999, "Test"); assert.ok(d.g.charge); assert.equal(d.q.kills, 1); });
test("casts from the network are checked", () => { assert.equal(readCast(null), null); assert.equal(readCast({ slot: "Z", yaw: 0, pitch: 0 }), null); assert.equal(readCast({ slot: "C", yaw: NaN, pitch: 0 }), null); assert.equal(readCast({ slot: "C", yaw: 0, pitch: 0, target: { x: "1" } }), null); assert.ok(readCast({ slot: "C", yaw: 0, pitch: 9 })!.pitch < 1.6); });
test("dev mode gives charges, ultimate and battery straight back", () => {
  const d = duel("dynamo"); d.g.match.devDo("a", "on"); d.g.tick(); assert.deepEqual([d.p.charges.C, d.p.ult], [AGENTS[1].abilities.C.charges, AGENTS[1].abilities.X.points]);
  for (let i = 0; i < 3; i++) { assert.ok(d.cast("C"), `cast ${i}`); for (let t = 0; t < 128; t++) d.g.tick(); assert.equal(d.p.charges.C, AGENTS[1].abilities.C.charges); } assert.equal(d.g.abilities.kits.meter("a"), 100);
});
