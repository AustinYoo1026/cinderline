import { Client, type Room } from "@colyseus/sdk";
import { matchMaker } from "@colyseus/core";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Btn } from "../shared/src/move.js";
import { decodeSnapshot, encodeInputs, MSG, type MatchView, type Snapshot } from "../shared/src/protocol.js";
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
  a.room.send(MSG.start); await until("refusal", () => a.refused.length); a.room.send(MSG.agent, "hush"); b.room.send(MSG.agent, "sorrel"); await until("picks", () => a.view!.players.every((p) => p.agent));
  b.room.send(MSG.start); await new Promise((r) => setTimeout(r, 150)); assert.equal(a.view!.phase, "lobby", "only the host starts"); a.room.send(MSG.start); await until("buy phase", () => a.view!.phase === "buy" && b.view!.phase === "buy");
  a.room.send(MSG.buy, "murmur"); await until("purchase", () => a.view!.you!.sidearm === "murmur"); assert.equal(a.view!.you!.credits, 300); assert.equal(b.view!.players.find((p) => p.name === "Adascript")!.credits, null, "enemy credits stay hidden");
  await until("snapshots", () => a.snap && b.snap); const x = b.snap!.others[0].x, z = b.snap!.others[0].z; let seq = 1;
  const timer = setInterval(() => a.room.sendBytes(MSG.input, encodeInputs([{ seq: seq++, buttons: Btn.left, yaw: 0, pitch: 0, slot: 1, view: 0 }])), 15);
  await until("b sees a move", () => Math.hypot(b.snap!.others[0].x - x, b.snap!.others[0].z - z) > 1); clearInterval(timer); assert.ok(a.snap!.ack > 5);
  a.room.sendBytes(MSG.input, new Uint8Array([9, 9, 9])); await new Promise((r) => setTimeout(r, 100)); assert.ok(a.room.connection.isOpen, "junk does not break the room");
  await Promise.all([a.room.leave(), b.room.leave()]);
});
test("matchmaking puts two strangers together and starts by itself; private rooms stay out of it", async () => {
  const hidden = peer(await client().create("match", { private: true })); const a = peer(await client().joinOrCreate("match", {})), b = peer(await client().joinOrCreate("match", {}));
  assert.equal(a.room.roomId, b.room.roomId); assert.notEqual(a.room.roomId, hidden.room.roomId); a.room.send(MSG.agent, "tally"); b.room.send(MSG.agent, "tally"); await until("start", () => a.view?.phase === "buy");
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
