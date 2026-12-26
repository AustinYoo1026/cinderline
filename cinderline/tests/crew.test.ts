import assert from "node:assert/strict";
import { test } from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { KITS, type Slot } from "../shared/src/agents.js";
import { newBody, Btn } from "../shared/src/move.js";
import { heightAt } from "../shared/src/world.js";
import { Game } from "../server/src/game.js";

await RAPIER.init();
/** a and c against b and d on open ground; a looks north at b, c stands beside a, d waits far off. */
function field(who: string, gap = 6, mate = "cairn") {
  const g = new Game(RAPIER), seq: Record<string, number> = {}; for (const [id, t] of [["a", 0], ["b", 1], ["c", 0], ["d", 1]] as const) { g.join(id, id, t); seq[id] = 1; }
  for (const [id, w] of [["a", who], ["b", "dynamo"], ["c", mate === who ? "wick" : mate], ["d", "hollow"]] as const) assert.ok(g.match.pickAgent(id, w), w); assert.ok(g.match.start()); g.tick(); g.match.clock = 0; g.tick(); assert.equal(g.match.phase, "live");
  const of = (id: string) => g.actors.get(id)!, p = (id: string) => g.match.players.get(id)!, kits = g.abilities.kits, kit = KITS.find((k) => k.id === who)!, booms: any[] = [];
  const put = (id: string, e: number, n: number, yaw = 0, pitch = 0) => { const x = of(id); x.body = { ...newBody(e, heightAt(e, n)! + 0.03, -n), ground: true }; x.yaw = yaw; x.pitch = pitch; x.past = []; };
  const wait = (s: number, o: Record<string, number> = {}) => { for (let i = 0; i < Math.round(s * 64); i++) { for (const id of g.actors.keys()) { const x = of(id); g.receive(id, [{ seq: seq[id]++, buttons: o[id] ?? 0, yaw: x.yaw, pitch: x.pitch, slot: 1, view: 1e9 }]); } g.tick(); booms.push(...g.booms); g.booms = []; } };
  for (const s of ["C", "Q", "E"] as const) p("a").charges[s] = kit.abilities[s].charges; p("a").ult = kit.abilities.X.points!;
  put("a", 62.5, 47); put("b", 62.5, 47 + gap, Math.PI); put("c", 61, 46); wait(0.1);
  const cast = (slot: Slot, o: { alt?: boolean; target?: { x: number; z: number } } = {}) => { const ok = g.abilities.cast("a", { slot, yaw: of("a").yaw, pitch: of("a").pitch, target: { x: of("b").body.x, z: of("b").body.z }, ...o }); return ok && (!kits.of("a").ready || kits.release(of("a"), o.alt)); };
  return { g, of, p, kits, kit, put, wait, cast, booms, fx: kits.effects, thing: (kind: string) => kits.things.find((e) => e.kind === kind) };
}
type Field = ReturnType<typeof field>;
const down = (f: Field, id = "a", pitch = -0.5) => { f.of(id).pitch = pitch; };

for (const k of KITS.slice(5)) test(`${k.name}: all four abilities work, and nothing outlives the round`, () => {
  for (const slot of ["C", "Q", "E", "X"] as const) {
    const a = k.abilities[slot], f = field(k.id, 6), before = f.p("a").charges[slot]; if (["trap", "turret", "barrier", "ward"].includes(a.kind)) { down(f); f.put("b", 62.5, 58, Math.PI); }
    if (a.kind === "ember" || a.tune.needMark) f.kits.of("a").mark = { x: 62, y: 1, z: -50, until: 1e9 }; if (a.kind === "revive") { f.put("c", 62.5, 50); f.g.damage("c", "b", 999, "Test"); down(f, "a", -0.35); }
    assert.ok(f.cast(slot), `${a.name} begins`); f.wait(a.cast + 0.1); assert.ok(f.kits.things.length || f.booms.length || f.fx.list("a").length || f.fx.list("b").length || f.kits.of("a").active.length, `${a.name} does something`);
    if (slot === "X") assert.equal(f.p("a").ult, 0); else assert.equal(f.p("a").charges[slot], before - 1, a.name);
    f.wait(2, { a: Btn.fire }); f.cast(slot); f.wait(6); f.g.match.score = [0, 0]; f.g.damage("b", "a", 9999, "Test"); f.g.damage("d", "a", 9999, "Test"); f.wait(0.2); if (f.g.match.phase === "live") { f.wait(4); f.g.damage("b", "a", 9999, "Test"); f.g.damage("d", "a", 9999, "Test"); }
    f.wait(12); assert.equal(f.g.match.phase, "buy", a.name); assert.deepEqual(f.kits.things, []); for (const id of "abcd") assert.deepEqual(f.fx.list(id), [], a.name);
  }
});

