/** Dynamo: speed on a battery. */
import type { KitKind } from "../../../shared/src/agents.js";
import type { Vec } from "../../../shared/src/guns.js";
import { Btn } from "../../../shared/src/move.js";
import { canSlide, slide } from "../../../shared/src/quick.js";
import { heightAt } from "../../../shared/src/world.js";
import type { Actor } from "../game.js";
import type { Handler, Thing, Use } from "../kits.js";

const RAD = Math.PI / 180, SPARK_SIZE = 0.12;
/** `cross` hears of everyone who walks through. One curtain, growing along the ground until something solid. A new stretch begins wherever the ground steps up or down. */
export function rail(u: Use, start: Vec, toward: Vec, until: number, cross?: (o: Actor) => void, /** The way it should go on from here, while it can still be bent. */ steer?: () => Vec | null) {
  const { kits, a, ability } = u, t = ability.tune, begun = kits.now; let gone = 0, at = start, stopped = false, heading = toward;
  const stretch = (from: Vec): Thing => {
    const d = heading; let side = 0; const sides = new Map<string, number>(), e = kits.spawn(u, "rail", from, { yaw: Math.atan2(-d.x, -d.z) + Math.PI / 2, h: t.height, r: 0, ends: until });
    e.tick = () => {
      while (!stopped && last === e && gone < Math.min(ability.range, (kits.now - begun) * ability.speed)) {
        const bent = steer?.(); if (bent && gone >= 1 && bent.x * d.x + bent.z * d.z < 0.996) { heading = bent; last = stretch(at); break; }
        const next = { x: at.x + d.x * t.step, y: 0, z: at.z + d.z * t.step }, y = heightAt(next.x, -next.z);
        if (gone + t.step > ability.range + 1e-6 || !t.pass && (y === null || Math.abs(y - at.y) > 1.6 || kits.world.ray({ ...at, y: at.y + 1 }, d, t.step))) { stopped = true; break; }
        next.y = y ?? at.y; gone += t.step; if (Math.abs(next.y - from.y) > 0.4) last = stretch(at);
        at = next; last.len += t.step; last.x += d.x * t.step / 2; last.z += d.z * t.step / 2;
      }
      // Flywheel: the owner slid from one side to the other.
      const b = a.body, dx = b.x - e.x, dz = b.z - e.z, now = Math.sign(dx * d.z - dz * d.x), within = Math.abs(dx * d.x + dz * d.z) < e.len / 2 && Math.abs(b.y - e.y) < 1.5;
      if (within && side !== 0 && now !== side && b.low > 0 && b.drive > 0 && u.kit.passive.tune.railCharge) kits.charge(a.id, u.kit.passive.tune.railCharge); side = within ? now : 0;
      if (cross) for (const o of kits.world.living()) {
        const x = o.body.x - e.x, z = o.body.z - e.z, on = Math.abs(x * d.x + z * d.z) < e.len / 2 && Math.abs(o.body.y - e.y) < t.height ? Math.sign(x * d.z - z * d.x) : 0, was = sides.get(o.id) ?? 0;
        if (on && was && on !== was) cross(o); sides.set(o.id, on);
      }
    };
    return e;
  };
  let last = stretch(start);
}
/** A ring that crackles first, then concusses everyone in plain reach of it. */
function shock(u: Use, at: Vec) {
  const { kits, ability } = u, t = ability.tune, due = kits.now + t.warn;
  kits.spawn(u, "shock", at, { r: ability.radius, ends: Infinity, tick: (e) => {
    if (kits.now < due) return; kits.remove(e); kits.game.booms.push({ kind: "shock", x: e.x, y: e.y, z: e.z, r: ability.radius });
    for (const o of kits.world.living()) { const mid = kits.world.middle(o); if (Math.hypot(mid.x - e.x, mid.y - e.y, mid.z - e.z) <= ability.radius && kits.world.clear(e, mid)) kits.effects.add(o.id, "concuss", t.concuss, 1, u.a.id); }
  } });
}

