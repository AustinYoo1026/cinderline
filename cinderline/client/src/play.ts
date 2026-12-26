/** Joins rooms, predicts the local player, smooths everybody else and drives the frame. */
import RAPIER from "@dimforge/rapier3d-compat";
import { Client, type Room } from "@colyseus/sdk";
import * as THREE from "three";
import { CONCUSS, inHand, kitOf, lentGun, ON_PLAN, type KitAbility } from "../../shared/src/agents.js";
import { agent, MOVE, NET, weapon } from "../../shared/src/config.js";
import { drawGun, gunSpeed, isLoud, newGun, recoilAt, sightsUp, spreadOf, stepGun, wallsAlong, type GunState, type Shot, type Vec } from "../../shared/src/guns.js";
import { Btn, eyeHeight, Mover, newBody, speedOf } from "../../shared/src/move.js";
import { ACT, applyNews, decodeSnapshot, encodeInputs, MSG, type Command, type EntityNews, type EntityView, type MatchView, type Other, type Snapshot } from "../../shared/src/protocol.js";
import { quick } from "../../shared/src/quick.js";
import { surfaceOf, type Surface } from "../../shared/src/surface.js";
import { aimSpot } from "../../shared/src/targeting.js";
import { buildLevel, heightAt, MAP, raiseWall, type Level } from "../../shared/src/world.js";
import { buildArms, preloadAgents } from "./agent-model.js";
import { AbilityView } from "./ability-view.js";
import * as audio from "./audio.js";
import { buildMarker, handProps } from "./kit-view.js";
import { buildBarriers, buildFigure, buildStage, Effects, gunModel, muzzleOf, sightHeight, preloadGuns, type Figure } from "./scene.js";
import { canBuy, set, settings, ui } from "./store.js";
import type { Action } from "./binds.js";
import { buildCharge } from "./charge.js";
import { buildTown, material } from "./town.js";

const stage = buildStage(document.querySelector("#view")!), camera = new THREE.PerspectiveCamera(75, 1, 0.03, 2800), /** What the player holds. It is drawn as if through a lens of its own, so it keeps its size whatever the field of view, and shrunk towards the eye, so it never sticks into a wall. Neither shows. */
  view = new THREE.Group(), VIEW_LENS = Math.tan(54 / 2 * Math.PI / 180), VIEW_DEPTH = 0.5, hands = new THREE.Group(), effects = new Effects(stage.scene), town = buildTown(), props = new THREE.Group(), abilities = new AbilityView(stage.scene, (n) => handAt(n)), marker = buildMarker(stage.scene), barriers = buildBarriers(), charge = buildCharge();
stage.scene.add(town.root, barriers, charge.root, camera); void town.ready.then(() => { stage.renderer.shadowMap.needsUpdate = true; void abilities.warm(stage.renderer, camera); }); camera.add(view); view.add(hands, props); props.position.set(0, -0.16, -0.5); barriers.visible = false; camera.rotation.order = "YXZ";
let level: Level, mover: Mover, room: Room | null = null, rate = 64, body = newBody(55, 0, -86), gun: GunState = newGun(weapon("pip")), slot = 1, yaw = 0, pitch = 0, seq = 0, bank = 0, pending: Command[] = [];
let snaps: Snapshot[] = [], offset: number | null = null, shake = new THREE.Vector3(), kick = 0, stepped = 0, sway = 0, dip = 0, lagX = 0, lagY = 0, seenYaw = 0, seenPitch = 0, aimed = 0, lastBeep = 0, shownGun = "", lastRound = 0;
const figures = new Map<number, { figure: Figure; key: string; x: number; y: number; z: number; walked: number; hits: number; act: number }>(), now = () => performance.now() / 1000;
/** Where a player's hands are, for things that start there. */
function handAt(index: number): THREE.Vector3 | null { if (index === mine()?.index && mine()?.alive) { view.updateWorldMatrix(true, false); return view.localToWorld(new THREE.Vector3(0.12, -0.16, -0.5)); } const f = figures.get(index); return f ? f.figure.root.localToWorld(new THREE.Vector3(0.1, 1.25, -0.45)) : null; }
const running = (slot: string) => ui.status.kit?.active.find((a) => a.slot === slot), effect = (what: string) => ui.status.kit?.effects.find((e) => e.what === what);
/** Just asked for something to hold: the trigger is its own before the server has answered. */
let taking = 0;
/** What the player sees through, and where they looked before. */
let eyes: THREE.Object3D | null = null, before = [0, 0];
/** True while an ability has the hands; the server ignores the trigger then, so the client does too. */
function handsBusy() { const kit = kitOf(mine()?.agent ?? ""); return ui.jar !== null || now() < taking || !!ui.status.kit?.ready || !!effect("disarm") || !!kit && (ui.status.kit?.active ?? []).some((a) => a.slot !== "offer" && kit.abilities[a.slot as "C"].weapon !== "free"); }
/** The ability that puts a gun of its own in the player's hands, while it lasts. */
const lent = () => ui.status.kit?.active.find((a) => kitOf(mine()?.agent ?? "")?.abilities[a.slot as "C"]?.kind === "sidearm"); let lentLeft = 0;
const gunId = (s: number) => (s === 0 ? ui.match?.you?.primary : s === 1 ? ui.match?.you?.sidearm : "pick") ?? "pip";
const mine = () => ui.match?.players.find((p) => p.id === ui.me), serverNow = () => now() + (offset ?? 0);

