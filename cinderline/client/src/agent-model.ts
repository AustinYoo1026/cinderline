/** Shared PBR skins, separate locomotion and hand layers, grip-space wrist targets. */
import * as THREE from "three";
import { settings } from "./store.js";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { KITS } from "../../shared/src/agents.js";
import { MOVE, WEAPONS } from "../../shared/src/config.js";
import points from "./weapon-points.json";
import { ACT } from "../../shared/src/protocol.js";

type Clips = Map<string, THREE.AnimationClip>;
interface Loaded {
  scene: THREE.Group;
  low: Clips;
  high: Clips;
  holdAt: THREE.Vector3;
  ghost: THREE.MeshStandardMaterial;
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), cache = new Map<string, Promise<Loaded>>();
const upper = /^(target[LR]|hold|digit[LR]\d|tip[LR]\d|feed|contact)\./;

export function loadAgent(id: string): Promise<Loaded> {
  let pending = cache.get(id);
  if (pending) return pending;
  pending = loader.loadAsync(`/models/agents/${id}.glb`).then((g) => {
    const scene = g.scene;
    const low: Clips = new Map(), high: Clips = new Map();
    for (const c of g.animations) {
      // Arm rotations baked for asset viewers are replaced by the two-bone solve.
      const tracks = c.tracks.filter(t => !/^(arm|fore|hand)[RL]\./.test(t.name));
      const legs = tracks.filter(t => !upper.test(t.name)), hands = tracks.filter(t => upper.test(t.name));
      if (legs.length) low.set(c.name, new THREE.AnimationClip(c.name, c.duration, legs,
        c.name === "hit" ? THREE.AdditiveAnimationBlendMode : THREE.NormalAnimationBlendMode));
      if (hands.length) high.set(c.name, new THREE.AnimationClip(c.name + "^", c.duration, hands));
    }
    const holdAt = scene.getObjectByName("hold")!.getWorldPosition(new THREE.Vector3());
    const ghost = ((scene.getObjectByName("body") as THREE.SkinnedMesh).material as THREE.MeshStandardMaterial).clone();
    ghost.transparent = true;
    ghost.opacity = 0.55;
    return { scene, low, high, holdAt, ghost };
  });
  cache.set(id, pending);
  return pending;
}
export const preloadAgents = () => Promise.all(KITS.map(k => loadAgent(k.id)));

export interface Pose {
  speed: number; crouch: number; pitch: number; alive: boolean; ground: boolean; weapon: string;
  rise?: number; act?: number; side?: number; forward?: number; hit?: number;
}
type GunLoader = (id: string) => Promise<THREE.Group>;
const arsenal = new Map(WEAPONS.map(w => [w.id, w]));
const loops = new Set(["idle", "walk", "run", "sprint", "crouch", "crouchwalk", "fall", "glide",
  "holdLong", "holdShort", "holdMelee", "empty", "prepare", "strafeL", "strafeR", "back"]);

class Layer {
  name = "";
  private now?: THREE.AnimationAction;
  private previous?: THREE.AnimationAction;
  constructor(private mixer: THREE.AnimationMixer, private clips: Clips) {}
  play(name: string, speed = 1, fade = .135, restart = false) {
    if (this.previous && this.previous.getEffectiveWeight() === 0) {
      this.previous.stop();
      this.previous = undefined;
    }
    if (name === this.name && !restart) {
      this.now!.timeScale = speed;
      return;
    }
    const next = this.mixer.clipAction(this.clips.get(name)!);
    this.previous?.stop();
    this.previous = this.now !== next ? this.now : undefined;
    next.reset().setEffectiveTimeScale(speed).setEffectiveWeight(1);
    if (!loops.has(name)) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    }
    next.play();
    if (this.previous) next.crossFadeFrom(this.previous, fade, false);
    this.now = next;
    this.name = name;
  }
  get done() { return !this.now || (!loops.has(this.name) && this.now.time >= this.now.getClip().duration - .001); }
  length(name: string) { return this.clips.get(name)!.duration; }
}

