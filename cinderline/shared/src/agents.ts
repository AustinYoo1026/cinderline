import { CREW } from "./crew.js";
/**
 * The agents as data: every number of their abilities, and the rules of status effects.
 * Units: metres, seconds, degrees, credits. First testing values. Behaviour lives in server/src/kits, looked up by `kind`.
 */
export type Slot = "C" | "Q" | "E" | "X";
export type KitKind =
  | "flow" | "flashbulb" | "displacement" | "suspension"
  | "rails" | "spark" | "sprint" | "beam"
  | "gust" | "updraft" | "stoop" | "talons"
  | "ember" | "decay" | "remoteSmoke" | "lantern"
  | "step" | "knell" | "jar" | "peal"
  // Shared behaviours, set by numbers alone: server/src/kits/common.ts.
  | "lob" | "wave" | "area" | "trap" | "turret" | "seeker" | "guide" | "dash" | "beacon" | "second" | "mend" | "boost" | "veil"
  | "barrier" | "sidearm" | "lance" | "curtain" | "revive" | "track" | "decoy" | "ward";
/** The gun somebody is seen holding while an ability of kind `sidearm` lasts. */
export const lentGun = (key: Slot) => key === "X" ? "meridian" : "magnate";
/** Taken in hand by their key; fire throws, places or sends them off, and the key puts them away. The rest happens at once. */
const IN_HAND: ReadonlySet<KitKind> = new Set<KitKind>(["lob", "wave", "curtain", "trap", "barrier", "turret", "ward", "lance", "seeker", "guide", "decoy", "mend", "revive", "rails", "spark", "decay", "knell", "lantern"]);
export const inHand = (a: { kind: string; tune: Record<string, number> }) => IN_HAND.has(a.kind as KitKind) && !a.tune.instant && !(a.kind === "lance" && a.tune.count);
/** What the right mouse button does with an ability in hand, or null. */
export const altOf = (a: { kind: string; tune: Record<string, number> }): string | null => a.kind === "lob" ? a.tune.curve ? "curves right" : a.tune.through ? null : "lobs it short" : a.kind === "barrier" ? "turns it" : a.kind === "mend" ? "on yourself" : a.kind === "decoy" ? "leaves it standing" : null;
/** Abilities aimed by clicking on the town plan. */
export const ON_PLAN: ReadonlySet<KitKind> = new Set<KitKind>(["remoteSmoke", "area"]);
export type Role = "duelist" | "controller" | "scout" | "warden";
/** free: guns work. holster: hands are busy until the ability ends. replace: the ability takes over the fire buttons. */
export type WeaponRule = "free" | "holster" | "replace";
export type CancelOn = "death" | "suspend" | "recast" | "swap" | "damage" | "roundEnd";

export interface KitAbility {
  id: string; name: string; kind: KitKind; text: string; key: Slot;
  cost: number; charges: number; points?: number;
  /** `kills` and `seconds` return one charge each time. */
  refill?: { kills?: number; seconds?: number };
  /** Hands raised before it happens, and guns down after it. */
  cast: number; recover: number; duration: number;
  speed: number; range: number; radius: number;
  damage?: { head: number; body: number; leg: number; falloff: { to: number; keep: number }[] };
  hits: "all" | "foes" | "mates" | "self" | "none";
  weapon: WeaponRule; moveScale: number; cancel: CancelOn[];
  usableDead?: boolean;
  /** Names looked up by the client; they carry no rules. */
  anim: string; vfx: string; sfx: string;
  /** What only this behaviour needs. */
  tune: Record<string, number>;
}
export interface Kit {
  id: string; name: string; role: Role; origin: string;
  look: { primary: string; accent: string; glow: string; silhouette: string };
  passive: { name: string; text: string; tune: Record<string, number> };
  resource?: { name: string; max: number; regen: number; regenDelay: number; perKill: number };
  abilities: Record<Slot, KitAbility>;
}

