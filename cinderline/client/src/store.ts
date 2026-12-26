import { useSyncExternalStore } from "react";
import type { MatchView } from "../../shared/src/protocol.js";
export interface Feed { id: number; text: string; mine: boolean }
export interface Ui {
  screen: "menu" | "joining" | "match"; error: string; me: string; code: string | null; host: string; match: MatchView | null;
  mag: number; reserve: number; weapon: string; hp: number; spread: number; aiming: boolean; reloading: boolean; shop: boolean; scores: boolean; locked: boolean;
  feed: Feed[]; banner: string; hitAt: number; hitHead: boolean; hurtAt: number; ping: number; fps: number; callout: string; x: number; z: number; yaw: number; mates: { x: number; z: number }[]; spectating: string; status: { blind: number; concussed: number; revealed: number; seen: { x: number; z: number }[] }; placing: "C" | "Q" | "E" | "X" | null;
}
export const ui: Ui = { screen: "menu", error: "", me: "", code: null, host: "", match: null, mag: 0, reserve: 0, weapon: "pip", hp: 100, spread: 0, aiming: false, reloading: false, shop: false, scores: false, locked: false,
  feed: [], banner: "", hitAt: 0, hitHead: false, hurtAt: 0, ping: 0, fps: 0, callout: "", x: 0, z: 0, yaw: 0, mates: [], spectating: "", status: { blind: 0, concussed: 0, revealed: 0, seen: [] }, placing: null };
let version = 0; const listeners = new Set<() => void>();
export function set(change: Partial<Ui>) { Object.assign(ui, change); version++; listeners.forEach((f) => f()); }
export function useUi() { useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => version); return ui; }

export interface Settings { sensitivity: number; fov: number; volume: number; quality: "low" | "medium" | "high"; crosshair: { colour: string; gap: number; length: number; width: number; dot: boolean } }
const defaults: Settings = { sensitivity: 1, fov: 75, volume: 0.7, quality: "medium", crosshair: { colour: "#ffe08a", gap: 3, length: 6, width: 2, dot: false } };
export const settings: Settings = (() => { try { const s = JSON.parse(localStorage.getItem("cinderline") ?? "{}"); return { ...defaults, ...s, crosshair: { ...defaults.crosshair, ...s.crosshair } }; } catch { return defaults; } })();
export function saveSettings(change: Partial<Settings>) { Object.assign(settings, change); localStorage.setItem("cinderline", JSON.stringify(settings)); set({}); }
