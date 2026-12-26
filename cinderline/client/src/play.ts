/** Joins rooms, predicts the local player, smooths everybody else and drives the frame. */
import RAPIER from "@dimforge/rapier3d-compat";
import { Client, type Room } from "@colyseus/sdk";
import * as THREE from "three";
import { agent, NET, weapon } from "../../shared/src/config.js";
import { newGun, recoilAt, spreadOf, stepGun, type GunState } from "../../shared/src/guns.js";
import { Btn, eyeHeight, Mover, newBody, speedOf } from "../../shared/src/move.js";
import { decodeSnapshot, encodeInputs, MSG, type Command, type MatchView, type Other, type Snapshot } from "../../shared/src/protocol.js";
import { buildLevel, MAP, type Level } from "../../shared/src/world.js";
import { AbilityView } from "./ability-view.js";
import * as audio from "./audio.js";
import { buildBarriers, buildFigure, buildStage, buildTown, Effects, gunModel, muzzleOf, preloadGuns, type Figure } from "./scene.js";
import { set, settings, ui } from "./store.js";

const stage = buildStage(document.querySelector("#view")!), camera = new THREE.PerspectiveCamera(75, 1, 0.03, 260), hands = new THREE.Group(), effects = new Effects(stage.scene), abilities = new AbilityView(stage.scene), barriers = buildBarriers(), charge = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.42, 6), new THREE.MeshStandardMaterial({ color: "#d06a35", emissive: "#ff8b3d", emissiveIntensity: 0.6 }));
stage.scene.add(buildTown(), barriers, charge, camera); camera.add(hands); charge.visible = false; barriers.visible = false; camera.rotation.order = "YXZ";
let level: Level, mover: Mover, room: Room | null = null, rate = 64, body = newBody(55, 0, -86), gun: GunState = newGun(weapon("pip")), slot = 1, yaw = 0, pitch = 0, seq = 0, bank = 0, pending: Command[] = [];
let snaps: Snapshot[] = [], offset: number | null = null, held = 0, keys = new Set<string>(), shake = new THREE.Vector3(), kick = 0, stepped = 0, sway = 0, lastBeep = 0, shownGun = "", lastRound = 0;
const figures = new Map<number, { figure: Figure; key: string; x: number; z: number; walked: number }>(), now = () => performance.now() / 1000;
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
export const leave = () => { void room?.leave(); };
export const send = (type: string, data?: unknown) => { (room as any)?.send(type, data); };
function wire(r: Room) {
  const on = (t: string, f: (m: any) => void) => (r as any).onMessage(t, f); snaps = []; offset = null; seq = 0; pending = []; lastRound = 0;
  on(MSG.hello, (m) => { rate = m.tickRate; set({ me: m.id, code: m.code, host: m.host, screen: "match" }); });
  on(MSG.match, (m: MatchView) => { level.setBarriers(m.phase === "buy"); barriers.visible = m.phase === "buy"; if (ui.match?.phase === "buy" && m.phase !== "buy") set({ shop: false }); if (m.phase === "buy" && m.round !== lastRound) { lastRound = m.round; set({ shop: true, banner: "" }); document.exitPointerLock?.(); aimAtStart(); } set({ match: m, hp: m.you?.hp ?? 0 }); });
  on(MSG.snapshot, (b) => receive(decodeSnapshot(new Uint8Array(b))));
  on(MSG.shot, (list: any[]) => { for (const s of list) { const own = s.by === mine()?.index; if (own) continue; const from = new THREE.Vector3(s.from.x, s.from.y - 0.12, s.from.z); audio.gunshot(s.weapon, s.from); if (weapon(s.weapon).class !== "melee") for (const e of s.ends) effects.shot(from, new THREE.Vector3(e.at.x, e.at.y, e.at.z), e.hit); } });
  on("hit", (h) => { if (h.by === ui.me) { audio.hit(h.part === "head"); set({ hitAt: now(), hitHead: h.part === "head" }); } else set({ hurtAt: now() }); });
  on(MSG.entities, (list) => abilities.sync(list, level, mine()?.team)); on(MSG.booms, (list: any[]) => list.forEach((b) => abilities.boom(b)));
  on(MSG.status, (s) => { blindFor = Math.max(blindFor, s.blind); set({ status: s }); });
  on(MSG.refused, (text) => { set({ error: text }); setTimeout(() => ui.error === text && set({ error: "" }), 2500); });
  on(MSG.events, (list: any[]) => { for (const e of list) event(e); });
  r.onLeave(() => { room = null; document.exitPointerLock?.(); for (const f of figures.values()) stage.scene.remove(f.figure.root); figures.clear(); abilities.clear(level); set({ placing: null, status: { blind: 0, concussed: 0, revealed: 0, seen: [] }, screen: "menu", match: null, code: null, shop: false, feed: [], banner: "" }); });
  r.send(MSG.hello); setInterval(() => { if (room === r) r.ping((ms) => set({ ping: ms })); }, 2000);
}
/** Face the way the map says, once a snapshot has put the player on a start. */
let aimPending = false; const STARTS = [...MAP.starts.Attack, ...MAP.starts.Defend] as [number, number, number][];
function aimAtStart() { aimPending = true; }
function event(e: any) {
  const name = (id: string) => ui.match?.players.find((p) => p.id === id)?.name ?? "?", we = mine()?.team;
  if (e.type === "kill") { let how = e.how; try { how = weapon(e.how).name; } catch { /* ability */ } const item = { id: Math.random(), text: `${e.by ? name(e.by) : "The town"}  [${how}${e.headshot ? ", head" : ""}]  ${name(e.victim)}`, mine: e.by === ui.me || e.victim === ui.me }; set({ feed: [...ui.feed.slice(-4), item] }); setTimeout(() => set({ feed: ui.feed.filter((f) => f !== item) }), 6000); if (e.by === ui.me) audio.chime([660, 990]); }
  if (e.type === "planted") { set({ banner: `Charge set at ${e.site}` }); audio.chime([440, 330]); setTimeout(() => set({ banner: "" }), 2500); }
  if (e.type === "roundWon") { set({ banner: `${e.team === we ? "Round won" : "Round lost"}: ${{ elimination: "team eliminated", time: "time ran out", detonation: "charge detonated", defuse: "charge defused" }[e.reason as string]}` }); audio.chime(e.team === we ? [523, 659, 784] : [392, 330, 262]); if (e.reason === "detonation" && ui.match?.charge) audio.blast(ui.match.charge); }
  if (e.type === "matchWon") set({ banner: e.team === we ? "Match won" : "Match lost" });
}