test("a thrown flash blinds those who look, a burst fades with distance, and walls shelter", () => {
  const f = field("stoker", 12); f.cast("E"); f.wait(0.85); assert.ok(f.fx.left("b", "blind") > 0.3); const g = field("stoker", 12); g.of("b").yaw = 0; g.cast("E"); g.wait(0.85); const wink = g.fx.left("b", "blind"); assert.ok(wink < 0.3, `a blink from behind, ${wink}`);
  const h = field("fathom", 8); h.cast("Q"); h.wait(3); assert.ok(h.p("b").hp + h.p("b").armour <= 100); assert.equal(h.p("c").hp, 100);
});
test("coals burn foes, warm Stoker, and spare a mate", () => { const f = field("stoker", 3); f.p("a").hp = 50; down(f, "a", -1.3); f.cast("Q"); f.wait(3.5); assert.ok(f.p("a").hp > 55, `${f.p("a").hp}`); f.put("b", 62.5, 47.8); f.put("c", 62.5, 46.5); f.wait(1); assert.ok(f.p("b").hp < 85); assert.equal(f.p("c").hp, 100); });
test("Banked Fire: a fatal hit sends Stoker back once and leaves a burning patch", () => {
  const f = field("stoker"); f.cast("X"); f.wait(0.7); f.put("a", 60, 50); f.g.damage("a", "b", 500, "Test"); assert.ok(f.p("a").alive); assert.equal(f.p("a").hp, 100); assert.ok(Math.hypot(f.of("a").body.x - 62.5, f.of("a").body.z + 47) < 0.1); assert.ok(f.thing("zone")); f.wait(0.6); f.g.damage("a", "b", 500, "Test"); assert.ok(!f.p("a").alive);
});
test("Safety Glass stops one hit and shows who shot; Showroom renews it", () => {
  const f = field("pane"); f.cast("E"); f.wait(0.5); f.g.damage("a", "b", 150, "Test"); assert.equal(f.p("a").hp, 100); assert.ok(f.fx.has("b", "reveal")); f.g.damage("a", "b", 20, "Test"); assert.equal(f.p("a").hp, 80);
  f.cast("X"); f.wait(0.7); f.g.damage("a", "b", 20, "Test"); f.g.damage("b", "a", 999, "Test"); f.wait(0.05); assert.ok(f.fx.has("a", "plate"));
});
test("raised walls: stone stops all, a net stops people, glass stops bullets; each can be shot down", () => {
  for (const [who, slot, people, bullets] of [["balm", "C", true, true], ["trawl", "C", true, false], ["pane", "C", false, true]] as const) {
    const f = field(who, 12); down(f, "a", -0.45); assert.ok(f.cast(slot)); f.wait(1); const w = f.thing("wall")!; assert.ok(w?.still, who); const ray = f.g.abilities.ray({ x: 62.5, y: 1.2, z: -47 }, { x: 0, y: 0, z: -1 }, 11); assert.equal(ray !== null, who === "balm", `${who} blocks sight`);
    f.of("b").yaw = Math.PI; f.of("b").pitch = 0; const hp = w.health; f.wait(1.2); f.wait(0.05, { b: Btn.fire }); assert.ok(w.health < hp, `${who} is hurt`); assert.equal(f.p("a").hp === 100, bullets, `${who} and bullets`);
    f.of("a").pitch = 0; f.wait(2.5, { a: Btn.forward }); assert.equal(-f.of("a").body.z < -w.z, people, `${who} and people`); f.kits.shot({ x: 62.5, y: 1.2, z: -58 }, { x: 0, y: 0, z: 1 }, 20, 9999, "b"); assert.ok(!f.thing("wall")); f.put("a", 62.5, 47); f.wait(2.5, { a: Btn.forward }); assert.ok(-f.of("a").body.z > -w.z, "the way is free again");
  }
});
test("Short Fuse waits for its key, throws Tamp, and sets off the next charge", () => {
  const f = field("tamp"); f.of("a").pitch = -1.4; f.cast("Q"); f.wait(0.6); assert.ok(f.thing("lob")); const y = f.of("a").body.y; assert.ok(f.cast("Q")); f.wait(0.2); assert.ok(f.of("a").body.y > y + 0.5); assert.equal(f.p("a").hp, 100); assert.equal(f.p("a").charges.Q, 1);
});
test("Collect grows with kills, heals first, then lends", () => { const f = field("tithe"); f.g.damage("d", "a", 999, "Test"); f.p("a").hp = 80; f.wait(0.05); f.cast("Q"); f.wait(2); assert.equal(f.p("a").hp, 100); assert.ok(Math.abs(f.fx.get("a", "overheal")!.amount - 45) < 2); });
test("Lamp Mark brings Glint back and quickens them; it needs reach", () => { const f = field("glint"); f.cast("E"); f.wait(0.3); f.put("a", 60, 52); assert.ok(f.cast("E")); assert.ok(Math.hypot(f.of("a").body.x - 62.5, f.of("a").body.z + 47) < 0.1); assert.ok(f.fx.has("a", "haste") && f.fx.has("c", "haste")); f.wait(0.5); assert.ok(!f.cast("E"), "used up"); });
test("Ditto swaps with the double, which blinds when shot, and Backstage hides", () => {
  const f = field("ditto", 12); f.cast("C"); f.wait(1); const e = f.thing("echo")!, z = e.z; assert.ok(z < -48); assert.ok(f.cast("E")); assert.ok(Math.abs(f.of("a").body.z - z) < 0.2); assert.ok(e.z > -47.5);
  f.kits.shot({ x: e.x, y: e.y + 1, z: e.z - 10 }, { x: 0, y: 0, z: 1 }, 20, 50, "b"); assert.ok(!f.thing("echo")); assert.ok(f.fx.has("b", "blind")); f.cast("X"); f.wait(0.8); assert.ok(!f.g.shows("b", f.of("a"))); f.g.damage("a", "b", 100, "Test"); assert.equal(f.p("a").hp, 100); assert.ok(f.cast("X")); f.wait(0.1); assert.ok(f.g.shows("b", f.of("a")) && !f.fx.has("a", "invulnerable"));
});
test("spots on the plan: Meteor stuns there, beside a smoke it reaches further, and it needs range", () => {
  const f = field("orrery"); assert.ok(!f.cast("Q", { target: { x: 300, z: 0 } })); f.cast("Q"); f.wait(1.8); assert.ok(f.fx.has("b", "concuss")); assert.ok(!f.fx.has("a", "concuss")); f.cast("E"); f.wait(1.5); f.p("a").charges.Q = 1; f.cast("Q"); f.wait(0.4); assert.equal(f.thing("mark")!.r, 6);
});
test("Pep Whistle quickens the crew on it and lasts longer with kills", () => { const f = field("foreman"); f.cast("C"); f.wait(0.8); assert.ok(f.fx.has("a", "haste") && f.fx.has("c", "haste") && !f.fx.has("b", "haste")); const e = f.thing("zone")!, ends = e.ends; f.g.damage("d", "a", 999, "Test"); f.wait(0.05); assert.equal(e.ends, ends + 3); });
test("crossing Weir slows and shows a foe, not a mate", () => { const f = field("sluice", 5); f.of("a").yaw = Math.PI / 2; f.put("a", 66, 50, Math.PI / 2); f.cast("Q"); f.wait(1.4); for (const id of ["b", "c"]) { f.put(id, id === "b" ? 62.5 : 61, 51.5, 0); f.of(id).yaw = 0; } f.wait(0.8, { b: Btn.back, c: Btn.back }); assert.ok(f.fx.has("b", "slow") && f.fx.has("b", "reveal")); assert.ok(!f.fx.has("c", "slow")); });
test("fumes wither foes and mend Tannin", () => { const f = field("tannin", 2.5); f.p("a").hp = 60; down(f, "a", -1.2); f.cast("Q"); f.wait(3.2); assert.ok(f.p("a").hp > 65); assert.ok(f.kits.withered("b") > 15); assert.equal(f.kits.withered("a"), 0); });
test("Wall Tap and Fault Line: a blow through a wall, and a second ability roots", () => {
  const f = field("maul", 5); f.cast("E"); f.wait(1.6); assert.ok(f.fx.has("b", "concuss") && !f.fx.has("b", "root")); f.cast("C"); f.wait(0.9); assert.ok(f.p("b").hp <= 30); assert.ok(f.fx.has("b", "root"));
});
test("Terrier finds a foe, stuns, and its basket gives the charge back", () => { const f = field("burrow", 8); f.cast("Q"); f.wait(1.6); assert.ok(f.fx.has("b", "concuss")); const e = f.thing("basket")!; assert.ok(e); f.wait(6.1); f.of("a").body = { ...newBody(e.x, e.y + 0.05, e.z), ground: true }; f.wait(0.1); assert.equal(f.p("a").charges.Q, 1); });
test("Trip Switch silences foes and their devices", () => { const f = field("breaker", 5); down(f, "a", -0.4); f.cast("E"); f.wait(2.6); assert.ok(f.fx.has("b", "suppress") && f.fx.has("b", "reveal") && !f.fx.has("c", "suppress")); f.p("b").charges.C = 1; assert.ok(!f.g.abilities.cast("b", { slot: "C", yaw: 0, pitch: 0 })); });
test("Hound goes where Bramble looks and fire makes it leap", () => { const f = field("bramble", 7); f.cast("Q"); f.wait(0.95); f.wait(0.1, { a: Btn.fire }); assert.ok(f.fx.has("b", "concuss")); assert.ok(!f.kits.of("a").active.length); });
test("Poultice mends mates and clears what ails them", () => { const f = field("bramble"); f.p("c").hp = 40; f.p("a").hp = 40; f.fx.add("c", "slow", 9, 0.4); f.cast("C"); f.wait(4.6); assert.ok(f.p("c").hp > 90); assert.equal(f.p("a").hp, 40); assert.ok(!f.fx.has("c", "slow")); });
test("Sounding shows foes in plain sight and comes back sooner for it; Harpoon goes through", () => { const f = field("fathom", 10); down(f, "a", 0.05); f.cast("E"); f.wait(3.1); assert.ok(f.g.abilities.state("a").refill.E! < f.g.time + 38); const g = field("fathom", 10); g.cast("X"); g.wait(0.9); g.wait(0.1, { a: Btn.fire }); assert.ok(g.p("b").hp <= 20); });
test("Service Lift fills the magazine; House Pistol has six exact shots", () => {
  const f = field("porter"); f.cast("E"); f.wait(0.4); const gun = f.of("a").guns[1]!; gun.mag = 1; f.put("a", 60, 50); f.cast("E"); assert.ok(gun.mag > 5); f.wait(0.5); f.put("a", 62.5, 47); f.cast("Q"); f.wait(0.6); f.wait(0.05, { a: Btn.fire }); assert.ok(f.p("b").hp < 100); assert.equal(f.kits.of("a").active[0].n.left, 5);
});
test("Latch holds and shows the first foe, then sets itself again; it can be shot", () => { const f = field("tumbler", 12); down(f); f.cast("C"); f.wait(2); const e = f.thing("trap")!; f.put("b", e.x, -e.z + 0.5); f.wait(0.1); assert.ok(f.fx.has("b", "root") && f.fx.has("b", "reveal")); assert.ok(f.thing("trap")); f.kits.shot({ x: e.x, y: e.y + 0.2, z: e.z - 5 }, { x: 0, y: 0, z: 1 }, 9, 30, "b"); assert.ok(!f.thing("trap")); });
test("Bell Line hears running, not walking", () => { const f = field("trawl", 12); down(f); f.cast("Q"); f.wait(1.5); const e = f.thing("trap")!; f.put("b", e.x, -e.z + 4, 0); f.wait(0.6, { b: Btn.back | Btn.walk }); assert.ok(!f.fx.has("b", "concuss")); f.wait(0.5, { b: Btn.back }); assert.ok(f.fx.has("b", "concuss")); });
test("Haul In drags the first foe close, unarmed", () => { const f = field("trawl", 12); f.cast("X"); f.wait(1.8); assert.ok(Math.abs(f.of("b").body.z - f.of("a").body.z) < 3.5); assert.ok(f.fx.has("b", "disarm")); });
test("Toy Soldier shoots what it sees, and Closing Time holds foes unless broken", () => {
  const f = field("tinker", 10); down(f); f.cast("E"); f.wait(3.5); assert.ok(f.p("b").hp < 95 && f.p("b").hp > 20); f.kits.remove(f.thing("turret")!); f.cast("X"); f.wait(1); const e = f.kits.things.find((x) => x.name === "Closing Time")!; assert.ok(e); f.wait(9.2); assert.ok(["root", "disarm", "suppress"].every((w) => f.fx.has("b", w as "root")));
});
test("Second Dose brings a fallen mate back; Tonic past full is lent", () => { const f = field("balm"); f.put("c", 62.5, 50); f.g.damage("c", "b", 999, "Test"); down(f, "a", -0.35); assert.ok(f.cast("X")); f.wait(1.4); assert.ok(f.p("c").alive); assert.equal(f.p("c").hp, 100); down(f, "a", 0.3); f.cast("E"); f.wait(5.6); assert.ok(f.fx.has("a", "overheal")); });
test("Objection stops thrown things and pays for it; Above the Law shrugs off harm", () => {
  const f = field("bailiff", 10); f.p("a").ult = 0; down(f); f.cast("E"); f.wait(0.5); f.p("b").charges.Q = 1; f.g.abilities.cast("b", { slot: "Q", yaw: Math.PI, pitch: 0 }); f.kits.release(f.of("b")); f.wait(1); assert.equal(f.p("a").ult, 1); assert.ok(!f.fx.has("a", "concuss"));
  f.p("a").ult = 7; f.cast("X"); f.wait(0.8); f.fx.add("a", "slow", 5, 0.5, "b"); f.fx.add("a", "blind", 5, 1, "b"); assert.ok(!f.fx.has("a", "slow") && !f.fx.has("a", "blind")); f.p("a").hp = 50; f.wait(1); assert.ok(f.p("a").hp > 58);
});
test("Nail Bed slows, and the limp stays; Magnet Yard takes guns down", () => { const f = field("farrier", 12); down(f); f.cast("C"); f.wait(1); const e = f.thing("trap")!; f.wait(0.05, { a: Btn.use }); assert.ok(f.thing("zone"), "F sets it off"); f.put("b", e.x, -e.z); f.wait(0.5); assert.ok(f.fx.left("b", "slow") > 1.5); f.put("b", 62.5, 52); f.cast("X"); f.wait(1.1); assert.ok(f.fx.has("b", "disarm") && !f.fx.has("c", "disarm")); });
test("nobody defuses or sets the charge while out of reach", () => { const f = field("ditto"); f.g.match.carrier = "a"; f.cast("X"); f.wait(0.8); f.wait(0.2, { a: Btn.use }); assert.equal(f.g.match.action, null); });
test("nobody stands in the wall they raise, and mates see a borrowed gun", () => {
  for (const [who, slot] of [["stoker", "C"], ["sluice", "Q"], ["tannin", "E"], ["orrery", "X"]] as const) { const f = field(who); f.cast(slot); f.wait(2); const near = Math.min(...f.kits.things.filter((e) => e.kind === "rail" && e.len > 0).map((e) => Math.max(0, Math.abs(-e.z - 47) - e.len / 2))); assert.ok(near > 1, `${who}: ${near}`); }
  const p = field("porter"), gun = () => p.g.snapshotFor("c").others.find((o) => o.index === p.of("a").index)!.weapon; p.cast("Q"); p.wait(0.6); assert.equal(gun(), "magnate"); p.cast("Q"); p.wait(0.1); assert.equal(gun(), "pip"); assert.equal(p.p("a").charges.Q, 1, "unused, so it is given back");
});
test("an ability is taken in hand first: the gun stays quiet, the key puts it away, fire spends it", () => {
  const f = field("breaker", 12), mag = f.of("a").guns[1]!.mag, press = () => f.g.abilities.cast("a", { slot: "Q", yaw: 0, pitch: 0 }); assert.ok(press()); f.wait(0.5); assert.equal(f.p("a").charges.Q, 2); assert.equal(f.kits.status("a")!.ready!.slot, "Q"); assert.ok(press()); f.wait(0.5); assert.ok(!f.kits.of("a").ready); assert.equal(f.p("a").charges.Q, 2);
  press(); f.wait(0.4); f.wait(0.05, { a: Btn.fire }); assert.ok(f.thing("lob")); assert.equal(f.p("a").charges.Q, 1); assert.equal(f.of("a").guns[1]!.mag, mag); press(); f.fx.add("a", "suppress", 1); f.wait(0.05); assert.ok(!f.kits.of("a").ready, "silence takes it away");
});
test("Flare Pan swings left with fire and right with aim, and the short lob falls short", () => {
  const end = (who: string, slot: Slot, alt: boolean, s: number) => { const f = field(who, 30); f.cast(slot, { alt }); let last = { x: 0, z: 0 }; for (let i = 0; i < 64 * s; i++) { f.wait(1 / 64); const e = f.thing("lob"); if (e) last = { x: e.x, z: e.z }; } return last; };
  const left = end("stoker", "E", false, 1), right = end("stoker", "E", true, 1); assert.ok(left.x < 61.7, `${left.x}`); assert.ok(right.x > 63.3, `${right.x}`); assert.ok(end("breaker", "Q", true, 0.6).z > end("breaker", "Q", false, 0.6).z + 2);
});
test("a flash fades with the angle, not all at once", () => { const blind = (deg: number) => { const f = field("breaker", 8), b = f.of("b"); b.yaw = Math.PI + deg * Math.PI / 180; f.kits.flash({ x: 62.5, y: 1.7, z: -47 }, 30, 2, "a"); return f.fx.left("b", "blind"); }; assert.ok(blind(0) > 1.95 && blind(50) > 1.95); assert.ok(blind(75) < 1.4 && blind(75) > 0.8); assert.ok(blind(170) < 0.3 && blind(170) > 0.1); });
test("Hound: Bramble stands still and sees through it; calling it back, a hit on them, or shots end it for nothing", () => {
  const send = () => { const f = field("bramble", 12); f.cast("Q"); f.wait(0.5); assert.ok(f.thing("guide")); return f; };
  const f = send(), z = f.of("a").body.z; f.wait(0.5, { a: Btn.forward }); assert.ok(Math.abs(f.of("a").body.z - z) < 0.05); assert.ok(f.thing("guide")!.z < z - 3); f.g.abilities.cast("a", { slot: "Q", yaw: 0, pitch: 0 }); f.wait(0.1); assert.ok(!f.thing("guide") && !f.fx.has("b", "concuss"));
  const h = send(); h.g.damage("a", "b", 10, "Test"); h.wait(0.05); assert.ok(!h.thing("guide")); const s = send(), e = s.thing("guide")!; s.kits.shot({ x: e.x, y: e.y + 0.3, z: e.z - 5 }, { x: 0, y: 0, z: 1 }, 9, 100, "b"); s.wait(0.05); assert.ok(!s.thing("guide") && !s.kits.of("a").active.length);
  const w = send(); w.put("d", 62.5, 40, 0); w.of("a").yaw = 0; w.wait(3.2); assert.ok(!w.fx.has("b", "concuss"), "only a leap stuns");
});
test("Drift Glass flies by keys and tells its owner what it sees", () => { const f = field("fathom", 12); f.of("a").pitch = 0.3; f.cast("C"); f.wait(0.5); const e = f.thing("guide")!, y = e.y; f.wait(0.3); assert.equal(f.thing("guide")!.y, y, "hangs still"); f.wait(0.5, { a: Btn.forward }); assert.ok(e.y > y + 0.5); f.wait(0.05, { a: Btn.fire }); assert.ok(f.fx.has("b", "reveal")); });
test("walls turn with aim, and Ash Curtain bends while fire is held", () => {
  const f = field("balm", 14); down(f, "a", -0.45); f.g.abilities.cast("a", { slot: "C", yaw: 0, pitch: -0.45 }); f.wait(0.1); f.wait(0.05, { a: Btn.aim }); f.wait(0.5); f.wait(0.05, { a: Btn.fire }); f.wait(0.6); const w = f.thing("wall")!; assert.ok(Math.abs(Math.sin(w.yaw)) > 0.99, `${w.yaw}`);
  const c = field("stoker", 30); c.cast("C"); c.wait(0.4, { a: Btn.fire }); c.of("a").yaw = 0.8; c.wait(0.5, { a: Btn.fire }); const yaws = new Set(c.kits.things.filter((e) => e.kind === "rail" && e.len > 0).map((e) => e.yaw.toFixed(1))); assert.ok(yaws.size > 1, [...yaws].join());
});
test("F picks a trap up again from close by, not from afar", () => { const f = field("tumbler", 30); down(f); f.cast("C"); f.wait(1.5); assert.equal(f.p("a").charges.C, 1); const e = f.thing("trap")!; f.put("a", e.x, -e.z - 9, 0, -0.17); f.wait(0.1, { a: Btn.use }); assert.ok(f.thing("trap")); f.wait(0.1); f.put("a", e.x, -e.z - 1.5, 0, -0.75); f.wait(0.1, { a: Btn.use }); assert.ok(!f.thing("trap")); assert.equal(f.p("a").charges.C, 2); });
