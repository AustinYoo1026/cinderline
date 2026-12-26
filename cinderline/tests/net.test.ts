import { Client, type Room } from "@colyseus/sdk";
import { matchMaker } from "@colyseus/core";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Btn } from "../shared/src/move.js";
import { applyNews, decodeSnapshot, encodeInputs, MSG, type MatchView, type Snapshot } from "../shared/src/protocol.js";
import { startServer } from "../server/src/index.js";

const PORT = 25670 + (process.pid % 300); let server: Awaited<ReturnType<typeof startServer>>;
before(async () => { server = await startServer(PORT); });
after(async () => { await server.gracefullyShutdown(false); });
interface Peer { room: Room; hello: any; view: MatchView | null; snap: Snapshot | null; refused: string[] }
function peer(room: Room): Peer {
  const p: Peer = { room, hello: null, view: null, snap: null, refused: [] }; const on = (t: string, f: (m: any) => void) => (room as any).onMessage(t, f);
  on(MSG.hello, (m) => (p.hello = m)); on(MSG.match, (m) => (p.view = m)); on(MSG.snapshot, (m) => (p.snap = decodeSnapshot(new Uint8Array(m)))); on(MSG.refused, (m) => p.refused.push(m)); for (const t of [MSG.events, MSG.shot, "hit"]) on(t, () => {}); room.send(MSG.hello); return p;
}
async function until(what: string, ok: () => unknown, ms = 4000) { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) assert.fail(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 15)); } }
const client = () => new Client(`ws://localhost:${PORT}`);

