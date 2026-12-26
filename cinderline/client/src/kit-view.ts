import * as THREE from "three";
import type { EntityView } from "../../shared/src/protocol.js";
import { kitOf } from "../../shared/src/agents.js";
import { heightAt } from "../../shared/src/world.js";
import * as audio from "./audio.js";
import { buildFigure } from "./scene.js";
import { lightning, Motes, Strokes, type Point } from "./fx/particles.js";
import { Waves, veil } from "./fx/waves.js";
import { Foundry } from "./fx/props.js";
import { buildCrew, crewBoom, madeBy } from "./crew-view.js";
import { cover, coverQuad, turbulence } from "./fx/cover.js";

export const TONE = {
  cairn: ["#4f93b8", "#bfe6ff"], dynamo: ["#ff8a2b", "#c8f24a"], kestrel: ["#1f7f86", "#fff0c2"], wick: ["#6f7f3a", "#ffb347"], hollow: ["#6b3b2a", "#e0a13c"],
} as const;
const { cairn:H, dynamo:D, kestrel:K, wick:W, hollow:O } = TONE;
const slate = ["#344859","#688390",H[1]], ash = ["#362f25",W[0]], shadow = ["#361e19",O[0]];
const tau = Math.PI * 2, random = Math.random;
const a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3(), forward = new THREE.Vector3(0,1,0);
const origin = new THREE.Vector3(), dir = new THREE.Vector3();
const warn = kitOf("dynamo")!.abilities.Q.tune.warn, delay = kitOf("wick")!.abilities.E.tune.delay;
const stoneLife = kitOf("cairn")!.passive.tune.stoneLife;

// A tapered sweep, optionally turned into the plane of a moving wave.
function sweep(batch: Strokes, at: THREE.Vector3, r: number, phase: number, span: number, tilt: number,
               c: string, width: number, turn?: THREE.Quaternion, alpha = 1) {
  const n = Math.ceil(28*span), h = Math.sin(tilt), k = Math.cos(tilt);
  for (let i=0;i<=n;i++) {
    const u=i/n, angle=phase+u*span*tau, z=Math.sin(angle)*r;
    b.set(Math.cos(angle)*r,z*h,z*k);
    if (turn) b.applyQuaternion(turn);
    b.add(at);
    if (i) batch.draw(a,b,width*(.32+.68*u),c,alpha*(.32+.68*u));
    a.copy(b);
  }
}
export interface Made { root: THREE.Object3D; tick(e: EntityView, dt: number, t: number): void; dispose?(): void }
type Hand = (index: number) => THREE.Vector3 | null;

export class KitView {
  motes: Motes;
  private waves: Waves;
  private forge = new Foundry();
  private quad = coverQuad();
  private noise = turbulence();
  constructor(private scene: THREE.Scene, private hand: Hand) {
    this.motes = new Motes(scene); this.waves = new Waves(scene);
  }

