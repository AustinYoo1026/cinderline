/** One movement tick. Client prediction and the server run this same code. */
import type RAPIER_NS from "@dimforge/rapier3d-compat";
import { MOVE } from "./config.js";
import { BARRIER, PLAYER, SOLID, type Level } from "./world.js";

export const Btn = { forward: 1, back: 2, left: 4, right: 8, jump: 16, crouch: 32, walk: 64, fire: 128, aim: 256, reload: 512, use: 1024 } as const;
export interface Input { seq: number; buttons: number; yaw: number; pitch: number }
export interface Body {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  ground: boolean; crouch: number; jumpHeld: boolean;
  /** Seconds left floating (light gravity) and hanging helpless in the air. */
  hover: number; stuck: number;
}
export const newBody = (x: number, y: number, z: number): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, ground: false, crouch: 0, jumpHeld: false, hover: 0, stuck: 0 });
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
    const on = (bit: number) => (input.buttons & bit) !== 0;
    if (b.stuck > 0) {
      // Lifted during the first moments, then held.
      this.place(b); this.controller.disableSnapToGround();
      const up = this.slide({ x: 0, y: b.stuck > 3.6 ? 4 * dt : 0, z: 0 });
      b.y += up.y; b.stuck = Math.max(0, b.stuck - dt); b.vx = b.vy = b.vz = 0; b.ground = false; return;
    }
    const wantCrouch = on(Btn.crouch);
    if (wantCrouch) b.crouch = Math.min(1, b.crouch + dt / MOVE.crouchTime);
    else if (b.crouch > 0 && this.headroom(b)) b.crouch = Math.max(0, b.crouch - dt / MOVE.crouchTime);

    const f = Number(on(Btn.forward)) - Number(on(Btn.back)), s = Number(on(Btn.right)) - Number(on(Btn.left));
    const len = Math.hypot(f, s) || 1, sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
    // Yaw 0 looks along -z (north); positive yaw turns left, as in three.js.
    const wx = (s * cos - f * sin) / len, wz = (-s * sin - f * cos) / len;
    const pace = b.crouch > 0.5 ? MOVE.crouch : on(Btn.walk) ? MOVE.walk : 1;
    const target = MOVE.run * speedScale * pace;
    const moving = f !== 0 || s !== 0;
    const tx = moving ? wx * target : 0, tz = moving ? wz * target : 0;
    const dx = tx - b.vx, dz = tz - b.vz, gap = Math.hypot(dx, dz);
    const rate = b.ground ? (moving ? MOVE.accel : MOVE.stop) : moving ? MOVE.airAccel : 0;
    if (gap > 0) { const k = Math.min(1, rate * dt / gap); b.vx += dx * k; b.vz += dz * k; }

    const jump = on(Btn.jump);
    if (jump && !b.jumpHeld && b.ground) { b.vy = MOVE.jump; b.ground = false; }
    b.jumpHeld = jump;
    const fall = b.vy;
    b.vy = b.ground ? -1 : b.vy - MOVE.gravity * (b.hover > 0 ? 0.08 : 1) * dt;
    b.hover = b.ground ? 0 : Math.max(0, b.hover - dt);

    this.place(b);
    if (b.vy > 0) this.controller.disableSnapToGround(); else this.controller.enableSnapToGround(0.3);
    const want = { x: b.vx * dt, y: b.ground ? b.vy * dt : (fall + b.vy) / 2 * dt, z: b.vz * dt };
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
    if (grounded) b.vy = 0;
    b.ground = grounded;
    // Lose only the speed that points into a wall, unless the body stepped up over what it touched.
    if (Math.hypot(got.x, got.z) < asked * 0.97) for (const n of walls) {
      const into = b.vx * n.x + b.vz * n.z;
      if (into < 0) { b.vx -= into * n.x; b.vz -= into * n.z; }
    }
  }
}