/** The same decisions the server takes for one input. */
function apply(c: Command, live: boolean) {
  const m = ui.match, dt = 1 / rate; if (!m || m.phase === "lobby" || !mine()?.alive) return;
  const busy = m.action?.by === ui.me, input = busy ? { ...c, buttons: c.buttons & Btn.crouch } : { ...c };
  if (!busy && c.slot !== slot && (c.slot !== 0 || m.you?.primary)) { slot = c.slot; gun = { ...newGun(weapon(gunId(slot))), mag: gun.mag, reserve: gun.reserve }; }
  const w = weapon(gunId(slot)); mover.step(body, input, dt, w.speed); if (m.phase === "buy") input.buttons &= ~Btn.fire;
  const was = gun.reloading, shot = stepGun(w, gun, body, input, dt); if (!live) return; if (!was && gun.reloading) audio.click(0.6);
  if (shot) { audio.gunshot(w.id, null); kick = Math.min(1.6, kick + 0.35 + w.recoil.rise * 0.22); if (w.class !== "melee") { hands.updateWorldMatrix(true, false); const from = hands.localToWorld(muzzleOf(w.id)); for (const d of shot.dirs) { const hit = level.world.castRay(new RAPIER.Ray(shot.origin, d), 120, true, undefined, 0xffff0001), t = hit?.timeOfImpact ?? 120; effects.shot(from, new THREE.Vector3(shot.origin.x + d.x * t, shot.origin.y + d.y * t, shot.origin.z + d.z * t), !hit); } } }
}
function receive(s: Snapshot) {
  const lag = s.time - now(); offset = offset === null || Math.abs(lag - offset) > 0.25 ? lag : offset + (lag - offset) * 0.05; snaps.push(s); if (snaps.length > 40) snaps.shift();
  const old = { x: body.x, y: body.y, z: body.z }; body = s.own.body; gun = s.own.gun; slot = s.own.slot; pending = pending.filter((c) => c.seq > s.ack); for (const c of pending) apply(c, false);
  if (aimPending) { const start = STARTS.find(([e, n]) => Math.hypot(e - s.own.body.x, n + s.own.body.z) < 0.4); if (start) { yaw = -start[2] * Math.PI / 180; pitch = 0; aimPending = false; } }
  const dx = old.x - body.x, dy = old.y - body.y, dz = old.z - body.z; if (Math.hypot(dx, dy, dz) < 2) shake.add(new THREE.Vector3(dx, dy, dz)); else shake.set(0, 0, 0);
}