  /** Null for kinds that are drawn elsewhere. */
  build(e: EntityView, team: number | undefined): Made | null {
    const crew = buildCrew(e,team,this.motes,this.waves); if (crew) return crew;
    const sparks = !madeBy(e.name);
    const g = new THREE.Group(), p = g.position, M = this.motes, S = M.strokes, V = this.waves, F = this.forge;
    const last = new THREE.Vector3(e.x,e.y,e.z);
    p.copy(last);
    let age = 0, owed = 0;
    function emit(dt: number, rate: number) {
      owed = Math.min(6,owed+dt*rate);
      const n = Math.floor(owed); owed -= n;
      return n;
    }
    function trail(c: string, width: number, life = .18) {
      if (last.distanceToSquared(p) > .0001) { M.trail(last,p,c,width,life); last.copy(p); }
    }
    switch (e.kind) {
      case "flashbulb": case "displacement": case "suspension": case "waystone": case "anchor": {
        const way = e.kind === "waystone", anchor = e.kind === "anchor", big = e.kind === "suspension", flash = e.kind === "flashbulb";
        const size = big ? .27 : way ? .155 : .12;
        const stone = F.make(g,flash ? "flint" : "slate",size);
        const chips = Array.from({length:big ? 4 : way ? 1 : 2},(_,i)=>F.make(g,"slate",size*(.34-i*.045)));
        return { root:g, tick:(x,dt,t)=>{
          age += dt;
          const phase = t*(way ? .88 : x.still ? 2 : 5);
          stone.rotation.set(.24*Math.cos(phase),phase,.23);
          stone.position.y = way ? Math.sin(phase*2)*.045 : 0;
          for (let i=0;i<chips.length;i++) {
            const u = phase+i*tau/chips.length;
            chips[i].position.set(Math.cos(u),Math.sin(u)*.48,Math.sin(u)*.88).multiplyScalar(size*1.65);
            chips[i].rotation.y = -u;
          }
          sweep(S,p,size*1.65,phase,.88,.5,H[1],size*.13);
          if (big || anchor) sweep(S,p,size*2.2,-phase,.76,-.86,H[0],size*.16);
          S.halo(p,size*2.4,flash ? "#fffefa" : H[0],flash ? .72 : .36);
          if (anchor) {
            const h = this.hand(x.by ?? -1);
            if (h) {
              S.draw(h,p,.035,H[1],.9);
              a.lerpVectors(h,p,(t*2)%1); S.halo(a,.135,H[1]);
            }
          } else if (!x.still) trail(H[1],size*.42);
          if (way && age > stoneLife-1) stone.scale.setScalar(size*(.82+.18*Math.sin(t*18)));
          M.burst("dust",slate,p,emit(dt,way ? 4 : 20),.55,.55,.12);
        }};
      }
      case "well": case "field": {
        const pull = e.kind === "well";
        return {root:g,tick:(x,dt,t)=>{
          V.shell(p,x.r,H[0],.88);
          sweep(S,p,x.r,t,.98,0,H[1],.052);
          for (let i=0;i<3;i++) {
            const k=(t*(pull ? 1.45 : .34)+i/3)%1;
            mid.copy(p); if (!pull) mid.y += x.r*(2*k-1);
            const r = x.r*(pull ? 1-k : 2*Math.sqrt(k*(1-k)));
            sweep(S,mid,r,t+i*2,.46,0,H[1],.039,undefined,.75);
          }
          for (let i=emit(dt,48);i>0;i--) {
            dir.randomDirection().multiplyScalar(x.r*.92);
            a.copy(p).add(dir);
            if (pull) dir.multiplyScalar(-2.35); else dir.set(0,1.7,0);
            M.add("shard",slate[i%3],a.x,a.y,a.z,dir.x,dir.y,dir.z,pull ? .42 : .87,.055);
          }
        }};
      }
      case "rail": {
        const wall = cover(e,this.noise,this.quad);
        const foot = new THREE.Vector3(), head = new THREE.Vector3();
        return {root:wall.root,dispose:wall.dispose,tick:(x,dt,t)=>{
          wall.tick(x,dt);
          p.set(x.x,x.y,x.z);
          // A short-lived discharge travels along the lower conductor.
          if (sparks && dt>0 && x.len>1 && (t*1.8+x.id*.27)%1<.21) {
            const u=Math.sin(Math.floor(t*1.8+x.id*.27)*42)*(.5*x.len-.42);
            for (let side=-1;side<=1;side+=2) {
              foot.set(u,.12,.104*side).applyQuaternion(wall.root.quaternion).add(p);
              head.set(u+.39,.92,.104*side).applyQuaternion(wall.root.quaternion).add(p);
              lightning(S,foot,head,t,.029,.077,9);
            }
          }
          for (let i=sparks ? emit(dt,x.len*2.4) : 0;i>0;i--) {
            const s=(random()-.5)*x.len, d=random()<.5 ? -.092 : .092;
            M.add("spark",random()<.28 ? D[1] : D[0],x.x+Math.cos(x.yaw)*s+Math.sin(x.yaw)*d,x.y+.06,
              x.z-Math.sin(x.yaw)*s+Math.cos(x.yaw)*d,0,3+random()*3,0,.42,.029,3);
          }
        }};
      }
      case "spark": {
        const coil = F.make(g,"coil",.12);
        return {root:g,tick:(_,dt,t)=>{
          coil.rotation.set(t*8,t*6,.7); S.halo(p,.29,D[0]); trail(D[0],.068);
          M.burst("spark",D,p,emit(dt,44),2.5,.21,.025);
        }};
      }
      case "shock": {
        F.make(g,"coil",.115);
        return {root:g,tick:(x,dt,t)=>{
          age += dt;
          const k = Math.min(1,age/warn), floor = heightAt(p.x,-p.z) ?? p.y;
          const reach = Math.sqrt(Math.max(0,x.r*x.r-(p.y-floor)**2));
          V.shell(p,x.r,D[0],.62+k*.36);
          V.ground.ring(p,reach,D[0],.95,.16); V.ground.ring(p,reach*(1-k),D[1],.84);
          mid.set(p.x+Math.sin(t*28)*x.r*.76,p.y,p.z+Math.cos(t*28)*x.r*.76);
          lightning(S,p,mid,t,.038,.16);
          S.halo(p,.27+k*.21,D[1]);
        }};
      }
      case "arc": return {root:g,tick:(x,dt,t)=>{
        const h = this.hand(x.by ?? -1);
        if (h) lightning(S,h,p,t,.058,Math.min(.18,h.distanceTo(p)*.016),30);
        S.halo(p,x.r*1.35,D[0]);
        M.burst("spark",D,p,emit(dt,55),4,.24,.026,gravity);
      }};
      case "seed": case "blade": {
        const blade = e.kind === "blade", knife = blade ? F.make(g,"talon",.185) : null;
        if (knife) { knife.rotation.x = -Math.PI/2; knife.position.z=.13; g.rotation.y=e.yaw; }
        return {root:g,tick:(x,dt,t)=>{
          if (x.still && blade) { S.halo(p,.22,K[0],.42+.12*Math.cos(t*5)); return; }
          if (knife && p.distanceToSquared(last) > .0001) {
            knife.position.z=0; g.rotation.y=0;
            knife.quaternion.setFromUnitVectors(forward,dir.subVectors(p,last).normalize()); knife.rotateY(t*12);
          }
          if (!blade) {
            S.halo(p,.32,K[1]); sweep(S,p,.135,t*9,.84,.75,K[1],.043);
            M.burst("dust",sand,p,emit(dt,30),1,.39,.26);
          } else M.burst("feather",K,p,emit(dt,22),1,.36,.063);
          trail(blade ? K[0] : K[1],blade ? .047 : .075);
        }};
      }
      case "lantern": case "wisp": case "gutter": case "smokeseed": {
        const lamp = e.kind === "lantern", seed = e.kind === "smokeseed", decay = e.kind === "gutter";
        if (lamp) F.make(g,"lamp");
        const fire = F.make(g,"flame",lamp ? .096 : .14);
        if (lamp) fire.position.set(.174,.816,0);
        if (decay) F.make(g,"slate",.098).rotation.z=.68;
        return {root:g,tick:(_,dt,t)=>{
          age += dt;
          const flicker = .93+.11*Math.sin(t*12)+.09*Math.sin(t*23);
          fire.rotation.y = t*3; fire.scale.y = fire.scale.x*flicker;
          mid.copy(p).add(fire.position);
          S.halo(mid,(lamp ? .34 : .26)*flicker,decay ? W[0] : W[1],.79);
          if (seed) {
            const size = Math.max(.12,1-age/delay)*2.3;
            sweep(S,p,size,t*5,.74,.2,W[0],.046);
            for (let i=emit(dt,25);i>0;i--) {
              a.randomDirection().multiplyScalar(size);
              M.add("moth",W[1],p.x+a.x,p.y+a.y,p.z+a.z,-a.x*2,-a.y*2,-a.z*2,.5,.087);
            }
          } else {
            if (!lamp) trail(decay ? W[0] : W[1],.046,.26);
            for (let i=emit(dt,lamp ? 8 : 28);i>0;i--) {
              const moth = random() < (decay ? .1 : .44);
              M.add(moth ? "moth" : "dust",moth ? W[1] : ash[i%2],mid.x,mid.y,mid.z,random()-.5,
                .34+random()*.58,random()-.5,lamp ? .92 : .55,moth ? .045 : .16);
            }
          }
        }};
      }
      case "knell": case "jarseed": {
        const jar = e.kind === "jarseed";
        const bell = F.make(g,"bell",jar ? .135 : .16);
        const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0,e.yaw,0));
        const facing = new THREE.Vector3(0,0,-1);
        return {root:g,tick:(x,dt,t)=>{
          bell.rotation.z=.46*Math.sin(t*15);
          if (p.distanceToSquared(last)>.001) turn.setFromUnitVectors(facing,dir.subVectors(p,last).normalize());
          if (jar) { sweep(S,p,.19,t*4,.8,.27,O[1],.023); trail(O[0],.08,.31); }
          else {
            last.copy(p); V.shell(p,x.r,O[0],.75);
            for (let i=0;i<3;i++) {
              const offset = i*.37;
              mid.copy(p).addScaledVector(dir.copy(facing).applyQuaternion(turn),-offset);
              sweep(S,mid,x.r*(1-i*.17),t*2+i*2,1,Math.PI/2,i===1 ? O[0] : O[1],i===1 ? .12 : .064,turn);
            }
          }
          M.burst("dust",shadow,p,emit(dt,jar ? 20 : 42),1.2,.54,.27);
        }};
      }
      case "echo": {
        let walked = 0;
        return {root:g,tick:(x,dt)=>{
          walked+=p.distanceTo(last); last.copy(p);
          if (walked>2.1) { walked=0; audio.step(x); if (x.team===team) V.pulse(p,O[1],.44,.39,true); }
          if (x.team===team) { mid.copy(p); mid.y+=.88; M.burst("dust",shadow,mid,emit(dt,13),.41,.8,.21); }
        }};
      }
      case "image": {
        const f = buildFigure("hollow",e.team !== team,true);
        const pose = {speed:0,crouch:0,pitch:0,alive:true,ground:true,weapon:"pick",act:4};
        g.add(f.root); g.rotation.y=e.yaw;
        return {root:g,tick:(x,dt,t)=>{
          f.animate(pose,dt);
          mid.copy(p); mid.y += x.h*(.5+.48*Math.sin(t*3));
          sweep(S,mid,x.r,t*4,.82,0,O[1],.034);
          V.ground.ring(p,x.r,O[1],.75);
          M.burst("dust",shadow,mid,emit(dt,28),.54,.78,.24);
        },dispose(){
          // The cloned body and gun reuse cached geometry. Only the ghost
          // materials and cloned skeletons belong to this instance.
          f.root.traverse(o=>{
            if (o instanceof THREE.SkinnedMesh) { o.skeleton.dispose(); o.material.dispose(); }
          });
        }};
      }
    }
    return null;
  }

  boom(b: {kind:string; x:number; y:number; z:number; r:number; name?:string}): boolean {
    if (crewBoom(b,this.motes,this.waves)) return true;
    const M=this.motes, V=this.waves;
    mid.set(b.x,b.y+.9,b.z);
    switch (b.kind) {
      case "flash":
        M.burst("spark",H,b,31,12,.27,.043);
        M.burst("glow",H,b,6,2,.21,.48);
        V.pulse(b,H[1],b.r,.35); break;
      case "pull":
        M.burst("shard",slate,b,31,-9,.48,.066,{r:b.r});
        V.pulse(b,H[1],b.r,.51,false,true); break;
      case "suspend":
        M.burst("shard",slate,b,44,4,1.12,.072,{rise:1.55});
        V.pulse(b,H[1],b.r,.54); break;
      case "shock": case "slide":
        M.burst("spark",D,b,b.kind==="shock" ? 54 : 25,7,.39,.038,{pull:11,rise:2});
        V.pulse(b,D[1],b.r,.34,true);
        if (b.kind==="shock") V.pulse(b,D[0],b.r,.26); break;
      case "stoop": case "updraft": case "blade":
        M.burst("feather",K,b,b.kind==="blade" ? 5 : 26,3,.72,.084,{rise:b.kind==="updraft" ? 4.7 : .45});
        M.burst("dust",sand,b,12,2,.61,.29);
        V.pulse(b,K[1],b.r,.42,b.kind==="updraft"); break;
      case "gutter": case "snapped":
        M.burst("dust",ash,b,36,5,.74,.42);
        M.burst("spark",W,b,26,4,.67,.031,{pull:7,rise:2});
        V.pulse(b,W[0],b.r,.56); break;
      case "rekindle":
        M.burst("moth",W,mid,36,-3,1,.095,{r:3});
        M.burst("spark",W,mid,25,3,.76,.022,{rise:2});
        V.pulse(b,W[1],b.r,.68,true); break;
      case "toll": case "arrive": case "leave": case "peal": {
        const inward=b.kind==="arrive" || b.kind==="toll", peal=b.kind==="peal";
        const radius=peal ? 3 : b.r; // Peal's 999 is the global audio cue.
        M.burst("dust",shadow,mid,31,inward ? -2 : 2,.73,.35,{r:inward ? 1.44 : .15});
        M.burst("spark",O,mid,16,1.8,.49,.025);
        V.pulse(b,O[1],radius,peal ? 1.2 : b.kind==="toll" ? 1 : .54,true,inward);
        V.pulse(b,O[0],radius*.78,.39,true,inward); break;
      }
      default: return false;
    }
    audio.kit(b.kind,b.kind==="peal" ? null : b);
    return true;
  }
  update(dt: number, t: number) {
    this.motes.update(dt,t); this.waves.update(dt,t);
    this.motes.strokes.begin();
  }
  clear() { this.motes.clear(); this.waves.clear(); }
  dispose() {
    this.motes.dispose(); this.waves.dispose(); this.forge.dispose(); this.quad.dispose(); this.noise.dispose();
  }
}
const gravity = {pull:9}, sand = ["#d9b36a",K[1]];