// Measurements in cm from the grip. Fore-end station and underside height,
// trigger height, grip rake correction, magazine station and grasp height.
type Fit = [number, number, number, number, number, number];
const fits: Record<string, Fit> = {
  pip: [0, 0, 4.3, 0, -.7, -4], stub: [0, 0, 2.8, .4, 8, 3],
  chatter: [0, 0, 4.6, .3, 0, -8], murmur: [0, 0, 4.6, 0, -.7, -5],
  latch: [0, 0, 4.5, 0, -.9, -4], magnate: [0, 0, 4.7, -1, 7, 6],
  wasp: [13.9, 4.1, 4.4, .3, 0, -6], thrum: [21.9, 5.8, 4.7, 0, 12.4, -3],
  gravel: [32, 4, 2.6, .6, 11, 2], rockfall: [28.5, 8, 4.5, 0, 15, -3],
  cadence: [20, 5.8, 4.4, .1, -14, -3.5], plumb: [26, 6.3, 4.5, 0, 12.5, -1.5],
  loom: [25.2, 7, 4.7, 0, 12.2, -3], tern: [30.1, 7.6, 4.7, 0, 17.5, -3.5],
  sextant: [24, 6.6, 4.7, 0, 13.7, -3], sparrow: [27, 3.6, 1, .9, 7, 2],
  twinpeak: [27.5, 3.2, 2.1, 1.4, 8, 2], meridian: [28, 4, 4.2, 0, 14.1, 1],
  kiln: [31, 6.1, 4, 3.1, 18, -4], bellows: [31.5, 5.2, 4.6, 0, 11, 4],
  pick: [0, 0, 3.4, -.5, 0, 0],
};

const forwardAxis = new THREE.Vector3(0, 0, -1), vertical = new THREE.Vector3(0, 1, 0);
const underside = new THREE.Quaternion().setFromAxisAngle(forwardAxis, -1.15);
const support = new THREE.Quaternion().setFromAxisAngle(vertical, -.33);
const grasp = new THREE.Quaternion().setFromAxisAngle(forwardAxis, -.14);


function limb(scene: THREE.Group, side: "L" | "R", first: boolean) {
  const s = side === "R" ? 1 : -1;
  const arm = scene.getObjectByName("arm" + side)!, fore = scene.getObjectByName("fore" + side)!;
  const hand = scene.getObjectByName("hand" + side)!, target = scene.getObjectByName("target" + side)!;
  const hold = target.parent!, feed = hold.getObjectByName("feed")!, contact = hold.getObjectByName("contact")!;
  const shoulder = arm.position.clone();
  const wrist = new THREE.Vector3(), elbow = new THREE.Vector3(), dir = new THREE.Vector3(), bend = new THREE.Vector3();
  const orientation = new THREE.Quaternion(), q = new THREE.Quaternion(), pick = new THREE.Vector3();
  return (fit: Fit, short: boolean, knife: boolean, armed: boolean, reload: boolean) => {
    wrist.copy(target.position);
    orientation.copy(target.quaternion);
    if (armed && s > 0) {
      wrist.set(.032, fit[2] * .01 - .038, .067 - fit[3] * .01);
      orientation.identity();
    } else if (armed && !knife) {
      if (short) {
        wrist.set(-.043, fit[2] * .01 - .052, .045 - fit[3] * .01);
        orientation.copy(support);
      } else {
        wrist.set(-.017, fit[1] * .01 - .019, .072 - fit[0] * .01);
        orientation.copy(underside);
      }
      if (reload && contact.position.x > 0) {
        pick.set(-.039, fit[5] * .01, .065 - fit[4] * .01).add(feed.position);
        wrist.lerp(pick, contact.position.x);
        orientation.slerp(grasp, contact.position.x);
      }
    }
    wrist.applyQuaternion(hold.quaternion).add(hold.position);
    orientation.premultiply(hold.quaternion);
    if (first) {
      // Continue past the elbow, always down and out of the frustum. Use a
      // wrist-relative pole so even the fastest throw can't pull the cuff off.
      dir.set(s > 0 ? .46 : -.56, -.59, .68).normalize();
      elbow.copy(wrist).addScaledVector(dir, .28);
      arm.quaternion.identity();
    } else {
      // Protract the shoulder on longer fore-ends before extending the elbow.
      dir.subVectors(wrist, shoulder);
      const reach = dir.length();
      dir.normalize();
      const extension = Math.min(.068, Math.max(0, reach - .567));
      arm.position.copy(shoulder).addScaledVector(dir, extension);
      const length = Math.max(.031, Math.min(.589, reach - extension));
      const along = (.31 ** 2 - .28 ** 2 + length * length) / (2 * length);
      bend.set(.64 * s, -.97, .22);
      bend.addScaledVector(dir, -bend.dot(dir)).normalize();
      elbow.copy(arm.position).addScaledVector(dir, along).addScaledVector(bend, Math.sqrt(Math.max(0, .31 ** 2 - along ** 2)));
      arm.quaternion.setFromUnitVectors(forwardAxis, dir.subVectors(elbow, arm.position).normalize());
    }
    q.copy(arm.quaternion).invert();
    fore.position.subVectors(elbow, arm.position).applyQuaternion(q);
    fore.quaternion.setFromUnitVectors(forwardAxis, dir.subVectors(wrist, elbow).normalize());
    hand.position.set(0, 0, -wrist.distanceTo(elbow));
    hand.quaternion.copy(fore.quaternion).invert().multiply(orientation);
    fore.quaternion.premultiply(q);
  };
}

