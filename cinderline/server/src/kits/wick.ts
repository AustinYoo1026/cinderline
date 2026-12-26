/** Wick: has already been to the funeral. */
import type { KitKind } from "../../../shared/src/agents.js";
import { MOVE } from "../../../shared/src/config.js";
import type { Vec } from "../../../shared/src/guns.js";
import { aimSpot, roomFor } from "../../../shared/src/targeting.js";
import { heightAt } from "../../../shared/src/world.js";
import type { Handler, Use } from "../kits.js";

/** The body of the fallen stays where they fell, so this also works after death. */
const smokeAt = ({ a, ability, cast: { target: t } }: Use): Vec | null => { const y = t && heightAt(t.x, -t.z); return t && y !== null && y !== undefined && Math.hypot(t.x - a.body.x, t.z - a.body.z) <= ability.range ? { x: t.x, y: y + 1, z: t.z } : null; };
const plantAt = ({ kits, a, ability }: Use, yaw = a.yaw, pitch = a.pitch) => aimSpot(kits.game.level, kits.world.eye(a), kits.world.look(yaw, pitch), ability.range);

export const WICK: Partial<Record<KitKind, Handler>> = {
  ember: {
    can: ({ kits, hands }) => hands.mark !== null && kits.now < hands.mark.until,
    run(u) {
      const { kits, a, hands, ability } = u, t = ability.tune, from = hands.mark; if (!from) return; hands.mark = null; let given = 0; const p = u.kit.passive.tune, whole = t.health + Math.min(p.most ?? 0, (p.each ?? 0) * kits.streak(a.id)); if (t.haste) kits.effects.add(a.id, "haste", t.hasteTime, t.haste, a.id);
      kits.spawn(u, "wisp", from, { still: false, ends: Infinity, tick: (e, dt) => {
        if (!u.p.alive || given >= whole) { kits.remove(e); return; } const n = Math.min(whole - given, t.perSecond * dt); given += n; if (t.heal && u.p.hp < 100) { u.p.hp = Math.min(100, u.p.hp + n); kits.game.dirty = true; } else kits.effects.add(a.id, "overheal", ability.duration, n, a.id);
        const to = kits.world.middle(a), k = given / whole; e.x = from.x + (to.x - from.x) * k; e.y = from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * 0.6; e.z = from.z + (to.z - from.z) * k;
      } });
    },
  },
  decay: {
    run(u) {
      const { kits, a, ability } = u, d = kits.world.look(a.yaw, a.pitch), due = kits.now + ability.duration;
      kits.spawn(u, "gutter", kits.world.eye(a), { still: false, vx: d.x * ability.speed, vy: d.y * ability.speed, vz: d.z * ability.speed, ends: Infinity, tick: (e, dt) => {
        if (kits.now >= due) {
          kits.remove(e); kits.game.booms.push({ kind: "gutter", x: e.x, y: e.y, z: e.z, r: ability.radius });
          for (const o of kits.world.living()) { const m = kits.world.middle(o); if (Math.hypot(m.x - e.x, m.y - e.y, m.z - e.z) <= ability.radius && kits.world.clear(e, m)) kits.wither(o.id, a.id); } return;
        }
        if (e.still) return; e.vy -= MOVE.gravity * 0.6 * dt; const speed = Math.hypot(e.vx, e.vy, e.vz), way = { x: e.vx / speed, y: e.vy / speed, z: e.vz / speed }, hit = kits.world.ray(e, way, speed * dt + 0.15), go = hit ? Math.max(0, hit.timeOfImpact - 0.15) : speed * dt;
        e.x += way.x * go; e.y += way.y * go; e.z += way.z * go; if (hit) e.still = true;
      } });
    },
  },
  remoteSmoke: {
    can: (u) => smokeAt(u) !== null,
    run(u) { const { kits, ability } = u, at = smokeAt(u)!, due = kits.now + ability.tune.delay; kits.spawn(u, "smokeseed", at, { ends: Infinity, tick: (e) => { if (kits.now < due) return; kits.remove(e); kits.spawn(u, "smoke", at, { r: ability.radius }); } }); },
  },
  lantern: {
    can: (u) => u.p.alive && plantAt(u, u.cast.yaw, u.cast.pitch) !== null,
    run(u) {
      const { kits, a, ability } = u, old = kits.lantern(a.id); if (old) kits.remove(old); const b = a.body, at = plantAt(u) ?? { x: b.x, y: b.y, z: b.z };
      kits.spawn(u, "lantern", at, { h: 1.1, r: 0.3, health: ability.tune.health, ends: Infinity, broke: () => { kits.game.booms.push({ kind: "snapped", ...at, r: 1 }); kits.game.match.checkElimination(); } });
    },
    /** X after falling: back at the lantern, which burns out with it. */
    recast(u) {
      const { kits, a, p, hands, ability } = u, l = kits.lantern(a.id), t = ability.tune; if (p.alive || !l || kits.now >= hands.offer) return false; const to = { x: l.x, y: l.y, z: l.z };
      if (!roomFor(kits.game.level, to) || !kits.game.match.revive(a.id)) return false; hands.offer = 0; kits.remove(l); kits.teleport(a, to); a.body.crouch = 0; a.body.scale = 1;
      kits.effects.add(a.id, "invulnerable", t.ghost); kits.effects.add(a.id, "disarm", t.ghost); kits.start(u, t.ghost + t.window, {}); kits.game.booms.push({ kind: "rekindle", ...to, r: 2 }); kits.game.dirty = true; return true;
    },
    /** Time is up without having helped to bring anyone down. */
    end({ kits, a, p, ability, act }) { if (p.alive && !act?.n.won) kits.game.damage(a.id, a.id, 1e6, ability.name); },
  },
};