const none = { cost: 0, charges: 1, cast: 0, recover: 0, duration: 0, speed: 0, range: 0, radius: 0, hits: "none", weapon: "free", moveScale: 1, cancel: ["death", "roundEnd"], tune: {} } as const;
export type Given = Pick<KitAbility, "name" | "kind" | "text"> & Partial<KitAbility>;
export type RawKit = Omit<Kit, "abilities"> & { abilities: Record<Slot, Given> };
const kit = (k: RawKit): Kit => ({
  ...k, abilities: Object.fromEntries(Object.entries(k.abilities).map(([key, a]) => {
    const id = `${k.id}.${a.kind}`;
    return [key, { ...none, cancel: [...none.cancel], id, key, anim: a.kind, vfx: id, sfx: id, ...a }];
  })) as unknown as Record<Slot, KitAbility>,
});

export const KITS: readonly Kit[] = [
  kit({ id: "cairn", name: "Cairn", role: "duelist", origin: "Quarry surveyor whose waymarks stopped staying on the ground",
    look: { primary: "#27343f", accent: "#4f93b8", glow: "#bfe6ff", silhouette: "slate field coat, one stone-plated shoulder, river stones hanging about the hands" },
    passive: { name: "Waystones", text: "Burst charges leave a floating stone; Pull Line reaches one from twice as far. F fetches the dropped charge from afar", tune: { range: 12, cooldown: 1, stones: 2, stoneLife: 12, stoneReach: 24, stoneAim: 7 } },
    abilities: {
      C: { name: "Pull Line", kind: "flow", text: "Set an anchor, or aim at a waystone, then be hauled to it. In the air you hang first", cost: 200, range: 12, speed: 22, hits: "self", weapon: "holster", recover: 0.3, tune: { windup: 0.35, stopShort: 0.6, hang: 0.15 } },
      Q: { name: "Flint", kind: "flashbulb", weapon: "replace", cancel: ["death", "roundEnd", "swap", "suspend"], text: "Fire throws a blinding stone, right mouse hangs it in the air for later. Q sends it where you aim", cost: 250, charges: 2, cast: 0.3, recover: 0.2, speed: 17, duration: 1.4, radius: 28, hits: "all", tune: { blind: 2, redirects: 1, minFacing: 0.17, wait: 6 } },
      E: { name: "Landslip", kind: "displacement", weapon: "replace", cancel: ["death", "roundEnd", "swap", "suspend"], text: "Fire throws a dense stone, right mouse hangs it for later, E turns it. It drags everyone in; hitting something concusses", refill: { kills: 2 }, cast: 0.4, recover: 0.25, speed: 14, duration: 1.4, radius: 4, hits: "all", tune: { force: 11, pull: 0.7, concuss: 2, redirects: 1, wait: 6 } },
      X: { name: "Weightless", kind: "suspension", weapon: "replace", cancel: ["death", "roundEnd", "swap", "suspend"], text: "Boulder that follows your aim; fire or X breaks it and hangs everyone near it in the air", points: 8, cast: 0.7, recover: 0.3, speed: 9, duration: 5, radius: 6, hits: "all", tune: { hold: 3, lift: 1.6 } },
    } }),
  kit({ id: "dynamo", name: "Dynamo", role: "duelist", origin: "Tram-line engineer who never waits for the next car",
    look: { primary: "#5b3a26", accent: "#ff8a2b", glow: "#c8f24a", silhouette: "cropped work jacket, copper coils on the forearms, pantograph spine" },
    passive: { name: "Flywheel", text: "A battery drives your speed; kills and sliding through your own rails charge it", tune: { railCharge: 25 } },
    resource: { name: "Battery", max: 100, regen: 10, regenDelay: 1, perKill: 100 },
    abilities: {
      C: { name: "Twin Rails", kind: "rails", text: "Two curtains of sparks make a corridor nobody sees into", cost: 300, cast: 0.4, recover: 0.2, speed: 30, range: 35, duration: 6, tune: { gap: 3.2, height: 3.5, step: 1 } },
      Q: { name: "Skipping Spark", kind: "spark", text: "Bolt that bounces once and stuns where it lands, twice", cost: 200, cast: 0.35, recover: 0.2, speed: 24, duration: 3, radius: 4, hits: "all", tune: { concuss: 2.5, warn: 0.5 } },
      E: { name: "Live Wire", kind: "sprint", text: "Sprint on battery; right mouse slides", refill: { kills: 2 }, weapon: "holster", recover: 0.35, cancel: ["death", "roundEnd", "recast", "suspend"], hits: "self", moveScale: 1.5, tune: { drain: 11, slideSpeed: 11.5, slideTime: 0.65, slideDrag: 7 } },
      X: { name: "Arc Welder", kind: "beam", text: "Hold fire for a steady arc that is true on the run", points: 7, cast: 0.6, recover: 0.4, range: 45, weapon: "replace", hits: "foes", cancel: ["death", "roundEnd"],
        damage: { head: 27, body: 9, leg: 7, falloff: [{ to: 15, keep: 1 }, { to: 30, keep: 0.75 }, { to: 45, keep: 0.5 }] }, tune: { rate: 16, drain: 5, fireDrain: 5, spread: 0.3 } },
    } }),
  kit({ id: "kestrel", name: "Kestrel", role: "duelist", origin: "Falconer from the high station who learned from her birds",
    look: { primary: "#c98f2e", accent: "#1f7f86", glow: "#fff0c2", silhouette: "feathered glide-cape, leather gauntlet, short hood" },
    passive: { name: "Thermals", text: "Hold jump in the air to glide", tune: { fall: 2.2 } },
    abilities: {
      C: { name: "Dust Bath", kind: "gust", text: "Quick puff of dust; hold C to steer it", cost: 200, charges: 2, cast: 0.1, speed: 20, duration: 2.5, radius: 3.3, tune: { flight: 1.2 } },
      Q: { name: "Rising Air", kind: "updraft", text: "Be thrown straight up", cost: 150, hits: "self", tune: { height: 5 } },
      E: { name: "Stoop", kind: "stoop", text: "Ready it, then press again to dash the way you move", refill: { kills: 2 }, range: 10, speed: 32, duration: 8, hits: "self", recover: 0.25, tune: { exit: 0.3 } },
      X: { name: "Talons", kind: "talons", text: "Five blades, true in the air. A kill returns them all; X calls back those stuck in walls", points: 8, cast: 0.5, recover: 0.3, range: 80, weapon: "replace", hits: "foes",
        damage: { head: 150, body: 50, leg: 43, falloff: [] }, tune: { count: 5, rate: 3, fan: 4, recallSpeed: 30, recallDamage: 20, recalls: 1 } },
    } }),
  kit({ id: "wick", name: "Wick", role: "controller", origin: "Moth-keeper who has already been to the funeral",
    look: { primary: "#2d2b28", accent: "#6f7f3a", glow: "#ffb347", silhouette: "patched long coat, lantern on a crook, moths about the collar" },
    passive: { name: "Pilot Light", text: "Snuff still works after you fall", tune: {} },
    abilities: {
      C: { name: "Ember Share", kind: "ember", text: "After a kill or assist, take its warmth: borrowed health and speed", cost: 100, cast: 0.1, duration: 8, hits: "self", tune: { window: 10, health: 100, perSecond: 100, haste: 1.15, hasteTime: 3 } },
      Q: { name: "Gutter", kind: "decay", text: "Fragment that withers health for a while", cost: 250, cast: 0.35, recover: 0.2, speed: 16, duration: 0.8, radius: 6, hits: "all", tune: { amount: 90, hold: 1.5, restore: 30, floor: 1 } },
      E: { name: "Snuff", kind: "remoteSmoke", text: "Place smoke on the town plan, even after you fall", charges: 2, refill: { seconds: 30 }, range: 45, radius: 4, duration: 13, usableDead: true, cancel: ["roundEnd"], tune: { delay: 1.1, deadCharges: 1 } },
      X: { name: "Spare Flame", kind: "lantern", text: "Plant a lantern. If you fall, X rekindles you there, unless it was broken", points: 8, cast: 0.9, recover: 0.3, range: 4, hits: "self", usableDead: true, cancel: ["roundEnd"], tune: { health: 60, offer: 6, ghost: 2, window: 12, assist: 30 } },
    } }),
  kit({ id: "hollow", name: "Hollow", role: "controller", origin: "Bell-ringer of a tower that is no longer there",
    look: { primary: "#6b3b2a", accent: "#d9cdb4", glow: "#e0a13c", silhouette: "cracked brass mask, bell-shaped mantle, ropes trailing from the wrists" },
    passive: { name: "Echo", text: "Every teleport leaves an echo that walks on and sounds like you", tune: { life: 3, speed: 4.2 } },
    abilities: {
      C: { name: "Short Toll", kind: "step", text: "Aim at a spot, then fire to step there", cost: 100, charges: 2, recover: 0.7, range: 15, weapon: "replace", hits: "self", cancel: ["death", "roundEnd", "recast", "swap", "suspend"], tune: { channel: 1 } },
      Q: { name: "Dull Knell", kind: "knell", text: "Wave through walls that leaves people nearly sightless", cost: 250, cast: 0.5, recover: 0.3, speed: 16, range: 30, radius: 2.2, hits: "all", tune: { nearsight: 2, sight: 5, fade: 0.5 } },
      E: { name: "Bell Jar", kind: "jar", text: "Hollow smoke, placed anywhere, at any height", charges: 2, refill: { seconds: 40 }, cast: 0.2, range: 80, radius: 4.1, duration: 15, tune: { flight: 25, maxUp: 12 } },
      X: { name: "Last Peal", kind: "peal", text: "Pick any spot in town and re-form there. Your image can be broken", points: 7, cast: 1, recover: 0.8, duration: 3, weapon: "holster", hits: "self", cancel: ["death", "roundEnd", "recast", "suspend"], tune: { health: 60, jam: 4 } },
    } }),
  ...CREW.map((k) => kit({ ...k, abilities: Object.fromEntries(Object.entries(k.abilities).map(([slot, a]) => [slot, { id: `${k.id}.${slot}`, ...a }])) as RawKit["abilities"] })),
];
/** Kits that are finished and may be picked. */
export const kitOf = (id: string) => KITS.find((k) => k.id === id);

