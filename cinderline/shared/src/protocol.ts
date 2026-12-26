/** Binary packets for the two frequent messages. Everything rarer travels as ordinary room messages. */
import { WEAPONS } from "./config.js";
import type { GunState } from "./guns.js";
import type { Body, Input } from "./move.js";

export const MSG = { input: "i", snapshot: "s", match: "m", events: "e", shot: "b", buy: "buy", agent: "agent", start: "start", hello: "hello", refused: "no", cast: "cast", fetch: "fetch", entities: "n", status: "st", booms: "boom" } as const;
/** `view` is the server time at which the sender sees other players; the server rewinds to it for hits. */
export interface Command extends Input { slot: number; view: number }
export const SLOTS = ["primary", "sidearm", "melee"] as const;

const INPUT_SIZE = 23, MAX_INPUTS = 12;
export function encodeInputs(list: Command[]): Uint8Array {
  const part = list.slice(-MAX_INPUTS), d = new DataView(new ArrayBuffer(1 + part.length * INPUT_SIZE)); let o = 1;
  d.setUint8(0, part.length);
  for (const c of part) { d.setUint32(o, c.seq); d.setUint16(o + 4, c.buttons); d.setFloat32(o + 6, c.yaw); d.setFloat32(o + 10, c.pitch); d.setUint8(o + 14, c.slot); d.setFloat64(o + 15, c.view); o += INPUT_SIZE; }
  return new Uint8Array(d.buffer);
}
/** Returns null for anything malformed: this reads data from strangers. */
export function decodeInputs(bytes: Uint8Array): Command[] | null {
  if (!(bytes instanceof Uint8Array) || bytes.length < 1) return null;
  const n = bytes[0]; if (n > MAX_INPUTS || bytes.length !== 1 + n * INPUT_SIZE) return null;
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out: Command[] = [];
  for (let i = 0, o = 1; i < n; i++, o += INPUT_SIZE) {
    const c = { seq: d.getUint32(o), buttons: d.getUint16(o + 4), yaw: d.getFloat32(o + 6), pitch: d.getFloat32(o + 10), slot: d.getUint8(o + 14), view: d.getFloat64(o + 15) };
    if (!Number.isFinite(c.yaw) || !Number.isFinite(c.pitch) || !Number.isFinite(c.view) || c.slot >= SLOTS.length || Math.abs(c.yaw) > 1e4) return null;
    c.pitch = Math.max(-1.55, Math.min(1.55, c.pitch)); out.push(c);
  }
  return out;
}