const BIND: Record<string, number> = { KeyW: Btn.forward, KeyS: Btn.back, KeyA: Btn.left, KeyD: Btn.right, Space: Btn.jump, ControlLeft: Btn.crouch, ShiftLeft: Btn.walk, KeyR: Btn.reload, KeyF: Btn.use };
let want = 1, mouse = 0, blindFor = 0;
export function cast(slot: "C" | "Q" | "E" | "X", target?: { x: number; z: number }) {
  const me = mine(), you = ui.match?.you; if (!me?.alive || !you || (ui.match!.phase !== "live" && ui.match!.phase !== "planted")) return;
  const a = agent(me.agent).abilities[slot];
  if (!target && a.kind === "smoke" && a.params.range > 20) { if (you.charges[slot] > 0) { set({ placing: ui.placing ? null : slot }); if (ui.placing) document.exitPointerLock(); else lock(); } return; }
  send(MSG.cast, { slot, yaw, pitch, alt: (mouse & Btn.aim) !== 0, target }); if (target) { set({ placing: null }); lock(); }
}
addEventListener("keydown", (e) => { if (ui.screen !== "match" || (e.target as HTMLElement).tagName === "INPUT") return; if (e.code === "Tab") { e.preventDefault(); set({ scores: true }); } if (e.repeat) return; keys.add(e.code); if (e.code === "KeyB" && ui.match?.phase === "buy") { set({ shop: !ui.shop }); if (ui.shop) document.exitPointerLock(); else lock(); } if (/^Key[CQEX]$/.test(e.code)) cast(e.code[3] as "C" | "Q" | "E" | "X"); if (e.code === "KeyF" && mine()?.agent === "hush") send(MSG.fetch); if (/^Digit[123]$/.test(e.code)) { const n = Number(e.code[5]) - 1; if (n || ui.match?.you?.primary) want = n; } if (BIND[e.code] && ui.locked) e.preventDefault(); });
addEventListener("keyup", (e) => { keys.delete(e.code); if (e.code === "Tab") set({ scores: false }); }); addEventListener("blur", () => { keys.clear(); mouse = 0; });
export function lock() { const p = stage.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); }
stage.renderer.domElement.addEventListener("mousedown", (e) => { if (!ui.locked) { if (ui.screen === "match" && ui.match?.phase !== "lobby") { set({ shop: false }); lock(); } return; } mouse |= e.button === 0 ? Btn.fire : e.button === 2 ? Btn.aim : 0; });
addEventListener("mouseup", (e) => { mouse &= ~(e.button === 0 ? Btn.fire : e.button === 2 ? Btn.aim : 0); }); addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("pointerlockchange", () => { const locked = document.pointerLockElement !== null; if (!locked) mouse = 0; set({ locked }); });
addEventListener("mousemove", (e) => { if (!ui.locked) return; const k = 0.0012 * settings.sensitivity * camera.fov / settings.fov; yaw -= e.movementX * k; pitch = Math.max(-1.54, Math.min(1.54, pitch - e.movementY * k)); });
addEventListener("wheel", (e) => { if (ui.locked) { const has = [!!ui.match?.you?.primary, true, true]; do want = (want + (e.deltaY > 0 ? 1 : 2)) % 3; while (!has[want]); } });