export const DYNAMO: Partial<Record<KitKind, Handler>> = {
  rails: {
    run(u) {
      const { kits, a, ability } = u, d = kits.world.look(a.yaw, 0), mid = kits.world.middle(a), half = ability.tune.gap / 2;
      for (const side of [-1, 1]) {
        const out = { x: -d.z * side, y: 0, z: d.x * side }, wall = kits.world.ray(mid, out, half + 0.1), far = wall ? Math.max(0, wall.timeOfImpact - 0.1) : half, x = a.body.x + out.x * far, z = a.body.z + out.z * far;
        rail(u, { x, y: heightAt(x, -z) ?? a.body.y, z }, d, kits.now + ability.duration);
      }
    },
  },
  spark: {
    run(u) {
      const { kits, a, ability } = u, d = kits.world.look(a.yaw, a.pitch); let bounced = false;
      kits.spawn(u, "spark", kits.world.eye(a), { still: false, vx: d.x * ability.speed, vy: d.y * ability.speed, vz: d.z * ability.speed, ends: Infinity, tick: (e, dt) => {
        e.len += dt; const speed = Math.hypot(e.vx, e.vy, e.vz), way = { x: e.vx / speed, y: e.vy / speed, z: e.vz / speed }, hit = kits.world.ray(e, way, speed * dt + SPARK_SIZE), go = hit ? Math.max(0, hit.timeOfImpact - SPARK_SIZE) : speed * dt;
        e.x += way.x * go; e.y += way.y * go; e.z += way.z * go;
        if (!hit) { if (e.len > ability.duration) { shock(u, e); kits.remove(e); } return; }
        shock(u, e); if (bounced) { kits.remove(e); return; }
        bounced = true; const n = hit.normal, k = 2 * (e.vx * n.x + e.vy * n.y + e.vz * n.z); e.vx -= k * n.x; e.vy -= k * n.y; e.vz -= k * n.z;
      } });
    },
  },
  sprint: {
    pays: "never",
    can: (u) => u.kits.meter(u.a.id) > 5,
    run(u) { u.kits.start(u, Infinity); },
    again(u) { u.kits.stop(u.a, u.act!); return true; },
    hold(u, c, pressed) {
      const { kits, a, p, ability } = u, t = ability.tune, dt = 1 / kits.game.rate, b = a.body;
      if ((pressed.aim || c.buttons & Btn.quickE) && p.charges.E > 0 && b.drive <= 0 && canSlide(b)) {
        p.charges.E--; kits.game.dirty = true; slide(b);
        kits.game.booms.push({ kind: "slide", x: b.x, y: b.y, z: b.z, r: 0.8 }); kits.stop(a, u.act!); return;
      }
      if (kits.draw(a.id, (c.buttons & (Btn.forward | Btn.back | Btn.left | Btn.right) ? t.drain : 0) * dt) <= 0) kits.stop(a, u.act!);
    },
  },
  beam: {
    run(u) { u.kits.charge(u.a.id, Infinity); u.kits.start(u, Infinity, { next: 0 }); },
    hold(u, c) {
      const { kits, a, ability } = u, t = ability.tune, n = u.act!.n, firing = (c.buttons & Btn.fire) !== 0 && a.body.stuck <= 0, left = kits.draw(a.id, (t.drain + (firing ? t.fireDrain : 0)) / kits.game.rate); let arc = kits.things.find((e) => e.kind === "arc" && e.owner === a.id);
      if (!firing) { if (arc) kits.remove(arc); }
      else if (kits.now >= n.next) {
        n.next = Math.max(kits.now - 1 / kits.game.rate, n.next) + 1 / t.rate; const off = () => (Math.random() - 0.5) * 2 * t.spread * RAD, s = kits.strike(u, c.yaw + off(), c.pitch + off());
        arc ??= kits.spawn(u, "arc", s.end, { still: false, ends: Infinity }); Object.assign(arc, s.end); arc.r = s.hit ? 0.3 : 0.15;
      }
      if (left <= 0) kits.stop(a, u.act!);
    },
    end(u) { for (const e of u.kits.things.filter((x) => x.kind === "arc" && x.owner === u.a.id)) u.kits.remove(e); },
  },
};