const endpoint = () => { const custom = new URLSearchParams(location.search).get("server"); return custom && /^wss?:\/\//.test(custom) ? custom : `${location.protocol === "https:" ? "wss" : "ws"}://${location.hostname}:2567`; };
export async function connect(how: "quick" | "private" | "code", name: string, code = "") {
  set({ screen: "joining", error: "" }); audio.wake();
  try {
    await RAPIER.init(); if (!level) { level = buildLevel(RAPIER); mover = new Mover(level); }
    const c = new Client(endpoint()), o = { name }; room = how === "quick" ? await c.joinOrCreate("match", o) : how === "private" ? await c.create("match", { ...o, private: true }) : await c.joinById(code.trim().toUpperCase(), o); wire(room);
  } catch (e) { console.warn(e); set({ screen: "menu", error: how === "code" ? "No open lobby has that code." : "Could not reach the game server. Is it running?" }); }
}
const SEAT = "cinderline.seat", keepSeat = () => { if (room) sessionStorage.setItem(SEAT, JSON.stringify({ token: room.reconnectionToken, at: Date.now() })); };
/** After a reload in the middle of a match: the server keeps the place for 30 seconds. */
export async function rejoin() {
  let seat: { token: string; at: number } | null = null; try { seat = JSON.parse(sessionStorage.getItem(SEAT) ?? "null"); } catch { /* junk */ } sessionStorage.removeItem(SEAT); if (!seat || Date.now() - seat.at > 29e3) return;
  set({ screen: "joining", error: "" }); try { await RAPIER.init(); level = buildLevel(RAPIER); mover = new Mover(level); room = await new Client(endpoint()).reconnect(seat.token); wire(room); } catch { set({ screen: "menu", error: "That match is over or could not be rejoined." }); }
}
addEventListener("pagehide", keepSeat);
export const leave = () => { void room?.leave(); };
export const send = (type: string, data?: unknown) => { (room as any)?.send(type, data); };
/** Walls that players put up, so that predicted steps and tracers meet them here as on the server. */
const raised = new Map<number, () => void>();
function raise(list: EntityView[]) {
  const up = list.filter((e) => e.kind === "wall" && e.still); for (const [id, drop] of raised) if (!up.some((e) => e.id === id)) { drop(); raised.delete(id); }
  for (const e of up) if (!raised.has(e.id)) raised.set(e.id, raiseWall(level, e.r, e));
}
function wire(r: Room) {
  const on = (t: string, f: (m: any) => void) => (r as any).onMessage(t, f); snaps = []; offset = null; seq = 0; pending = []; lastRound = 0;
  // The library reconnects by itself; the server counts inputs on from where it was.
  r.onDrop(() => { offset = null; pending = []; set({ banner: "Connection lost. Reconnecting…" }); }); r.onReconnect(() => { snaps = []; r.send(MSG.hello); set({ banner: "" }); });
  on(MSG.hello, (m) => { rate = m.tickRate; set({ me: m.id, code: m.code, host: m.host, screen: "match" }); });
  on(MSG.match, (m: MatchView) => { level.setBarriers(m.phase === "buy"); barriers.visible = m.phase === "buy"; if (ui.match?.phase === "buy" && m.phase !== "buy") set({ shop: false }); if (m.phase === "buy" && (m.round !== lastRound || ui.match?.phase !== "buy" || ui.match.attackers !== m.attackers)) { lastRound = m.round; set({ shop: true, banner: "", devPanel: false }); document.exitPointerLock?.(); aimAtStart(); } set({ match: m, hp: m.you?.hp ?? 0 }); });
  on(MSG.snapshot, (b) => receive(decodeSnapshot(new Uint8Array(b))));
  on(MSG.shot, (list: any[]) => { for (const s of list) { const own = s.by === mine()?.index; if (own) continue; const from = barrel(s), hostile = ui.match?.players.find((p) => p.index === s.by)?.team !== mine()?.team; s.ends.slice(0, 3).forEach((e: any) => land(s.weapon, e.from ?? s.from, e.at, e.hit, hostile)); audio.gunshot(s.weapon, s.from); if (weapon(s.weapon).class !== "melee") { const quiet = weapon(s.weapon).quiet && hostile; for (const e of s.ends) effects.shot(e.from ? new THREE.Vector3(e.from.x, e.from.y, e.from.z) : from, new THREE.Vector3(e.at.x, e.at.y, e.at.z), e.hit, !quiet); } } });
  on("hit", (h) => { if (h.by === ui.me) { const f = figures.get(ui.match?.players.find((p) => p.id === h.victim)?.index ?? -1); if (f) f.hits++; audio.hit(h.part === "head"); set({ hitAt: now(), hitHead: h.part === "head" }); } else { set({ hurtAt: now(), hurtFrom: h.from ? Math.atan2(h.from.x - body.x, -(h.from.z - body.z)) + yaw : null }); audio.hurt(); } });
  on(MSG.step, (p) => audio.step(p, groundAt(p.x, p.y, p.z)));
  const things = new Map<number, EntityView>(); on(MSG.entities, (news: EntityNews) => { const list = applyNews(things, news); raise(list); abilities.sync(list, mine()?.team); }); on(MSG.booms, (list: any[]) => list.forEach((b) => abilities.boom(b)));
  on(MSG.status, (s) => { blindFor = s.blind; set({ status: s }); });
  on(MSG.refused, (text) => { set({ error: text }); setTimeout(() => ui.error === text && set({ error: "" }), 2500); });
  on(MSG.events, (list: any[]) => { for (const e of list) event(e); });
  r.onLeave(() => { room = null; document.exitPointerLock?.(); for (const f of figures.values()) stage.scene.remove(f.figure.root); figures.clear(); abilities.clear(); raise([]); set({ placing: null, jar: null, status: { blind: 0, concussed: 0 }, screen: "menu", match: null, code: null, shop: false, devPanel: false, feed: [], banner: "" }); });
  r.send(MSG.hello); setInterval(() => { if (room === r) r.ping((ms) => set({ ping: ms })); }, 2000);
}
/** Face the way the map says, once a snapshot has put the player on a start. */
let aimPending = false; const STARTS = [...MAP.starts.Attack, ...MAP.starts.Defend] as [number, number, number][];
function aimAtStart() { aimPending = true; }
function event(e: any) {
  const name = (id: string) => ui.match?.players.find((p) => p.id === id)?.name ?? "?", we = mine()?.team;
  if (e.type === "kill") { let how = e.how; try { how = weapon(e.how).name; } catch { /* ability */ } const item = { id: Math.random(), text: `${e.by ? name(e.by) : "The town"}  [${how}${e.headshot ? ", head" : ""}]  ${name(e.victim)}`, mine: e.by === ui.me || e.victim === ui.me }; set({ feed: [...ui.feed.slice(-4), item] }); setTimeout(() => set({ feed: ui.feed.filter((f) => f !== item) }), 6000); if (e.by === ui.me) audio.chime([660, 990]); }
  if (e.type === "planted") { set({ banner: `Charge set at ${e.site}` }); audio.chime([440, 330]); setTimeout(() => set({ banner: "" }), 2500); }
  if (e.type === "roundWon") { set({ banner: `${e.team === we ? "Round won" : "Round lost"}: ${{ elimination: "team eliminated", time: "time ran out", detonation: "charge detonated", defuse: "charge defused", ended: "ended early" }[e.reason as string]}` }); audio.chime(e.team === we ? [523, 659, 784] : [392, 330, 262]); if (e.reason === "detonation" && ui.match?.charge) audio.blast(ui.match.charge); }
  if (e.type === "matchWon") set({ banner: e.team === we ? "Match won" : "Match lost" });
}

/** The same decisions the server takes for one input. */
function apply(c: Command, live: boolean) {
  const m = ui.match, dt = 1 / rate; if (!m || m.phase === "lobby" || !mine()?.alive) return;
  const busy = m.action?.by === ui.me, input = busy ? { ...c, buttons: c.buttons & Btn.crouch } : { ...c };
  if (!busy && c.slot !== slot && (c.slot !== 0 || m.you?.primary)) { slot = c.slot; zoomStage = 0; if (live) audio.equip(); gun = { ...newGun(weapon(gunId(slot))), mag: gun.mag, reserve: gun.reserve }; drawGun(weapon(gunId(slot)), gun); }
  const down = quick(mine()!.agent, body, input.buttons, input.yaw); if (down) { gun.equipping = Math.max(gun.equipping, down); gun.reloading = 0; } if (handsBusy()) input.buttons &= ~(Btn.fire | Btn.aim); const w = weapon(gunId(slot)), dizzy = !!effect("concuss"); if (dizzy && w.aim) input.buttons &= ~Btn.aim; mover.step(body, input, dt, gunSpeed(w, gun, input.buttons)); if (m.phase === "buy") input.buttons &= w.alt ? ~(Btn.fire | Btn.aim) : ~Btn.fire;
  const was = gun.reloading, shot = stepGun(w, gun, body, input, dt, dizzy ? CONCUSS.wobble : 0, 1, dizzy ? CONCUSS.fireRate : 1); if (!live) return; if (!was && gun.reloading) audio.reload(w.byRound ? w.byRound.start : w.reload, null);
  if (body.impact > 3) { dip = Math.min(0.16, body.impact * 0.011); audio.thud(null, body.impact); }
  if (shot) { audio.gunshot(w.id, null); kick = Math.min(1.6, kick + w.kick / 250 * (shot.alt ? w.alt!.kick : 1)); if (w.class !== "melee") drawShot(w.id, shot, w.alt?.burstAt); }
}
/** What the ground is made of under a place. */
function groundAt(x: number, y: number, z: number): Surface { const hit = level.world.castRay(new RAPIER.Ray({ x, y: y + 0.3, z }, { x: 0, y: -1, z: 0 }), 1, true, undefined, 0xffff0001); return hit ? surfaceOf(level, hit.collider.handle) : "stone"; }
/** Where someone else's shot is seen to leave from: the end of the gun they hold, or by the eye if that is not in view or is past what they hit. */
function barrel(s: any) {
  const f = figures.get(s.by), eye = new THREE.Vector3(s.from.x, s.from.y - 0.12, s.from.z); if (!f?.figure.root.visible || !f.figure.holder.parent || !f.figure.holder.visible) return eye;
  f.figure.holder.updateWorldMatrix(true, false); const tip = f.figure.holder.localToWorld(muzzleOf(s.weapon)), reach = tip.distanceTo(eye) + 0.2;
  return reach > 2 || s.ends.some((e: any) => eye.distanceTo(new THREE.Vector3(e.at.x, e.at.y, e.at.z)) < reach) ? eye : tip;
}
/** Where a bullet ended: the sound of what it struck, and the crack of one that came close. */
function land(id: string, from: Vec, to: Vec, body: boolean, hostile: boolean) {
  const w = weapon(id), dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, far = Math.hypot(dx, dy, dz); if (w.class === "melee" || far < 0.05) return; const d = { x: dx / far, y: dy / far, z: dz / far }, at = (t: number) => new THREE.Vector3(from.x + d.x * t, from.y + d.y * t, from.z + d.z * t);
  for (const wall of wallsAlong(level, from, d, far + 0.05, w.penetration)) { if (!body) audio.impact(wall.surface, at(wall.t)); }
  if (hostile && mine()?.alive) { const c = camera.position, t = Math.max(0, Math.min(far, (c.x - from.x) * d.x + (c.y - from.y) * d.y + (c.z - from.z) * d.z)), p = at(t); if (t > 3 && p.distanceTo(c) < 1.6) audio.whizz(p); }
}
/** Tracers of the player's own shot, before the server has answered. */
function drawShot(id: string, shot: Shot, burstAt = 0) {
  hands.updateWorldMatrix(true, false); const muzzle = (arms?.holder ?? hands).localToWorld(muzzleOf(id));
  let marks = 0; const fly = (start: THREE.Vector3, o: Vec, d: Vec, range: number) => { const hit = level.world.castRay(new RAPIER.Ray(o, d), range, true, undefined, 0xffff0001), t = hit?.timeOfImpact ?? range, end = new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t); effects.shot(start, end, !hit); if (hit && marks++ < 4) land(id, o, end, false, false); return hit ? null : end; };
  if (!shot.slug) { for (const d of shot.dirs) fly(muzzle, shot.origin, d, 120); return; }
  const burst = fly(muzzle, shot.origin, shot.slug, burstAt); if (burst) for (const d of shot.dirs) fly(burst, burst, d, 120);
}
function receive(s: Snapshot) {
  const lag = s.time - now(); offset = offset === null || Math.abs(lag - offset) > 0.25 ? lag : offset + (lag - offset) * 0.05; snaps.push(s); if (snaps.length > 40) snaps.shift();
  const old = { x: body.x, y: body.y, z: body.z }; body = s.own.body; gun = s.own.gun; slot = s.own.slot; pending = pending.filter((c) => c.seq > s.ack); for (const c of pending) apply(c, false);
  if (aimPending) { const start = STARTS.find(([e, n]) => Math.hypot(e - s.own.body.x, n + s.own.body.z) < 0.4); if (start) { yaw = -start[2] * Math.PI / 180; pitch = 0; aimPending = false; } }
  const dx = old.x - body.x, dy = old.y - body.y, dz = old.z - body.z; if (Math.hypot(dx, dy, dz) < 2) shake.add(new THREE.Vector3(dx, dy, dz)); else shake.set(0, 0, 0);
}

