/**
 * Cinderline balance data: the single source for every gameplay number.
 * Units: metres, seconds, degrees, credits. Guns come from the owner's fps project through tools/import_arsenal.py;
 * all other values are our own first proposals and are untested between people.
 */
import { KITS, type KitKind, type Role, type Slot } from "./agents.js";
import arsenal from "./arsenal.json" with { type: "json" };

export const RULESET = "cinderline-0.2";

export const NET = { tickRate: 64, maxTickRate: 128, snapshotRate: 32, interpolation: 0.1, maxRewind: 0.2,
  /** Enemies are only sent to those who could see them: seconds and metres of allowance for movement, and seconds an answer stands when seen and when not. */
  sight: { lead: 0.25, side: 0.8, hold: 0.5, retry: 0.06 } } as const;

export const MOVE = {
  run: 5.4, walk: 0.55, crouch: 0.45, accel: 52, stop: 34, airAccel: 12, /** Most speed air strafing can reach, as a share of running speed. */ airMost: 1.12,
  gravity: 16, jump: 5.5, step: 0.42, radius: 0.32,
  height: 1.8, crouchHeight: 1.28, eye: 1.64, crouchEye: 1.14, crouchTime: 0.16,
  /** Below this share of run speed a player makes no footsteps. */
  silentBelow: 0.6, /** Metres walked between two steps heard, and how far they carry. */ stride: 2.1, heard: 26,
  /** Being shot, or landing hard, takes this share of the speed, wearing off over `tagTime` seconds. */
  tagSlow: 0.3, tagTime: 0.5,
  /** Landing speeds in m/s: a jump lands with 5.5. Above `landSoft` it slows, above `landSafe` (about 5 m) every further m/s costs `landHurt` health. */
  landSoft: 7.5, landSafe: 12.8, landHurt: 20,
} as const;

export const MATCH = {
  roundsToWin: 9, half: 8, overtimeLead: 2,
  buyTime: 25, roundTime: 105, chargeTime: 42, endTime: 6,
  plantTime: 3.6, defuseTime: 7, defuseCheckpoint: 3.5, blastRadius: 26, /** At the charge itself; it falls to nothing at the edge. */ blastDamage: 240,
  startCredits: 850, maxCredits: 9500, overtimeCredits: 5200,
  win: 3100, loss: [1900, 2350, 2800], plant: 350,
  maxPlayers: 10, teamSize: 5,
  /** Choosing agents in a public match: seconds to choose, seconds left once everybody is locked in, and whether one side may field the same agent twice. */
  select: { time: 45, locked: 3, duplicates: false as boolean },
} as const;

export const ARMOUR = {
  none: { cost: 0, points: 0 },
  weave: { cost: 450, points: 25 },
  plate: { cost: 1050, points: 50 },
} as const;
/** Share of ability damage taken by armour while any is left. Guns bring their own, `armourPass`. */
export const ARMOUR_ABSORB = 0.65;

export type WeaponClass = "sidearm" | "smg" | "shotgun" | "rifle" | "sniper" | "heavy" | "melee";
export type FireMode = "auto" | "semi" | "burst";

/** Damage up to `to` metres, for head, body and leg. The last band goes on to the end of the gun's range. */
export interface Band { to: number; head: number; body: number; leg: number }
/** What one pull of a trigger does. For bursts, `rate` is the average over whole bursts, pause included. */
export interface Trigger { mode: FireMode; rate: number; pellets: number; ammo: number; burst?: number; burstRate?: number; rampRate?: number; rampShots?: number }
/** Cone half-angles in degrees. Movement adds `walk`, `run`, `crouchWalk` or `air`; below the share `free` of run speed it costs nothing. */
export interface Accuracy {
  hip: number; aimed: number; crouch: number; aimedCrouch: number; crouchWalk: number; walk: number; run: number; air: number; free: number;
  /** Added per shot up to `sprayMax`. Negative: firing settles the gun. */
  perShot: number; sprayMax: number; aimedSprayMax: number;
}
export interface Weapon {
  /** Also the name of its model file. */
  id: string; name: string; class: WeaponClass; cost: number; killReward: number;
  trigger: Trigger; aimedTrigger?: Trigger;
  /** A second kind of shot on the aim button. With `burstAt` it flies as one slug that far, then breaks into its pellets. */
  alt?: { trigger: Trigger; accuracy: Accuracy; damage?: Band[]; range?: number; burstAt?: number; kick: number };
  damage: Band[]; armourPass: number; penetration: number; range: number; accuracy: Accuracy;
  /** `pattern` is the aim offset before each shot, right and up. `view` is the share the camera shows. */
  recoil: { pattern: [number, number][]; loop: number; runPitch: number; delay: number; rate: number; view: number };
  /** `mag` 0 needs no ammunition. Rounds count from `credit` seconds into a reload, or one by one with `byRound`. */
  mag: number; reserve: number; reload: number; credit: number; byRound?: { start: number; each: number }; equip: number;
  aim?: { time: number; speed: number; zoom: number[] };
  /** Share of MOVE.run. */
  speed: number; quiet: boolean; kick: number; melee?: { radius: number; back: number; backArc: number };
}

export const WEAPONS: readonly Weapon[] = (arsenal as unknown as (Omit<Weapon, "speed"> & { runSpeed: number })[]).map(({ runSpeed, ...gun }) => ({ ...gun, speed: runSpeed / MOVE.run }));
export const weapon = (id: string): Weapon => {
  const found = WEAPONS.find((x) => x.id === id);
  if (!found) throw new Error(`Unknown weapon: ${id}`);
  return found;
};

export type { Slot };
export interface Ability {
  name: string; kind: KitKind; text: string; cost: number; charges: number;
  /** Ultimates only: points needed. */
  points?: number;
  /** Free charge that returns after this many kills or seconds. */
  refill?: { kills?: number; seconds?: number };
  cast: number; params: Record<string, number>;
}
export interface Agent {
  id: string; name: string; role: Role; origin: string;
  look: { primary: string; accent: string; silhouette: string };
  abilities: Record<Slot, Ability>;
}

export const AGENTS: readonly Agent[] = [
  ...KITS.map((k) => ({ ...k, abilities: Object.fromEntries(Object.entries(k.abilities).map(([key, a]) => [key, { ...a, params: { ...a.tune, range: a.range, radius: a.radius } }])) as unknown as Record<Slot, Ability> })),
];
export const agent = (id: string): Agent => {
  const found = AGENTS.find((x) => x.id === id);
  if (!found) throw new Error(`Unknown agent: ${id}`);
  return found;
};

export const ULT = { perKill: 1, perDeath: 1, perPlant: 1, perOrb: 1 } as const;

/** Damage of one bullet or pellet at a distance, before armour. */
export function damageAt(bands: readonly Band[], metres: number, part: "head" | "body" | "leg"): number {
  return (bands.find((d) => metres <= d.to) ?? bands[bands.length - 1])[part];
}
