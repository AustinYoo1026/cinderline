import assert from "node:assert/strict";
import { test } from "node:test";
import { allowed, DEFAULTS, inputName, readBinds, rebind } from "../client/src/binds.js";
import { crosshairCode, defaults, readCrosshair } from "../client/src/store.js";

test("a key that is taken swaps with the old one, so nothing is doubled or lost", () => {
  const b = rebind(DEFAULTS, "jump", "WheelDown"); assert.equal(b.jump, "WheelDown"); assert.equal(b.next, "Space"); assert.equal(new Set(Object.values(b)).size, Object.keys(b).length);
  assert.equal(DEFAULTS.jump, "Space", "the defaults stay as they are"); assert.deepEqual(rebind(DEFAULTS, "fire", "Mouse0"), DEFAULTS);
});
test("saved keys are checked before use", () => {
  assert.deepEqual(readBinds(undefined), DEFAULTS); assert.equal(readBinds({ crouch: "KeyZ", nonsense: "KeyL" }).crouch, "KeyZ"); assert.ok(!("nonsense" in readBinds({ nonsense: "KeyL" })));
  assert.deepEqual(readBinds({ crouch: "KeyW" }), DEFAULTS, "doubled"); assert.equal(readBinds({ jump: 4 }).jump, "Space");
  assert.ok(!allowed("Escape")); assert.equal(inputName("KeyQ"), "Q"); assert.equal(inputName("Mouse3"), "Mouse 4");
});
test("a crosshair survives being shared, and rubbish is refused", () => {
  const c = { ...defaults.crosshair, colour: "#3df0ff", gap: 5, outline: 1, dot: true }; assert.deepEqual(readCrosshair(crosshairCode(c)), c);
  for (const bad of ["", "hello", "CL1-e30", "CL1-" + btoa('{"colour":"url(x)"}')]) assert.equal(readCrosshair(bad), null);
});
