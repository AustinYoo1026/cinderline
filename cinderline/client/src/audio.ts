/** Every sound is synthesised here; nothing is sampled. */
import { weapon } from "../../shared/src/config.js";
import type { Surface } from "../../shared/src/surface.js";
import { settings } from "./store.js";
type At = { x: number; y: number; z: number } | null;
/** `out` is everything; guns, world (steps, charge, abilities) and alerts each have a level of their own under it. */
let ctx: AudioContext | null = null, out: GainNode, guns: GainNode, world: GainNode, alerts: GainNode, ears: BiquadFilterNode, air: GainNode, room: ConvolverNode, noise: AudioBuffer;
/** Tells whether a wall stands between the ears and a place. */
let blocked: (at: { x: number; y: number; z: number }) => boolean = () => false; export const walls = (f: typeof blocked) => { blocked = f; };
/** Sounds playing right now. Past `CROWD`, small ones are left out so that shots and abilities stay clear. */
let voices = 0; const CROWD = 48, small = () => voices < CROWD, heard = { x: 0, y: 0, z: 0 };
export function wake() {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext(); out = ctx.createGain(); [guns, world, alerts] = [0, 1, 2].map(() => { const g = ctx!.createGain(); g.connect(out); return g; }) as [GainNode, GainNode, GainNode]; ears = ctx.createBiquadFilter(); ears.type = "lowpass"; ears.frequency.value = 20000; out.connect(ears).connect(ctx.destination); noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // The street's echo: noise that dies away within a second, mixed in quietly behind guns and the world.
  const tail = ctx.createBuffer(2, ctx.sampleRate * 0.9, ctx.sampleRate); for (let c = 0; c < 2; c++) { const t = tail.getChannelData(c); for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * (1 - i / t.length) ** 4; }
  room = ctx.createConvolver(); room.buffer = tail; const wet = ctx.createGain(); wet.gain.value = 0.16; guns.connect(room); world.connect(room); room.connect(wet).connect(out);
  // Wind over the roofs, rising and falling.
  air = ctx.createGain(); air.gain.value = 0; const wind = ctx.createBufferSource(), soft = ctx.createBiquadFilter(), gusts = ctx.createOscillator(), depth = ctx.createGain(); wind.buffer = noise; wind.loop = true; wind.playbackRate.value = 0.35; soft.type = "lowpass"; soft.frequency.value = 340; gusts.frequency.value = 0.07; depth.gain.value = 160; gusts.connect(depth).connect(soft.frequency); wind.connect(soft).connect(air).connect(out); wind.start(); gusts.start();
}
export function listen(x: number, y: number, z: number, yaw: number) {
  if (!ctx) return; out.gain.value = settings.quiet && !document.hasFocus() ? 0 : settings.volume; guns.gain.value = settings.guns; world.gain.value = settings.world; alerts.gain.value = settings.alerts; air.gain.value = settings.ambience * 0.07; heard.x = x; heard.y = y; heard.z = z; const l = ctx.listener;
  if (l.positionX) { l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z; l.forwardX.value = -Math.sin(yaw); l.forwardY.value = 0; l.forwardZ.value = -Math.cos(yaw); }
}
/** 0 hears everything, 1 only a dull rumble. */
export function muffle(k: number) { if (ctx) ears.frequency.setTargetAtTime(20000 * (380 / 20000) ** k, ctx.currentTime, 0.08); }
function end(at: At, reach: number, bus = world): AudioNode {
  if (!at) return bus; const p = ctx!.createPanner(); p.panningModel = "HRTF"; p.distanceModel = "linear"; p.refDistance = 2; p.maxDistance = reach;
  p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z;
  // Distance takes the brightness first, and a wall takes most of the rest.
  const far = Math.hypot(at.x - heard.x, at.y - heard.y, at.z - heard.z), wall = blocked(at), f = ctx!.createBiquadFilter(), g = ctx!.createGain(); f.type = "lowpass"; f.frequency.value = Math.max(500, (wall ? 1100 : 20000) / (1 + far / (wall ? 60 : 22))); g.gain.value = wall ? 0.6 : 1; p.connect(f).connect(g).connect(bus); return p;
}
function burst(to: AudioNode, level: number, length: number, type: BiquadFilterType, from: number, down: number, delay = 0) {
  const t = ctx!.currentTime + delay, s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain(); s.buffer = noise; f.type = type;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(down, t + length); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0005, t + length); s.connect(f).connect(g).connect(to); voices++; s.onended = () => { voices--; }; s.start(t, Math.random() * 0.5, length + 0.02);
}
function tone(to: AudioNode, level: number, length: number, from: number, down: number, type: OscillatorType = "sine", delay = 0) {
  const t = ctx!.currentTime + delay, o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(down, t + length);
  g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0005, t + length); o.connect(g).connect(to); voices++; o.onended = () => { voices--; }; o.start(t); o.stop(t + length + 0.02);
}
export function gunshot(id: string, at: At) {
  if (!ctx) return; const w = weapon(id); if (w.class === "melee") { burst(end(at, 15, guns), 0.25, 0.16, "bandpass", 2600, 500); return; }
  const size = { sidearm: 0.5, smg: 0.5, rifle: 0.75, shotgun: 1, sniper: 1.2, heavy: 0.8, melee: 0 }[w.class], o = end(at, w.quiet ? 42 : 90, guns), v = w.quiet ? 0.28 : 0.6;
  burst(o, v, 0.07 + size * 0.1, "lowpass", w.quiet ? 2400 : 7500, 300); tone(o, v * 0.9, 0.08 + size * 0.08, 190 - size * 50, 45); if (!w.quiet) burst(o, v * 0.22, 0.3 + size * 0.5, "bandpass", 900, 180, 0.03);
}
const SOLE: Record<Surface, [BiquadFilterType, number, number, number]> = { glass: ["bandpass", 3200, 1400, 420], stone: ["lowpass", 900, 160, 110], metal: ["bandpass", 1900, 700, 240], wood: ["lowpass", 520, 120, 150] };
export const step = (at: At, on: Surface = "stone") => { if (!ctx) return; const o = end(at, 26), [type, from, down, note] = SOLE[on], v = at ? 1 : 0.25; burst(o, 0.4 * v, 0.07, type, from, down); tone(o, 0.2 * v, on === "stone" ? 0.05 : 0.1, note, note * 0.55); };
/** Landing from a height, harder with speed. */
export const thud = (at: At, speed: number) => { if (ctx) { const v = Math.min(1, speed / 14), o = end(at, 30); burst(o, 0.35 * v, 0.12, "lowpass", 700, 90); tone(o, 0.4 * v, 0.14, 90, 40); } };
export const impact = (on: Surface, at: At) => { if (!ctx || !small()) return; const o = end(at, 30); if (on === "metal") { tone(o, 0.12, 0.16, 2300 + Math.random() * 900, 1700, "triangle"); burst(o, 0.18, 0.05, "highpass", 5000, 2500); } else if (on === "wood") { burst(o, 0.3, 0.06, "bandpass", 900, 350); tone(o, 0.12, 0.06, 260, 120); } else burst(o, 0.25, 0.09, "bandpass", 2600, 600); };
export const whizz = (at: At) => { if (ctx && small()) { const o = end(at, 12); burst(o, 0.5, 0.09, "highpass", 5200, 1800); tone(o, 0.1, 0.12, 3000, 900); } };
export const hurt = () => { if (ctx) { burst(alerts, 0.3, 0.12, "lowpass", 600, 120); tone(alerts, 0.2, 0.1, 140, 70); } };
export const equip = () => { if (ctx) { burst(guns, 0.1, 0.05, "bandpass", 1500, 700); burst(guns, 0.13, 0.04, "bandpass", 3000, 1500, 0.16); } };
/** Magazine out, magazine in, bolt. */
export const reload = (seconds: number, at: At) => { if (!ctx || (at && !small())) return; const o = end(at, 16, guns), v = at ? 0.3 : 0.15; for (const [k, pitch] of [[0.12, 1700], [0.6, 1100], [0.63, 2300], [0.86, 3200]]) burst(o, v, 0.045, "bandpass", pitch, pitch * 0.5, seconds * k); };
export const hit = (head: boolean) => { if (ctx) { tone(alerts, 0.2, 0.07, head ? 1500 : 760, head ? 1100 : 560, "triangle"); if (head) tone(alerts, 0.13, 0.12, 2250, 1900, "sine", 0.02); } };
export const click = (pitch = 1) => { if (ctx) burst(guns, 0.14, 0.035, "bandpass", 2600 * pitch, 1200 * pitch); };
export const chime = (notes: number[]) => { if (ctx) notes.forEach((n, i) => tone(alerts, 0.16, 0.4, n, n * 0.99, "triangle", i * 0.12)); };
export const beep = (at: At) => { if (ctx) tone(end(at, 60), 0.35, 0.09, 980, 940, "square"); };
export const blast = (at: At) => { if (ctx) { const o = end(at, 140); burst(o, 1, 1.6, "lowpass", 3200, 60); tone(o, 1, 1.2, 80, 24); } };
/** A smoke about to go: a rising hiss, heard a second ahead. */
export const fading = (at: At) => { if (ctx) burst(end(at, 30), 0.22, 0.6, "bandpass", 500, 2600); };
export const cast = (kind: string, at: At) => { if (ctx && !kit(kind, at) && kind === "smoke") burst(end(at, 34), 0.3, 0.7, "lowpass", 1400, 250); };
/** Sounds of the agents: glassy for Cairn, crackling for Dynamo, airy for Kestrel, papery for Wick, bells for Hollow. */
const bell = (o: AudioNode, level: number, note: number, length: number) => { for (const [k, v] of [[0.5, 0.5], [1, 1], [1.2, 0.5], [2, 0.35], [2.7, 0.2]]) tone(o, level * v, length / (0.6 + k * 0.4), note * k, note * k * 0.995); };
const crackle = (o: AudioNode, level: number, n: number) => { for (let i = 0; i < n; i++) burst(o, level, 0.03, "highpass", 6000, 2500, i * 0.035 + Math.random() * 0.02); };
const KIT: Record<string, (o: AudioNode) => void> = {
  flashbulb: (o) => { tone(o, 0.22, 0.3, 1400, 2600, "triangle"); tone(o, 0.12, 0.6, 2800, 3400, "sine", 0.1); }, displacement: (o) => tone(o, 0.35, 0.5, 220, 90), suspension: (o) => { tone(o, 0.5, 1.2, 60, 160); tone(o, 0.15, 1.2, 660, 990, "triangle"); }, anchor: (o) => { tone(o, 0.25, 0.35, 180, 720, "triangle"); burst(o, 0.25, 0.4, "bandpass", 400, 2400, 0.3); }, well: () => {}, field: (o) => tone(o, 0.3, 2.6, 85, 70),
  flash: (o) => { burst(o, 0.5, 0.18, "highpass", 5000, 2500); tone(o, 0.2, 0.5, 2900, 2700); }, pull: (o) => { tone(o, 0.6, 0.5, 60, 240); burst(o, 0.3, 0.45, "bandpass", 300, 1400); }, suspend: (o) => { tone(o, 0.8, 0.9, 50, 130); burst(o, 0.5, 0.8, "bandpass", 200, 1800); },
  rail: (o) => { crackle(o, 0.3, 12); tone(o, 0.12, 0.8, 110, 118, "sawtooth"); }, spark: (o) => { crackle(o, 0.35, 5); tone(o, 0.15, 0.2, 900, 300, "square"); }, shock: (o) => { crackle(o, 0.4, 10); tone(o, 0.4, 0.3, 150, 50, "sawtooth"); }, arc: (o) => { crackle(o, 0.25, 14); tone(o, 0.12, 0.5, 100, 104, "sawtooth"); }, slide: (o) => { burst(o, 0.35, 0.5, "bandpass", 2600, 600); crackle(o, 0.2, 6); },
  seed: (o) => burst(o, 0.25, 0.35, "bandpass", 900, 2200), updraft: (o) => burst(o, 0.5, 0.6, "bandpass", 300, 1900), stoop: (o) => { burst(o, 0.55, 0.35, "bandpass", 2600, 500); tone(o, 0.12, 0.25, 1900, 1200, "triangle"); }, blade: (o) => { burst(o, 0.3, 0.12, "highpass", 4000, 2000); tone(o, 0.12, 0.1, 2400, 1500, "triangle"); },
  wisp: (o) => { for (let i = 0; i < 4; i++) tone(o, 0.1, 0.4, 420 + i * 130, 480 + i * 130, "sine", i * 0.12); }, gutter: (o) => { burst(o, 0.4, 0.6, "lowpass", 1800, 200); tone(o, 0.25, 0.7, 300, 70, "sawtooth"); }, lantern: (o) => { tone(o, 0.2, 0.7, 520, 780); burst(o, 0.1, 0.3, "highpass", 3000, 6000); }, smokeseed: (o) => { for (let i = 0; i < 8; i++) burst(o, 0.12, 0.04, "bandpass", 1500, 900, i * 0.08); }, snapped: (o) => { burst(o, 0.5, 0.2, "highpass", 5000, 1500); tone(o, 0.2, 0.5, 600, 120); }, rekindle: (o) => { [262, 330, 392, 523].forEach((n, i) => tone(o, 0.2, 1.2, n, n * 1.01, "triangle", i * 0.09)); burst(o, 0.3, 0.9, "bandpass", 300, 2400); },
  // The crew of crew.ts share these.
  lob: (o) => { burst(o, 0.25, 0.2, "bandpass", 1200, 500); tone(o, 0.12, 0.15, 520, 340, "triangle"); }, wave: (o) => { tone(o, 0.5, 1.2, 70, 45); burst(o, 0.4, 1.1, "lowpass", 900, 160); }, zone: (o) => burst(o, 0.35, 0.9, "bandpass", 700, 260), mark: (o) => { for (let i = 0; i < 3; i++) tone(o, 0.18, 0.12, 700, 700, "square", i * 0.22); },
  trap: (o) => { burst(o, 0.25, 0.06, "highpass", 3500, 1500); tone(o, 0.12, 0.08, 900, 600, "square", 0.08); }, turret: (o) => { for (let i = 0; i < 5; i++) burst(o, 0.18, 0.03, "highpass", 3000, 1800, i * 0.07); }, ward: (o) => tone(o, 0.2, 0.6, 330, 495), pulser: (o) => tone(o, 0.2, 0.4, 600, 900, "triangle"), beacon: (o) => { tone(o, 0.16, 0.5, 440, 660); tone(o, 0.1, 0.6, 660, 880, "sine", 0.12); }, basket: () => {},
  seeker: (o) => { for (let i = 0; i < 6; i++) burst(o, 0.2, 0.05, "bandpass", 500, 260, i * 0.11); }, guide: (o) => { tone(o, 0.18, 0.4, 380, 760, "triangle"); burst(o, 0.15, 0.4, "bandpass", 900, 1800); }, wall: (o) => { burst(o, 0.45, 0.5, "lowpass", 700, 120); tone(o, 0.3, 0.4, 110, 60); }, lance: (o) => { tone(o, 0.5, 0.35, 900, 80, "sawtooth"); burst(o, 0.5, 0.3, "lowpass", 4000, 200); },
  burst: (o) => { burst(o, 0.65, 0.4, "lowpass", 2600, 120); tone(o, 0.45, 0.35, 120, 40); }, open: (o) => { tone(o, 0.14, 0.35, 392, 588, "triangle"); burst(o, 0.12, 0.25, "highpass", 2500, 4500); }, broke: (o) => { burst(o, 0.45, 0.2, "highpass", 4200, 1400); tone(o, 0.15, 0.25, 500, 140); }, tick: (o) => tone(o, 0.35, 0.14, 740, 700, "square"),
  toll: (o) => bell(o, 0.25, 196, 1.2), leave: (o) => { bell(o, 0.3, 294, 0.8); burst(o, 0.3, 0.4, "lowpass", 1600, 100); }, arrive: (o) => { bell(o, 0.35, 220, 0.9); burst(o, 0.3, 0.35, "lowpass", 200, 1500); }, knell: (o) => { bell(o, 0.5, 98, 1.8); tone(o, 0.3, 1.2, 55, 48); }, jarseed: (o) => bell(o, 0.18, 392, 0.7), echo: () => {}, image: () => {}, peal: (o) => { bell(o, 0.4, 131, 3); bell(o, 0.25, 98, 3.5); },
};
/** False if the kind has no sound of its own here. A null place is heard everywhere. */
export function kit(kind: string, at: At): boolean { const play = KIT[kind]; if (!play) return false; if (ctx) play(end(at, 48)); return true; }
