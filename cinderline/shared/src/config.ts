/**
 * Cinderline balance data: the single source for every gameplay number.
 * Units: metres, seconds, degrees, credits. All values are our own first proposals and are untested between people.
 */
export const RULESET = "cinderline-0.1";

export const NET = { tickRate: 64, maxTickRate: 128, snapshotRate: 32, interpolation: 0.1, maxRewind: 0.2 } as const;

export const MOVE = {
  run: 5.4, walk: 0.55, crouch: 0.45, accel: 52, stop: 34, airAccel: 9,
  gravity: 16, jump: 5.5, step: 0.42, radius: 0.32,
  height: 1.8, crouchHeight: 1.28, eye: 1.64, crouchEye: 1.14, crouchTime: 0.16,
  /** Below this share of run speed a player makes no footsteps. */
  silentBelow: 0.6,
} as const;

export const MATCH = {
  roundsToWin: 9, half: 8, overtimeLead: 2,
  buyTime: 25, roundTime: 105, chargeTime: 42, endTime: 6,
  plantTime: 3.6, defuseTime: 7, defuseCheckpoint: 3.5, blastRadius: 26,
  startCredits: 850, maxCredits: 9500, overtimeCredits: 5200,
  win: 3100, loss: [1900, 2350, 2800], plant: 350,
  maxPlayers: 10, teamSize: 5,
} as const;

export const ARMOUR = {
  none: { cost: 0, points: 0 },
  weave: { cost: 450, points: 25 },
  plate: { cost: 1050, points: 50 },
} as const;
/** Share of damage taken by armour while any is left. */
export const ARMOUR_ABSORB = 0.65;

export type WeaponClass = "sidearm" | "smg" | "shotgun" | "rifle" | "sniper" | "heavy" | "melee";
export type FireMode = "auto" | "semi" | "burst";

export interface Weapon {
  id: string; name: string; class: WeaponClass; cost: number; mode: FireMode;
  /** Damage up to `to` metres, for head, body and leg. */
  damage: { to: number; head: number; body: number; leg: number }[];
  rate: number; burst?: number; pellets?: number;
  mag: number; reserve: number; reload: number; shellReload?: boolean; equip: number;
  /** Cone half-angles in degrees. */
  spread: { first: number; aimed?: number; perShot: number; max: number; run: number; air: number };
  recoil: { rise: number; sway: number; steadyAfter: number; recover: number };
  zoom?: number[]; speed: number; penetration: number; quiet?: boolean; killReward: number;
}