const HOLD: Partial<Record<Action, number>> = { forward: Btn.forward, back: Btn.back, left: Btn.left, right: Btn.right, jump: Btn.jump, crouch: Btn.crouch, walk: Btn.walk, fire: Btn.fire, aim: Btn.aim, reload: Btn.reload, use: Btn.use, C: Btn.ability, Q: Btn.ability, E: Btn.ability, X: Btn.ability };
/** Actions held down, those switched on by a toggle, and wheel notches, which count as held until one command has carried them. */
const holding = new Set<Action>(), toggled = new Set<Action>(), notches = new Set<Action>(), actionOf = (input: string) => (Object.keys(settings.binds) as Action[]).find((a) => settings.binds[a] === input);
const letGo = () => { holding.clear(); toggled.clear(); notches.clear(); zoomStage = 0; }, isDown = (a: Action) => holding.has(a) || toggled.has(a) || notches.has(a);
let photo: number[] | null = null;
let quickNext = 0, quickAgain = 0;
let want = 1, blindFor = 0;
/** Scopes with several steps: the aim button goes through them and back out. 0 is the hip. */
let zoomStage = 0; const steps = () => { const z = weapon(gunId(slot)).aim?.zoom; return z && z.length > 1 ? z.length : 0; };
export function cast(slot: "C" | "Q" | "E" | "X", target?: { x: number; z: number; y?: number }, alt = isDown("aim")) {
  const me = mine(), you = ui.match?.you; if (!me || !you || (ui.match!.phase !== "live" && ui.match!.phase !== "planted")) return;
  const a = agent(me.agent).abilities[slot], kit = kitOf(me.agent)?.abilities[slot] as KitAbility | undefined; if (!me.alive && !kit?.usableDead) return;
  const has = slot === "X" ? me.ult >= a.points! : you.charges[slot] > 0, onPlan = ON_PLAN.has(a.kind) || (a.kind === "peal" && !running("X"));
  if (!target && onPlan) { if (has || ui.placing) { set({ placing: ui.placing === slot || !has ? null : slot, jar: null }); if (ui.placing) document.exitPointerLock(); else lock(); } return; }
  if (!target && a.kind === "jar") { if (has || ui.jar) { set({ jar: ui.jar ? null : { far: 14, drop: false, ok: true } }); if (ui.jar) zoomStage = 0; } return; }
  // These move the body at once, so they travel with the inputs instead of beside them.
  if (me.agent === "kestrel" && now() > quickAgain && ((slot === "E" && running("E")) || (slot === "Q" && has))) { quickNext = slot === "E" ? Btn.quickE : Btn.quickQ; quickAgain = now() + 0.4; return; }
  if (kit && has && inHand(kit) && !ui.status.kit?.ready) taking = now() + 0.25;
  send(MSG.cast, { slot, yaw, pitch, alt, target });
  // With smokes to spare the plan stays open for the next one.
  if (ui.placing && !(a.kind === "remoteSmoke" && you.charges[slot as "C"] > 1)) { set({ placing: null }); lock(); }
}
/** The spot a jar would go to: along the view, at the chosen distance, kept within the heights the server allows. */
function jarSpot() {
  const j = ui.jar!, a = agent(mine()!.agent).abilities.E, c = Math.cos(pitch), x = body.x - Math.sin(yaw) * c * j.far, z = body.z - Math.cos(yaw) * c * j.far, ground = heightAt(x, -z), y = body.y + eyeHeight(body) + Math.sin(pitch) * j.far;
  return { x, z, y: Math.max((ground ?? 0) + 0.2, Math.min((ground ?? 0) + a.params.maxUp, y)), ground: ground ?? 0, ok: ground !== null && Math.hypot(x - body.x, z - body.z) <= a.params.range, r: a.params.radius };
}
const inMatch = () => ui.screen === "match" && !!ui.match && ui.match.phase !== "lobby";
/** Opens or shuts a panel over the game, and hands the mouse over accordingly. */
function panel(change: { shop?: boolean; devPanel?: boolean }) { set({ shop: false, devPanel: false, ...change }); if (change.shop || change.devPanel) document.exitPointerLock(); else lock(); }
/** Something was pressed. False if it means nothing here, so the browser may have it. */
function press(input: string): boolean {
  const a = actionOf(input); if (!a) return false; const wheel = input.startsWith("Wheel");
  if (a === "scores") { if (!wheel) set({ scores: true }); return true; }
  if (a === "dev") { if (ui.code && ui.host === ui.me && inMatch()) panel({ devPanel: !ui.devPanel }); return true; }
  if (a === "shop") { if (canBuy()) panel({ shop: !ui.shop }); return true; }
  if (ui.jar && ui.locked && (a === "fire" || a === "aim")) { if (a === "aim") set({ jar: { ...ui.jar, drop: !ui.jar.drop } }); else { const p = jarSpot(); if (p.ok) { cast("E", { x: p.x, y: p.y, z: p.z }, ui.jar.drop); set({ jar: null }); } } return true; }
  if (a === "aim" && mine()?.agent === "dynamo" && running("E") && (ui.match?.you?.charges.E ?? 0) > 0) { if (now() > quickAgain) { quickNext = Btn.quickE; quickAgain = now() + 0.4; } return true; }
  if (wheel) notches.add(a); else if ((a === "crouch" && settings.toggleCrouch) || (a === "walk" && settings.toggleWalk) || (a === "aim" && settings.toggleAim && !steps())) { if (!toggled.delete(a)) toggled.add(a); } else holding.add(a);
  if (a === "aim") zoomStage = handsBusy() ? 0 : (zoomStage + 1) % (steps() + 1);
  if (a === "inspect") arms?.inspect();
  if (a === "C" || a === "Q" || a === "E" || a === "X") cast(a);
  if (a === "use" && mine()?.agent === "cairn") send(MSG.fetch);
  const has = [!!ui.match?.you?.primary, true, true], hold = (n: number) => { if (has[n] && n !== want) { want = n; toggled.delete("aim"); } };
  if (a === "primary") hold(0); if (a === "sidearm") hold(1); if (a === "knife") hold(2);
  if (a === "next" || a === "previous") { let n = want; do n = (n + (a === "next" ? 1 : 2)) % 3; while (!has[n]); hold(n); }
  return true;
}
function release(input: string) { const a = actionOf(input); if (a === "scores") set({ scores: false }); if (a) holding.delete(a); }
const typing = (e: Event) => ui.settings || ["INPUT", "SELECT", "TEXTAREA"].includes((e.target as HTMLElement).tagName ?? "");
addEventListener("keydown", (e) => { if (!inMatch() || typing(e)) return; const a = actionOf(e.code); if (a && (ui.locked || a === "scores")) e.preventDefault(); if (!e.repeat) press(e.code); });
addEventListener("keyup", (e) => release(e.code)); addEventListener("blur", () => { letGo(); set({ scores: false }); });
/** Takes the mouse, without the system's acceleration where the browser can. */
export function lock() {
  const c = stage.renderer.domElement as HTMLCanvasElement & { requestPointerLock(o?: { unadjustedMovement: boolean }): Promise<void> | undefined };
  if (!settings.raw) { c.requestPointerLock()?.catch?.(() => {}); return; } c.requestPointerLock({ unadjustedMovement: true })?.catch?.((e: Error) => { if (e.name === "NotSupportedError") c.requestPointerLock()?.catch?.(() => {}); });
}
/** Fills the screen. There the browser also lets the game keep keys like Ctrl+W for itself. */
export async function fullscreen() {
  if (document.fullscreenElement) { await document.exitFullscreen(); return; } await document.documentElement.requestFullscreen();
  const keyboard = (navigator as { keyboard?: { lock(keys: string[]): Promise<void> } }).keyboard; await keyboard?.lock(Object.values(settings.binds).filter((b) => !/^(Mouse|Wheel)/.test(b))).catch(() => {});
}
stage.renderer.domElement.addEventListener("mousedown", (e) => { if (ui.locked) { e.preventDefault(); press(`Mouse${e.button}`); } else if (inMatch() && !ui.settings) panel({}); });
addEventListener("mouseup", (e) => release(`Mouse${e.button}`)); addEventListener("contextmenu", (e) => e.preventDefault());
// Side buttons would otherwise leave the page.
for (const type of ["mousedown", "mouseup"]) addEventListener(type, (e) => { if ((e as MouseEvent).button > 2) e.preventDefault(); });
document.addEventListener("pointerlockchange", () => { const locked = document.pointerLockElement !== null; if (!locked) letGo(); set({ locked }); });
addEventListener("mousemove", (e) => { if (!ui.locked) return; const zoomed = camera.fov < settings.fov - 1, k = 0.07 * Math.PI / 180 * settings.sensitivity * camera.fov / settings.fov * (zoomed ? settings.scoped : 1); yaw -= e.movementX * k; pitch = Math.max(-1.54, Math.min(1.54, pitch - e.movementY * k * (settings.invert ? -1 : 1))); });
addEventListener("wheel", (e) => { if (!ui.locked || !e.deltaY) return; if (ui.jar) { set({ jar: { ...ui.jar, far: Math.max(3, Math.min(80, ui.jar.far * (e.deltaY > 0 ? 0.9 : 1.1))) } }); return; } press(e.deltaY > 0 ? "WheelDown" : "WheelUp"); });

