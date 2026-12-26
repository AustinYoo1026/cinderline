/** One movement tick. Client prediction and the server run this same code. */
import type RAPIER_NS from "@dimforge/rapier3d-compat";
import { MOVE } from "./config.js";
import { BARRIER, PLAYER, SOLID, type Level } from "./world.js";

export const Btn = { forward: 1, back: 2, left: 4, right: 8, jump: 16, crouch: 32, walk: 64, fire: 128, aim: 256, reload: 512, use: 1024, /** An ability key is down. */ ability: 2048, /** Movement abilities that must not wait for the server: see quick.ts. Set on one input only. */ quickE: 4096, quickQ: 8192 } as const;
export interface Input { seq: number; buttons: number; yaw: number; pitch: number }
export interface Body {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  ground: boolean; crouch: number; jumpHeld: boolean;
  /** Seconds left floating (light gravity) and hanging helpless in the air. */
  hover: number; stuck: number;
  /** Forced movement: this velocity for `drive` more seconds, losing `drag` m/s each second. `keep` is the share of speed left at the end. */
  dx: number; dy: number; dz: number; drive: number; drag: number; keep: number;
  /** Seconds left of being held low, as in a slide. */
  low: number;
  /** Fastest fall while jump is held, 0 without gliding, and the speed factor from abilities and effects. Both set by the server. */
  glide: number; scale: number;
  /** Seconds left of being slowed by a hit or a hard landing. */
  tag: number;
  /** Speed of the landing in this very tick, 0 otherwise. Never sent. */
  impact: number;
}
/** Share of the speed left after a hit or a hard landing. */
export const tagged = (b: Body) => 1 - MOVE.tagSlow * Math.min(1, b.tag / MOVE.tagTime);
/** Lifts a body `height` metres and holds it there. */
export function hang(b: Body, seconds: number, height: number) { b.stuck = seconds; b.dx = b.dz = 0; b.dy = 4; b.drive = height / 4; b.low = 0; }
/** Starts a forced movement. The body still collides with everything on its way. */
export function push(b: Body, v: { x: number; y: number; z: number }, seconds: number, o: { drag?: number; keep?: number; low?: number } = {}) {
  b.dx = v.x; b.dy = v.y; b.dz = v.z; b.drive = seconds; b.drag = o.drag ?? 0; b.keep = o.keep ?? 1; b.low = o.low ?? 0;
}
export const newBody = (x: number, y: number, z: number): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, ground: false, crouch: 0, jumpHeld: false, hover: 0, stuck: 0, dx: 0, dy: 0, dz: 0, drive: 0, drag: 0, keep: 1, low: 0, glide: 0, scale: 1, tag: 0, impact: 0 });
export const eyeHeight = (b: Body) => MOVE.eye + (MOVE.crouchEye - MOVE.eye) * b.crouch;
export const bodyHeight = (b: Body) => MOVE.height + (MOVE.crouchHeight - MOVE.height) * b.crouch;
export const speedOf = (b: Body) => Math.hypot(b.vx, b.vz);

export class Mover {
  private controller: RAPIER_NS.KinematicCharacterController;
  private collider: RAPIER_NS.Collider;
  constructor(private level: Level) {
    const { R, world } = level;
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(MOVE.step, 0.15, false);
    this.controller.enableSnapToGround(0.3);
    this.controller.setMaxSlopeClimbAngle(50 * Math.PI / 180);
    this.collider = world.createCollider(R.ColliderDesc.capsule(MOVE.height / 2 - MOVE.radius, MOVE.radius).setCollisionGroups((PLAYER << 16) | SOLID | BARRIER));
  }
  dispose() { this.level.world.removeCollider(this.collider, false); this.level.world.removeCharacterController(this.controller); }

