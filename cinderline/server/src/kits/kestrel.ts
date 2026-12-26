/** Kestrel: always in the air. */
import type { KitKind } from "../../../shared/src/agents.js";
import { MOVE } from "../../../shared/src/config.js";
import type { Vec } from "../../../shared/src/guns.js";
import { Btn } from "../../../shared/src/move.js";
import { stoop, updraft } from "../../../shared/src/quick.js";
import type { Handler, Thing, Use } from "../kits.js";

const RAD = Math.PI / 180;
/** One blade along a direction. Returns whether it killed. A blade that misses people sticks where it lands. */
function throwBlade(u: Use, yaw: number, pitch: number): boolean {
  const { kits, ability } = u, t = kits.strike(u, yaw, pitch); kits.game.booms.push({ kind: "blade", ...t.end, r: 0.3 });
  if (!t.hit && t.far < ability.range) kits.spawn(u, "blade", t.end, { yaw, r: 0.15, ends: kits.now + 30 });
  return t.killed;
}
/** A called blade flies to its owner, cuts whoever is in the way once, and is ready again. */
function comeBack(u: Use, e: Thing) {
  const { kits, a, p, ability } = u, n = u.act!.n, cut = new Set<string>(); e.still = false; e.ends = kits.now + 4;
  e.tick = (_, dt) => {
    const to = kits.world.middle(a), dx = to.x - e.x, dy = to.y - e.y, dz = to.z - e.z, far = Math.hypot(dx, dy, dz), step = ability.tune.recallSpeed * dt;
    if (kits.running(a.id, "talons")?.n !== n) { kits.remove(e); return; }
    if (far <= step + 0.3) { n.left = Math.min(ability.tune.count, n.left + 1); kits.remove(e); return; }
    e.x += dx / far * step; e.y += dy / far * step; e.z += dz / far * step;
    for (const o of kits.world.living()) if (!cut.has(o.id) && kits.game.match.players.get(o.id)!.team !== p.team && Math.hypot(o.body.x - e.x, o.body.z - e.z) < 0.6 && e.y > o.body.y && e.y < o.body.y + MOVE.height) { cut.add(o.id); kits.game.damage(o.id, a.id, ability.tune.recallDamage, ability.name); }
  };
}

export const KESTREL: Partial<Record<KitKind, Handler>> = {
  gust: {
    run(u) {
      const { kits, a, ability } = u, eye = kits.world.eye(a); let d: Vec = kits.world.look(a.yaw, a.pitch), steering = true;
      const open = (e: Thing) => { kits.remove(e); kits.spawn(u, "smoke", e, { r: ability.radius }); };
      kits.spawn(u, "seed", eye, { still: false, ends: Infinity, tick: (e, dt) => {
        steering &&= u.p.alive && ((u.hands.input?.buttons ?? 0) & Btn.ability) !== 0; if (steering) d = kits.world.look(a.yaw, a.pitch);
        const step = ability.speed * dt, wall = kits.world.ray(e, d, step + 0.2), go = wall ? Math.max(0, wall.timeOfImpact - 0.2) : step; e.x += d.x * go; e.y += d.y * go; e.z += d.z * go; e.len += dt;
        if (wall || e.len >= ability.tune.flight) open(e);
      } });
    },
  },
  updraft: { run({ kits, a }) { kits.game.booms.push({ kind: "updraft", x: a.body.x, y: a.body.y, z: a.body.z, r: 1.6 }); updraft(a.body); } },
  stoop: {
    run(u) { u.kits.start(u, u.ability.duration); },
    again(u) {
      const { kits, a } = u; kits.stop(a, u.act!); kits.lock(a, stoop(a.body, u.hands.input?.buttons ?? 0, a.yaw)); kits.game.booms.push({ kind: "stoop", x: a.body.x, y: a.body.y + 1, z: a.body.z, r: 1.2 }); return true;
    },
  },
  talons: {
    run(u) { u.kits.start(u, Infinity, { left: u.ability.tune.count, next: 0, recalls: u.ability.tune.recalls }); },
    hold(u, c, pressed) {
      const n = u.act!.n, t = u.ability.tune, { kits, a } = u; if (kits.now < n.next || a.body.drive > 0) return;
      if (pressed.fire && n.left > 0) { n.left--; n.next = kits.now + 1 / t.rate; if (throwBlade(u, c.yaw, c.pitch)) n.left = t.count; }
      else if (pressed.aim && n.left > 0) { const all = n.left; n.left = 0; n.next = kits.now + 1 / t.rate; for (let i = 0; i < all; i++) throwBlade(u, c.yaw + (i - (all - 1) / 2) * t.fan * RAD, c.pitch); }
      // Out of blades, with none left to call and none on the way: hands go back to guns.
      const mine = kits.things.filter((e) => e.kind === "blade" && e.owner === a.id); if (n.left === 0 && !mine.some((e) => !e.still) && (n.recalls === 0 || !mine.length)) kits.stop(a, u.act!);
    },
    again(u) { const n = u.act!.n, stuck = u.kits.things.filter((e) => e.kind === "blade" && e.owner === u.a.id && e.still); if (n.recalls < 1 || !stuck.length) return false; n.recalls--; for (const e of stuck) comeBack(u, e); return true; },
    end(u) { for (const e of u.kits.things.filter((x) => x.kind === "blade" && x.owner === u.a.id)) u.kits.remove(e); },
  },
};
