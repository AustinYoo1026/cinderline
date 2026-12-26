import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { physics } from "../server/src/physics.js";

test("rooms that open while physics is still loading share one engine", async () => {
  const first = physics(); assert.equal(physics(), first, "a second call waits for the first");
  const rooms = await Promise.all([0, 1, 3, 8, 20].map(async (ms) => { await new Promise((r) => setTimeout(r, ms)); assert.equal(physics(), first); await physics(); return new RAPIER.World({ x: 0, y: -9.81, z: 0 }); }));
  for (let i = 0; i < 20; i++) for (const w of rooms) { w.createRigidBody(RAPIER.RigidBodyDesc.dynamic()); w.step(); } for (const w of rooms) w.free();
});
test("nothing on the server starts physics by itself", () => {
  const dir = new URL("../server/src/", import.meta.url); for (const f of readdirSync(dir)) if (f.endsWith(".ts") && f !== "physics.ts") assert.ok(!readFileSync(new URL(f, dir), "utf8").includes("RAPIER.init"), f);
});
