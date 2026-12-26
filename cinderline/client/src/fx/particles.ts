import * as T from "three";

export type Point = { x: number; y: number; z: number };
type Shape = "spark" | "dust" | "glow" | "moth" | "feather" | "shard" | "trail";
const styles = { spark: 0, trail: 0, glow: 1, dust: 2, moth: 3, feather: 4, shard: 5 };
const axis = new T.Vector3();
// All inputs come from the finite kit palettes. Parse CSS only once per tint.
const palette = new Map<string,T.Color>();
export function tint(hex: string) {
  let c = palette.get(hex);
  if (!c) { c = new T.Color(hex); palette.set(hex,c); }
  return c;
}
const rand = () => Math.random() - .5;
const vertex = `
attribute vec4 startSize, endStyle, ink;
attribute float roll;
uniform float fadeStart;
varying vec2 p;
varying vec4 tint;
varying float kind;
void main() {
  p = position.xy;
  vec3 a = (modelViewMatrix * vec4(startSize.xyz,1.)).xyz;
  vec3 b = (modelViewMatrix * vec4(endStyle.xyz,1.)).xyz;
  kind = endStyle.w;
  vec3 v = a;
  float width = startSize.w;
  if (kind < .5) {
    // Clip the spine before extrusion so lines crossing the eye never flip.
    float f = clamp((-.045 - a.z) / (b.z - a.z + 1.e-8),0.,1.);
    if(a.z > -.045 && b.z <= -.045) a = mix(a,b,f);
    if(b.z > -.045 && a.z <= -.045) b = mix(a,b,f);
    v = mix(a,b,p.y*.5+.5);
    vec2 tangent = b.xy * a.z - a.xy * b.z;
    vec2 side = vec2(tangent.y,-tangent.x) / max(length(tangent),1.e-7);
    v.xy += side * p.x * width;
  } else {
    float c = cos(roll), s = sin(roll);
    v.xy += mat2(c,s,-s,c) * p * width;
  }
  tint = ink;
  tint.a *= smoothstep(fadeStart,max(fadeStart*2.6, width*3.5),-v.z);
  gl_Position = projectionMatrix * vec4(v,1.);
}`;
const fragment = `
varying vec2 p;
varying vec4 tint;
varying float kind;
void main() {
  float r = dot(p,p), x = abs(p.x), y = p.y;
  vec3 col = tint.rgb;
  float a = max(0.,1.-r);
  if (kind < .5) {
    float k = 1.-smoothstep(0.,.24,x);
    a = .26 * (1.-x)*(1.-x) + k;
    col += k * .52;
  } else if(kind < 1.5) {
    a = a*a*a;
    col += .55 * a*a;
  } else if(kind < 2.5) {
    float w = sin(p.x*9.+cos(y*6.))*sin(y*12.-p.x*3.);
    a *= a * (.34 + .13*w);
    col *= .88 + .18*y + .12*w;
  } else if(kind < 3.5) {
    // Two scalloped wings, eyespots and a separate abdomen.
    vec2 wing = vec2(x-.47,y-.44*x);
    float d = min(length(wing*vec2(2.,2.5)),length(vec2(x-.32,y+.26)*3.1));
    a = 1.-smoothstep(.84,1.,min(d,length(p*vec2(14.,2.))));
    col *= .44+.6*smoothstep(.08,.15,length(wing));
  } else if(kind < 4.5) {
    float u = abs(p.x-.24*y*y);
    float vane = .31*(1.-y*y)*(1.+.25*y);
    float barb = smoothstep(-.94,-.62,sin(40.*(y-u*.91)));
    a = max((1.-smoothstep(vane,vane+.038,u))*barb,1.-smoothstep(.012,.038,u));
    col *= .8 + .22*barb + .45*(1.-smoothstep(.01,.04,u));
  }
  gl_FragColor = vec4(col,clamp(a*tint.a,0.,1.));
  #include <colorspace_fragment>
}`;

