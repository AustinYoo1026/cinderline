import RAPIER from "@dimforge/rapier3d-compat";
import { buildLevel, heightAt } from "../shared/src/world.js";
import { newBody } from "../shared/src/move.js";
export const DT = 1 / 64;
export async function level() { await RAPIER.init(); return buildLevel(RAPIER); }
export const at = (e: number, n: number) => newBody(e, heightAt(e, n)! + 0.03, -n);
export const press = (seq: number, buttons = 0, yaw = 0, pitch = 0) => ({ seq, buttons, yaw, pitch });