  private place(b: Body, lift = 0) {
    const h = bodyHeight(b);
    this.collider.setHalfHeight(h / 2 - MOVE.radius);
    this.collider.setTranslation({ x: b.x, y: b.y + h / 2 + lift, z: b.z });
  }
  private slide(want: { x: number; y: number; z: number }) {
    this.controller.computeColliderMovement(this.collider, want, undefined, (PLAYER << 16) | SOLID | BARRIER);
    return this.controller.computedMovement();
  }
  private sweepClear(b: Body, want: { x: number; z: number }) {
    const { R, world } = this.level, h = bodyHeight(b), lift = 0.03;
    return world.castShape({ x: b.x, y: b.y + h / 2 + lift, z: b.z }, { x: 0, y: 0, z: 0, w: 1 }, { x: want.x, y: 0, z: want.z },
      new R.Capsule(h / 2 - MOVE.radius, MOVE.radius), 0, 1, true, undefined, (PLAYER << 16) | SOLID | BARRIER) === null;
  }
  /** Flat directions away from the steep surfaces touched by the last move. */
  private walls() {
    const out: { x: number; z: number }[] = [];
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const n = this.controller.computedCollision(i)?.normal1, flat = n ? Math.hypot(n.x, n.z) : 0;
      if (n && Math.abs(n.y) < 0.6 && flat > 0) out.push({ x: n.x / flat, z: n.z / flat });
    }
    return out;
  }
  private headroom(b: Body) {
    const { R, world } = this.level, h = bodyHeight(b);
    const hit = world.castShape({ x: b.x, y: b.y + h - MOVE.radius, z: b.z }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 1, z: 0 },
      new R.Ball(MOVE.radius * 0.9), 0, MOVE.height - h + 0.02, true, undefined, (PLAYER << 16) | SOLID);
    return hit === null;
  }

  step(b: Body, input: Input, dt: number, speedScale = 1) {
    speedScale *= tagged(b); b.tag = Math.max(0, b.tag - dt); b.impact = 0; const flying = !b.ground;
    const on = (bit: number) => (input.buttons & bit) !== 0;
    if (b.stuck > 0) {
      // Lifted while driven, held, then let down gently.
      this.place(b); this.controller.disableSnapToGround();
      const up = this.slide({ x: 0, y: b.drive > 0 ? b.dy * dt : 0, z: 0 }); b.drive = Math.max(0, b.drive - dt);
      b.y += up.y; b.stuck = Math.max(0, b.stuck - dt); b.vx = b.vy = b.vz = b.low = 0; if (b.stuck === 0) { b.drive = 0; b.hover = 0.5; } b.ground = false; return;
    }
    const wantCrouch = on(Btn.crouch) || b.low > 0; b.low = Math.max(0, b.low - dt);
    if (wantCrouch) b.crouch = Math.min(1, b.crouch + dt / MOVE.crouchTime);
    else if (b.crouch > 0 && this.headroom(b)) b.crouch = Math.max(0, b.crouch - dt / MOVE.crouchTime);

    const f = Number(on(Btn.forward)) - Number(on(Btn.back)), s = Number(on(Btn.right)) - Number(on(Btn.left));
    const len = Math.hypot(f, s) || 1, sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
    // Yaw 0 looks along -z (north); positive yaw turns left, as in three.js.
    const wx = (s * cos - f * sin) / len, wz = (-s * sin - f * cos) / len;
    const pace = b.crouch > 0.5 ? MOVE.crouch : on(Btn.walk) ? MOVE.walk : 1;
    const target = MOVE.run * speedScale * b.scale * pace;
    const moving = f !== 0 || s !== 0;
    const tx = moving ? wx * target : 0, tz = moving ? wz * target : 0;
    const dx = tx - b.vx, dz = tz - b.vz, gap = Math.hypot(dx, dz);
    const driven = b.drive > 0, most = MOVE.run * speedScale * b.scale * MOVE.airMost;
    if (!driven && b.ground) { if (gap > 0) { const k = Math.min(1, (moving ? MOVE.accel : MOVE.stop) * dt / gap); b.vx += dx * k; b.vz += dz * k; } }
    else if (!driven) {
      // Air strafing: speed is only added along the keys held, so turning with a side key bends the jump instead of braking it.
      const was = speedOf(b), add = moving ? Math.min(MOVE.airAccel * dt, target - (b.vx * wx + b.vz * wz)) : 0;
      if (add > 0) { b.vx += wx * add; b.vz += wz * add; }
      // It may gain a little over running speed and no more. Anything faster, as after a dash, wears off.
      const top = was > most ? Math.max(most, was - MOVE.airAccel * dt) : Math.max(was, target * MOVE.airMost), now = speedOf(b);
      if (now > top) { b.vx *= top / now; b.vz *= top / now; }
    }

    const jump = on(Btn.jump);
    if (jump && !b.jumpHeld && b.ground && !driven) {
      b.vy = MOVE.jump; b.ground = false;
      // Hop after hop can never build on speed carried from the last one.
      const now = speedOf(b); if (now > most) { b.vx *= most / now; b.vz *= most / now; }
    }
    b.jumpHeld = jump;
    const fall = b.vy;
    b.vy = b.ground ? -1 : b.vy - MOVE.gravity * (b.hover > 0 ? 0.08 : 1) * dt;
    if (b.glide > 0 && jump && !b.ground && b.vy < -b.glide) b.vy = -b.glide;
    if (driven) {
      const speed = Math.hypot(b.dx, b.dy, b.dz), share = speed > 0 ? Math.max(0, speed - b.drag * dt) / speed : 0; b.dx *= share; b.dy *= share; b.dz *= share;
      b.vx = b.dx; b.vz = b.dz; if (b.dy !== 0 || !b.ground) { b.vy = b.dy; if (b.dy > 0) b.ground = false; }
    }
    b.hover = b.ground ? 0 : Math.max(0, b.hover - dt);

    this.place(b);
    if (b.vy > 0) this.controller.disableSnapToGround(); else this.controller.enableSnapToGround(0.3);
    // The last tick of a forced move covers only what is left of it, so the move ends where it was meant to.
    const part = driven ? Math.min(1, b.drive / dt) : 1;
    const want = { x: b.vx * dt * part, y: b.ground ? b.vy * dt : (driven ? b.vy * part : (fall + b.vy) / 2) * dt, z: b.vz * dt * part };
    let got = this.slide(want), walls = this.walls();
    // Rapier sometimes drops the sideways part of a move over flat ground. With no wall to blame, try again from just above the floor.
    const asked = Math.hypot(want.x, want.z);
    if (asked > 1e-6 && walls.length === 0 && Math.hypot(got.x, got.z) < asked * 0.97) {
      for (const lift of [0.01, 0.03]) {
        this.place(b, lift);
        const again = this.slide({ x: want.x, y: want.y - lift, z: want.z });
        if (Math.hypot(again.x, again.z) > Math.hypot(got.x, got.z)) { got = { x: again.x, y: again.y + lift, z: again.z }; walls = this.walls(); }
        if (Math.hypot(got.x, got.z) >= asked * 0.97) break;
      }
      // Still short: if the body's own shape can sweep the whole way just above the floor, nothing is there and the full move stands.
      if (walls.length === 0 && Math.hypot(got.x, got.z) < asked * 0.97 && this.sweepClear(b, want)) got = { x: want.x, y: got.y, z: want.z };
    }
    const grounded = this.controller.computedGrounded() && b.vy <= 0;
    b.x += got.x; b.y += got.y; b.z += got.z;
    if (b.vy > 0 && got.y < want.y * 0.5) b.vy = 0; // bumped the ceiling
    if (grounded) {
      if (flying && !driven) { b.impact = -b.vy; if (b.impact > MOVE.landSoft) b.tag = Math.max(b.tag, MOVE.tagTime); }
      b.vy = 0;
    }
    b.ground = grounded;
    if (driven && (b.drive -= dt) <= 1e-9) { b.drive = 0; b.vx *= b.keep; b.vy *= b.keep; b.vz *= b.keep; }
    // Lose only the speed that points into a wall, unless the body stepped up over what it touched.
    if (Math.hypot(got.x, got.z) < asked * 0.97) for (const n of walls) {
      const into = b.vx * n.x + b.vz * n.z;
      if (into < 0) { b.vx -= into * n.x; b.vz -= into * n.z; }
    }
  }
}