export interface Cast { slot: "C" | "Q" | "E" | "X"; yaw: number; pitch: number; alt?: boolean; target?: { x: number; z: number } }
export interface EntityView { id: number; kind: string; name: string; team: number; x: number; y: number; z: number; r: number; still: boolean; yaw: number; len: number; h: number; solid?: boolean; blocks?: boolean }
export interface Status { blind: number; concussed: number; revealed: number }
/** Checks a cast from the network. */
export function readCast(v: any): Cast | null {
  if (!v || !["C", "Q", "E", "X"].includes(v.slot) || !Number.isFinite(v.yaw) || !Number.isFinite(v.pitch)) return null;
  const t = v.target; if (t !== undefined && (!Number.isFinite(t?.x) || !Number.isFinite(t?.z))) return null;
  return { slot: v.slot, yaw: v.yaw, pitch: Math.max(-1.55, Math.min(1.55, v.pitch)), alt: v.alt === true, target: t && { x: t.x, z: t.z } };
}
export interface Own { body: Body; gun: GunState; slot: number }
export interface Other { index: number; x: number; y: number; z: number; yaw: number; pitch: number; crouch: number; ground: boolean; alive: boolean; weapon: string; hp: number }
export interface Snapshot { time: number; ack: number; own: Own; others: Other[] }
const OWN = 81, OTHER = 21, HEAD = 13, IDS = WEAPONS.map((w) => w.id as string);
export function encodeSnapshot(s: Snapshot): Uint8Array {
  const d = new DataView(new ArrayBuffer(HEAD + OWN + s.others.length * OTHER)), { body: b, gun: g } = s.own; let o = 0;
  const f = (v: number) => { d.setFloat32(o, v); o += 4; };
  d.setFloat64(0, s.time); d.setUint32(8, s.ack); d.setUint8(12, s.others.length); o = HEAD;
  // Own position and speed keep full precision, so replayed inputs land on the same numbers.
  for (const v of [b.x, b.y, b.z]) { d.setFloat64(o, v); o += 8; }
  for (const v of [b.vx, b.vy, b.vz, b.crouch, b.hover, b.stuck, g.cooldown, g.reloading, g.equipping, g.heat, g.idle]) f(v);
  d.setUint16(o, g.mag); d.setUint16(o + 2, g.reserve); d.setUint8(o + 4, g.burstLeft); d.setUint8(o + 5, s.own.slot);
  d.setUint8(o + 6, Number(b.ground) | Number(b.jumpHeld) << 1 | Number(g.held) << 2); o = HEAD + OWN;
  for (const p of s.others) {
    d.setUint8(o, p.index); d.setFloat32(o + 1, p.x); d.setFloat32(o + 5, p.y); d.setFloat32(o + 9, p.z);
    d.setInt16(o + 13, Math.round(Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw)) / Math.PI * 32767)); d.setInt16(o + 15, Math.round(p.pitch / Math.PI * 32767));
    d.setUint8(o + 17, Math.round(p.crouch * 255)); d.setUint8(o + 18, Number(p.ground) | Number(p.alive) << 1); d.setUint8(o + 19, Math.max(0, IDS.indexOf(p.weapon))); d.setUint8(o + 20, Math.max(0, Math.min(255, Math.ceil(p.hp)))); o += OTHER;
  }
  return new Uint8Array(d.buffer);
}
export function decodeSnapshot(bytes: Uint8Array): Snapshot {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = d.getUint8(12); let o = HEAD;
  const f8 = () => { o += 8; return d.getFloat64(o - 8); }, f = () => { o += 4; return d.getFloat32(o - 4); };
  const [x, y, z] = [f8(), f8(), f8()], [vx, vy, vz, crouch, hover, stuck, cooldown, reloading, equipping, heat, idle] = Array.from({ length: 11 }, f), flags = d.getUint8(o + 6);
  const own: Own = { body: { x, y, z, vx, vy, vz, crouch, hover, stuck, ground: !!(flags & 1), jumpHeld: !!(flags & 2) },
    gun: { cooldown, reloading, equipping, heat, idle, mag: d.getUint16(o), reserve: d.getUint16(o + 2), burstLeft: d.getUint8(o + 4), held: !!(flags & 4) }, slot: d.getUint8(o + 5) };
  const others: Other[] = []; o = HEAD + OWN;
  for (let i = 0; i < n; i++, o += OTHER) others.push({ index: d.getUint8(o), x: d.getFloat32(o + 1), y: d.getFloat32(o + 5), z: d.getFloat32(o + 9), yaw: d.getInt16(o + 13) / 32767 * Math.PI, pitch: d.getInt16(o + 15) / 32767 * Math.PI,
    crouch: d.getUint8(o + 17) / 255, ground: !!(d.getUint8(o + 18) & 1), alive: !!(d.getUint8(o + 18) & 2), weapon: IDS[d.getUint8(o + 19)], hp: d.getUint8(o + 20) });
  return { time: d.getFloat64(0), ack: d.getUint32(8), own, others };
}

/** Public match state, sent when something changes and once a second for the clock. */
export interface MatchView {
  phase: string; clock: number; round: number; score: [number, number]; attackers: number; site: string | null;
  charge: { x: number; y: number; z: number; planted: boolean } | null; action: { kind: string; by: string; progress: number } | null;
  players: { id: string; index: number; name: string; team: number; agent: string; alive: boolean; kills: number; deaths: number; assists: number; ult: number; credits: number | null; carrier: boolean }[];
  you: { credits: number; armour: number; hp: number; primary: string | null; sidearm: string; charges: Record<string, number> } | null;
}
