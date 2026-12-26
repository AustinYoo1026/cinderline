import * as THREE from "three";
import type { EntityView } from "../../shared/src/protocol.js";
import * as audio from "./audio.js";
import { KitView, type Made } from "./kit-view.js";
import { cover, coverQuad, smokeLook, turbulence } from "./fx/cover.js";

/** Everything an ability can leave in the world, apart from the image of Hollow, which is a character. */
const KINDS = ["smoke", "waystone", "flashbulb", "displacement", "suspension", "well", "field", "anchor", "rail", "spark", "shock", "arc", "seed", "blade", "wisp", "gutter", "lantern", "smokeseed", "knell", "jarseed", "echo", "lob", "wave", "zone", "mark", "pulser", "basket", "trap", "turret", "seeker", "guide", "beacon", "wall", "lance", "ward"];
// Cover materials and ground finishes select their patterns with uniforms.
// Compile both cover intersections, the fitted surfaces and the shared
// instanced castings (already attached to the scene by Waves).
const CREW_WARM: readonly [string,string,number][] = [
  ["smoke","Diving Bell",4], ["rail","Meridian",0],
  ["wall","Shopfront",2], ["wall","Bricked Up",0], ["wall","Drag Net",1],
  ["zone","Coal Bed",3.4], ["zone","Acid Bath",3.5],
  ["wisp","Collect",.2], ["smokeseed","Eclipse",.2],
  ["seeker","Boar",.35], ["mark","Express",3.6], ["guide","Drift Glass",.2],
];
interface Shown extends Made {
  to: THREE.Vector3;
  e: EntityView;
  seen: number;
  air?: THREE.Color;
}

export class AbilityView {
  private shown = new Map<number,Shown>();
  private active: Shown[] = [];
  private revision = 0;
  private quad = coverQuad();
  private noise = turbulence();
  private air = new THREE.Fog(0, .68, 2.05);
  private saved: THREE.Scene["fog"] = null;
  private eye = new THREE.Vector3();
  private before = this.scene.onBeforeRender;
  private after = this.scene.onAfterRender;
  readonly kit: KitView;
  constructor(private scene: THREE.Scene, hand: (index: number) => THREE.Vector3 | null) {
    this.kit = new KitView(scene, hand);
    // play.ts moves the camera AFTER update(). Sample it at render time so a
    // spectator switch or teleport can't give a frame of extra visibility.
    scene.onBeforeRender = (renderer,world,camera,geometry,material,group)=>{
      this.before.call(scene,renderer,world,camera,geometry,material,group);
      this.saved=scene.fog;
      this.eye.setFromMatrixPosition(camera.matrixWorld);
      for (let i=0;i<this.active.length;i++) {
        const s=this.active[i];
        if (!s.air || s.to.distanceToSquared(this.eye)>s.e.r*s.e.r) continue;
        this.air.color.copy(s.air); scene.fog=this.air; break;
      }
    };
    scene.onAfterRender = (renderer,world,camera,geometry,material,group)=>{
      scene.fog=this.saved;
      this.after.call(scene,renderer,world,camera,geometry,material,group);
    };
  }
  get count() { return this.shown.size; }
  /** The thing of this kind that a player owns, as it is drawn. */
  find(kind: string, by: number): THREE.Object3D | null { return this.active.find((s) => s.e.kind === kind && s.e.by === by)?.root ?? null; }
  private drop(i: number) {
    const s=this.active[i];
    this.scene.remove(s.root); s.dispose?.();
    this.shown.delete(s.e.id);
    this.active[i]=this.active[this.active.length-1]; this.active.pop();
  }
  sync(list: EntityView[], team: number | undefined) {
    this.revision++;
    for (let i=0;i<list.length;i++) {
      const e=list[i];
      let s=this.shown.get(e.id);
      if (!s) {
        const smoke=e.kind==="smoke";
        const made=smoke ? cover(e,this.noise,this.quad) : this.kit.build(e,team);
        if (!made) continue;
        s={...made,e,to:new THREE.Vector3(e.x,e.y,e.z),seen:0,air:smoke ? smokeLook(e.name).air : undefined};
        this.scene.add(s.root); this.shown.set(e.id,s); this.active.push(s);
        audio.cast(e.kind,e);
      }
      s.seen=this.revision; s.e=e; s.to.set(e.x,e.y,e.z);
      if (s.air || e.kind==="rail") s.tick(e,0,0);
    }
    for (let i=this.active.length-1;i>=0;i--) if (this.active[i].seen!==this.revision) this.drop(i);
  }
  clear() {
    while (this.active.length) this.drop(this.active.length-1);
    this.kit.clear();
  }
  dispose() {
    this.clear(); this.kit.dispose(); this.quad.dispose(); this.noise.dispose();
    this.scene.onBeforeRender=this.before; this.scene.onAfterRender=this.after;
  }
  /** Builds one of everything out of sight, so that no shader is compiled in the middle of a fight. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    const made: Made[] = [], group = new THREE.Group(); group.position.y = -500;
    const prepare = (kind: string, name = "", r = 1) => {
      const e: EntityView = { id: -1, kind, name, team: 0, x: 0, y: -500, z: 0, r, still: true, yaw: 0, len: 1, h: 1 };
      const m = kind === "smoke" ? cover(e, this.noise, this.quad) : this.kit.build(e, 0);
      if (m) { made.push(m); group.add(m.root); }
    };
    for (const kind of KINDS) prepare(kind);
    for (const [kind,name,r] of CREW_WARM) prepare(kind,name,r);
    this.scene.add(group); try { await renderer.compileAsync(this.scene, camera); } finally { this.scene.remove(group); for (const m of made) m.dispose?.(); }
  }
  boom(b: { kind: string; x: number; y: number; z: number; r: number; name?: string }) { this.kit.boom(b); }
  update(dt: number, t: number) {
    for (let i=0;i<this.active.length;i++) {
      const s=this.active[i], e=s.e;
      if (!s.air && e.kind!=="rail") {
        // Only cosmetic flight is smoothed. Never lag the centre of a hazard.
        if (e.still || e.kind==="knell" || e.kind==="arc") s.root.position.copy(s.to);
        else s.root.position.lerp(s.to,Math.min(1,dt*25));
      }
      s.tick(e,dt,t);
    }
    this.kit.update(dt,t);
  }
}