function others(dt: number) {
  const view = serverNow() - NET.interpolation; let i = snaps.length - 1; while (i > 0 && snaps[i].time > view) i--; const a = snaps[i], b = snaps[Math.min(i + 1, snaps.length - 1)]; if (!a) return [];
  const k = a === b ? 0 : Math.max(0, Math.min(1, (view - a.time) / (b.time - a.time))), seen = new Set<number>(), out: Other[] = [], team = mine()?.team;
  for (const p of a.others) {
    const q = b.others.find((o) => o.index === p.index) ?? p, info = ui.match?.players.find((x) => x.index === p.index); if (!info || ui.match?.phase === "lobby") continue; seen.add(p.index);
    const far = Math.hypot(q.x - p.x, q.z - p.z) > 3, t = far ? 1 : k, turn = Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw)), at = { ...q, x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, yaw: p.yaw + turn * t, crouch: p.crouch + (q.crouch - p.crouch) * t }; out.push(at);
    const key = `${info.agent}${info.team !== team}`; let f = figures.get(p.index); if (f && f.key !== key) { stage.scene.remove(f.figure.root); f = undefined; } if (!f) { f = { figure: buildFigure(info.agent, info.team !== team), key, x: at.x, z: at.z, walked: 0 }; figures.set(p.index, f); stage.scene.add(f.figure.root); }
    const moved = Math.hypot(at.x - f.x, at.z - f.z), speed = moved < 2 ? moved / Math.max(dt, 0.001) : 0; f.x = at.x; f.z = at.z; if (at.alive && at.ground && speed > 5.4 * 0.62) { f.walked += moved; if (f.walked > 2.1) { f.walked = 0; audio.step(at); } }
    f.figure.root.position.set(at.x, at.y, at.z); f.figure.root.rotation.y = at.yaw; f.figure.animate({ speed, crouch: at.crouch, pitch: at.pitch, alive: at.alive, ground: at.ground, weapon: at.weapon }, dt); if (ui.spectating && info.name === ui.spectating) f.figure.root.visible = false;
  }
  for (const [n, f] of figures) if (!seen.has(n)) { stage.scene.remove(f.figure.root); figures.delete(n); } return out;
}
let last = now(), hud = 0, frames = 0, fpsAt = now();
function frame() {
  requestAnimationFrame(frame); const t = now(), dt = Math.min(0.1, t - last); last = t; const c = stage.renderer.domElement, ratio = Math.min(devicePixelRatio, { low: 1, medium: 1.5, high: 2 }[settings.quality]);
  if (c.clientWidth !== held || stage.renderer.getPixelRatio() !== ratio) { held = c.clientWidth; stage.renderer.setPixelRatio(ratio); stage.renderer.setSize(innerWidth, innerHeight, false); } camera.aspect = innerWidth / innerHeight;
  const m = ui.match, me = mine(), playing = room && m && m.phase !== "lobby"; const near = room ? others(dt) : []; let aiming = false; effects.update(dt); abilities.update(dt, t); if (ui.status.blind || ui.status.concussed) { blindFor = Math.max(0, blindFor - dt); } (document.querySelector("#blind") as HTMLElement | null)?.style.setProperty("opacity", String(ui.spectating ? 0 : Math.min(1, ui.status.blind * 2.2)));
  if (playing) {
    if (!m.you?.primary && want === 0) want = 1; bank = Math.min(bank + dt, 0.25); let buttons = 0; if (ui.locked) { for (const k of keys) buttons |= BIND[k] ?? 0; buttons |= mouse; } let sent = false;
    while (bank >= 1 / rate) { bank -= 1 / rate; const cmd: Command = { seq: ++seq, buttons, yaw, pitch, slot: want, view: serverNow() - NET.interpolation }; pending.push(cmd); if (pending.length > 128) pending.shift(); apply(cmd, true); sent = true; } if (sent) room!.sendBytes(MSG.input, encodeInputs(pending));
    const w = weapon(gunId(slot)); aiming = !!(buttons & Btn.aim) && !!w.zoom && gun.reloading === 0 && !!me?.alive; shake.multiplyScalar(Math.exp(-dt * 14)); let watch: Other | undefined; if (!me?.alive) watch = near.find((o) => o.alive && m.players.find((p) => p.index === o.index)?.team === me?.team);
    const ahead = Math.min(bank, 1 / rate), back = recoilAt(w, gun.heat); if (watch) { camera.position.set(watch.x, watch.y + 1.64 - 0.5 * watch.crouch, watch.z); camera.rotation.set(watch.pitch, watch.yaw, 0); } else { camera.position.set(body.x + body.vx * ahead + shake.x, body.y + eyeHeight(body) + shake.y - (me?.alive ? 0 : 1.2), body.z + body.vz * ahead + shake.z); camera.rotation.set(pitch + (me?.alive ? back.up * 0.6 * Math.PI / 180 : 0), yaw - (me?.alive ? back.side * 0.6 * Math.PI / 180 : 0), 0); }
    const name = watch ? m.players.find((p) => p.index === watch!.index)!.name : ""; if (name !== ui.spectating) set({ spectating: name });
    const goal = settings.fov / (aiming ? w.zoom![0] : 1); camera.fov += (goal - camera.fov) * Math.min(1, dt * 18); const id = gunId(slot); if (id !== shownGun) { shownGun = id; hands.clear(); void gunModel(id).then((g) => { if (shownGun === id) { hands.clear(); hands.add(g); } }); }
    const speed = speedOf(body); sway += speed * dt * 1.9; kick *= Math.exp(-dt * 13); const low = Math.max(gun.equipping / w.equip, gun.reloading > 0 ? 0.55 : 0), scoped = aiming && w.class === "sniper"; hands.visible = !!me?.alive && !scoped && !watch; hands.scale.setScalar(0.82); hands.position.set((aiming ? 0 : 0.17) + Math.sin(sway) * 0.004 * speed / 5, (aiming ? -0.13 : -0.2) - Math.abs(Math.cos(sway)) * 0.005 * speed / 5 - low * 0.18, (aiming ? -0.34 : -0.46) + kick * 0.05); hands.rotation.set(kick * 0.07 - low * 0.6, aiming ? 0 : 0.05, low * 0.3);
    if (me?.alive && body.ground && speed > 5.4 * 0.62) { stepped += speed * dt; if (stepped > 2.1) { stepped = 0; audio.step(null); } }
    charge.visible = !!m.charge; if (m.charge) { charge.position.set(m.charge.x, m.charge.y + 0.21, m.charge.z); if (m.phase === "planted" && t - lastBeep > Math.max(0.16, m.clock / 42)) { lastBeep = t; audio.beep(m.charge); } } if (m.clock > 0 && m.phase !== "over") m.clock = Math.max(0, m.clock - dt);
  } else { hands.visible = false; const a = t * 0.05; camera.fov = 60; camera.position.set(55 + Math.sin(a) * 52, 34, -50 + Math.cos(a) * 52); camera.lookAt(55, 0, -50); }
  camera.updateProjectionMatrix(); audio.listen(camera.position.x, camera.position.y, camera.position.z, camera.rotation.y); stage.renderer.render(stage.scene, camera); frames++;
  if (t - hud > 0.05 && playing) { hud = t; const e = body.x, n = -body.z, area = [...MAP.callouts as unknown as [string, number[]][], ...[...MAP.areas].reverse().map((a) => [a.callout, a.rect] as [string, number[]])].find(([, r]) => e >= r[0] && e <= r[2] && n >= r[1] && n <= r[3]), w = weapon(gunId(slot)); set({ mag: gun.mag, reserve: gun.reserve, weapon: w.id, reloading: gun.reloading > 0, aiming, spread: spreadOf(w, gun, body, aiming), callout: area?.[0] ?? "", x: e, z: n, yaw, mates: near.filter((o) => o.alive && m.players.find((p) => p.index === o.index)?.team === me?.team).map((o) => ({ x: o.x, z: -o.z })) }); }
  if (t - fpsAt > 1) { set({ fps: Math.round(frames / (t - fpsAt)) }); frames = 0; fpsAt = t; }
}
void preloadGuns(); frame();
/** Read-only view for browser tests. */
(window as any).cinderline = { ui, get body() { return { ...body }; }, get pending() { return pending.length; }, get entities() { return abilities.count; }, get drawCalls() { return stage.renderer.info.render.calls; }, look(y: number, p: number) { if (ui.match?.phase !== "live") { yaw = y; pitch = p; } } };
