import RAPIER from "@dimforge/rapier3d-compat";
import assert from "node:assert/strict";
import { test } from "node:test";
import { MATCH, weapon } from "../shared/src/config.js";
import { Btn, Mover, newBody } from "../shared/src/move.js";
import { decodeInputs, decodeSnapshot, encodeInputs, encodeSnapshot, type Command } from "../shared/src/protocol.js";
import { buildLevel } from "../shared/src/world.js";
import { Game } from "../server/src/game.js";

const cmd = (seq: number, o: Partial<Command> = {}): Command => ({ seq, buttons: 0, yaw: 0, pitch: 0, slot: 1, view: 1e9, ...o });
async function duel(rate = 64) {
  await RAPIER.init(); const g = new Game(RAPIER, rate); g.join("a", "A", 0); g.join("b", "B", 1);
  g.match.pickAgent("a", "cairn"); g.match.pickAgent("b", "kestrel"); assert.ok(g.match.start()); g.tick(); return g;
}
const live = (g: Game) => { g.match.clock = 0; g.tick(); assert.equal(g.match.phase, "live"); };
const put = (g: Game, id: string, e: number, n: number) => { const a = g.actors.get(id)!; a.body = { ...newBody(e, 0.03, -n), ground: true }; a.past = []; };

test("packets survive the trip and bad ones are refused", async () => {
  const list = [cmd(5, { buttons: 1023, yaw: 1.5, pitch: -0.5, view: 12.25 }), cmd(6)]; assert.deepEqual(decodeInputs(encodeInputs(list)), list);
  assert.equal(decodeInputs(new Uint8Array([3, 1, 2])), null); assert.equal(decodeInputs(encodeInputs([cmd(1, { yaw: NaN })])), null); assert.equal(decodeInputs(encodeInputs([cmd(1, { slot: 9 })])), null); assert.equal(decodeInputs(new Uint8Array()), null);
  const g = await duel(); Object.assign(g.actors.get("b")!.body, { x: g.actors.get("a")!.body.x + 3, z: g.actors.get("a")!.body.z }); const s = g.snapshotFor("a"), r = decodeSnapshot(encodeSnapshot(s)); assert.equal(r.others.length, 1); assert.equal(r.own.body.x, s.own.body.x); assert.equal(r.own.gun.mag, 12); assert.equal(r.others[0].weapon, "pip"); assert.equal(r.others[0].alive, true);
});
test("client prediction from a snapshot lands where the server does", async () => {
  const g = await duel(); live(g); put(g, "a", 50, 40);
  const mine = new Mover(buildLevel(RAPIER)), inputs = Array.from({ length: 200 }, (_, i) => cmd(i + 1, { buttons: i % 50 < 30 ? Btn.forward | Btn.right : Btn.left | Btn.jump, yaw: i / 40 }));
  for (const c of inputs.slice(0, 100)) { g.receive("a", [c]); g.tick(); }
  const s = decodeSnapshot(encodeSnapshot(g.snapshotFor("a"))); assert.equal(s.ack, 100);
  for (const c of inputs.slice(100)) { mine.step(s.own.body, c, 1 / 64, weapon("pip").speed); g.receive("a", [c]); g.tick(); }
  const b = g.actors.get("a")!.body; assert.ok(Math.hypot(b.x - s.own.body.x, b.y - s.own.body.y, b.z - s.own.body.z) < 0.01, "prediction drifted");
});
test("a shot lands on where the shooter saw the target, up to the rewind limit", async () => {
  const shoot = async (ago: number) => {
    const g = await duel(); live(g); put(g, "a", 62, 56); put(g, "b", 62, 60); g.actors.get("a")!.guns[1]!.equipping = 0;
    for (let i = 1; i <= 30; i++) { g.receive("b", [cmd(i, { buttons: Btn.left })]); g.tick(); }
    const b = g.actors.get("b")!, past = b.past.find((p) => p.time >= g.time - ago)!;
    const yaw = Math.atan2(-(past.body.x - 62), -(past.body.z + 56)); g.receive("a", [cmd(1, { buttons: Btn.fire, yaw, pitch: -0.1, view: g.time + 1 / 64 - ago })]); g.tick();
    return g.match.players.get("b")!.hp;
  };
  assert.ok(await shoot(0.1) < 100, "100 ms ago hits"); assert.equal(await shoot(0.3), 100, "300 ms ago is too old");
});
test("flooding inputs does not make anyone faster", async () => {
  const run = async (per: number) => { const g = await duel(); live(g); put(g, "a", 50, 39); let s = 1; for (let i = 0; i < 64; i++) { g.receive("a", Array.from({ length: per }, () => cmd(s++, { buttons: Btn.right }))); g.tick(); } return g.actors.get("a")!.body.x - 50; };
  const fair = await run(1), flood = await run(4); assert.ok(flood < fair * 1.15, `${fair} against ${flood}`);
});
test("carry, drop, pick up, plant and defuse in the world", async () => {
  const g = await duel(); live(g); assert.equal(g.match.carrier, "a"); put(g, "a", 90.5, 70); put(g, "b", 60, 64); let s = 1;
  const hold = (id: string, buttons: number, seconds: number) => { for (let i = 0; i < seconds * 64; i++) { g.receive(id, [cmd(s++, { buttons })]); g.tick(); } };
  hold("a", Btn.use, 1); hold("a", 0, 0.1); assert.equal(g.match.action, null, "letting go cancels"); const x = g.actors.get("a")!.body.x;
  hold("a", Btn.use | Btn.right, MATCH.plantTime + 0.1); assert.equal(g.match.phase, "planted"); assert.equal(g.match.site, "A"); assert.ok(Math.abs(g.actors.get("a")!.body.x - x) < 0.6, "planting holds you still"); assert.ok(g.charge?.planted);
  hold("b", Btn.use, 0.5); assert.equal(g.match.action, null, "too far to defuse"); put(g, "b", 90.5, 71); hold("b", Btn.use, MATCH.defuseTime + 0.1); assert.deepEqual(g.match.score, [0, 1]);
});
test("no damage in the buy phase", async () => { const g = await duel(); put(g, "a", 62, 56); put(g, "b", 62, 60); g.actors.get("a")!.guns[1]!.equipping = 0; g.receive("a", [cmd(1, { buttons: Btn.fire })]); g.tick(); assert.equal(g.shots.length, 0); assert.equal(g.actors.get("a")!.guns[1]!.mag, 12); });
test("a pile of late inputs does not leave lasting delay", async () => {
  const g = await duel(); live(g); let s = 1;
  for (let i = 0; i < 64; i++) { g.receive("a", [cmd(s++)]); g.tick(); }
  g.receive("a", Array.from({ length: 24 }, () => cmd(s++)));
  for (let i = 0; i < 32; i++) { g.receive("a", [cmd(s++)]); g.tick(); }
  assert.ok(g.actors.get("a")!.queue.length <= 4, `queue ${g.actors.get("a")!.queue.length}`); assert.ok(s - 1 - g.actors.get("a")!.ack <= 4);
});
