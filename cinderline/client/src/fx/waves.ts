import { Workshop } from "./workshop.js";
import * as T from "three";
import { floorAt } from "./terrain.js";
import { tint, type Point } from "./particles.js";

const shellVS = `
varying vec3 n, eye;
varying vec4 ink;
#ifdef USE_INSTANCING
  attribute vec4 wash;
#else
  uniform vec4 wash;
#endif
void main(){
  vec4 local = vec4(position,1.);
  #ifdef USE_INSTANCING
    local = instanceMatrix * local;
  #endif
  vec4 v = modelViewMatrix * local;
  n = normalMatrix * normal;
  eye = -v.xyz;
  ink = wash;
  gl_Position = projectionMatrix * v;
}`;
const shellFS = `
varying vec3 n, eye;
varying vec4 ink;
uniform float time;
void main(){
  vec3 p = normalize(n);
  float rim = 1.-abs(dot(p,normalize(eye)));
  float ripple = sin(12.*p.y+time+sin(p.x*7.-time))*.35 + sin(p.z*17.+time)*.25;
  float fringe = smoothstep(.88,1.,cos(p.y*24.+ripple*2.-time*2.));
  float edge = pow(clamp(rim+ripple*.054,0.,1.),3.);
  float a = (.018 + .67*edge + fringe*(.085+.24*edge))*smoothstep(.38,1.,eye.z);
  gl_FragColor = vec4(ink.rgb*(.8+edge*.65+fringe*.32),ink.a*a);
  #include <colorspace_fragment>
}`;
export function veil() {
  const m = new T.ShaderMaterial({vertexShader:shellVS,fragmentShader:shellFS,
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{time:{value:0},wash:{value:new T.Vector4()}}});
  m.forceSinglePass = true;
  return m;
}

const N = 64, rings = 256, steps = 72, verts = (steps+1)*2;
const matrix = new T.Matrix4();
const cos = new Float32Array(steps+1), sin = new Float32Array(steps+1);
for (let i=0;i<=steps;i++) { cos[i] = Math.cos(i*2*Math.PI/steps); sin[i] = Math.sin(i*2*Math.PI/steps); }

/** A strip decal sampled against the same sloped floor plan as movement. */
class Ground {
  private geometry = new T.BufferGeometry();
  private xyz = new T.BufferAttribute(new Float32Array(rings*verts*3),3).setUsage(T.DynamicDrawUsage);
  private ink = new T.BufferAttribute(new Float32Array(rings*verts*4),4).setUsage(T.DynamicDrawUsage);
  private mesh = new T.Mesh(this.geometry,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  }));
  private count = 0;
  private positions = {start:0,count:0};
  private colours = {start:0,count:0};
  constructor(scene: T.Scene) {
    const index = [];
    for (let k=0;k<rings;k++) for (let j=0;j<steps;j++) {
      const i=k*verts+2*j; index.push(i,i+1,i+2,i+2,i+1,i+3);
    }
    this.geometry.setIndex(index);
    this.geometry.setAttribute("position",this.xyz); this.geometry.setAttribute("color",this.ink);
    this.mesh.frustumCulled = this.mesh.visible = false; this.mesh.material.forceSinglePass = true;
    scene.add(this.mesh);
  }
  ring(at: Point, r: number, c: string, strength: number, width = .08) {
    if (this.count >= rings || r <= .005) return;
    const colour = tint(c);
    let i = this.count++*verts;
    const base = floorAt(at.x,-at.z) ?? at.y;
    for (let j=0;j<=steps;j++) for (let side=0;side<2;side++) {
      const dist = side ? r : Math.max(0,r-width);
      const x=at.x+cos[j]*dist, z=at.z+sin[j]*dist, y=floorAt(x,-z);
      this.xyz.setXYZ(i,x,(y ?? base)+.023,z);
      this.ink.setXYZW(i++,colour.r,colour.g,colour.b,y === null || Math.abs(y-base)>1.55 ? 0 : strength*(side ? 1 : .035));
    }
  }
  flush() {
    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0,this.count*steps*6);
    if (this.count) {
      this.positions.count=this.count*verts*3;
      this.colours.count=this.count*verts*4;
      this.xyz.updateRanges[0]=this.positions;
      this.ink.updateRanges[0]=this.colours;
      this.xyz.needsUpdate = this.ink.needsUpdate = true;
    }
    this.count = 0;
  }
  dispose() { this.mesh.removeFromParent(); this.geometry.dispose(); this.mesh.material.dispose(); }
}

export class Waves {
  private washes = new T.InstancedBufferAttribute(new Float32Array(N*4),4);
  private bubbles = new T.InstancedMesh(new T.SphereGeometry(1,40,24),veil(),N);
  private used = 0;
  readonly ground: Ground;
  readonly shop: Workshop;
  private next = 0;
  private pulses = Array.from({length:N},()=>({ at:new T.Vector3(), r:0, life:0, full:1, flat:false, inward:false, c:"" }));
  constructor(scene: T.Scene) {
    this.ground = new Ground(scene); this.shop = new Workshop(scene);
    this.bubbles.geometry.setAttribute("wash",this.washes);
    this.bubbles.frustumCulled = this.bubbles.visible = false;
    scene.add(this.bubbles);
  }
  shell(at: Point, r: number, c: string, opacity: number) {
    if (this.used >= N || r <= .001) return;
    const colour = tint(c);
    matrix.makeScale(r,r,r).setPosition(at.x,at.y,at.z);
    this.bubbles.setMatrixAt(this.used,matrix);
    this.washes.setXYZW(this.used++,colour.r,colour.g,colour.b,opacity);
  }
  pulse(at: Point,c: string,r: number,life: number,flat = false,inward = false) {
    const p = this.pulses[this.next++%N];
    p.at.set(at.x,at.y,at.z); p.c=c; p.r=r; p.full=p.life=life; p.flat=flat; p.inward=inward;
  }
  update(dt: number,t: number) {
    for (let i=0;i<N;i++) {
      const p = this.pulses[i];
      if (p.life<=0) continue;
      const k = p.life/p.full, r = p.r*(p.inward ? k : 1-k*k);
      if (p.flat) this.ground.ring(p.at,r,p.c,k,.13);
      else this.shell(p.at,r,p.c,k);
      p.life -= dt;
    }
    this.ground.flush(); this.shop.flush();
    this.bubbles.count = this.used; this.bubbles.visible = this.used>0;
    this.bubbles.material.uniforms.time.value = t*1.5;
    if (this.used) this.bubbles.instanceMatrix.needsUpdate = this.washes.needsUpdate = true;
    this.used = 0;
  }
  clear() {
    for (const p of this.pulses) p.life=0;
    this.used=0; this.update(0,0);
  }
  dispose() {
    this.shop.dispose(); this.ground.dispose(); this.bubbles.removeFromParent(); this.bubbles.dispose();
    this.bubbles.geometry.dispose(); this.bubbles.material.dispose();
  }
}