test("private lobby: code, agents, start, buying and moving, seen by both", async () => {
  const a = peer(await client().create("match", { private: true, name: "Ada<script>" })); await until("hello", () => a.hello); assert.match(a.hello.code, /^[A-Z2-9]{6}$/);
  const b = peer(await client().joinById(a.hello.code, { name: "Bo" })); await until("both listed", () => a.view?.players.length === 2 && b.view); assert.equal(a.view!.players[0].name, "Adascript");
  a.room.send(MSG.start); await until("refusal", () => a.refused.length); a.room.send(MSG.agent, "cairn"); b.room.send(MSG.agent, "wick"); await until("picks", () => a.view!.players.every((p) => p.agent));
  b.room.send(MSG.start); await new Promise((r) => setTimeout(r, 150)); assert.equal(a.view!.phase, "lobby", "only the host starts"); a.room.send(MSG.start); await until("buy phase", () => a.view!.phase === "buy" && b.view!.phase === "buy");
  a.room.send(MSG.buy, "murmur"); await until("purchase", () => a.view!.you!.sidearm === "murmur"); assert.equal(a.view!.you!.credits, 350); assert.equal(b.view!.players.find((p) => p.name === "Adascript")!.credits, null, "enemy credits stay hidden");
  await until("snapshots", () => a.snap && b.snap); assert.equal(b.snap!.others.length, 0, "nobody is told where an enemy behind walls is"); const x = a.snap!.own.body.x, z = a.snap!.own.body.z; let seq = 1;
  const timer = setInterval(() => a.room.sendBytes(MSG.input, encodeInputs([{ seq: seq++, buttons: Btn.left, yaw: 0, pitch: 0, slot: 1, view: 0 }])), 15);
  await until("the move", () => Math.hypot(a.snap!.own.body.x - x, a.snap!.own.body.z - z) > 1); clearInterval(timer); assert.ok(a.snap!.ack > 5);
  a.room.sendBytes(MSG.input, new Uint8Array([9, 9, 9])); await new Promise((r) => setTimeout(r, 100)); assert.ok(a.room.connection.isOpen, "junk does not break the room");
  await Promise.all([a.room.leave(), b.room.leave()]);
});
test("matchmaking puts two strangers together and starts by itself; private rooms stay out of it", async () => {
  const hidden = peer(await client().create("match", { private: true })); const a = peer(await client().joinOrCreate("match", {})), b = peer(await client().joinOrCreate("match", {}));
  assert.equal(a.room.roomId, b.room.roomId); assert.notEqual(a.room.roomId, hidden.room.roomId); a.room.send(MSG.agent, "hollow"); await until("countdown", () => a.view?.selecting); a.room.send(MSG.lock); b.room.send(MSG.agent, "hollow"); b.room.send(MSG.lock); await until("locks", () => a.view!.players.every((p) => p.locked)); a.room.send(MSG.agent, "cairn"); assert.ok(a.view!.clock <= 3.1); await until("start", () => a.view?.phase === "buy", 6000); assert.equal(a.view!.players.find((p) => p.id === a.hello.id)!.agent, "hollow", "a lock holds");
  await Promise.all([a, b, hidden].map((p) => p.room.leave()));
});
test("server time keeps pace with real time", async () => {
  const p = peer(await client().create("match", { private: true })); await until("snapshot", () => p.snap); const t = performance.now(), s = p.snap!.time; await new Promise((r) => setTimeout(r, 3000));
  const ratio = (p.snap!.time - s) / ((performance.now() - t) / 1000); assert.ok(Math.abs(ratio - 1) < 0.03, `runs at ${ratio.toFixed(3)} of real time`); await p.room.leave();
});
test("ten players share a room and it closes when they leave", async () => {
  const first = await client().create("match", { private: true }), rest = await Promise.all(Array.from({ length: 9 }, () => client().joinById(first.roomId))), all = [first, ...rest].map(peer); await until("ten", () => all.every((p) => p.view?.players.length === 10));
  await assert.rejects(client().joinById(first.roomId)); await until("snapshots", () => all.every((p) => p.snap?.others.length === 9)); await Promise.all(all.map((p) => p.room.leave()));
  let left = 1; const end = Date.now() + 3000; while (left && Date.now() < end) { left = (await matchMaker.query({})).length; await new Promise((r) => setTimeout(r, 30)); } assert.equal(left, 0);
});
test("two clients see the same abilities, and only the player concerned is told about effects", async () => {
  process.env.CINDERLINE_TEST_BUY_SECONDS = "0.5"; const watch = (p: any) => { p.things = []; const have = new Map(); p.booms = []; p.status = null; const on = (t: string, f: (m: any) => void) => p.room.onMessage(t, f); on(MSG.entities, (m) => { p.things = applyNews(have, m); }); on(MSG.booms, (m) => p.booms.push(...m)); on(MSG.status, (m) => (p.status = m)); return p; };
  const a = watch(peer(await client().create("match", { private: true }))); delete process.env.CINDERLINE_TEST_BUY_SECONDS; await until("hello", () => a.hello); const b = watch(peer(await client().joinById(a.hello.code, {}))); a.room.send(MSG.agent, "wick"); b.room.send(MSG.agent, "kestrel"); await until("picks", () => a.view?.players.length === 2 && a.view.players.every((p: any) => p.agent)); a.room.send(MSG.start); await until("live", () => a.view?.phase === "live" && a.snap, 6000);
  const at = a.snap.own.body; a.room.send(MSG.cast, { slot: "E", yaw: 0, pitch: 0, target: { x: at.x, z: at.z } }); await until("smoke on both", () => [a, b].every((p) => p.things.some((e: any) => e.kind === "smoke" && e.r === 4))); const pick = (p: any) => p.things.find((e: any) => e.kind === "smoke"); assert.deepEqual(pick(a), pick(b));
  a.room.send(MSG.cast, { slot: "X", yaw: 0, pitch: -0.6 }); a.room.send(MSG.cast, { slot: "E", yaw: 0, pitch: 0, target: { x: 900, z: 0 } }); a.room.send(MSG.cast, { slot: "E", target: "junk" }); await new Promise((r) => setTimeout(r, 1200)); assert.ok(!a.things.some((e: any) => e.kind === "lantern"), "no points, no lantern"); assert.equal(a.things.filter((e: any) => e.kind.startsWith("smoke")).length, 1);
  b.room.send(MSG.cast, { slot: "E", yaw: 0, pitch: 0 }); await until("readied", () => b.status?.kit?.active.some((x: any) => x.slot === "E")); assert.ok(!a.status?.kit?.active.length, "the other side is not told"); await Promise.all([a.room.leave(), b.room.leave()]);
});
test("only the host of a private lobby gets dev mode", async () => {
  const a = peer(await client().create("match", { private: true })); await until("hello", () => a.hello); const b = peer(await client().joinById(a.hello.code, {})), c = peer(await client().joinOrCreate("match", {}));
  await until("views", () => a.view && b.view && c.view); b.room.send(MSG.dev, "on"); c.room.send(MSG.dev, "on"); await until("refusals", () => b.refused.length && c.refused.length); assert.equal(a.view!.dev, null); assert.equal(c.view!.dev, null);
  a.room.send(MSG.dev, "on"); await until("dev for all", () => b.view!.dev?.credits); a.room.send(MSG.dev, { junk: 1 }); a.room.send(MSG.dev, "abilities"); await until("toggle", () => a.view!.dev?.abilities === false); await Promise.all([a, b, c].map((p) => p.room.leave()));
});
test("a player who loses the connection comes back to the same place, also from a new page", async () => {
  const first = await client().create("match", { private: true, name: "Ada" }), a = peer(first); await until("hello", () => a.hello); const b = peer(await client().joinById(a.hello.code, { name: "Bo" })); await until("both", () => b.view?.players.length === 2);
  a.room.send(MSG.agent, "wick"); await until("pick", () => b.view!.players.some((p) => p.agent === "wick")); const token = first.reconnectionToken; first.reconnection.enabled = false; void first.leave(false); await new Promise((r) => setTimeout(r, 200));
  assert.equal(b.view!.players.length, 2, "the place is kept"); const again = peer(await client().reconnect(token)); await until("hello again", () => again.hello && again.view); assert.equal(again.hello.id, a.hello.id); assert.equal(again.view!.players.find((p) => p.id === a.hello.id)!.agent, "wick");
  await Promise.all([again.room.leave(), b.room.leave()]);
});