// Split only the magazine islands and only while reloading. Index buffers and
// shared vertex attributes are cached by the same source geometry as gunModel.
type Split = [THREE.BufferGeometry, THREE.BufferGeometry];
const splitCache = new WeakMap<THREE.BufferGeometry, Split>();
function split(source: THREE.BufferGeometry, ranges: number[]): Split {
  const existing = splitCache.get(source);
  if (existing) return existing;
  const index = source.index!, parts: [number[], number[]] = [[], []];
  let range = 0;
  for (let i = 0; i < index.count; i++) {
    if (i === ranges[range]) range++;
    parts[range % 2].push(index.getX(i));
  }
  const pair = parts.map(indices => {
    const g = new THREE.BufferGeometry();
    for (const key in source.attributes) g.setAttribute(key, source.attributes[key]);
    return g.setIndex(indices);
  }) as Split;
  splitCache.set(source, pair);
  return pair;
}
const box = new THREE.BoxGeometry(1, 1, 1);
const cartridge = new THREE.MeshStandardMaterial({ color: 0xbd8847, roughness: .36, metalness: .6 });
const magazine = new THREE.MeshStandardMaterial({ color: 0x35383f, roughness: .5, metalness: .36 });
/** Splits the triangles that cross a given z, so what is behind it can bend without tilting what is in
 *  front. Each keeps its place in the index and the extra pieces go at the end: magazines are index ranges. */
