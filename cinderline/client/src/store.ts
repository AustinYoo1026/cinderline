import { useSyncExternalStore } from "react";
import { DEFAULTS, readBinds, type Binds } from "./binds.js";
import type { KitStatus, MatchView } from "../../shared/src/protocol.js";
export interface Feed { id: number; text: string; mine: boolean }
export interface Ui {
  screen: "menu" | "joining" | "match"; error: string; me: string; code: string | null; host: string; match: MatchView | null;
  mag: number; reserve: number; weapon: string; hp: number; spread: number; aiming: boolean; reloading: boolean; shop: boolean; scores: boolean; locked: boolean;
  feed: Feed[]; banner: string; hitAt: number; hitHead: boolean; hurtAt: number; /** Which way the last hit came from, clockwise from ahead. */ hurtFrom: number | null; ping: number; fps: number; callout: string; x: number; z: number; yaw: number; mates: { x: number; z: number }[]; foes: { x: number; z: number }[]; spectating: string; status: { blind: number; concussed: number; kit?: KitStatus }; placing: "C" | "Q" | "E" | "X" | null;
  /** Choosing a smoke's place in the air: metres away, whether it drops to the ground, and whether the spot is allowed. */
  jar: { far: number; drop: boolean; ok: boolean } | null;
  /** Cairn could fetch the dropped charge from here. */
  reach: boolean;
  devPanel: boolean;
  settings: boolean;
}
export const ui: Ui = { screen: "menu", error: "", me: "", code: null, host: "", match: null, mag: 0, reserve: 0, weapon: "pip", hp: 100, spread: 0, aiming: false, reloading: false, shop: false, scores: false, locked: false,
  feed: [], banner: "", hitAt: 0, hitHead: false, hurtAt: 0, hurtFrom: null, ping: 0, fps: 0, callout: "", x: 0, z: 0, yaw: 0, mates: [], foes: [], spectating: "", status: { blind: 0, concussed: 0 }, placing: null, jar: null, reach: false, devPanel: false, settings: false };
/** The same rule as the server's. */
export const canBuy = () => { const m = ui.match; return !!m && (m.phase === "buy" || (!!m.dev?.credits && (m.phase === "live" || m.phase === "planted"))); };
let version = 0; const listeners = new Set<() => void>();
export function set(change: Partial<Ui>) { Object.assign(ui, change); version++; listeners.forEach((f) => f()); }
export function useUi() { useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => version); return ui; }

export interface Crosshair { colour: string; gap: number; length: number; width: number; opacity: number; outline: number; dot: boolean; dotSize: number; /** Opens up with the gun's real spread. */ spread: boolean }
export interface Settings {
  /** Degrees turned per mouse count, over 0.07. `scoped` multiplies it while aiming, `dpi` only serves the figures shown. */
  sensitivity: number; scoped: number; dpi: number; raw: boolean; invert: boolean; toggleCrouch: boolean; toggleWalk: boolean; toggleAim: boolean; binds: Binds;
  /** `lines` is the height the game is drawn at, 0 for the screen's own. `shape` 0 is the window's; others are width over height, stretched or with bars. */
  fov: number; quality: "low" | "medium" | "high"; lines: number; shape: number; stretch: boolean; limit: number; brightness: number; antialias: boolean; shadows: "off" | "still" | "live";
  volume: number; guns: number; world: number; alerts: number; ambience: number; quiet: boolean;
  enemy: string; stats: boolean; map: number; crosshair: Crosshair;
}
export const PRESETS = { low: { antialias: false, shadows: "off" }, medium: { antialias: true, shadows: "still" }, high: { antialias: true, shadows: "live" } } as const;
export const defaults: Settings = { sensitivity: 1, scoped: 1, dpi: 800, raw: true, invert: false, toggleCrouch: false, toggleWalk: false, toggleAim: false, binds: DEFAULTS, fov: 75, quality: "medium", lines: 0, shape: 0, stretch: true, limit: 0, brightness: 1, ...PRESETS.medium, volume: 0.7, guns: 1, world: 1, alerts: 1, ambience: 0.5, quiet: true, enemy: "#ff4d3d", stats: true, map: 230,
  crosshair: { colour: "#ffe08a", gap: 3, length: 6, width: 2, opacity: 1, outline: 0, dot: false, dotSize: 2.4, spread: true } };
/** Takes from saved or pasted values only what has the right type. */
function merge<T extends object>(base: T, saved: any): T { const out = { ...base }; for (const k of Object.keys(base) as (keyof T)[]) if (saved && typeof saved[k] === typeof base[k] && typeof base[k] !== "object" && (typeof saved[k] !== "number" || Number.isFinite(saved[k]))) out[k] = saved[k]; return out; }
export const settings: Settings = (() => { try { const s = JSON.parse(localStorage.getItem("cinderline") ?? "{}"), quality = s.quality in PRESETS ? (s.quality as Settings["quality"]) : defaults.quality; return { ...merge({ ...defaults, ...PRESETS[quality] }, { ...s, quality }), crosshair: merge(defaults.crosshair, s.crosshair), binds: readBinds(s.binds) }; } catch { return { ...defaults }; } })();
export function saveSettings(change: Partial<Settings>) { Object.assign(settings, change); localStorage.setItem("cinderline", JSON.stringify(settings)); set({}); }
/** A crosshair as a short text to share. */
export const crosshairCode = (c: Crosshair) => "CL1-" + btoa(JSON.stringify(c)).replace(/=+$/, "");
export function readCrosshair(code: string): Crosshair | null { try { const c = JSON.parse(atob(code.trim().replace(/^CL1-/, ""))); return c && typeof c === "object" && /^#[0-9a-f]{6}$/i.test(c.colour) ? merge(defaults.crosshair, c) : null; } catch { return null; } }