function others(dt: number) {
  const view = serverNow() - NET.interpolation; let i = snaps.length - 1; while (i > 0 && snaps[i].time > view) i--; const a = snaps[i], b = snaps[Math.min(i + 1, snaps.length - 1)]; if (!a) return [];
  const k = a === b ? 0 : Math.max(0, Math.min(1, (view - a.time) / (b.time - a.time))), seen = new Set<number>(), out: Other[] = [], team = mine()?.team;
  for (const p of a.others) {
    const q = b.others.find((o) => o.index === p.index) ?? p, info = ui.match?.players.find((x) => x.index === p.index); if (!info || ui.match?.phase === "lobby") continue; seen.add(p.index);
    const far = Math.hypot(q.x - p.x, q.z - p.z) > 3, t = far ? 1 : k, turn = Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw)), at = { ...q, x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, yaw: p.yaw + turn * t, crouch: p.crouch + (q.crouch - p.crouch) * t }; out.push(at);
    const key = `${info.agent}${info.team !== team}${settings.enemy}`; let f = figures.get(p.index); if (f && f.key !== key) { stage.scene.remove(f.figure.root); f = undefined; } if (!f) { f = { figure: buildFigure(info.agent, info.team !== team), key, x: at.x, y: at.y, z: at.z, walked: 0, hits: 0, act: 0 }; figures.set(p.index, f); stage.scene.add(f.figure.root); }
    if (!f.figure.root.visible) { f.x = at.x; f.y = at.y; f.z = at.z; } f.figure.root.visible = true;
    const sideways = (at.x - f.x) * Math.cos(at.yaw) - (at.z - f.z) * Math.sin(at.yaw), onward = -(at.x - f.x) * Math.sin(at.yaw) - (at.z - f.z) * Math.cos(at.yaw), per = 1 / Math.max(dt, 0.001); if (at.act === ACT.reload && f.act !== ACT.reload) audio.reload(weapon(at.weapon).reload, at); f.act = at.act;
    const moved = Math.hypot(at.x - f.x, at.z - f.z), speed = moved < 2 ? moved / Math.max(dt, 0.001) : 0, rise = Math.abs(at.y - f.y) < 2 ? (at.y - f.y) / Math.max(dt, 0.001) : 0; f.y = at.y; f.x = at.x; f.z = at.z; if (at.alive && at.ground && isLoud(weapon(at.weapon), speed)) { f.walked += moved; if (f.walked > MOVE.stride) { f.walked = 0; audio.step(at, groundAt(at.x, at.y, at.z)); } }
    f.figure.root.position.set(at.x, at.y, at.z); f.figure.root.rotation.y = at.yaw; f.figure.animate({ speed, crouch: at.crouch, pitch: at.pitch, alive: at.alive, ground: at.ground, weapon: at.weapon, rise, act: at.act, side: moved < 2 ? sideways * per : 0, forward: moved < 2 ? onward * per : 0, hit: f.hits }, dt); if ((ui.spectating && info.name === ui.spectating)) f.figure.root.visible = false;
  }
  for (const [n, f] of figures) if (!seen.has(n)) { if (ui.match?.players.some((p) => p.index === n)) f.figure.root.visible = false; /* out of sight, not gone */ else { stage.scene.remove(f.figure.root); figures.delete(n); } } return out;
}
/** Nearsight closes the fog in, and muffling dulls the sound. */
const fog = stage.scene.fog as THREE.Fog, DAY = new THREE.Color("#c9d9dd"), SKY = new THREE.Color("#b9d3df"), DIM = new THREE.Color("#1c1310"); let dim = 0;
function senses(dt: number, playing: boolean) {
  const near = playing && mine()?.alive ? effect("nearsight") : undefined, goal = near ? Math.min(1, near.left / 0.5) : 0; dim += (goal - dim) * Math.min(1, dt * 12); if (dim < 0.002) dim = 0;
  fog.color.lerpColors(DAY, DIM, dim); (stage.scene.background as THREE.Color).lerpColors(SKY, DIM, dim); const far = near?.amount ?? 5; fog.near = 70 * (1 - dim) + far * 0.4 * dim; fog.far = 190 * (1 - dim) ** 3 + far * (1 - (1 - dim) ** 3);
  const deaf = playing ? effect("deafen") : undefined; audio.muffle(deaf ? Math.min(1, deaf.left / 0.5) : 0);
  stage.dim.value = dim; material("Mountain").visible = dim < 0.02;
}
let arms: ReturnType<typeof buildArms> | null = null, armsOf = "", last = now(), hud = 0, frames = 0, fpsAt = now();
/** Where the gun's grip sits in front of the eye, in metres: right, up, back. */
const VIEW = { long: [0.165, -0.16, -0.44], short: [0.185, -0.14, -0.42], sights: [0, 0, -0.46], empty: [0.05, -0.24, -0.42] };
let nextFrame = 0, fitted = "";
/** The size the game is drawn at, and how that is laid over the window. */
function fit() {
  const { lines, shape, stretch, brightness, quality } = settings, key = [innerWidth, innerHeight, devicePixelRatio, lines, shape, stretch, brightness, quality].join(); if (key === fitted) return; fitted = key;
  const c = stage.renderer.domElement, aspect = shape || innerWidth / innerHeight, h = lines || innerHeight * Math.min(devicePixelRatio, { low: 1, medium: 1.5, high: 2 }[quality]); stage.renderer.setPixelRatio(1); stage.renderer.setSize(Math.round(h * aspect), Math.round(h), false); camera.aspect = aspect;
  const bars = shape !== 0 && !stretch, w = bars ? Math.min(innerWidth, innerHeight * aspect) : innerWidth, tall = bars ? w / aspect : innerHeight; Object.assign(c.style, { inset: "auto", left: `${(innerWidth - w) / 2}px`, top: `${(innerHeight - tall) / 2}px`, width: `${w}px`, height: `${tall}px`, filter: brightness === 1 ? "" : `brightness(${brightness})` }); document.body.style.background = bars ? "#000" : "";
}
function frame() {
  requestAnimationFrame(frame); const t = now(); if (settings.limit) { if (t < nextFrame - 0.0005) return; nextFrame = Math.max(t, nextFrame + 1 / settings.limit); } const dt = Math.min(0.1, t - last); last = t; fit();
  const m = ui.match, me = mine(), playing = room && m && m.phase !== "lobby"; if (ui.jar && (!me?.alive || (m?.phase !== "live" && m?.phase !== "planted"))) set({ jar: null }); if (ui.placing && m?.phase !== "live" && m?.phase !== "planted") set({ placing: null }); senses(dt, !!playing); const near = room ? others(dt) : []; let aiming = false; effects.update(dt); abilities.update(dt, t); blindFor = Math.max(0, blindFor - dt); (document.querySelector("#blind") as HTMLElement | null)?.style.setProperty("opacity", String(ui.spectating || !playing || !me?.alive ? 0 : Math.min(1, blindFor / 0.65) ** 0.8));
  if (playing) {
    if (!m.you?.primary && want === 0) want = 1; bank = Math.min(bank + dt, 0.25); let buttons = 0; if (ui.locked) { for (const set of [holding, toggled, notches]) for (const a of set) buttons |= HOLD[a] ?? 0; if (steps()) buttons = zoomStage ? buttons | Btn.aim : buttons & ~Btn.aim; } let sent = false;
    while (bank >= 1 / rate) { bank -= 1 / rate; const cmd: Command = { seq: ++seq, buttons: buttons | quickNext, yaw, pitch, slot: want, view: serverNow() - NET.interpolation }; quickNext = 0; notches.clear(); pending.push(cmd); if (pending.length > 128) pending.shift(); apply(cmd, true); sent = true; } if (sent) room!.sendBytes(MSG.input, encodeInputs(pending));
    const w = weapon(gunId(slot)); aiming = sightsUp(gun) && !!me?.alive; if (!me?.alive) zoomStage = 0; shake.multiplyScalar(Math.exp(-dt * 14)); let watch: Other | undefined; if (!me?.alive) watch = near.find((o) => o.alive && m.players.find((p) => p.index === o.index)?.team === me?.team);
    const ahead = Math.min(bank, 1 / rate), back = recoilAt(w, gun, body); if (watch) { camera.position.set(watch.x, watch.y + 1.64 - 0.5 * watch.crouch, watch.z); camera.rotation.set(watch.pitch, watch.yaw, 0); } else { camera.position.set(body.x + body.vx * ahead + shake.x, body.y + eyeHeight(body) + shake.y - dip - (me?.alive ? 0 : 1.2), body.z + body.vz * ahead + shake.z); camera.rotation.set(pitch + (me?.alive ? back.up * w.recoil.view * Math.PI / 180 : 0), yaw - (me?.alive ? back.side * w.recoil.view * Math.PI / 180 : 0), effect("concuss") ? Math.sin(t * 2.6) * 0.022 : 0); }
    const led = me?.alive ? kitOf(me.agent) : undefined, guide = led && ui.status.kit?.active.find((x) => { const a = x.slot !== "offer" && led.abilities[x.slot as "C"]; return a && a.kind === "guide" && !a.tune.free; }), seen = guide ? abilities.find("guide", me!.index) : null;
    if (seen !== eyes) { if (seen && !eyes) before = [yaw, pitch]; else if (!seen && eyes) { [yaw, pitch] = before; } eyes = seen; }
    if (eyes) { const low = led!.abilities[guide!.slot as "C"].tune.ground; eyes.visible = false; camera.position.set(eyes.position.x, eyes.position.y + (low ? 0.75 : 0), eyes.position.z); camera.rotation.set(pitch, yaw, 0); }
    const name = watch ? m.players.find((p) => p.index === watch!.index)!.name : ""; if (name !== ui.spectating) set({ spectating: name });
    const zoom = 1 + ((w.aim?.zoom[Math.max(0, zoomStage - 1)] ?? 1) - 1) * (me?.alive ? gun.aim : 0), goal = 2 * Math.atan(Math.tan(settings.fov * Math.PI / 360) / zoom) * 180 / Math.PI; camera.fov += (goal - camera.fov) * Math.min(1, dt * 40); const borrowed = lent(), id = borrowed ? lentGun(borrowed.slot as "C") : gunId(slot), v = weapon(id); if (borrowed && borrowed.count! < lentLeft) kick = Math.min(1.6, kick + v.kick / 250); lentLeft = borrowed?.count ?? 0; const own = me?.agent ?? "";
    if (own !== armsOf) { armsOf = own; shownGun = ""; hands.clear(); arms = own ? buildArms(own, gunModel) : null; if (arms) hands.add(arms.root); }
    if (arms) arms.animate(id, gun.reloading > 0 ? ACT.reload : ui.jar ? ACT.prepare : ui.status.kit?.act ?? 0, dt, !!running("E") && own === "dynamo"); else if (id !== shownGun) { shownGun = id; hands.clear(); void gunModel(id).then((g) => { if (shownGun === id && !arms) { hands.clear(); hands.add(g); } }); }
    const speed = speedOf(body); sway += speed * dt * 1.9; kick *= Math.exp(-dt * 13); const low = arms ? 0 : Math.max(gun.equipping / w.equip, gun.reloading > 0 ? 0.55 : 0), scoped = aiming && w.class === "sniper"; const kitBusy = handsBusy() && !!arms && !borrowed, orb = kitOf(me?.agent ?? "")?.id === "cairn" ? (["Q", "E", "X"] as const).find((k) => running(k)) : undefined; props.visible = !!me?.alive && !watch; handProps({ blades: me?.agent === "kestrel" ? running("X")?.count ?? 0 : 0, orb: orb ? agent("cairn").abilities[orb].kind : null, arc: me?.agent === "dynamo" && !!running("X") }, t, props); if (eyes) props.visible = false; hands.visible = !!me?.alive && !scoped && !watch && !eyes && (!!arms || !kitBusy);
    // Sights come up smoothly; walking, breathing, turning and landing move the gun a little. None of it touches where bullets go.
    aimed += ((aiming ? 1 : 0) - aimed) * Math.min(1, dt * 16); dip *= Math.exp(-dt * 9); const turnedX = Math.atan2(Math.sin(yaw - seenYaw), Math.cos(yaw - seenYaw)), turnedY = pitch - seenPitch, calm = 1 - aimed * 0.8, stride = speed / 5 * calm; seenYaw = yaw; seenPitch = pitch; lagX = Math.max(-0.07, Math.min(0.07, (lagX - turnedX * 0.35) * Math.exp(-dt * 11))); lagY = Math.max(-0.06, Math.min(0.06, (lagY - turnedY * 0.35) * Math.exp(-dt * 11)));
    const hip = v.class === "sidearm" || v.class === "melee" ? VIEW.short : VIEW.long, mix = (a: number, b: number) => a + (b - a) * aimed; hands.scale.setScalar(1);
    hands.position.set(mix(hip[0], VIEW.sights[0]) + Math.sin(sway) * 0.009 * stride, mix(hip[1], -sightHeight(w.id)) - Math.abs(Math.cos(sway)) * 0.01 * stride + Math.sin(t * 1.5) * 0.0018 * calm - low * 0.18 - dip * 0.35 - body.vy * 0.0022 * calm, mix(hip[2], VIEW.sights[2]) + kick * 0.05); hands.rotation.set(kick * 0.06 - low * 0.6 + lagY * calm, (1 - aimed) * (hip === VIEW.short ? 0.26 : 0.09) + lagX * calm, low * 0.3 + lagX * 0.5 * calm);
    if (kitBusy) { hands.position.set(VIEW.empty[0], VIEW.empty[1] - low * 0.18 - dip * 0.35, VIEW.empty[2]); hands.rotation.set(lagY, lagX, 0); }
    const lens = Math.tan(camera.fov * Math.PI / 360) / VIEW_LENS * VIEW_DEPTH; view.scale.set(lens, lens, VIEW_DEPTH);
    if (me?.alive && body.ground && isLoud(w, speed)) { stepped += speed * dt; if (stepped > MOVE.stride) { stepped = 0; audio.step(null, groundAt(body.x, body.y, body.z)); } }
    if (ui.jar) { const p = jarSpot(), y = ui.jar.drop ? p.ground + 1 : p.y; marker.ball({ x: p.x, y, z: p.z }, p.r, p.ok, ui.jar.drop ? 0 : p.y - p.ground); if (p.ok !== ui.jar.ok) set({ jar: { ...ui.jar, ok: p.ok } }); }
    else {
      const held = me?.alive && ui.status.kit?.ready ? kitOf(me.agent)!.abilities[ui.status.kit.ready.slot as "C"] : undefined, far = held ? ["trap", "turret", "ward", "barrier", "lantern"].includes(held.kind) ? held.tune.place ?? held.range : 0 : me?.alive && me.agent === "hollow" && running("C") && body.scale > 0 ? agent("hollow").abilities.C.params.range : 0;
      const spot = far ? aimSpot(level, { x: body.x, y: body.y + eyeHeight(body), z: body.z }, { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) }, far) : null;
      if (!spot) marker.hide(); else if (held?.kind === "barrier") marker.wall(spot, yaw + (ui.status.kit!.ready!.turned ? Math.PI / 2 : 0), held.tune.len, held.tune.high); else marker.spot(spot);
    }
    const c0 = m.charge, tele = kitOf(me?.agent ?? "")?.passive.tune.range ?? 0; let reach = false; if (tele && me?.alive && c0 && !c0.planted && me.team === m.attackers) { const dx = c0.x - body.x, dy = c0.y + 0.3 - body.y - eyeHeight(body), dz = c0.z - body.z, far = Math.hypot(dx, dy, dz), hit = level.world.castRay(new RAPIER.Ray({ x: body.x, y: body.y + eyeHeight(body), z: body.z }, { x: dx / far, y: dy / far, z: dz / far }), far - 0.05, true, undefined, 0xffff0001); reach = far < tele && !hit; } if (reach !== ui.reach) set({ reach }); charge.halo.visible = reach; charge.halo.scale.setScalar(1.25 + 0.08 * Math.sin(t * 6));
    charge.root.visible = !!m.charge; if (m.charge) { charge.blink(m.phase === "planted", t - lastBeep); charge.root.position.set(m.charge.x, m.charge.y + 0.21, m.charge.z); if (m.phase === "planted" && t - lastBeep > Math.max(0.16, m.clock / 42)) { lastBeep = t; audio.beep(m.charge); } } if (m.clock > 0 && m.phase !== "over") m.clock = Math.max(0, m.clock - dt);
  } else { marker.hide(); hands.visible = props.visible = false; const a = t * 0.05; camera.fov = 60; camera.position.set(55 + Math.sin(a) * 52, 34, -50 + Math.cos(a) * 52); camera.lookAt(55, 0, -50); if (photo) { camera.fov = 75; camera.position.set(photo[0], photo[2], -photo[1]); camera.rotation.set(photo[4], photo[3], 0); } }
  camera.updateProjectionMatrix(); audio.listen(camera.position.x, camera.position.y, camera.position.z, camera.rotation.y); stage.renderer.render(stage.scene, camera); frames++;
  if (t - hud > 0.05 && playing) { hud = t; const e = body.x, n = -body.z, area = [...MAP.callouts as unknown as [string, number[]][], ...[...MAP.areas].reverse().map((a) => [a.callout, a.rect] as [string, number[]])].find(([, r]) => e >= r[0] && e <= r[2] && n >= r[1] && n <= r[3]), held = lent(), w = weapon(held ? lentGun(held.slot as "C") : gunId(slot)); set({ mag: held ? held.count! : gun.mag, reserve: held ? 0 : gun.reserve, weapon: w.id, reloading: gun.reloading > 0 && !held, aiming, spread: held ? 0 : spreadOf(w, gun, body), callout: area?.[0] ?? "", x: e, z: n, yaw, mates: near.filter((o) => o.alive && m.players.find((p) => p.index === o.index)?.team === me?.team).map((o) => ({ x: o.x, z: -o.z })), foes: near.filter((o) => o.alive && o.spotted).map((o) => ({ x: o.x, z: -o.z })) }); }
  if (t - fpsAt > 1) { set({ fps: Math.round(frames / (t - fpsAt)) }); frames = 0; fpsAt = t; }
}
audio.walls((p) => { if (!level) return false; const c = camera.position, dx = p.x - c.x, dy = p.y + 0.4 - c.y, dz = p.z - c.z, n = Math.hypot(dx, dy, dz); return n > 1 && level.world.castRay(new RAPIER.Ray(c, { x: dx / n, y: dy / n, z: dz / n }), n - 0.4, true, undefined, 0xffff0001) !== null; });
void preloadGuns(); void preloadAgents(); frame(); void rejoin();
/** Read-only view for browser tests. */
(window as any).cinderline = { ui, send, town: town.ready, /** In the menu only: look at the town from east, north, up, yaw, pitch. */ photo(p: number[] | null) { photo = p; }, showCharge(e: number, n: number, up: number) { charge.root.visible = true; charge.root.position.set(e, up + 0.21, -n); }, get body() { return { ...body }; }, /** Corners of the held gun on screen, 0 to 1. */ get gunBox() { const v = new THREE.Vector3(), out = [1, 1, 0, 0]; camera.updateMatrixWorld(true); arms?.holder.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).project(camera); const x = v.x / 2 + 0.5, y = 0.5 - v.y / 2; out[0] = Math.min(out[0], x); out[1] = Math.min(out[1], y); out[2] = Math.max(out[2], x); out[3] = Math.max(out[3], y); } }); return out; }, get pending() { return pending.length; }, get entities() { return abilities.count; }, get drawCalls() { return stage.renderer.info.render.calls; }, turn(x: number, y: number) { if (ui.locked) { yaw -= x; pitch = Math.max(-1.54, Math.min(1.54, pitch - y)); } }, get running() { return ui.status.kit; }, look(y: number, p: number) { if (ui.match?.phase !== "live") { yaw = y; pitch = p; } } };
