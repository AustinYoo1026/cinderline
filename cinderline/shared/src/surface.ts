/** What solid things are made of: decides how much of a bullet they eat, and what an impact looks and sounds like. */
import type { Level } from "./world.js";
export type Surface = "stone" | "metal" | "wood" | "glass";
/** Penetration a metre of it uses up. Guns are rated in metres of stone. */
export const RESIST: Record<Surface, number> = { stone: 1, metal: 1.3, wood: 0.6, /** Only of the kind that is meant to stop bullets. */ glass: 99 };
const WOOD = /Crate|Stall|Bench|Desk|Sill|Luggage/, METAL = /Van|Kiosk|Bins|Barrier|Screen|Cabinet|Transformer|Coolant|Rail|Train|Booth|Ticket|Machines|Board/;
export const surfaceNamed = (name: string): Surface => name.startsWith("Glass") ? "glass" : WOOD.test(name) ? "wood" : METAL.test(name) ? "metal" : "stone";
export function surfaceOf(level: Level, collider: number): Surface {
  // Handles are reused once a raised wall is gone, so nothing is remembered.
  return surfaceNamed(level.names.get(collider) ?? "");
}
