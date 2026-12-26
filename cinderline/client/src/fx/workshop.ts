import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { tint, type Point, type Strokes } from "./particles.js";
import { Surfaces } from "./surfaces.js";

// One fixed stream per casting, shared across all owners. Screen-space
// coverage is shared by overlapping parts too, so a whole locomotive
// can't build up to opaque. Fade completely at the steering camera.
const vertexShader = `
attribute vec4 dye;
varying vec4 enamel;
void main(){
  mat3 m = mat3(instanceMatrix);
  vec3 n = normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
  vec4 w = instanceMatrix*vec4(position,1.);
  vec3 v = normalize(cameraPosition-w.xyz);
  vec3 sun = vec3(.37,.87,.32);
  float lip = pow(1.-clamp(dot(v,n),0.,1.),3.);
  float glint = pow(max(0.,dot(n,normalize(v+sun))),24.);
  vec3 rgb = dye.rgb*(.51+.34*n.y+.47*max(dot(n,sun),0.)+.65*lip);
  rgb += vec3(.72,.78,.86)*(.08*lip+.48*glint);
  vec4 eye = viewMatrix*w;
  enamel = vec4(rgb,dye.a*smoothstep(.56,1.18,-eye.z));
  gl_Position = projectionMatrix*eye;
}`;
const fragmentShader = `
varying vec4 enamel;
void main(){
  float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))));
  if(grain>=enamel.a)discard;
  gl_FragColor=vec4(enamel.rgb,1.);
  #include <colorspace_fragment>
}`;

