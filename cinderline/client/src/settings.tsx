/** The settings screen, over the menu or a match. Everything is saved at once and stays in this browser. */
import { useEffect, useState, type ReactNode } from "react";
import { ACTIONS, allowed, DEFAULTS, inputName, rebind, type Action } from "./binds.js";
import { fullscreen, lock } from "./play.js";
import { crosshairCode, defaults, PRESETS, readCrosshair, saveSettings, set, settings, ui, type Crosshair, type Settings } from "./store.js";

const TABS = ["Mouse", "Keys", "Crosshair", "Video", "Sound", "HUD"] as const;
type Tab = (typeof TABS)[number];
/** What only a fresh page picks up, as it was when this page started. */
const started = { quality: settings.quality, antialias: settings.antialias, shadows: settings.shadows };
const stale = () => (Object.keys(started) as (keyof typeof started)[]).some((k) => started[k] !== settings[k]);

function Row({ name, note, children }: { name: string; note?: ReactNode; children: ReactNode }) { return <label className="row"><span>{name}{note && <small>{note}</small>}</span>{children}</label>; }
function Range({ name, note, value, min, max, step, on, unit = "", scale = 1 }: { name: string; note?: ReactNode; value: number; min: number; max: number; step: number; on(v: number): void; unit?: string; scale?: number }) {
  const [text, setText] = useState<string | null>(null), shown = String(Math.round(value * scale * 1000) / 1000), take = (s: string) => { const v = Number(s) / scale; if (s.trim() && Number.isFinite(v)) on(Math.max(min, Math.min(max, v))); setText(null); };
  return <Row name={name} note={note}><span className="range"><input type="range" aria-label={name} {...{ min, max, step, value }} onChange={(e) => on(Number(e.target.value))} /><input className="number" aria-label={`${name}, exact`} inputMode="decimal" value={text ?? shown} onChange={(e) => setText(e.target.value)} onBlur={(e) => text !== null && take(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /><i>{unit}</i></span></Row>;
}
function Switch({ name, note, value, on }: { name: string; note?: ReactNode; value: boolean; on(v: boolean): void }) { return <Row name={name} note={note}><input type="checkbox" role="switch" checked={value} onChange={(e) => on(e.target.checked)} /></Row>; }
function Pick<T extends string | number>({ name, note, value, of, on }: { name: string; note?: ReactNode; value: T; of: readonly (readonly [T, string])[]; on(v: T): void }) { return <Row name={name} note={note}><select value={String(value)} onChange={(e) => on(of.find(([v]) => String(v) === e.target.value)![0])}>{of.map(([v, t]) => <option key={String(v)} value={String(v)}>{t}</option>)}</select></Row>; }
const save = (change: Partial<Settings>) => saveSettings(change);

function Mouse() {
  const s = settings, turn = 360 / (s.dpi * s.sensitivity * 0.07) * 2.54;
  return <><Range name="Sensitivity" note="Same scale as Valorant. For a CS2 value, divide it by 3.18" value={s.sensitivity} min={0.01} max={5} step={0.01} on={(sensitivity) => save({ sensitivity })} />
    <Range name="While aiming" note="Multiplies the above when zoomed in" value={s.scoped} min={0.1} max={2} step={0.01} on={(scoped) => save({ scoped })} unit="×" />
    <Range name="Mouse DPI" note="Set on your mouse. Only used for the figures below" value={s.dpi} min={100} max={6400} step={50} on={(dpi) => save({ dpi })} />
    <p className="figures"><b>{Math.round(s.dpi * s.sensitivity)}</b> eDPI <b>{turn.toFixed(1)} cm</b> for a full turn</p>
    <Switch name="Raw mouse input" note="Ignores the system's mouse acceleration, where the browser supports it" value={s.raw} on={(raw) => save({ raw })} /><Switch name="Invert up and down" value={s.invert} on={(invert) => save({ invert })} />
    <h3>Press once instead of holding</h3><Switch name="Aim" note="Guns with several zoom steps always work this way" value={s.toggleAim} on={(toggleAim) => save({ toggleAim })} /><Switch name="Crouch" value={s.toggleCrouch} on={(toggleCrouch) => save({ toggleCrouch })} /><Switch name="Walk" value={s.toggleWalk} on={(toggleWalk) => save({ toggleWalk })} /></>;
}
function Keys() {
  const [asking, setAsking] = useState<Action | null>(null);
  useEffect(() => {
    if (!asking) return; const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); }, take = (e: Event, input: string) => { stop(e); if (input === "Escape") { setAsking(null); return; } if (allowed(input)) { save({ binds: rebind(settings.binds, asking, input) }); setAsking(null); } };
    const key = (e: KeyboardEvent) => take(e, e.code), wheel = (e: WheelEvent) => take(e, e.deltaY > 0 ? "WheelDown" : "WheelUp");
    // The click that belongs to a captured button press must not press what is under it.
    const mouse = (e: MouseEvent) => { if (e.button !== 0) { take(e, `Mouse${e.button}`); return; } const swallow = (c: Event) => stop(c); addEventListener("click", swallow, { capture: true, once: true }); setTimeout(() => removeEventListener("click", swallow, true), 400); take(e, `Mouse${e.button}`); };
    addEventListener("keydown", key, true); addEventListener("mousedown", mouse, true); addEventListener("wheel", wheel, { capture: true, passive: false }); return () => { removeEventListener("keydown", key, true); removeEventListener("mousedown", mouse, true); removeEventListener("wheel", wheel, true); };
  }, [asking]);
  return <><p className="note">Choose an action, then press a key, a mouse button or turn the wheel. If it is already used, the two swap.</p><div className="binds">{Object.entries(ACTIONS).map(([group, list]) => <section key={group}><h3>{group}</h3>{(Object.entries(list) as [Action, string][]).map(([a, name]) => <div className="row" key={a}><span>{name}</span><button aria-label={`${name}: ${inputName(settings.binds[a])}`} data-bind={a} className={asking === a ? "asking" : settings.binds[a] === DEFAULTS[a] ? "" : "changed"} onClick={() => setAsking(a)}>{asking === a ? "Press a key…" : inputName(settings.binds[a])}</button></div>)}</section>)}</div>
    <p className="note">Crouching with Ctrl while pressing W closes the tab on Windows and Linux. Play in fullscreen, or give crouch another key.</p></>;
}
export function Cross({ c, spread = 0 }: { c: Crosshair; spread?: number }) {
  const gap = c.gap + (c.spread ? Math.min(60, spread) : 0), arms = (width: number, colour: string, more: number) => c.length > 0 && [0, 90, 180, 270].map((a) => <line key={a} x1={gap - more} x2={gap + c.length + more} y1="0" y2="0" transform={`rotate(${a})`} stroke={colour} strokeWidth={width} />);
  return <svg className="cross" viewBox="-80 -80 160 160" opacity={c.opacity}>{c.outline > 0 && <>{arms(c.width + c.outline * 2, "#000", c.outline)}{c.dot && <circle r={c.dotSize / 2 + c.outline} fill="#000" />}</>}{arms(c.width, c.colour, 0)}{c.dot && <circle r={c.dotSize / 2} fill={c.colour} />}</svg>;
}
const COLOURS = ["#ffe08a", "#ffffff", "#4dff7c", "#3df0ff", "#ff5df0", "#ff4343"];
function Cross0() {
  const c = settings.crosshair, on = (change: Partial<Crosshair>) => save({ crosshair: { ...c, ...change } }), [code, setCode] = useState(""), [said, say] = useState("");
  return <><div className="sight"><Cross c={c} /></div><Row name="Colour"><span className="swatches">{COLOURS.map((x) => <button key={x} aria-label={`Colour ${x}`} aria-pressed={c.colour === x} style={{ background: x }} onClick={(e) => { e.preventDefault(); on({ colour: x }); }} />)}<input type="color" aria-label="Any colour" value={c.colour} onChange={(e) => on({ colour: e.target.value })} /></span></Row>
    <Range name="Length" value={c.length} min={0} max={30} step={1} on={(length) => on({ length })} /><Range name="Gap" value={c.gap} min={0} max={20} step={1} on={(gap) => on({ gap })} /><Range name="Thickness" value={c.width} min={1} max={8} step={0.5} on={(width) => on({ width })} /><Range name="Outline" value={c.outline} min={0} max={3} step={0.5} on={(outline) => on({ outline })} /><Range name="Opacity" value={c.opacity} min={0.1} max={1} step={0.05} scale={100} unit="%" on={(opacity) => on({ opacity })} />
    <Switch name="Centre dot" value={c.dot} on={(dot) => on({ dot })} />{c.dot && <Range name="Dot size" value={c.dotSize} min={1} max={10} step={0.2} on={(dotSize) => on({ dotSize })} />}<Switch name="Open up with spread" note="Shows how far shots can stray while moving and firing" value={c.spread} on={(spread) => on({ spread })} />
    <Row name="Share" note={said}><span className="code"><button onClick={(e) => { e.preventDefault(); const text = crosshairCode(c); navigator.clipboard.writeText(text).then(() => say("Copied"), () => { setCode(text); say("Copy it from the box"); }); }}>Copy code</button><input aria-label="Crosshair code" value={code} placeholder="Paste a code" onChange={(e) => { setCode(e.target.value); const made = readCrosshair(e.target.value); if (made) { save({ crosshair: made }); say("Applied"); } else say(e.target.value ? "Not a crosshair code" : ""); }} /></span></Row></>;
}
function Video() {
  const s = settings, wide = Math.round(2 * Math.atan(Math.tan(s.fov * Math.PI / 360) * 16 / 9) * 180 / Math.PI), shape = s.shape || innerWidth / innerHeight, size = (h: number) => `${Math.round(h * shape)} × ${h}`;
  return <>{stale() && <p className="reload">Quality, edges and shadows change when the page reloads.{ui.screen === "match" ? " You will come straight back to this match." : ""} <button onClick={() => location.reload()}>Reload now</button></p>}
    <Row name="Fullscreen" note="Also keeps Ctrl+W and similar keys for the game"><button onClick={(e) => { e.preventDefault(); void fullscreen().catch(() => {}); }}>{document.fullscreenElement ? "Leave fullscreen" : "Go fullscreen"}</button></Row>
    <Pick name="Resolution" note="Lower is faster and softer" value={s.lines} of={[[0, "Automatic"], ...[540, 720, 900, 1080, 1440, 2160].map((h) => [h, size(h)] as const)]} on={(lines) => save({ lines })} />
    <Pick name="Aspect ratio" value={s.shape} of={[[0, "Window"], [16 / 9, "16:9"], [16 / 10, "16:10"], [4 / 3, "4:3"], [5 / 4, "5:4"], [21 / 9, "21:9"]]} on={(x) => save({ shape: x })} />{s.shape > 0 && <Pick name="Fit" value={s.stretch ? "stretch" : "bars"} of={[["stretch", "Stretched"], ["bars", "Black bars"]]} on={(f) => save({ stretch: f === "stretch" })} />}
    <Range name="Field of view" note={`Measured up and down. ${wide}° across on a 16:9 screen`} value={s.fov} min={50} max={95} step={1} unit="°" on={(fov) => save({ fov })} /><Pick name="Frame rate limit" note="A browser never draws faster than your screen refreshes" value={s.limit} of={[[0, "None"], [30, "30"], [60, "60"], [90, "90"], [120, "120"], [144, "144"], [240, "240"]]} on={(limit) => save({ limit })} /><Range name="Brightness" value={s.brightness} min={0.6} max={1.6} step={0.05} scale={100} unit="%" on={(brightness) => save({ brightness })} />
    <h3>Quality</h3><Pick name="Preset" note="High adds sharper detail on dense screens. Low drops surface relief and reflections" value={s.quality} of={[["low", "Low"], ["medium", "Medium"], ["high", "High"]]} on={(quality) => save({ quality, ...PRESETS[quality] })} /><Switch name="Smooth edges" value={s.antialias} on={(antialias) => save({ antialias })} /><Pick name="Shadows" value={s.shadows} of={[["off", "Off"], ["still", "Town only"], ["live", "Town and players"]]} on={(shadows) => save({ shadows })} /></>;
}
function Sound() {
  const s = settings, level = (name: string, key: "volume" | "guns" | "world" | "alerts" | "ambience", note?: string) => <Range name={name} note={note} value={s[key]} min={0} max={1} step={0.05} scale={100} unit="%" on={(v) => save({ [key]: v })} />;
  return <>{level("Everything", "volume")}{level("Guns", "guns")}{level("Steps, charge and abilities", "world")}{level("Hits and announcements", "alerts")}{level("Wind and town", "ambience")}<Switch name="Silent in the background" note="Mutes the game while another window is in front" value={s.quiet} on={(quiet) => save({ quiet })} /></>;
}
function Display() {
  const s = settings; return <><Pick name="Enemy outline" note="Applies to your screen only" value={s.enemy} of={[["#ff4d3d", "Red"], ["#ffe23d", "Yellow"], ["#c65bff", "Purple"], ["#3dfff2", "Cyan"]]} on={(enemy) => save({ enemy })} /><Range name="Minimap size" value={s.map} min={150} max={380} step={10} unit="px" on={(map) => save({ map })} /><Switch name="Show frame rate and ping" value={s.stats} on={(stats) => save({ stats })} /></>;
}
const RESETS: Record<Tab, (keyof Settings)[]> = { Mouse: ["sensitivity", "scoped", "dpi", "raw", "invert", "toggleAim", "toggleCrouch", "toggleWalk"], Keys: ["binds"], Crosshair: ["crosshair"], Video: ["lines", "shape", "stretch", "fov", "limit", "brightness", "quality", "antialias", "shadows"], Sound: ["volume", "guns", "world", "alerts", "ambience", "quiet"], HUD: ["enemy", "map", "stats"] };
export function SettingsScreen() {
  const [tab, setTab] = useState<Tab>("Mouse"), close = () => { set({ settings: false }); if (ui.screen === "match" && ui.match && ui.match.phase !== "lobby" && !ui.shop && !ui.devPanel) lock(); };
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.code === "Escape") set({ settings: false }); }; addEventListener("keydown", esc); return () => removeEventListener("keydown", esc); }, []);
  const Page = { Mouse, Keys, Crosshair: Cross0, Video, Sound, HUD: Display }[tab];
  return <section className="options" role="dialog" aria-label="Settings"><header><h2>Settings</h2><button className="main" onClick={close}>Done</button></header><nav>{TABS.map((t) => <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}<button className="quiet" onClick={() => save(Object.fromEntries(RESETS[tab].map((k) => [k, structuredClone(defaults[k])])) as Partial<Settings>)}>Reset {tab === "HUD" ? tab : tab.toLowerCase()}</button></nav><div className="page"><Page /></div></section>;
}
