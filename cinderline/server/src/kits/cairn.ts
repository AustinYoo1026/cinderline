/** Cairn: moves things, people and themself without touching them. */
import type { KitKind } from "../../../shared/src/agents.js";
import type { Vec } from "../../../shared/src/guns.js";
import { eyeHeight, hang, push } from "../../../shared/src/move.js";
import type { Handler, Thing, Use } from "../kits.js";

const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const mine = (u: Use) => u.kits.things.find((e) => e.kind === u.ability.kind && e.owner === u.a.id);
function aimAt(u: Use, e: Thing, yaw: number, pitch: number) { const d = u.kits.world.look(yaw, pitch), v = u.ability.speed; e.vx = d.x * v; e.vy = d.y * v; e.vz = d.z * v; }
/** Where a charge burst, a stone stays afloat for a while. Only the newest few last. */
function waystone(u: Use, at: Vec) {
  const { kits, kit, a } = u, t = kit.passive.tune, old = kits.things.filter((e) => e.kind === "waystone" && e.owner === a.id); for (const e of old.slice(0, Math.max(0, old.length + 1 - t.stones))) kits.remove(e);
  kits.spawn(u, "waystone", at, { ends: kits.now + t.stoneLife });
}
/** The player's own waystone under the crosshair, in plain sight and reach. */
function aimedStone(u: Use, eye: Vec, d: Vec): Thing | undefined {
  const { kits, kit, a } = u, t = kit.passive.tune, tight = Math.cos(t.stoneAim * Math.PI / 180), facing = (e: Vec) => ((e.x - eye.x) * d.x + (e.y - eye.y) * d.y + (e.z - eye.z) * d.z) / Math.max(0.01, dist(e, eye));
  return kits.things.filter((e) => e.kind === "waystone" && e.owner === a.id && dist(e, eye) <= t.stoneReach && dist(e, eye) > 1.5 && facing(e) >= tight && kits.world.clear(eye, e)).sort((x, y) => facing(y) - facing(x))[0];
}
/** A charge in the air. It goes off on a surface, when `near` says so, or when its time is up. */
function launch(u: Use, burst: (e: Thing) => void, near: (e: Thing) => boolean = () => false) {
  const { kits, a, ability } = u, eye = kits.world.eye(a), d = kits.world.look(a.yaw, a.pitch), out = Math.max(0, Math.min(0.5, (kits.world.ray(eye, d, 0.6)?.timeOfImpact ?? 0.6) - 0.1));
  const e = kits.spawn(u, ability.kind, { x: eye.x + d.x * out, y: eye.y + d.y * out, z: eye.z + d.z * out }, { still: false, ends: Infinity, count: ability.tune.redirects, tick: (_, dt) => {
    const go = () => { kits.remove(e); burst(e); if (ability.key !== "X") waystone(u, e); }; if (e.still) { if ((e.len += dt) > ability.tune.wait) go(); return; }
    const speed = Math.hypot(e.vx, e.vy, e.vz), way = { x: e.vx / speed, y: e.vy / speed, z: e.vz / speed }, hit = kits.world.ray(e, way, speed * dt + 0.15), step = hit ? Math.max(0, hit.timeOfImpact - 0.15) : speed * dt;
    e.x += way.x * step; e.y += way.y * step; e.z += way.z * step; e.len += dt; if (hit || e.len > ability.duration || near(e)) go();
  } });
  aimAt(u, e, a.yaw, a.pitch); return e;
}
/** Held in the hand first: fire throws, aim hangs it in the air until the key sends it off, the key puts it away. */
const charge = (burst: (u: Use, e: Thing) => void, near?: (u: Use, e: Thing) => boolean): Handler => ({
  pays: "later",
  run(u) { u.kits.start(u, Infinity); },
  again(u) { u.kits.stop(u.a, u.act!); return true; },
  hold(u, _, pressed) {
    if (!pressed.fire && !pressed.aim) return; u.kits.spend(u);
    const e = launch(u, (x) => burst(u, x), near && ((x) => near(u, x))); if (!pressed.fire) { e.still = true; e.count = u.ability.tune.redirects + 1; } u.kits.stop(u.a, u.act!);
  },
  recast(u) { const e = mine(u); if (!e || !e.count) return false; e.count--; if (e.still) { e.still = false; e.len = 0; } aimAt(u, e, u.cast.yaw, u.cast.pitch); return true; },
});
/** Pulls these players to a point. Whoever is stopped by something solid, or runs into another, is concussed. */
export function drag(u: Use, at: Vec, who: Set<string>) {
  const { kits, ability } = u, t = ability.tune, end = kits.now + t.pull, last = new Map<string, { x: number; z: number; drive: number }>();
  for (const id of who) {
    if (kits.effects.has(id, "ward")) continue;
    const b = kits.game.actors.get(id)!.body, mid = kits.world.middle(kits.game.actors.get(id)!), dx = at.x - mid.x, dz = at.z - mid.z, n = Math.hypot(dx, dz) || 1, time = Math.min(t.pull, Math.max(0.1, (n - 0.2) / t.force));
    push(b, { x: dx / n * t.force, y: 1, z: dz / n * t.force }, time, { keep: 0.2 }); kits.effects.add(id, "forced", time, 1, u.a.id); last.set(id, { x: b.x, z: b.z, drive: time });
  }
  const hurt = (id: string) => { const b = kits.game.actors.get(id)!.body; b.drive = 0; last.delete(id); kits.effects.end(id, "forced"); kits.effects.add(id, "concuss", t.concuss, 1, u.a.id); };
  kits.spawn(u, "well", at, { r: ability.radius, ends: end, tick: () => {
    for (const [id, was] of [...last]) {
      const o = kits.game.actors.get(id); if (!o || !last.has(id)) continue; const b = o.body, spent = was.drive - b.drive, went = Math.hypot(b.x - was.x, b.z - was.z);
      if (spent > 0.001 && b.drive > 0 && went < t.force * spent * 0.5) { hurt(id); continue; }
      const other = kits.world.living().find((x) => x !== o && Math.hypot(x.body.x - b.x, x.body.z - b.z) < 0.75 && Math.abs(x.body.y - b.y) < 1.5); if (other && spent > 0.001) { hurt(id); hurt(other.id); continue; }
      if (b.drive <= 0) last.delete(id); else last.set(id, { x: b.x, z: b.z, drive: b.drive });
    }
  } });
}