function cutAt(source: THREE.BufferGeometry, z: number) {
  const at = source.attributes.position, index = Array.from(source.index!.array), extra: number[] = [], added: [number, number, number][] = [], known = new Map<string, number>();
  const mid = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`; let i = known.get(key);
    if (i === undefined) { i = at.count + added.length; added.push([a, b, (z - at.getZ(a)) / (at.getZ(b) - at.getZ(a))]); known.set(key, i); }
    return i;
  };
  for (let i = 0, n = index.length; i < n; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]], back = t.map((k) => at.getZ(k) < z), count = back.filter(Boolean).length;
    if (count === 0 || count === 3) continue;
    const k = back.indexOf(count === 1), [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]], ab = mid(a, b), ac = mid(a, c);
    index[i] = a; index[i + 1] = ab; index[i + 2] = ac; extra.push(ab, b, c, ab, c, ac);
  }
  const g = new THREE.BufferGeometry();
  for (const name in source.attributes) {
    const from = source.attributes[name], size = from.itemSize, out = new Float32Array((from.count + added.length) * size);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = from.getComponent(i, k);
    added.forEach(([a, b, t], i) => { for (let k = 0; k < size; k++) out[(from.count + i) * size + k] = from.getComponent(a, k) * (1 - t) + from.getComponent(b, k) * t; });
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  return g.setIndex(index.concat(extra));
}
// At 34 cm eye relief a full stock can go through the camera. Foreshorten
// just the butt in the view model. Keep the receiver, sights and muzzle fixed.
const stocks = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function viewStock(source: THREE.BufferGeometry, id: string) {
  const cached = stocks.get(source);
  if (cached) return cached;
  const length = -points[id as keyof typeof points].low[1] * .01;
  if (length < .20) return source;
  const start = id === "cadence" || id === "rockfall" ? .172 : .065; // both carry sights or a handle far back
  const result = id === "rockfall" ? cutAt(source, -start) : source.clone(), p = result.attributes.position;
  const reach = id === "cadence" || id === "rockfall" ? .042 : .092;
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, (-p.getZ(i) - start) / (length - start));
    if (t > 0) {
      p.setZ(i, -start - t * reach);
      p.setY(i, p.getY(i) - t * (id === "bellows" || id === "rockfall" ? .123 : .086));
    }
  }
  result.computeBoundingBox();
  result.computeBoundingSphere();
  stocks.set(source, result);
  return result;
}

function gunIn(holder: THREE.Group, load: GunLoader, first: boolean) {
  const hold = holder.parent!, feed = hold.getObjectByName("feed")!;
  const contact = hold.getObjectByName("contact")!;
  const ranges: Record<string, number[][]> = hold.userData.magazines;
  let shown = "", loaded = "", detached = false;
  const parts: { mesh: THREE.Mesh; original: THREE.BufferGeometry; pair: Split }[] = [];
  const insert = new THREE.Group();
  holder.add(insert);
  const round = new THREE.Mesh(box, cartridge), bar = new THREE.Mesh(box, magazine);
  insert.add(round, bar);
  function attach(model: THREE.Group, id: string) {
    if (id !== shown || loaded === id) return;
    loaded = id;
    holder.add(model);
    const islands = ranges[id];
    let i = 0;
    model.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      if (first) o.geometry = viewStock(o.geometry, id);
      const indices = islands?.[i++];
      if (!indices?.length) return;
      const pair = split(o.geometry, indices), mag = new THREE.Mesh(pair[1], o.material);
      mag.rotation.y = Math.PI;
      mag.scale.copy(model.children[0].scale);
      insert.add(mag);
      parts.push({ mesh: o, original: o.geometry, pair });
    });
    const f = fits[id], pistol = id === "pip" || id === "murmur" || id === "latch";
    bar.visible = pistol;
    bar.scale.set(.018, .106, .031);
    bar.position.set(0, f[5] * .01 + .064, -f[4] * .01);
    round.visible = pistol || !islands;
    round.scale.set(.014, .014, pistol ? .031 : .057);
    round.position.set(0, f[5] * .01 + (pistol ? .12 : .006), -f[4] * .01);
  }
  return (id: string, on: boolean, reload: boolean) => {
    holder.visible = on;
    if (id !== shown) {
      holder.clear().add(insert);
      insert.clear().add(round, bar);
      parts.length = 0;
      shown = id;
      loaded = "";
      detached = false;
      void load(id).then(model => attach(model, id));
    }
    const moving = reload && loaded === id && feed.position.lengthSq() > .000001 && contact.position.x > .99;
    if (detached !== moving) {
      for (const p of parts) p.mesh.geometry = moving ? p.pair[0] : p.original;
      detached = moving;
    }
    insert.visible = moving;
    if (moving) insert.position.copy(feed.position);
  };
}

function upperBody(scene: THREE.Group, layer: Layer, holder: THREE.Group, load: GunLoader, first: boolean) {
  scene.getObjectByName("hold")!.add(holder);
  const gun = gunIn(holder, load, first), left = limb(scene, "L", first), right = limb(scene, "R", first);
  let last = "", action = ACT.none as number, inspecting = false, armed = true;
  let short = false, knife = false;
  return {
    inspect() { if (action === ACT.none) inspecting = true; },
    advance(id: string, act: number, legs: string) {
      const swap = id !== last, changed = action !== act, previous = action;
      const w = arsenal.get(id)!;
      short = w.class === "sidearm";
      knife = w.class === "melee";
      action = act;
      armed = (act === ACT.none || act === ACT.reload) && legs !== "death" && legs !== "glide";
      if (legs === "death" || legs === "glide") layer.play(legs, 1, .08);
      else if (act === ACT.free) layer.play(legs === "sprint" ? "sprint" : "empty");
      else if (act === ACT.prepare) layer.play("prepare");
      else if (act === ACT.cast || act === ACT.ultimate) {
        layer.play(act === ACT.cast ? "cast" : "ultimate", 1, .07, changed);
      } else if (act === ACT.reload) {
        layer.play("reload", layer.length("reload") / Math.max(.5, w.reload), .06, swap || changed);
      } else if (swap && last) layer.play("equip", layer.length("equip") / Math.max(.2, w.equip), .06, true);
      else if (previous === ACT.prepare) layer.play("cancel", 1, .06, true);
      else if (inspecting) layer.play("inspect", 1, .1, true);
      else if (layer.done || (layer.name !== "equip" && layer.name !== "inspect" && layer.name !== "cancel")) {
        layer.play(short ? "holdShort" : knife ? "holdMelee" : "holdLong", 1, .09);
      }
      inspecting = false;
      last = id;
    },
    solve() {
      left(fits[last], short, knife, armed, action === ACT.reload);
      right(fits[last], short, knife, armed, action === ACT.reload);
      gun(last, armed, action === ACT.reload);
    },
  };
}

const outlines = new Map<string, THREE.MeshBasicMaterial>();
function bodyLevels(scene: THREE.Group, enemy: boolean, ghost: THREE.MeshStandardMaterial | undefined) {
  const lod = new THREE.LOD();
  scene.add(lod);
  for (const name of ["body", "far"]) {
    const mesh = scene.getObjectByName(name) as THREE.SkinnedMesh, level = new THREE.Group();
    // One conservative bound covers locomotion, glide and the fallen pose.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .84, 0), 1.64);
    mesh.frustumCulled = true;
    mesh.castShadow = !ghost;
    if (ghost) mesh.material = ghost;
    level.add(mesh);
    if (enemy) {
      let shell = outlines.get(settings.enemy);
      if (!shell) {
        shell = new THREE.MeshBasicMaterial({ color: settings.enemy, side: THREE.BackSide });
        shell.onBeforeCompile = shader => {
          shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position + normalize(normal) * 0.012;");
        };
        outlines.set(settings.enemy, shell);
      }
      const outside = new THREE.SkinnedMesh(mesh.geometry, shell);
      outside.boundingSphere = mesh.boundingSphere;
      outside.bind(mesh.skeleton, mesh.bindMatrix);
      level.add(outside);
    }
    lod.addLevel(level, name === "body" ? 0 : 18);
  }
  return lod;
}

function instance(root: THREE.Group, a: Loaded, first: boolean) {
  const scene = clone(a.scene) as THREE.Group;
  const skins: THREE.SkinnedMesh[] = [];
  scene.traverse(o => { if (o instanceof THREE.SkinnedMesh) skins.push(o); });
  for (const mesh of skins) {
    if ((mesh.name === "arms") !== first) mesh.removeFromParent();
    mesh.frustumCulled = false;
  }
  const mixer = new THREE.AnimationMixer(scene);
  // Textures, geometry and materials live with the preload cache. Only cloned
  // skeletons own instance GPU storage, allocated lazily on first render.
  root.addEventListener("removed", () => {
    for (const mesh of skins) mesh.skeleton.dispose();
  });
  root.add(scene);
  return { scene, mixer, high: new Layer(mixer, a.high) };
}

function locomotion(low: Layer, o: Pose, id: string, air: number, rise: number) {
  const run = MOVE.run;
  if (!o.alive) low.play("death", 1, .08);
  else if (!o.ground) {
    if (id === "kestrel" && air > .25 && rise < -1.6 && rise > -2.8) low.play("glide", 1, .25);
    else if (rise > .5) low.play("jump", 1, .08);
    else if (air > .12 || !low.name) low.play("fall", 1, .25);
  } else if (air > .35 && o.speed < 2) low.play("land", 1, .05, true);
  else if (low.name === "land" && !low.done && o.speed < 2) return;
  else if (o.crouch > .5) {
    if (o.speed > run * 1.1) low.play("slide", 1, .08);
    else if (o.speed > .4) low.play("crouchwalk", Math.max(.6, o.speed / 1.4));
    else low.play("crouch");
  } else if (o.speed > run * 1.22 && id === "dynamo") low.play("sprint", 1.5);
  else if (o.speed < .35) low.play("idle", 1, .2);
  else if (Math.abs(o.side ?? 0) > Math.abs(o.forward ?? 0)) {
    low.play(o.side! > 0 ? "strafeR" : "strafeL", Math.min(2, Math.max(.55, o.speed / 2.5)));
  } else if ((o.forward ?? 0) < -.3) low.play("back", Math.min(2, Math.max(.55, o.speed / 2.5)));
  else if (o.speed > run * .68) low.play("run", Math.min(1.9, o.speed / 2.9));
  else low.play("walk", Math.max(.6, o.speed / 1.5));
}

export function buildAgent(id: string, enemy: boolean, load: GunLoader, ghost = false) {
  const root = new THREE.Group(), holder = new THREE.Group();
  let tick: ((o: Pose, dt: number) => void) | undefined;
  void loadAgent(id).then(a => {
    const { scene, mixer, high } = instance(root, a, false);
    const lod = bodyLevels(scene, enemy, ghost ? a.ghost : undefined);
    const low = new Layer(mixer, a.low), arms = upperBody(scene, high, holder, load, false);
    const chest = scene.getObjectByName("chest")!, head = scene.getObjectByName("head")!;
    const baseChest = chest.quaternion.clone(), baseHead = head.quaternion.clone();
    const flinch = mixer.clipAction(a.low.get("hit")!).setLoop(THREE.LoopOnce, 1);
    let elapsed = 0, previousWeapon = "", previousAct: number | undefined;
    let alive = true, grounded = false, crouched = false;
    let air = 0, dead = 0, rise = 0, hits: number | undefined;
    tick = (o, dt) => {
      dead = o.alive ? 0 : dead + dt;
      root.visible = dead < 12;
      if (!root.visible) return;
      // The renderer updates LOD each frame. Accumulate time between far
      // samples, but apply a change of action immediately.
      elapsed += dt;
      if (lod.getCurrentLevel() > 0 && elapsed < 1 / 20 && o.alive === alive &&
          o.weapon === previousWeapon && o.act === previousAct && o.hit === hits &&
          o.ground === grounded && (o.crouch > .5) === crouched) return;
      previousWeapon = o.weapon;
      previousAct = o.act;
      alive = o.alive;
      grounded = o.ground;
      crouched = o.crouch > .5;
      dt = elapsed;
      elapsed = 0;
      rise += ((o.rise ?? 0) - rise) * Math.min(1, dt * 15);
      if (!o.ground) air += dt;
      locomotion(low, o, id, air, rise);
      if (o.ground) air = 0;
      if (o.hit !== undefined && hits !== undefined && o.hit > hits && o.alive) flinch.reset().play();
      hits = o.hit;
      arms.advance(o.weapon, o.act ?? ACT.none, low.name);
      // Restore the pre-aim orientation even when the mixer skips a constant track.
      chest.quaternion.copy(baseChest);
      head.quaternion.copy(baseHead);
      mixer.update(dt);
      baseChest.copy(chest.quaternion);
      baseHead.copy(head.quaternion);
      if (o.alive) {
        chest.rotateX(o.pitch * .72);
        head.rotateX(o.pitch * .1);
      }
      arms.solve();
    };
  });
  return { root, holder, animate(o: Pose, dt: number) { tick?.(o, dt); } };
}

export function buildArms(id: string, load: GunLoader) {
  const root = new THREE.Group(), holder = new THREE.Group();
  let tick: ((w: string, act: number, dt: number, sprint: boolean) => void) | undefined;
  let requested = false;
  void loadAgent(id).then(a => {
    const { scene, mixer, high } = instance(root, a, true);
    scene.position.copy(a.holdAt).negate();
    const arms = upperBody(scene, high, holder, load, true);

    tick = (w, act, dt, sprint) => {
      if (requested) {
        arms.inspect();
        requested = false;
      }
      arms.advance(w, act, act === ACT.free && sprint ? "sprint" : "idle");
      mixer.update(dt);
      arms.solve();
    };
  });
  return {
    root, holder,
    inspect() { requested = true; },
    animate(w: string, act: number, dt: number, sprint = id === "dynamo") { tick?.(w, act, dt, sprint); },
  };
}