/** Transient strokes and sprites share one instanced buffer. Coordinates can be hand-local. */
export class Strokes {
  private geo = new T.InstancedBufferGeometry();
  private mat = new T.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: T.DoubleSide });
  private mesh = new T.Mesh(this.geo, this.mat);
  private buffer: T.InstancedInterleavedBuffer;
  private n = 0;
  constructor(parent: T.Object3D, capacity = 1536, fadeStart = .22) {
    this.mat.uniforms.fadeStart = { value:fadeStart };
    this.mat.forceSinglePass = true;
    this.geo.setAttribute("position", new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
    this.geo.setIndex([0,1,2,0,2,3]);
    this.buffer = new T.InstancedInterleavedBuffer(new Float32Array(capacity * 13),13).setUsage(T.DynamicDrawUsage);
    this.geo.setAttribute("startSize",new T.InterleavedBufferAttribute(this.buffer,4,0));
    this.geo.setAttribute("endStyle",new T.InterleavedBufferAttribute(this.buffer,4,4));
    this.geo.setAttribute("ink",new T.InterleavedBufferAttribute(this.buffer,4,8));
    this.geo.setAttribute("roll",new T.InterleavedBufferAttribute(this.buffer,1,12));
    this.mesh.frustumCulled = this.mesh.visible = false; this.mesh.renderOrder = 3;
    parent.add(this.mesh);
  }
  begin() { this.n = 0; }
  end() {
    this.mesh.visible = this.n > 0;
    this.geo.instanceCount = this.n;
    if (this.n) this.buffer.needsUpdate = true;
  }
  draw(a: Point, b: Point, size: number, c: T.Color | string, opacity: number, kind = 0, spin = 0) {
    if (this.n >= this.buffer.count) return;
    const v = this.buffer.array, rgb = typeof c === "string" ? tint(c) : c;
    let i = this.n++ * 13;
    v[i++] = a.x; v[i++] = a.y; v[i++] = a.z; v[i++] = size;
    v[i++] = b.x; v[i++] = b.y; v[i++] = b.z; v[i++] = kind;
    v[i++] = rgb.r; v[i++] = rgb.g; v[i++] = rgb.b; v[i++] = opacity; v[i] = spin;
  }
  halo(p: Point, size: number, c: string, opacity = .7) { this.draw(p,p,size,c,opacity,1); }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}

const joint = new T.Vector3(), tip = new T.Vector3(), fork = new T.Vector3();
// Hold a discharge for a few frames. Branches come off the actual joints.
export function lightning(batch: Strokes, a: T.Vector3, b: T.Vector3, t: number, width: number, noise: number, steps = 18) {
  const seed = Math.floor(t * 25) * 11.3;
  joint.copy(a);
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, s = seed + i*39.1, f = noise * Math.sin(Math.PI*k);
    tip.lerpVectors(a,b,k).add(axis.set(Math.sin(s),Math.cos(s*7),Math.sin(s*3)).multiplyScalar(f));
    batch.draw(joint,tip,width,"#ff922e",.95);
    if (i % 4 === 2) {
      fork.copy(joint).add(axis.set(Math.cos(s),Math.sin(s*9),Math.sin(s)).multiplyScalar(f*2));
      batch.draw(joint,fork,width*.55,"#c8f24a",.75);
      axis.subVectors(tip,joint).multiplyScalar(.55).add(fork);
      batch.draw(fork,axis,width*.32,"#eaff9e",.65);
    }
    joint.copy(tip);
  }
}