class Stream {
  mesh: T.InstancedMesh;
  dye: T.InstancedBufferAttribute;
  used = 0;
  private transforms = {start:0,count:0};
  private colours = {start:0,count:0};
  constructor(scene: T.Scene, mat: T.Material, g: T.BufferGeometry, max: number) {
    this.dye = new T.InstancedBufferAttribute(new Float32Array(max*4),4).setUsage(T.DynamicDrawUsage);
    g.setAttribute("dye",this.dye);
    this.mesh = new T.InstancedMesh(g,mat,max);
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.frustumCulled = this.mesh.visible = false;
    scene.add(this.mesh);
  }
  flush() {
    const m = this.mesh;
    m.visible = this.used > 0;
    m.count = this.used;
    if (this.used) {
      this.transforms.count=this.used*16;
      this.colours.count=this.used*4;
      m.instanceMatrix.updateRanges[0]=this.transforms;
      this.dye.updateRanges[0]=this.colours;
      this.dye.needsUpdate = m.instanceMatrix.needsUpdate = true;
    }
    this.used = 0;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

const axis = new T.Vector3(0,1,0), delta = new T.Vector3(), pos = new T.Vector3(), size = new T.Vector3();
const local = new T.Matrix4(), world = new T.Matrix4(), angles = new T.Euler(), q = new T.Quaternion();
const a = new T.Vector3(), b = new T.Vector3();
export const half = Math.PI/2, tau = Math.PI*2;
export const brass = "#dca555", iron = "#28323d", ivory = "#fff2ce", copper = "#ad5840";
export class Workshop {
  private mat = new T.ShaderMaterial({vertexShader,fragmentShader});
  private streams = [
    new Stream(this.scene,this.mat,new RoundedBoxGeometry(1,1,1,1,.075),512),
    new Stream(this.scene,this.mat,new T.SphereGeometry(1,10,7),1792),
    new Stream(this.scene,this.mat,new T.CylinderGeometry(1,1,1,10),1024),
    new Stream(this.scene,this.mat,new T.ConeGeometry(1,1,9),1024),
    new Stream(this.scene,this.mat,new T.TorusGeometry(1,.092,5,24),384),
    new Stream(this.scene,this.mat,new T.IcosahedronGeometry(1),1536),
    new Stream(this.scene,this.mat,new T.CylinderGeometry(1,1,1,5),5120),
  ];
  readonly surfaces = new Surfaces(this.scene);
  private stack = Array.from({length:10},()=>new T.Matrix4());
  private level = 0;
  opacity = .87;
  constructor(private scene:T.Scene) {}
  begin(p: Point, yaw=0) {
    this.opacity = .87;
    this.level = 0;
    this.stack[0].makeRotationY(yaw).setPosition(p.x,p.y,p.z);
  }
  push(x:number,y:number,z:number,rx=0,ry=0,rz=0,s=1) {
    local.makeRotationFromEuler(angles.set(rx,ry,rz,"YXZ")).scale(size.setScalar(s)).setPosition(x,y,z);
    this.stack[this.level+1].multiplyMatrices(this.stack[this.level],local);
    this.level++;
  }
  pop(){ this.level--; }
  point(out:T.Vector3,x:number,y:number,z:number) {
    return out.set(x,y,z).applyMatrix4(this.stack[this.level]);
  }
  line(S:Strokes,c:string,w:number,x:number,y:number,z:number,X:number,Y:number,Z:number,alpha=.7) {
    S.draw(this.point(a,x,y,z),this.point(b,X,Y,Z),w,c,alpha);
  }
  private stamp(index:number,c:string,gain:number) {
    const stream = this.streams[index];
    if(stream.used >= stream.dye.count) return;
    const rgb = tint(c), i = stream.used++;
    stream.dye.setXYZW(i,rgb.r*gain,rgb.g*gain,rgb.b*gain,this.opacity);
    stream.mesh.setMatrixAt(i,world.multiplyMatrices(this.stack[this.level],local));
  }
  private part(i:number,c:string,x:number,y:number,z:number,sx:number,sy:number,sz:number,rx:number,ry:number,rz:number,gain:number) {
    if (sx<=0 || sy<=0 || sz<=0) return;
    local.makeRotationFromEuler(angles.set(rx,ry,rz,"YXZ")).scale(size.set(sx,sy,sz)).setPosition(x,y,z);
    this.stamp(i,c,gain);
  }
  box(c:string,x:number,y:number,z:number,w:number,h:number,d:number,rx=0,ry=0,rz=0,g=1) {
    this.part(0,c,x,y,z,w,h,d,rx,ry,rz,g);
  }
  egg(c:string,x:number,y:number,z:number,w:number,h=w,d=w,rx=0,ry=0,rz=0,g=1) {
    this.part(1,c,x,y,z,w,h,d,rx,ry,rz,g);
  }
  drum(c:string,x:number,y:number,z:number,r:number,h:number,rx=0,rz=0,g=1) {
    this.part(2,c,x,y,z,r,h,r,rx,0,rz,g);
  }
  tip(c:string,x:number,y:number,z:number,r:number,h:number,rx=0,rz=0,g=1) {
    this.part(3,c,x,y,z,r,h,r,rx,0,rz,g);
  }
  hoop(c:string,x:number,y:number,z:number,r:number,rx=half,ry=0,rz=0,g=1) {
    this.part(4,c,x,y,z,r,r,r,rx,ry,rz,g);
  }
  chip(c:string,x:number,y:number,z:number,w:number,h:number,d:number,rx=0,ry=0,rz=0,g=1) {
    this.part(5,c,x,y,z,w,h,d,rx,ry,rz,g);
  }
  rod(c:string,r:number,x:number,y:number,z:number,X:number,Y:number,Z:number,g=1) {
    delta.set(X-x,Y-y,Z-z);
    const len = delta.length();
    if(len<.0001)return;
    local.compose(pos.set((x+X)*.5,(y+Y)*.5,(z+Z)*.5),q.setFromUnitVectors(axis,delta.divideScalar(len)),size.set(r,len,r));
    this.stamp(6,c,g);
  }
  flush() { for(let i=0;i<this.streams.length;i++)this.streams[i].flush(); }
  dispose() {
    for(const s of this.streams)s.dispose();
    this.mat.dispose();
    this.surfaces.dispose();
  }
}