export const CAIRN: Partial<Record<KitKind, Handler>> = {
  flow: {
    run(u) {
      const { kits, a, ability } = u, t = ability.tune, eye = kits.world.eye(a), view = kits.world.look(a.yaw, a.pitch), stone = aimedStone(u, eye, view), away = stone ? dist(stone, eye) : 1, d = stone ? { x: (stone.x - eye.x) / away, y: (stone.y - eye.y) / away, z: (stone.z - eye.z) / away } : view, far = stone ? away - 0.3 : Math.max(0, (kits.world.ray(eye, d, ability.range)?.timeOfImpact ?? ability.range) - t.stopShort), to = { x: eye.x + d.x * far, y: eye.y + d.y * far, z: eye.z + d.z * far };
      if (stone) kits.remove(stone); if (!a.body.ground) push(a.body, { x: 0, y: 0, z: 0 }, t.windup); kits.start(u, 3, { go: kits.now + t.windup, x: to.x, y: to.y, z: to.z }); kits.spawn(u, "anchor", to, { ends: kits.now + t.windup + far / ability.speed });
    },
    hold(u) {
      const { kits, a, ability } = u, n = u.act!.n, b = a.body; if (kits.now < n.go) return;
      // The eye ends on the anchor. All speed is lost there, after a moment's hang, so nothing carries Cairn past it.
      if (!n.busy) { n.busy = 1; const dx = n.x - b.x, dy = n.y - eyeHeight(b) - b.y, dz = n.z - b.z, far = Math.hypot(dx, dy, dz) || 1, v = ability.speed; push(b, { x: dx / far * v, y: b.ground ? Math.max(0.5, dy / far * v) : dy / far * v, z: dz / far * v }, far / v, { keep: 0 }); }
      else if (b.drive <= 0) { if (n.busy === 1) { n.busy = 2; push(b, { x: 0, y: 0, z: 0 }, ability.tune.hang, { keep: 0 }); } else kits.stop(a, u.act!); }
    },
  },
  flashbulb: charge((u, e) => {
    const { kits, ability } = u; kits.game.booms.push({ kind: "flash", x: e.x, y: e.y, z: e.z, r: ability.radius });
    kits.flash(e, ability.radius, ability.tune.blind, u.a.id);
  }),
  displacement: charge((u, e) => {
    const { kits, ability } = u; kits.game.booms.push({ kind: "pull", x: e.x, y: e.y, z: e.z, r: ability.radius });
    drag(u, e, new Set(kits.world.living().filter((o) => { const mid = kits.world.middle(o); return o.body.stuck <= 0 && dist(mid, e) <= ability.radius && kits.world.clear(e, mid); }).map((o) => o.id)));
  }, (u, e) => u.kits.world.living().some((o) => o !== u.a && dist(u.kits.world.middle(o), e) < 0.8)),
  suspension: {
    pays: "later",
    run(u) { u.kits.start(u, Infinity, { busy: 0 }); },
    again(u) { const n = u.act!.n; if (n.busy) n.now = 1; else u.kits.stop(u.a, u.act!); return true; },
    hold(u, c, pressed) {
      const { kits, a, ability } = u, n = u.act!.n, e = mine(u);
      if (!n.busy) { if (pressed.fire) { n.busy = 1; kits.spend(u); launch(u, (x) => this.burst(u, x)); } return; }
      if (!e) { kits.stop(a, u.act!); return; } aimAt(u, e, c.yaw, c.pitch); if (n.now || pressed.fire) { kits.remove(e); this.burst(u, e); kits.stop(a, u.act!); }
    },
    end(u) { const e = mine(u); if (e) { u.kits.remove(e); if (u.p.alive) this.burst(u, e); } },
    burst(u, e) {
      const { kits, ability } = u, t = ability.tune; kits.game.booms.push({ kind: "suspend", x: e.x, y: e.y, z: e.z, r: ability.radius }); kits.spawn(u, "field", e, { r: ability.radius, ends: kits.now + t.hold });
      for (const o of kits.world.living()) { const mid = kits.world.middle(o); if (dist(mid, e) > ability.radius || !kits.world.clear(e, mid) || kits.effects.has(o.id, "ward")) continue; hang(o.body, t.hold, t.lift); kits.effects.add(o.id, "suspend", t.hold, 1, u.a.id); kits.effects.add(o.id, "disarm", t.hold, 1, u.a.id); kits.lock(o, 0.3); }
    },
  } as Handler & { burst(u: Use, e: Thing): void },
};