/** Hollow's survey marker. The thin lines remain depth tested against live cover. */
export function buildMarker(scene: THREE.Scene) {
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,opacity:.88,side:THREE.DoubleSide});
  const ring = new THREE.Mesh(new THREE.RingGeometry(.368,.41,48),mat);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.009,.026,1,8),mat);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1,48,32),veil());
  const edge = new THREE.Mesh(new THREE.TorusGeometry(1,.004,5,64),mat);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1,1,.12),new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,opacity:.35}));
  ring.rotation.x=edge.rotation.x=-Math.PI/2; ring.position.y=.03; ball.material.depthTest=false; ball.renderOrder=edge.renderOrder=4;
  g.add(ring,beam,ball,edge,slab); g.visible=false; scene.add(g);
  return {
    hide() { g.visible=false; },
    spot(p: Point) {
      g.visible=ring.visible=beam.visible=true; ball.visible=edge.visible=slab.visible=false; mat.depthTest=true; g.rotation.y=0;
      beam.scale.y=1.8; beam.position.y=.9; ring.position.y=.03;
      mat.color.set(O[1]); g.position.set(p.x,p.y,p.z);
    },
    /** Where a wall would stand. */
    wall(p: Point,yaw: number,len: number,high: number) {
      this.spot(p); beam.visible=false; slab.visible=true; slab.material.color.copy(mat.color);
      slab.scale.set(len,high,1); slab.position.y=high/2; g.rotation.y=yaw;
    },
    /** A ball of smoke to be; it shows through walls, the town does not. */
    ball(p: Point,r: number,ok: boolean,drop: number) {
      slab.visible=false; mat.depthTest=false; g.rotation.y=0;
      g.visible=ball.visible=edge.visible=true; ring.visible=beam.visible=drop>.1;
      ring.position.y=.03-drop; beam.scale.y=drop; beam.position.y=-drop*.5;
      const c = mat.color.set(ok ? O[1] : "#ff4d3d");
      ball.material.uniforms.wash.value.set(c.r,c.g,c.b,1);
      ball.material.uniforms.time.value=performance.now()*.001;
      g.position.set(p.x,p.y,p.z); ball.scale.setScalar(r); edge.scale.setScalar(r);
    },
    dispose() {
      g.removeFromParent(); mat.dispose(); ball.material.dispose();
      slab.material.dispose(); for (const o of [ring,beam,ball,edge,slab]) o.geometry.dispose();
    },
  };
}