const w = (v: Weapon) => v;
export const WEAPONS = [
  // Sidearms
  w({ id: "pip", name: "Pip", class: "sidearm", cost: 0, mode: "semi", rate: 6.2, mag: 13, reserve: 39, reload: 1.7, equip: 0.7,
    damage: [{ to: 25, head: 74, body: 24, leg: 20 }, { to: 99, head: 62, body: 20, leg: 17 }],
    spread: { first: 0.42, perShot: 0.3, max: 2.4, run: 1.9, air: 6 }, recoil: { rise: 0.55, sway: 0.15, steadyAfter: 6, recover: 0.32 }, speed: 1, penetration: 0.2, killReward: 200 }),
  w({ id: "stub", name: "Stub", class: "sidearm", cost: 250, mode: "semi", rate: 2.8, pellets: 12, mag: 2, reserve: 8, reload: 1.9, equip: 0.75,
    damage: [{ to: 6, head: 23, body: 12, leg: 9 }, { to: 13, head: 13, body: 7, leg: 5 }, { to: 99, head: 5, body: 3, leg: 2 }],
    spread: { first: 4.2, perShot: 0, max: 4.2, run: 0.6, air: 2 }, recoil: { rise: 3, sway: 0.4, steadyAfter: 2, recover: 0.5 }, speed: 1, penetration: 0.1, killReward: 250 }),
  w({ id: "chatter", name: "Chatter", class: "sidearm", cost: 500, mode: "auto", rate: 11.5, mag: 17, reserve: 51, reload: 1.6, equip: 0.75,
    damage: [{ to: 18, head: 70, body: 25, leg: 21 }, { to: 99, head: 54, body: 19, leg: 16 }],
    spread: { first: 0.55, perShot: 0.38, max: 4, run: 1.3, air: 5 }, recoil: { rise: 0.6, sway: 0.5, steadyAfter: 5, recover: 0.35 }, speed: 1, penetration: 0.15, killReward: 200 }),
  w({ id: "murmur", name: "Murmur", class: "sidearm", cost: 550, mode: "semi", rate: 6, mag: 14, reserve: 42, reload: 1.6, equip: 0.7, quiet: true,
    damage: [{ to: 28, head: 102, body: 29, leg: 24 }, { to: 99, head: 84, body: 24, leg: 20 }],
    spread: { first: 0.32, perShot: 0.32, max: 2.4, run: 2, air: 6 }, recoil: { rise: 0.62, sway: 0.18, steadyAfter: 6, recover: 0.33 }, speed: 1, penetration: 0.35, killReward: 200 }),
  w({ id: "latch", name: "Latch", class: "sidearm", cost: 650, mode: "semi", rate: 4.8, mag: 9, reserve: 36, reload: 1.8, equip: 0.75,
    damage: [{ to: 15, head: 124, body: 38, leg: 31 }, { to: 99, head: 100, body: 31, leg: 26 }],
    spread: { first: 0.36, perShot: 0.45, max: 2.8, run: 2.2, air: 6.5 }, recoil: { rise: 0.95, sway: 0.2, steadyAfter: 5, recover: 0.36 }, speed: 1, penetration: 0.35, killReward: 200 }),
  w({ id: "magnate", name: "Magnate", class: "sidearm", cost: 850, mode: "semi", rate: 3.4, mag: 6, reserve: 24, reload: 2.4, equip: 0.95,
    damage: [{ to: 32, head: 152, body: 52, leg: 43 }, { to: 99, head: 138, body: 47, leg: 39 }],
    spread: { first: 0.26, perShot: 0.9, max: 3.4, run: 2.8, air: 8 }, recoil: { rise: 2.1, sway: 0.3, steadyAfter: 3, recover: 0.42 }, speed: 0.98, penetration: 0.7, killReward: 200 }),
  // SMGs
  w({ id: "wasp", name: "Wasp", class: "smg", cost: 1000, mode: "auto", rate: 15, mag: 24, reserve: 72, reload: 2.1, equip: 0.75,
    damage: [{ to: 14, head: 64, body: 25, leg: 21 }, { to: 99, head: 50, body: 20, leg: 17 }],
    spread: { first: 0.6, perShot: 0.3, max: 3.6, run: 1.1, air: 4.5 }, recoil: { rise: 0.42, sway: 0.55, steadyAfter: 7, recover: 0.34 }, zoom: [1.15], speed: 1, penetration: 0.2, killReward: 250 }),
  w({ id: "thrum", name: "Thrum", class: "smg", cost: 1700, mode: "auto", rate: 12.4, mag: 32, reserve: 96, reload: 2.2, equip: 0.75, quiet: true,
    damage: [{ to: 17, head: 76, body: 27, leg: 23 }, { to: 32, head: 64, body: 23, leg: 19 }, { to: 99, head: 58, body: 20, leg: 17 }],
    spread: { first: 0.4, aimed: 0.28, perShot: 0.2, max: 2.8, run: 1, air: 4.5 }, recoil: { rise: 0.38, sway: 0.4, steadyAfter: 8, recover: 0.33 }, zoom: [1.15], speed: 1, penetration: 0.35, killReward: 200 }),
  // Shotguns
  w({ id: "gravel", name: "Gravel", class: "shotgun", cost: 900, mode: "semi", rate: 1.15, pellets: 14, mag: 5, reserve: 15, reload: 0.55, shellReload: true, equip: 0.95,
    damage: [{ to: 8, head: 36, body: 18, leg: 15 }, { to: 14, head: 22, body: 11, leg: 9 }, { to: 99, head: 14, body: 7, leg: 6 }],
    spread: { first: 2.5, perShot: 0, max: 2.5, run: 0.5, air: 2 }, recoil: { rise: 2.8, sway: 0.4, steadyAfter: 2, recover: 0.6 }, speed: 0.96, penetration: 0.12, killReward: 250 }),
  w({ id: "rockfall", name: "Rockfall", class: "shotgun", cost: 1800, mode: "auto", rate: 3.2, pellets: 11, mag: 7, reserve: 21, reload: 2.3, equip: 0.95,
    damage: [{ to: 9, head: 32, body: 16, leg: 13 }, { to: 14, head: 24, body: 12, leg: 10 }, { to: 99, head: 16, body: 8, leg: 7 }],
    spread: { first: 2.3, perShot: 0.2, max: 3, run: 0.5, air: 2 }, recoil: { rise: 1.6, sway: 0.5, steadyAfter: 3, recover: 0.5 }, speed: 0.96, penetration: 0.15, killReward: 250 }),
  // Rifles
  w({ id: "cadence", name: "Cadence", class: "rifle", cost: 2000, mode: "burst", burst: 3, rate: 12, mag: 27, reserve: 81, reload: 2.4, equip: 0.95,
    damage: [{ to: 99, head: 118, body: 36, leg: 30 }],
    spread: { first: 0.3, aimed: 0.2, perShot: 0.16, max: 2, run: 3.4, air: 9 }, recoil: { rise: 0.5, sway: 0.3, steadyAfter: 3, recover: 0.36 }, zoom: [1.25], speed: 0.96, penetration: 0.5, killReward: 200 }),
  w({ id: "plumb", name: "Plumb", class: "rifle", cost: 2300, mode: "semi", rate: 4.9, mag: 14, reserve: 42, reload: 2.4, equip: 0.95,
    damage: [{ to: 99, head: 184, body: 62, leg: 50 }],
    spread: { first: 0.12, aimed: 0.05, perShot: 0.42, max: 2, run: 4, air: 10 }, recoil: { rise: 1.2, sway: 0.2, steadyAfter: 4, recover: 0.38 }, zoom: [1.5], speed: 0.96, penetration: 0.8, killReward: 200 }),
  w({ id: "loom", name: "Loom", class: "rifle", cost: 2850, mode: "auto", rate: 10.6, mag: 28, reserve: 84, reload: 2.4, equip: 0.95, quiet: true,
    damage: [{ to: 18, head: 151, body: 38, leg: 32 }, { to: 99, head: 132, body: 34, leg: 28 }],
    spread: { first: 0.21, aimed: 0.13, perShot: 0.14, max: 1.6, run: 3.6, air: 9 }, recoil: { rise: 0.46, sway: 0.42, steadyAfter: 8, recover: 0.36 }, zoom: [1.25], speed: 0.96, penetration: 0.5, killReward: 200 }),
  w({ id: "tern", name: "Tern", class: "rifle", cost: 2950, mode: "auto", rate: 9.2, mag: 24, reserve: 72, reload: 2.5, equip: 1,
    damage: [{ to: 99, head: 155, body: 41, leg: 35 }],
    spread: { first: 0.24, aimed: 0.16, perShot: 0.18, max: 1.9, run: 3.8, air: 9 }, recoil: { rise: 0.6, sway: 0.52, steadyAfter: 7, recover: 0.4 }, zoom: [1.25], speed: 0.96, penetration: 0.55, killReward: 200 }),
  w({ id: "sextant", name: "Sextant", class: "rifle", cost: 2600, mode: "auto", rate: 8, mag: 22, reserve: 66, reload: 2.6, equip: 1,
    damage: [{ to: 99, head: 140, body: 43, leg: 36 }],
    spread: { first: 0.34, aimed: 0.09, perShot: 0.2, max: 2, run: 4, air: 10 }, recoil: { rise: 0.7, sway: 0.3, steadyAfter: 6, recover: 0.4 }, zoom: [2], speed: 0.94, penetration: 0.55, killReward: 200 }),
  // Snipers
  w({ id: "sparrow", name: "Sparrow", class: "sniper", cost: 1000, mode: "semi", rate: 1.4, mag: 6, reserve: 18, reload: 0.5, shellReload: true, equip: 1.1,
    damage: [{ to: 99, head: 196, body: 96, leg: 80 }],
    spread: { first: 1.1, aimed: 0, perShot: 0, max: 1.1, run: 3, air: 8 }, recoil: { rise: 1.8, sway: 0, steadyAfter: 1, recover: 0.5 }, zoom: [3], speed: 0.97, penetration: 0.5, killReward: 250 }),
  w({ id: "twinpeak", name: "Twinpeak", class: "sniper", cost: 2400, mode: "semi", rate: 2.4, mag: 2, reserve: 12, reload: 3.3, equip: 1.15,
    damage: [{ to: 99, head: 230, body: 135, leg: 105 }],
    spread: { first: 3, aimed: 0, perShot: 0, max: 3, run: 4, air: 9 }, recoil: { rise: 2.6, sway: 0.2, steadyAfter: 1, recover: 0.55 }, zoom: [3, 5], speed: 0.94, penetration: 0.8, killReward: 200 }),
  w({ id: "meridian", name: "Meridian", class: "sniper", cost: 4600, mode: "semi", rate: 0.65, mag: 5, reserve: 10, reload: 3.6, equip: 1.4,
    damage: [{ to: 99, head: 260, body: 155, leg: 118 }],
    spread: { first: 5, aimed: 0, perShot: 0, max: 5, run: 5, air: 10 }, recoil: { rise: 3.4, sway: 0.2, steadyAfter: 1, recover: 0.7 }, zoom: [2.5, 5], speed: 0.9, penetration: 1, killReward: 150 }),
  // Heavy
  w({ id: "kiln", name: "Kiln", class: "heavy", cost: 1600, mode: "auto", rate: 11.4, mag: 50, reserve: 100, reload: 3.4, equip: 1.2,
    damage: [{ to: 28, head: 74, body: 30, leg: 25 }, { to: 99, head: 68, body: 27, leg: 23 }],
    spread: { first: 0.95, aimed: 0.8, perShot: -0.05, max: 1.4, run: 3, air: 9 }, recoil: { rise: 0.42, sway: 0.45, steadyAfter: 10, recover: 0.4 }, zoom: [1.2], speed: 0.88, penetration: 0.9, killReward: 200 }),
  w({ id: "bellows", name: "Bellows", class: "heavy", cost: 3100, mode: "auto", rate: 13, mag: 90, reserve: 180, reload: 4.8, equip: 1.3,
    damage: [{ to: 28, head: 94, body: 37, leg: 31 }, { to: 99, head: 78, body: 31, leg: 26 }],
    spread: { first: 0.85, aimed: 0.7, perShot: -0.03, max: 1.4, run: 3.2, air: 9 }, recoil: { rise: 0.4, sway: 0.5, steadyAfter: 12, recover: 0.42 }, zoom: [1.2], speed: 0.84, penetration: 1, killReward: 200 }),
  w({ id: "pick", name: "Survey Pick", class: "melee", cost: 0, mode: "semi", rate: 1.8, mag: 1, reserve: 0, reload: 0, equip: 0.5,
    damage: [{ to: 1.9, head: 55, body: 55, leg: 55 }],
    spread: { first: 0, perShot: 0, max: 0, run: 0, air: 0 }, recoil: { rise: 0, sway: 0, steadyAfter: 1, recover: 0.1 }, speed: 1.2, penetration: 0, killReward: 200 }),
] as const satisfies readonly Weapon[];