const capacity = 768, scratch = new T.Matrix4(), rot = new T.Quaternion(), angles = new T.Euler();
export class Motes {
  readonly strokes: Strokes;
  private pieces = new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.MeshPhongMaterial({shininess:18}),capacity);
  private next = 0;
  private slots = Array.from({length:capacity}, () => ({
    x:new T.Vector3(), v:new T.Vector3(), end:new T.Vector3(), c:new T.Color(), shape:"dust" as Shape,
    life:0, full:1, size:0, pull:0, spin:0,
  }));
  constructor(scene: T.Scene) {
    this.strokes = new Strokes(scene);
    this.pieces.material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>",
        "vec3 transformed = position * smoothstep(.36,1.,-(modelViewMatrix * instanceMatrix[3]).z);");
    };
    this.pieces.frustumCulled = this.pieces.visible = false;
    this.pieces.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.pieces.setColorAt(0,tint("#ffffff")); scene.add(this.pieces);
  }
  add(shape: Shape, c: string, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, pull = 0) {
    const p = this.slots[this.next++ % capacity];
    p.c.copy(tint(c)); p.shape = shape; p.x.set(x,y,z); p.v.set(vx,vy,vz);
    p.size = size; p.spin = Math.random()*6.28; p.life = p.full = life; p.pull = pull;
    return p;
  }
  trail(from: T.Vector3, to: T.Vector3, c: string, width: number, life = .18) {
    this.add("trail",c,from.x,from.y,from.z,0,0,0,life,width).end.copy(to);
  }
  burst(shape: Shape, colours: readonly string[], at: Point, n: number, speed: number, life: number, size: number,
        o?: { r?: number; pull?: number; rise?: number }) {
    for (let i=0; i<n; i++) {
      const a = Math.random()*6.283, y = rand()*2, k = Math.sqrt(1-y*y), x = k*Math.cos(a), z = k*Math.sin(a);
      const r = (o?.r ?? 0)*(.78+rand()*.44), v = speed*(.82+rand()*.48);
      this.add(shape,colours[this.next%colours.length],at.x+x*r,at.y+y*r,at.z+z*r,x*v,y*v+(o?.rise ?? 0),z*v,
        life*(.85+rand()*.3),size*(1+rand()*.68),o?.pull);
    }
  }
  update(dt: number, t: number) {
    let n = 0;
    for (let i=0; i<capacity; i++) {
      const p = this.slots[i];
      if (p.life <= 0 || (p.life -= dt) <= 0) continue;
      const k = p.life/p.full, fade = Math.min(1,k*2), s = p.size;
      p.v.y -= p.pull*dt; p.x.addScaledVector(p.v,dt);
      if (p.shape === "shard") {
        rot.setFromEuler(angles.set(t*3+p.spin,t*1.6,p.spin));
        scratch.compose(p.x,rot,axis.set(s,.42*s,1.4*s).multiplyScalar(fade));
        this.pieces.setMatrixAt(n,scratch); this.pieces.setColorAt(n++,p.c);
      } else if (p.shape === "trail") {
        this.strokes.draw(p.x,p.end,s*k,p.c,k*.85);
      } else if (p.shape === "spark") {
        p.end.copy(p.x).addScaledVector(p.v,-.028);
        this.strokes.draw(p.x,p.end,s*fade,p.c,fade);
      } else {
        const moth = p.shape === "moth", phase = t*24+p.spin;
        const size = p.shape === "dust" ? s*(1.6-k) : s*(moth ? .78+.22*Math.sin(phase) : 1);
        this.strokes.draw(p.x,p.x,size,p.c,fade,styles[p.shape],moth ? Math.sin(phase)*.45 : p.spin+t*1.7);
      }
    }
    this.pieces.count = n; this.pieces.visible = n > 0;
    if (n) this.pieces.instanceMatrix.needsUpdate = this.pieces.instanceColor!.needsUpdate = true;
    this.strokes.end();
  }
  clear() {
    for (const p of this.slots) p.life = 0;
    this.pieces.visible = false; this.strokes.begin(); this.strokes.end();
  }
  dispose() {
    this.strokes.dispose(); this.pieces.removeFromParent(); this.pieces.dispose();
    this.pieces.material.dispose(); this.pieces.geometry.dispose();
  }
}