type Held = {blades:number; orb:string|null; arc:boolean};
class HandKit {
  private forge = new Foundry(true);
  private batch: Strokes;
  private held = new THREE.Group();
  private oldOrb: string | null = null;
  private count = 0;
  private left = new THREE.Vector3();
  private right = new THREE.Vector3();
  constructor(private parent: THREE.Group) {
    this.batch = new Strokes(parent,120,.1);
    parent.add(this.held);
    parent.addEventListener("removed",()=>{
      this.forge.dispose(); this.batch.dispose(); this.held.removeFromParent(); kits.delete(parent);
    });
  }
  private fingertip(side: string, v: THREE.Vector3, sign: number) {
    // Camera siblings share local space. Follow animated wrists when loaded.
    const wrist = this.parent.parent?.getObjectByName(side);
    if (!wrist) return v.set(sign*.155,-.012,0);
    wrist.updateWorldMatrix(true,false);
    v.set(-sign*.03,.12,0).applyMatrix4(wrist.matrixWorld);
    return this.parent.worldToLocal(v);
  }
  show(show: Held,t: number) {
    const g=this.held, s=this.batch;
    if (show.blades!==this.count || show.orb!==this.oldOrb) {
      g.clear(); this.count=show.blades; this.oldOrb=show.orb;
      for (let i=0;i<this.count;i++) this.forge.make(g,"talon",.082);
      if (show.orb) {
        this.forge.make(g,show.orb==="flashbulb" ? "flint" : "slate",show.orb==="suspension" ? .067 : .052);
        for (let i=0;i<3;i++) this.forge.make(g,"slate",.018-i*.003);
      }
    }
    s.begin();
    if (show.arc) {
      const l=this.fingertip("handL",this.left,-1), r=this.fingertip("handR",this.right,1);
      if (l.distanceToSquared(r)<1.3) {
        lightning(s,l,r,t,.008,.013,24);
        s.halo(l,.052,D[0]); s.halo(r,.043,D[1]);
        mid.lerpVectors(l,r,(t*2.5)%1); s.halo(mid,.026,D[1]);
      }
    } else if (show.orb) {
      const core=g.children[0], phase=t*2;
      origin.set(0,.006+.005*Math.sin(phase),0);
      core.position.copy(origin); core.rotation.set(.37,phase*.55,-.22);
      for (let i=1;i<4;i++) {
        const u=phase+i*tau/3;
        const chip=g.children[i]; chip.rotation.set(.2,-u,.31);
        chip.position.set(.098*Math.cos(u),.043*Math.sin(u),.067*Math.sin(u)).add(origin);
      }
      sweep(s,origin,.096,phase,.79,.55,H[1],.0038);
      if (show.orb==="suspension") sweep(s,origin,.11,-phase,.62,-.46,H[0],.004);
      s.halo(origin,.112,H[0],.25);
    } else for (let i=0;i<this.count;i++) {
      const u=(i-(this.count-1)/2)*.43, blade=g.children[i];
      blade.position.set(.278*Math.sin(u),.064*Math.cos(u)-.039+.005*Math.sin(3*t+i),0);
      blade.rotation.set(-.81,.19,-u*.69);
      s.halo(blade.position,.068,K[0],.28);
    }
    s.end();
  }
}
const kits = new WeakMap<THREE.Group,HandKit>();
export function handProps(show: Held,t: number,g: THREE.Group) {
  let kit=kits.get(g);
  if (!kit && !show.orb && !show.blades && !show.arc) return;
  if (!kit) { kit=new HandKit(g); kits.set(g,kit); }
  kit.show(show,t);
}