export type WeaponId = (typeof WEAPONS)[number]["id"];
export const weapon = (id: string): Weapon => {
  const found = (WEAPONS as readonly Weapon[]).find((x) => x.id === id);
  if (!found) throw new Error(`Unknown weapon: ${id}`);
  return found;
};

export type Slot = "C" | "Q" | "E" | "X";
/** Server behaviours an ability is built from; `params` holds that behaviour's numbers. */
export type AbilityKind =
  | "dash" | "flash" | "pull" | "suspend" | "smoke" | "zone" | "heal" | "wall" | "sensor" | "grapple" | "blast" | "surge" | "scan" | "rally";
export interface Ability {
  name: string; kind: AbilityKind; text: string; cost: number; charges: number;
  /** Ultimates only: points needed. */
  points?: number;
  /** Free charge that returns after this many kills or seconds. */
  refill?: { kills?: number; seconds?: number };
  cast: number; params: Record<string, number>;
}
export interface Agent {
  id: string; name: string; role: "duelist" | "controller" | "sentinel" | "initiator"; origin: string;
  look: { primary: string; accent: string; silhouette: string };
  passive?: { name: string; text: string; cooldown: number; range: number };
  abilities: Record<Slot, Ability>;
}

export const AGENTS: readonly Agent[] = [
  { id: "hush", name: "Hush", role: "initiator", origin: "Acoustics engineer who hears objects before they move",
    look: { primary: "#2c2d33", accent: "#8b6fb8", silhouette: "dampening mask, high collar, floating cable spools" },
    passive: { name: "Telekinesis", text: "Fetch weapons and the charge, or work switches, from a distance", cooldown: 30, range: 12 },
    abilities: {
      C: { name: "Flow", kind: "dash", text: "Drop an anchor, then get hurled toward it and hang in the air", cost: 200, charges: 1, cast: 0.35, params: { range: 11, delay: 0.55, speed: 17, hover: 1.1 } },
      Q: { name: "Flashbulb", kind: "flash", text: "Flash that turns once on command; alternate fire lobs it", cost: 250, charges: 1, cast: 0.4, params: { speed: 17, fuse: 1.3, blind: 1.5, redirects: 1, radius: 28 } },
      E: { name: "Displacement", kind: "pull", text: "Steerable knot that drags players in; hitting a surface or player concusses", cost: 0, charges: 1, refill: { kills: 2 }, cast: 0.45, params: { speed: 14, radius: 5, force: 11, concuss: 2.2, redirects: 1 } },
      X: { name: "Suspension", kind: "suspend", text: "Crosshair-steered orb; detonate it to hang players in midair", cost: 0, charges: 1, points: 8, cast: 0.8, params: { speed: 9, life: 5, radius: 6.5, hold: 4, height: 1.6 } },
    } },
  { id: "vesper", name: "Vesper", role: "controller", origin: "Night-shift lamplighter of the upper town",
    look: { primary: "#22324a", accent: "#f2b14c", silhouette: "wide oilcloth coat, tall lamp pole on the back" },
    abilities: {
      C: { name: "Low Oil", kind: "zone", text: "Spill lamp oil that burns along the floor", cost: 250, charges: 1, cast: 0.5, params: { throw: 14, radius: 3.8, life: 6, dps: 32 } },
      Q: { name: "Wick Flare", kind: "flash", text: "Hang a lantern that flares when an enemy looks at it", cost: 250, charges: 1, cast: 0.5, params: { throw: 12, fuse: 0.9, blind: 1.2, watch: 14, health: 20, radius: 16 } },
      E: { name: "Banked Fog", kind: "smoke", text: "Place fog on the town plan; two banks, returning over time", cost: 0, charges: 2, refill: { seconds: 34 }, cast: 0.4, params: { range: 55, radius: 4, life: 15, delay: 1.1 } },
      X: { name: "Lights Out", kind: "smoke", text: "A rolling fog front crosses the map in a straight band", cost: 0, charges: 1, points: 7, cast: 1.1, params: { length: 45, radius: 4.5, life: 11, front: 9 } },
    } },
  { id: "fenn", name: "Fenn", role: "duelist", origin: "Cable-car rigger, happiest above the street",
    look: { primary: "#1f6f6b", accent: "#ff7a45", silhouette: "climbing harness, coiled line at the hip, short braid" },
    abilities: {
      C: { name: "Chalk Cloud", kind: "smoke", text: "Slap down a brief puff of chalk at your feet", cost: 150, charges: 2, cast: 0.2, params: { range: 0, radius: 2.6, life: 3.5, delay: 0 } },
      Q: { name: "Slack Line", kind: "wall", text: "String a line that trips and slows whoever crosses it", cost: 200, charges: 1, cast: 0.5, params: { length: 7, height: 0.5, life: 20, health: 30, slow: 0.5, blocks: 0 } },
      E: { name: "Grapnel", kind: "grapple", text: "Fire a hook at a surface and swing toward it", cost: 0, charges: 1, refill: { kills: 2 }, cast: 0.25, params: { range: 18, speed: 13, maxTime: 1.4 } },
      X: { name: "Free Climb", kind: "surge", text: "Grapnel recharges constantly and weapons stay steady in the air", cost: 0, charges: 1, points: 7, cast: 0.6, params: { life: 12, grapnelEvery: 2.5, airSpread: 0.25 } },
    } },
  { id: "sorrel", name: "Sorrel", role: "sentinel", origin: "Mountain botanist who runs the town clinic",
    look: { primary: "#5d7a3a", accent: "#e8d9b0", silhouette: "broad sun hat, seed satchel, rolled sleeves" },
    abilities: {
      C: { name: "Burr Patch", kind: "zone", text: "Scatter burrs that slow and crunch underfoot", cost: 200, charges: 1, cast: 0.5, params: { throw: 16, radius: 4.2, life: 8, slow: 0.55, dps: 0 } },
      Q: { name: "Briar Hedge", kind: "wall", text: "Grow a hedge: bodies stop, bullets pass through", cost: 300, charges: 1, cast: 0.7, params: { length: 6, height: 2.2, life: 25, health: 240, slow: 1, blocks: 1 } },
      E: { name: "Poultice", kind: "heal", text: "Plant a balm that heals everyone standing by it, enemies too", cost: 0, charges: 1, refill: { seconds: 45 }, cast: 0.6, params: { throw: 6, radius: 3, life: 6, rate: 12 } },
      X: { name: "Second Growth", kind: "rally", text: "Allies in range regain health, armour and one ability charge", cost: 0, charges: 1, points: 7, cast: 1.4, params: { radius: 16, health: 60, armour: 25, charges: 1 } },
    } },
  { id: "brack", name: "Brack", role: "duelist", origin: "Quarry blaster with an unreasonable number of spare parts",
    look: { primary: "#a8482f", accent: "#f0d060", silhouette: "barrel chest, ear defenders, drill-core pack" },
    abilities: {
      C: { name: "Core Charge", kind: "blast", text: "Stick a charge that blows through to the far side of a wall", cost: 300, charges: 1, cast: 0.6, params: { throw: 3, fuse: 1.6, radius: 4.5, damage: 90, through: 2 } },
      Q: { name: "Air Hammer", kind: "blast", text: "Pressure burst that shoves everyone away, you included", cost: 200, charges: 2, cast: 0.2, params: { throw: 0, fuse: 0, radius: 4, damage: 0, push: 9 } },
      E: { name: "Rubble Roll", kind: "blast", text: "Roll a drum that bursts when it stops or is shot", cost: 0, charges: 1, refill: { kills: 2 }, cast: 0.5, params: { throw: 12, fuse: 2.4, radius: 5, damage: 70, health: 40 } },
      X: { name: "Full Seam", kind: "blast", text: "Blast a line of charges marching forward along the ground", cost: 0, charges: 1, points: 8, cast: 1.2, params: { throw: 0, fuse: 0.35, radius: 3.6, damage: 110, count: 8, spacing: 3 } },
    } },
  { id: "tally", name: "Tally", role: "initiator", origin: "Surveyor who has measured every street twice",
    look: { primary: "#d8d2c4", accent: "#2f9bd0", silhouette: "tripod on the shoulder, long scarf, brass visor" },
    abilities: {
      C: { name: "Plumb Bob", kind: "sensor", text: "Hidden weight that pings when somebody runs past", cost: 200, charges: 2, cast: 0.5, params: { throw: 5, radius: 5, life: 60, health: 20, reveal: 1 } },
      Q: { name: "Magnesium", kind: "flash", text: "Bounced flash with a loud, honest fuse", cost: 250, charges: 1, cast: 0.4, params: { speed: 14, fuse: 1.6, blind: 1.7, redirects: 0, radius: 24 } },
      E: { name: "Sightline", kind: "scan", text: "Sweep a fan ahead; walking or still players are missed", cost: 0, charges: 1, refill: { seconds: 40 }, cast: 0.7, params: { range: 26, angle: 50, reveal: 1.5, movingOnly: 1 } },
      X: { name: "Benchmark", kind: "scan", text: "Three pulses reveal every enemy in range, who hear each one coming", cost: 0, charges: 1, points: 8, cast: 1, params: { range: 34, angle: 360, reveal: 1.2, pulses: 3, every: 2.5, movingOnly: 0 } },
    } },
  { id: "quarry", name: "Quarry", role: "sentinel", origin: "Retired stonemason who guards the old gate",
    look: { primary: "#6d6a66", accent: "#c98a5a", silhouette: "stone shoulder plate, leather apron, heavy stance" },
    abilities: {
      C: { name: "Half Wall", kind: "wall", text: "Raise chest-high stone cover", cost: 200, charges: 2, cast: 0.6, params: { length: 2.4, height: 1.25, life: 40, health: 300, slow: 1, blocks: 1 } },
      Q: { name: "Grit", kind: "smoke", text: "Shake loose a curtain of dust in a doorway", cost: 200, charges: 1, cast: 0.5, params: { range: 14, radius: 3, life: 8, delay: 0.4 } },
      E: { name: "Keystone", kind: "sensor", text: "Set a stone that hums and slows enemies near it", cost: 0, charges: 1, refill: { seconds: 40 }, cast: 0.6, params: { throw: 4, radius: 4.5, life: 90, health: 80, reveal: 0, slow: 0.7 } },
      X: { name: "Set in Stone", kind: "surge", text: "Turn to stone: slow, sturdy and unable to be moved", cost: 0, charges: 1, points: 7, cast: 0.9, params: { life: 10, armour: 100, speed: 0.75, immovable: 1 } },
    } },
];
export const agent = (id: string): Agent => {
  const found = AGENTS.find((x) => x.id === id);
  if (!found) throw new Error(`Unknown agent: ${id}`);
  return found;
};

export const ULT = { perKill: 1, perDeath: 1, perPlant: 1, perOrb: 1 } as const;

/** Damage of one bullet or pellet at a distance, before armour. */
export function damageAt(gun: Weapon, metres: number, part: "head" | "body" | "leg"): number {
  const band = gun.damage.find((d) => metres <= d.to);
  return band ? band[part] : gun.class === "melee" ? 0 : gun.damage[gun.damage.length - 1][part];
}
