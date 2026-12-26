import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENTS, MATCH } from "../shared/src/config.js";
import { Match, type Team } from "../server/src/match.js";

const run = (m: Match, s: number) => { for (let t = 0; t < s - 1e-6; t += 0.05) m.tick(0.05); };
function game(a = 2, b = 2) {
  const m = new Match();
  for (let i = 0; i < a; i++) { m.join(`a${i}`, `A${i}`, 0); assert.ok(m.pickAgent(`a${i}`, AGENTS[i].id)); }
  for (let i = 0; i < b; i++) { m.join(`b${i}`, `B${i}`, 1); assert.ok(m.pickAgent(`b${i}`, AGENTS[i].id)); }
  assert.ok(m.start()); return m;
}
const live = (m: Match) => run(m, MATCH.buyTime + 0.1);
const kill = (m: Match, v: string, by: string) => m.hurt(v, by, 999, "tern");
function winRound(m: Match, team: Team) { live(m); assert.equal(m.phase, "live"); const s = team === 0 ? ["b", "a"] : ["a", "b"]; for (const p of [...m.players.values()].filter((p) => p.team !== team)) kill(m, p.id, `${s[1]}0`); }

test("buying takes credits, respects limits and closes with the buy phase", () => {
  const m = game(), p = m.players.get("a0")!;
  assert.ok(m.buy("a0", "murmur")); assert.equal(p.credits, 350); assert.ok(!m.buy("a0", "tern")); assert.ok(!m.buy("a0", "nonsense")); assert.ok(!m.buy("a0", "pick"));
  assert.ok(m.buy("a0", "C")); assert.equal(p.charges.C, 1); assert.ok(!m.buy("a0", "C"));
  live(m); p.credits = 5000; assert.ok(!m.buy("a0", "tern"));
});
test("elimination, pay, and what survivors keep", () => {
  const m = game(); m.players.get("a0")!.credits = 9000; m.players.get("b1")!.credits = 9000; m.buy("a0", "tern"); m.buy("b1", "loom"); const c = m.players.get("a0")!.credits;
  winRound(m, 0); assert.deepEqual(m.score, [1, 0]); assert.equal(m.phase, "end");
  assert.equal(m.players.get("a0")!.credits, Math.min(MATCH.maxCredits, c + 400 + MATCH.win)); assert.equal(m.players.get("b0")!.credits, 850 + MATCH.loss[0]);
  run(m, MATCH.endTime + 0.1); assert.equal(m.phase, "buy"); assert.equal(m.players.get("a0")!.primary, "tern"); assert.equal(m.players.get("b1")!.primary, null);
});
test("team mates cannot hurt each other and assists count", () => {
  const m = game(); live(m); m.hurt("a1", "a0", 50, "tern"); assert.equal(m.players.get("a1")!.hp, 100);
  m.hurt("b0", "a1", 40, "tern"); kill(m, "b0", "a0"); assert.equal(m.players.get("a1")!.assists, 1); assert.equal(m.players.get("a0")!.kills, 1);
});
test("only the carrier plants, and the charge wins the round", () => {
  const m = game(); live(m); const other = m.carrier === "a0" ? "a1" : "a0";
  assert.ok(!m.beginAction(other, "plant", "A")); assert.ok(!m.beginAction("b0", "plant", "A")); assert.ok(m.beginAction(m.carrier!, "plant", "A"));
  run(m, MATCH.plantTime + 0.1); assert.equal(m.phase, "planted"); assert.equal(m.site, "A");
  kill(m, "a0", "b0"); kill(m, "a1", "b0"); assert.equal(m.phase, "planted", "dead attackers can still win");
  run(m, MATCH.chargeTime); assert.deepEqual(m.score, [1, 0]);
});
test("a defuse keeps its halfway point and must be at the right site", () => {
  const m = game(); live(m); m.beginAction(m.carrier!, "plant", "B"); run(m, MATCH.plantTime + 0.1);
  assert.ok(!m.beginAction("b0", "defuse", "A")); assert.ok(m.beginAction("b0", "defuse", "B")); run(m, 2); m.stopAction("b0");
  m.beginAction("b0", "defuse", "B"); assert.equal(m.action!.progress, 0); run(m, 4); m.stopAction("b0");
  m.beginAction("b1", "defuse", "B"); assert.equal(m.action!.progress, MATCH.defuseCheckpoint); run(m, 3.6); assert.deepEqual(m.score, [0, 1]);
});
test("time runs out for the defenders' win, but not in the middle of a plant", () => {
  const m = game(); live(m); run(m, MATCH.roundTime); assert.deepEqual(m.score, [0, 1]);
  const n = game(); live(n); run(n, MATCH.roundTime - 1); n.beginAction(n.carrier!, "plant", "A"); run(n, 2); assert.equal(n.phase, "live"); run(n, 2); assert.equal(n.phase, "planted");
});
test("sides switch at half time and credits reset", () => {
  const m = game(); for (let i = 0; i < 8; i++) { assert.equal(m.attackers(), 0); winRound(m, (i % 2) as Team); assert.equal(m.attackers(), 0, "still this round's sides"); run(m, MATCH.endTime + 0.1); }
  assert.equal(m.attackers(), 1); assert.equal(m.players.get("a0")!.credits, MATCH.startCredits); assert.equal(m.players.get("a0")!.primary, null); assert.ok(m.carrier!.startsWith("b"));
});
test("first to nine wins; 8-8 needs a lead of two", () => {
  const m = game(); for (let i = 0; i < 9; i++) { winRound(m, 0); if (i < 8) run(m, MATCH.endTime + 0.1); } assert.equal(m.phase, "over");
  const o = game(); for (let i = 0; i < 16; i++) { winRound(o, (i % 2) as Team); run(o, MATCH.endTime + 0.1); }
  assert.deepEqual(o.score, [8, 8]); assert.equal(o.players.get("a0")!.credits, MATCH.overtimeCredits);
  const first = o.attackers(); winRound(o, 0); assert.equal(o.phase, "end"); run(o, MATCH.endTime + 0.1); assert.notEqual(o.attackers(), first);
  winRound(o, 1); run(o, MATCH.endTime + 0.1); winRound(o, 1); run(o, MATCH.endTime + 0.1); winRound(o, 1); assert.equal(o.phase, "over"); assert.deepEqual(o.score, [9, 11]);
});
test("one person alone can play, and leaving mid-round settles it", () => {
  const m = game(1, 0); live(m); assert.equal(m.phase, "live"); assert.ok(m.beginAction("a0", "plant", "A")); run(m, 4); assert.equal(m.phase, "planted");
  const n = game(1, 1); live(n); n.leave("b0"); assert.deepEqual(n.score, [1, 0]);
});
test("teams hold five, and agents are unique within a team", () => {
  const m = new Match(); for (let i = 0; i < 10; i++) m.join(`p${i}`, "P"); assert.throws(() => m.join("x", "X"));
  const t = m.players.get("p0")!.team, mate = [...m.players.values()].find((p) => p.team === t && p.id !== "p0")!, foe = [...m.players.values()].find((p) => p.team !== t)!;
  assert.ok(m.pickAgent("p0", "cairn")); assert.ok(!m.pickAgent(mate.id, "cairn")); assert.ok(m.pickAgent(foe.id, "cairn")); assert.ok(!m.start());
});
test("selection counts down with both sides present, fills in the undecided, and stops if a side empties", () => {
  const m = new Match(); m.join("a", "A", 0); m.openSelection(); assert.ok(!m.selecting); m.join("b", "B", 1); m.openSelection(); assert.ok(m.selecting && m.clock === 45); assert.ok(!m.lockAgent("a")); m.pickAgent("a", "wick"); assert.ok(m.lockAgent("a")); assert.ok(!m.pickAgent("a", "cairn")); m.tick(44.9); assert.equal(m.phase, "lobby"); m.tick(0.2); assert.equal(m.phase, "buy"); assert.ok(m.players.get("b")!.agent);
  const n = new Match(); n.join("a", "A", 0); n.join("b", "B", 1); n.openSelection(); n.leave("b"); n.openSelection(); assert.ok(!n.selecting); n.tick(99); assert.equal(n.phase, "lobby");
});
test("dev mode: endless credits, switched sides, rounds ended on demand", () => {
  const m = game(), p = m.players.get("a0")!; assert.ok(!m.devDo("a0", "win"), "off by default"); assert.ok(m.devDo("a0", "on")); m.tick(0.05); assert.ok(m.buy("a0", "tern")); assert.ok(m.buy("a0", "loom")); assert.equal(p.credits, MATCH.maxCredits);
  assert.ok(m.devDo("a0", "skipBuy")); m.tick(0.05); assert.equal(m.phase, "live"); assert.ok(m.buy("a0", "tern"), "buys mid-round"); assert.equal(m.attackers(), 0); assert.ok(m.devDo("a0", "sides")); assert.equal(m.attackers(), 1); assert.equal(m.phase, "buy"); assert.equal(m.round, 1); assert.ok(m.carrier!.startsWith("b"));
  assert.ok(m.devDo("a0", "win")); assert.deepEqual(m.score, [1, 0]); assert.ok(!m.devDo("a0", "lose"), "already over"); run(m, MATCH.endTime + 0.1); assert.equal(m.attackers(), 1, "stays switched"); m.devDo("a0", "lose"); assert.deepEqual(m.score, [1, 1]);
  run(m, MATCH.endTime + 0.1); m.devDo("a0", "off"); live(m); assert.ok(!m.buy("a0", "loom"));
});
