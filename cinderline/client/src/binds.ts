/** Which key or mouse button does what. Inputs are KeyboardEvent codes, "Mouse0" to "Mouse4", "WheelUp" and "WheelDown". */
export const ACTIONS = {
  Movement: { forward: "Forward", back: "Back", left: "Left", right: "Right", jump: "Jump", crouch: "Crouch", walk: "Walk quietly" },
  Combat: { fire: "Fire", aim: "Aim / alternate fire", reload: "Reload", primary: "Main gun", sidearm: "Sidearm", knife: "Knife", inspect: "Look at weapon", next: "Next weapon", previous: "Previous weapon" },
  Abilities: { C: "First ability", Q: "Second ability", E: "Signature ability", X: "Ultimate" },
  Other: { use: "Use: set, defuse, fetch", shop: "Shop", scores: "Scoreboard", dev: "Dev mode panel" },
} as const;
type Names<T> = T extends unknown ? keyof T : never;
export type Action = Names<(typeof ACTIONS)[keyof typeof ACTIONS]>;
export type Binds = Record<Action, string>;
export const DEFAULTS: Binds = {
  forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", jump: "Space", crouch: "ControlLeft", walk: "ShiftLeft", fire: "Mouse0", aim: "Mouse2", reload: "KeyR", primary: "Digit1", sidearm: "Digit2", knife: "Digit3", inspect: "KeyY", next: "WheelDown", previous: "WheelUp",
  C: "KeyC", Q: "KeyQ", E: "KeyE", X: "KeyX", use: "KeyF", shop: "KeyB", scores: "Tab", dev: "KeyP",
};
/** Gives an action a new input. Whatever had that input gets the old one, so nothing is ever doubled or left without. */
export function rebind(binds: Binds, action: Action, input: string): Binds {
  const out = { ...binds }, other = (Object.keys(out) as Action[]).find((a) => a !== action && out[a] === input); if (other) out[other] = out[action]; out[action] = input; return out;
}
/** Saved keys, checked: unknown entries are dropped and anything doubled goes back to the defaults. */
export function readBinds(saved: unknown): Binds {
  const out = { ...DEFAULTS }; if (saved && typeof saved === "object") for (const a of Object.keys(DEFAULTS) as Action[]) { const v = (saved as Record<string, unknown>)[a]; if (typeof v === "string" && v.length < 24) out[a] = v; }
  return new Set(Object.values(out)).size === Object.keys(out).length ? out : { ...DEFAULTS };
}
/** The browser or the game needs these. */
export const allowed = (input: string) => !["Escape", "MetaLeft", "MetaRight", "F5", "F11", "F12", ""].includes(input);
const NAMES: Record<string, string> = { Mouse0: "Left mouse", Mouse1: "Middle mouse", Mouse2: "Right mouse", Mouse3: "Mouse 4", Mouse4: "Mouse 5", WheelUp: "Wheel up", WheelDown: "Wheel down", ControlLeft: "Left Ctrl", ControlRight: "Right Ctrl", ShiftLeft: "Left Shift", ShiftRight: "Right Shift", AltLeft: "Left Alt", AltRight: "Right Alt", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", CapsLock: "Caps Lock" };
export const inputName = (input: string) => NAMES[input] ?? input.replace(/^Key|^Digit/, "").replace(/^Numpad/, "Num ");
