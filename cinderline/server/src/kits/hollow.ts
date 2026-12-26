/** Hollow: is never quite where you heard the bell. */
import type { KitKind } from "../../../shared/src/agents.js";
import type { Vec } from "../../../shared/src/guns.js";
import { aimSpot, roomFor, standSpot } from "../../../shared/src/targeting.js";
import { heightAt } from "../../../shared/src/world.js";
import type { Handler, Use } from "../kits.js";

/** Leaves, arrives, and lets an echo walk on from the old place. */
function step(u: Use, to: Vec) {
  const { kits, a, kit } = u, from = { x: a.body.x, y: a.body.y, z: a.body.z }, yaw = a.yaw, d = kits.world.look(yaw, 0), t = kit.passive.tune;
  kits.game.booms.push({ kind: "leave", ...from, r: 1 }, { kind: "arrive", x: to.x, y: to.y, z: to.z, r: 1 }); kits.teleport(a, to);
  kits.spawn(u, "echo", from, { yaw, h: 1.8, still: false, ends: kits.now + t.life, tick: (e, dt) => {
    if (e.still) return; const x = e.x + d.x * t.speed * dt, z = e.z + d.z * t.speed * dt, y = heightAt(x, -z); if (y === null || Math.abs(y - e.y) > 0.5 || kits.world.ray({ ...e, y: e.y + 1 }, d, 0.4)) { e.still = true; return; } e.x = x; e.y = y; e.z = z;
  } });
}
const jarAt = (u: Use): Vec | null => {
  const { kits, a, ability, cast: c } = u, t = c.target; if (!t) return null; const ground = heightAt(t.x, -t.z); if (ground === null || Math.hypot(t.x - a.body.x, t.z - a.body.z) > ability.range) return null;
  const y = c.alt || t.y === undefined ? ground + 1 : t.y; return y >= ground - 1 && y <= ground + ability.tune.maxUp ? { x: t.x, y, z: t.z } : null;
};

export const HOLLOW: Partial<Record<KitKind, Handler>> = {
  step: {
    pays: "later",
    run(u) { u.kits.start(u, Infinity); },
    again(u) { if (u.act!.n.busy) return false; u.kits.stop(u.a, u.act!); return true; },
    hold(u, c, pressed) {
      const { kits, a, ability } = u, n = u.act!.n;
      if (!n.busy) {
        const to = pressed.fire && a.body.ground && aimSpot(kits.game.level, kits.world.eye(a), kits.world.look(c.yaw, c.pitch), ability.range); if (!to) return;
        kits.spend(u); Object.assign(n, { busy: 1, root: 1, x: to.x, y: to.y, z: to.z, due: kits.now + ability.tune.channel }); kits.game.booms.push({ kind: "toll", x: a.body.x, y: a.body.y, z: a.body.z, r: 1 }); return;
      }
      if (kits.now < n.due) return; const to = { x: n.x, y: n.y, z: n.z }; if (roomFor(kits.game.level, to)) step(u, to); kits.stop(a, u.act!);
    },
  },
  knell: {
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, d = kits.world.look(a.yaw, a.pitch), met = new Set([a.id]);
      kits.spawn(u, "knell", kits.world.eye(a), { still: false, r: ability.radius, ends: kits.now + ability.range / ability.speed, tick: (e, dt) => {
        e.x += d.x * ability.speed * dt; e.y += d.y * ability.speed * dt; e.z += d.z * ability.speed * dt;
        for (const o of kits.world.living()) { const m = kits.world.middle(o); if (met.has(o.id) || Math.hypot(m.x - e.x, m.y - e.y, m.z - e.z) > ability.radius + 0.35) continue; met.add(o.id); kits.effects.add(o.id, "nearsight", t.nearsight + t.fade, t.sight, a.id); kits.effects.add(o.id, "deafen", t.nearsight + t.fade, 1, a.id); }
      } });
    },
  },
  jar: {
    can: (u) => jarAt(u) !== null,
    run(u) {
      const { kits, ability } = u, to = jarAt(u); if (!to) return; const from = kits.world.eye(u.a), far = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), time = far / ability.tune.flight, begun = kits.now;
      kits.spawn(u, "jarseed", from, { still: false, ends: Infinity, tick: (e) => { const k = Math.min(1, (kits.now - begun) / time); e.x = from.x + (to.x - from.x) * k; e.y = from.y + (to.y - from.y) * k; e.z = from.z + (to.z - from.z) * k; if (k === 1) { kits.remove(e); kits.spawn(u, "smoke", to, { r: ability.radius }); } } });
    },
  },
  peal: {
    can: (u) => u.a.body.ground && !!u.cast.target && standSpot(u.kits.game.level, u.cast.target.x, u.cast.target.z) !== null,
    run(u) {
      const { kits, a, p, ability } = u, t = ability.tune, to = standSpot(kits.game.level, u.cast.target!.x, u.cast.target!.z); if (!to) return; const due = kits.now + ability.duration;
      kits.start(u, Infinity, { root: 1, busy: 1 }); const act = kits.running(a.id, "peal")!; kits.game.booms.push({ kind: "peal", x: to.x, y: to.y, z: to.z, r: 999 });
      for (const q of kits.game.match.players.values()) if (q.team !== p.team) kits.effects.add(q.id, "jammed", t.jam, 1, a.id);
      kits.spawn(u, "image", to, { h: 1.8, r: 0.35, health: t.health, ends: Infinity, broke: () => kits.stop(a, act), tick: () => { if (kits.now < due) return; if (roomFor(kits.game.level, to)) step(u, to); kits.stop(a, act); } });
    },
    again(u) { u.kits.stop(u.a, u.act!); return true; },
    end(u) { const e = u.kits.things.find((x) => x.kind === "image" && x.owner === u.a.id); if (e) u.kits.remove(e); },
  },
};