export type EffectId = "blind" | "nearsight" | "concuss" | "deafen" | "decay" | "overheal" | "haste" | "forced" | "suspend" | "disarm" | "invulnerable" | "jammed" | "slow" | "root" | "suppress" | "vulnerable" | "reveal" | "plate" | "ward" | "regen" | "unseen";
/** While concussed: shares of speed and fire rate, and extra spread in radians. Aiming down sights is off. */
export const CONCUSS = { move: 0.55, fireRate: 0.65, wobble: 0.02 } as const;
/** longest: the later end wins. add: amounts add up to `cap`. replace: the newest wins. */
export interface EffectRule { label: string; stack: "longest" | "add" | "replace"; cap?: number; good: boolean; keepDead?: boolean }
export const EFFECTS: Record<EffectId, EffectRule> = {
  blind: { label: "Blinded", stack: "longest", good: false }, nearsight: { label: "Nearsighted", stack: "longest", good: false },
  concuss: { label: "Concussed", stack: "longest", good: false }, deafen: { label: "Muffled", stack: "longest", good: false },
  decay: { label: "Withered", stack: "add", cap: 90, good: false }, overheal: { label: "Borrowed health", stack: "add", cap: 100, good: true },
  haste: { label: "Quickened", stack: "longest", good: true }, forced: { label: "Dragged", stack: "replace", good: false },
  suspend: { label: "Suspended", stack: "longest", good: false }, disarm: { label: "Weapon down", stack: "longest", good: false },
  invulnerable: { label: "Untouchable", stack: "longest", good: true }, jammed: { label: "Map jammed", stack: "longest", good: false, keepDead: true },
  slow: { label: "Slowed", stack: "longest", cap: 0.6, good: false }, root: { label: "Rooted", stack: "longest", good: false },
  suppress: { label: "Silenced", stack: "longest", good: false }, vulnerable: { label: "Exposed", stack: "longest", cap: 0.5, good: false },
  reveal: { label: "Seen", stack: "longest", good: false },
  plate: { label: "Next hit stopped", stack: "longest", good: true }, ward: { label: "Beyond reach", stack: "longest", good: true },
  regen: { label: "Mending", stack: "longest", good: true }, unseen: { label: "Unseen", stack: "longest", good: true },
};
