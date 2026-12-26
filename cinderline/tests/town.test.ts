import assert from "node:assert/strict";
import { test } from "node:test";
import { solids } from "../client/src/town.js";
import { crate, isCrate } from "../client/src/crates.js";
import { BOTTOM, heightAt, MAP } from "../shared/src/world.js";

test("drawn walls and floors reach the bottom, so there is no gap to see under", () => {
  for (const s of solids()) { if (s.name.startsWith("Roof_")) continue; s.geometry.computeBoundingBox(); assert.ok(Math.abs(s.geometry.boundingBox!.min.y - BOTTOM) < 1e-6, `${s.name} floats at ${s.geometry.boundingBox!.min.y}`); }
});
test("drawn floors lie where feet stand", () => {
  const flat = solids().filter((s) => !s.name.startsWith("Roof_"));
  for (const f of MAP.floors) {
    const [e0, n0, e1, n1] = f.rect, e = e0 + (e1 - e0) * 0.37, n = n0 + (n1 - n0) * 0.61, want = heightAt(e, n)!; let top = -Infinity;
    for (const s of flat.filter((x) => x.name === f.name)) { const p = s.geometry.attributes.position; let on: number[] = []; s.geometry.computeBoundingBox(); const b = s.geometry.boundingBox!; if (e < b.min.x || e > b.max.x || -n < b.min.z || -n > b.max.z) continue; for (let i = 0; i < p.count; i++) if (p.getY(i) > BOTTOM + 0.01) on.push(p.getY(i)); const lo = Math.min(...on), hi = Math.max(...on); top = Math.max(top, want >= lo && want <= hi ? want : hi); }
    assert.ok(Math.abs(top - want) < 0.1, `${f.name}: drawn ${top}, stood on ${want}`);
  }
});
test("crates share one design and never stick out of their cover", () => {
  assert.equal(MAP.props.filter((p) => isCrate(p.name)).length, 7);
  for (const [w, h, d] of [[2, 1.25, 2], [1, 0.65, 1], [1.47, 1, 1.5]]) for (const part of Object.values(crate(w, h, d, 0)).flat()) { part.computeBoundingBox(); const b = part.boundingBox!, e = 1e-4; assert.ok(b.min.x >= -w / 2 - e && b.max.x <= w / 2 + e && b.min.z >= -d / 2 - e && b.max.z <= d / 2 + e && b.min.y >= -e && b.max.y <= h + e); }
});
