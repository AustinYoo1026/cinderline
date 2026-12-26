/** Every sound is synthesised here; nothing is sampled. */
import { weapon } from "../../shared/src/config.js";
import { settings } from "./store.js";
type At = { x: number; y: number; z: number } | null;
let ctx: AudioContext | null = null, out: GainNode, noise: AudioBuffer;
export function wake() {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext(); out = ctx.createGain(); out.connect(ctx.destination); noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function listen(x: number, y: number, z: number, yaw: number) {
  if (!ctx) return; out.gain.value = settings.volume; const l = ctx.listener;
  if (l.positionX) { l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z; l.forwardX.value = -Math.sin(yaw); l.forwardY.value = 0; l.forwardZ.value = -Math.cos(yaw); }
}
function end(at: At, reach: number): AudioNode {
  if (!at) return out; const p = ctx!.createPanner(); p.panningModel = "HRTF"; p.distanceModel = "linear"; p.refDistance = 2; p.maxDistance = reach;
  p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; p.connect(out); return p;
}
function burst(to: AudioNode, level: number, length: number, type: BiquadFilterType, from: number, down: number, delay = 0) {
  const t = ctx!.currentTime + delay, s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain(); s.buffer = noise; f.type = type;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(down, t + length); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0005, t + length); s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 0.5, length + 0.02);
}
function tone(to: AudioNode, level: number, length: number, from: number, down: number, type: OscillatorType = "sine", delay = 0) {
  const t = ctx!.currentTime + delay, o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(down, t + length);
  g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0005, t + length); o.connect(g).connect(to); o.start(t); o.stop(t + length + 0.02);
}
export function gunshot(id: string, at: At) {
  if (!ctx) return; const w = weapon(id); if (w.class === "melee") { burst(end(at, 15), 0.25, 0.16, "bandpass", 2600, 500); return; }
  const size = { sidearm: 0.5, smg: 0.5, rifle: 0.75, shotgun: 1, sniper: 1.2, heavy: 0.8, melee: 0 }[w.class], o = end(at, w.quiet ? 42 : 90), v = w.quiet ? 0.28 : 0.6;
  burst(o, v, 0.07 + size * 0.1, "lowpass", w.quiet ? 2400 : 7500, 300); tone(o, v * 0.9, 0.08 + size * 0.08, 190 - size * 50, 45); if (!w.quiet) burst(o, v * 0.22, 0.3 + size * 0.5, "bandpass", 900, 180, 0.03);
}
export const step = (at: At) => { if (ctx) { const o = end(at, 26); burst(o, at ? 0.4 : 0.1, 0.07, "lowpass", 900, 160); tone(o, at ? 0.2 : 0.05, 0.05, 110, 60); } };
export const hit = (head: boolean) => { if (ctx) { tone(out, 0.2, 0.07, head ? 1500 : 760, head ? 1100 : 560, "triangle"); if (head) tone(out, 0.13, 0.12, 2250, 1900, "sine", 0.02); } };
export const click = (pitch = 1) => { if (ctx) burst(out, 0.14, 0.035, "bandpass", 2600 * pitch, 1200 * pitch); };
export const chime = (notes: number[]) => { if (ctx) notes.forEach((n, i) => tone(out, 0.16, 0.4, n, n * 0.99, "triangle", i * 0.12)); };
export const beep = (at: At) => { if (ctx) tone(end(at, 60), 0.35, 0.09, 980, 940, "square"); };
export const blast = (at: At) => { if (ctx) { const o = end(at, 140); burst(o, 1, 1.6, "lowpass", 3200, 60); tone(o, 1, 1.2, 80, 24); } };
export const cast = (kind: string, at: At) => { if (!ctx) return; const o = end(at, 34); if (kind === "smoke") burst(o, 0.3, 0.7, "lowpass", 1400, 250); else if (kind === "wall") { burst(o, 0.5, 0.45, "lowpass", 700, 90); tone(o, 0.3, 0.4, 90, 60); } else if (kind === "zone") burst(o, 0.35, 0.5, "bandpass", 1800, 500); else tone(o, 0.18, 0.22, 420, 700, "triangle"); };
export const boom = (kind: string, at: At) => { if (!ctx) return; const o = end(at, 60); if (kind === "blast") { burst(o, 0.8, 0.6, "lowpass", 2600, 80); tone(o, 0.8, 0.45, 95, 32); } else if (kind === "flash") { burst(o, 0.5, 0.18, "highpass", 5000, 2500); tone(o, 0.2, 0.5, 2900, 2700); } else if (kind === "scan") tone(o, 0.3, 0.7, 620, 940, "triangle"); else { tone(o, 0.5, 0.6, 70, 210); burst(o, 0.25, 0.5, "bandpass", 300, 1100); } };
