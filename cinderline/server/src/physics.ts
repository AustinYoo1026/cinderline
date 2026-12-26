/**
 * The physics engine, started once for the whole process. RAPIER.init() only notices an earlier call that has finished:
 * two rooms opening while it still loads would load it twice, and the second copy would pull the memory from under the first room.
 */
import RAPIER from "@dimforge/rapier3d-compat";
let started: Promise<void> | null = null;
export const physics = () => (started ??= RAPIER.init());
