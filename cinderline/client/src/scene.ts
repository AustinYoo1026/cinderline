/** Everything drawn: the town, characters, guns and shot effects. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AGENTS, WEAPONS } from "../../shared/src/config.js";
import { MAP } from "../../shared/src/world.js";
import { buildAgent, type Pose } from "./agent-model.js";
import points from "./weapon-points.json";
import { settings } from "./store.js";
import { reflect } from "./town.js";
type R4 = [number, number, number, number];

const slab = ([e0, n0, e1, n1]: R4, y0: number, y1: number, yaw = 0) => { const g = new THREE.BoxGeometry(e1 - e0, y1 - y0, n1 - n0); if (yaw) g.rotateY(-yaw * Math.PI / 180); return g.translate((e0 + e1) / 2, (y0 + y1) / 2, -(n0 + n1) / 2); };

export function buildBarriers() { const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: "#ffb55e", transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }); for (const [, r] of MAP.barriers as unknown as [string, R4][]) g.add(new THREE.Mesh(slab(r, -1.5, 3), mat)); return g; }

/** What stands in for a player. Hitboxes do not depend on it. */
export interface Figure { root: THREE.Group; /** Has the gun, grip at its origin. */ holder: THREE.Group; animate(o: Pose, dt: number): void }
export const buildFigure = (id: string, enemy: boolean, ghost = false): Figure => buildAgent(id || AGENTS[0].id, enemy, gunModel, ghost);

const loader = new GLTFLoader(), cache = new Map<string, Promise<THREE.Group>>(), METALS: Record<string, [string, number]> = { Metal: ["#59606c", 0.6], Steel: ["#a4abb3", 0.7], Polymer: ["#33373e", 0], Dark: ["#17181b", 0], Accent: ["#ee8a35", 0.1], Wood: ["#8d5a34", 0], Brass: ["#cda24a", 0.7], Glass: ["#79bfd6", 0.2] };
/** The gun with its grip at the origin, pointing along -z, in metres. */
export function gunModel(id: string): Promise<THREE.Group> {
  let p = cache.get(id);
  if (!p) { p = loader.loadAsync(`/models/weapons/${id}.glb`).then((g) => {
    const box = new THREE.Box3().setFromObject(g.scene), size = box.getSize(new THREE.Vector3()), info = (points as any)[id], long = (info.high[1] - info.low[1]) / 100, group = new THREE.Group();
    g.scene.traverse((o) => { if (o instanceof THREE.Mesh) { const [c, m] = METALS[(o.material as THREE.Material).name.split(".")[0]] ?? METALS.Metal; o.material = new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: 0.5 }); } });
    g.scene.scale.multiplyScalar(long / Math.max(size.x, size.y, size.z)); g.scene.rotation.y = Math.PI; group.add(g.scene); return group;
  }); cache.set(id, p); }
  return p.then((g) => g.clone());
}
/** Metres from the grip up to the line of sight. */
export const sightHeight = (id: string): number => ((points as any)[id].sight?.[2] ?? 10) / 100;
export const muzzleOf = (id: string) => { const m = (points as any)[id].muzzle; return new THREE.Vector3(0, m[2] / 100, -m[1] / 100); };
export const preloadGuns = () => Promise.all(WEAPONS.map((w) => gunModel(w.id)));

export class Effects {
  private direction = new THREE.Vector3();
  private right = new THREE.Vector3();
  private normal = new THREE.Vector3();
  private v = new THREE.Vector3();
  private up = new THREE.Vector3(0,1,0);
  private front = new THREE.Vector3(0,0,1);
  private matrix = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private angles = new THREE.Euler();
  private colour = new THREE.Color();
  private light = new THREE.PointLight("#ffc073",0,3.2);
  private last = new THREE.Vector3(Infinity,0,0);
  private cooldown = 0;

  // The caller only has shot endpoints. Recover faces from the collision
  // boxes, including both faces of cover fully traversed by a server trace.
  private forward = new THREE.Ray();
  private reverse = new THREE.Ray();
  private entry = new THREE.Vector3();
  private exit = new THREE.Vector3();
  private solids: {box:THREE.Box3; surface:string}[] = [];

  private marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(),new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
    vertexShader:`
      varying vec2 p;
      varying vec3 rim;
      void main(){
        p=uv*2.-1.;
        rim=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      varying vec3 rim;
      void main(){
        float angle=atan(p.y,p.x);
        float r=length(p)+.048*sin(11.*angle)+.048*sin(7.*angle);
        float crack=pow(max(0.,cos(6.*angle+sin(13.*r))),21.);
        vec3 c=mix(vec3(.012,.009,.008),rim*(.8+.6*p.y),smoothstep(.32,.54,r));
        float a=1.-smoothstep(.35,.78+.24*crack,r);
        gl_FragColor=vec4(c,a*.96);
        #include <colorspace_fragment>
      }`,
  }),80);
  private nextMark = 0;
  private cases = new THREE.InstancedMesh(new THREE.LatheGeometry([
    new THREE.Vector2(0,-.02),new THREE.Vector2(.007,-.02),new THREE.Vector2(.007,-.017),
    new THREE.Vector2(.005,-.016),new THREE.Vector2(.006,-.014),new THREE.Vector2(.006,.013),
    new THREE.Vector2(.004,.017),new THREE.Vector2(.004,.022),new THREE.Vector2(.003,.022),new THREE.Vector2(.003,.014),
  ],10),new THREE.MeshPhongMaterial({color:"#d19a46",shininess:36,specular:0xffde80}),48);
  private shells = Array.from({length:48},()=>({p:new THREE.Vector3(),v:new THREE.Vector3(),life:0}));
  private nextCase = 0;
  private bits = Array.from({length:512},()=>({
    p:new THREE.Vector3(), v:new THREE.Vector3(), c:new THREE.Color(), type:0, life:0, full:0, size:0, pull:0,
  }));
  private nextBit = 0;
  private batch = new THREE.InstancedBufferGeometry();
  private buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(512*12),12).setUsage(THREE.DynamicDrawUsage);
  private spray = new THREE.Mesh(this.batch,new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    vertexShader:`
      attribute vec4 baseSize, axisType, ink;
      varying vec2 p;
      varying vec4 tint;
      varying float kind;
      void main(){
        vec3 a=(viewMatrix*vec4(baseSize.xyz,1.)).xyz;
        vec3 d=mat3(viewMatrix)*axisType.xyz;
        kind=axisType.w;
        p=position.xy; tint=ink;
        vec3 v=a;
        if(kind<2.5){
          vec2 axis=d.xy*a.z-a.xy*d.z;
          vec2 side=vec2(-axis.y,axis.x)/max(length(axis),.000001);
          v+=d*(p.y*.5+.5);
          v.xy+=side*baseSize.w*p.x;
        }else v.xy+=p*baseSize.w;
        tint.a*=smoothstep(.21,.64,-v.z);
        gl_Position=projectionMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      varying vec4 tint;
      varying float kind;
      void main(){
        vec3 c=tint.rgb;
        float a=max(0.,1.-dot(p,p));
        if(kind<.5){
          float hot=1.-smoothstep(.0,.28,abs(p.x));
          a=(hot+.23*(1.-abs(p.x)))*(.45+.55*(1.-p.y*p.y)); c+=hot*.34;
        }else if(kind<1.5){
          float f=abs(p.x)*(.97+.73*p.y);
          a=(1.-smoothstep(.0,.91,f))*(1.-p.y*p.y);
          c+=vec3(1.,.89,.42)*(1.-smoothstep(.0,.4,f));
        }else if(kind<2.5){
          a=smoothstep(.0,.24,a); c*=1.+.58*p.x;
        }else if(kind<3.5){
          a=a*a*a*.61; c+=a*.58;
        }else{
          a=a*a*(.38+.14*sin(p.x*13.+sin(11.*p.y))); c*=1.+.3*p.y;
        }
        gl_FragColor=vec4(c,a*tint.a);
        #include <colorspace_fragment>
      }`,
  }));

  constructor(scene: THREE.Scene) {
    const box = (rect:number[],low:number,high:number,surface:string)=>{
      this.solids.push({box:new THREE.Box3(new THREE.Vector3(rect[0],low,-rect[3]),new THREE.Vector3(rect[2],high,-rect[1])),surface});
    };
    for (const p of MAP.props) box(p.rect,p.base!,p.base!+p.h,p.look==="Wood" ? "wood" : /Metal|Train|Tank|Rail/.test(p.look) ? "metal" : "concrete");
    for (const b of MAP.buildings) box(b.rect,-3,b.top,"plaster");
    for (const f of MAP.floors) if (f.roof!==null) box(f.rect,f.roof,8,"plaster");
    this.batch.setAttribute("position",new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
    this.batch.setIndex([0,1,2,0,2,3]);
    this.batch.setAttribute("baseSize",new THREE.InterleavedBufferAttribute(this.buffer,4,0));
    this.batch.setAttribute("axisType",new THREE.InterleavedBufferAttribute(this.buffer,4,4));
    this.batch.setAttribute("ink",new THREE.InterleavedBufferAttribute(this.buffer,4,8));
    this.cases.material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>",
        "vec3 transformed = position * smoothstep(.10,.29,-(modelViewMatrix * instanceMatrix[3]).z);");
    };
    this.spray.material.forceSinglePass=true;
    this.marks.setColorAt(0,this.colour);
    this.marks.count=this.cases.count=0;
    for (const m of [this.spray,this.marks,this.cases]) { m.visible=m.frustumCulled=false; scene.add(m); }
    scene.add(this.light);
  }
  // 0 tracer/spark, 1 flame, 2 chip, 3 glow, 4 dust.
  private bit(at:THREE.Vector3,axis:THREE.Vector3,type:number,c:string,width:number,life:number,pull=0) {
    const o=this.bits[this.nextBit++%this.bits.length];
    o.p.copy(at); o.v.copy(axis); o.c.set(c); o.type=type; o.size=width; o.life=o.full=life; o.pull=pull;
  }
  private fire(from:THREE.Vector3) {
    const d=this.direction, r=this.right.crossVectors(d,this.up).normalize();
    this.light.position.copy(from); this.light.intensity=1.65;
    this.bit(from,d,3,"#ff9d38",.164,.088);
    this.bit(from,this.v.copy(d).multiplyScalar(.29),1,"#ffb845",.089,.058);
    for (let i=0;i<3;i++) {
      const a=i*2.094+Math.random()*.4;
      this.v.copy(d).multiplyScalar(.15).addScaledVector(r,Math.cos(a)*.092).addScaledVector(this.up,Math.sin(a)*.092);
      this.bit(from,this.v,1,"#ff9526",.042,.048);
    }
    const casing=this.shells[this.nextCase++%this.shells.length];
    casing.p.copy(from).addScaledVector(d,-.29).addScaledVector(r,.044);
    casing.v.copy(r).multiplyScalar(1.85+Math.random()).addScaledVector(this.up,1.25+Math.random()*.65).addScaledVector(d,-.72);
    casing.life=.73;
  }
  private street(p:THREE.Vector3,d:THREE.Vector3) {
    for (let i=0;i<MAP.floors.length;i++) {
      const f=MAP.floors[i], r=f.rect;
      if (p.x<r[0] || p.x>r[2] || -p.z<r[1] || -p.z>r[3]) continue;
      if (typeof f.z==="number") {
        if (Math.abs(p.y-f.z)<.025) return this.up;
      } else {
        const rect=f.area, east=f.z[0]==="e", lo=Number(f.z[1]);
        const slope=(Number(f.z[2])-lo)/(east ? rect[2]-rect[0] : rect[3]-rect[1]);
        const y=lo+slope*(east ? p.x-rect[0] : -p.z-rect[1]);
        if (Math.abs(p.y-y)<.025) return this.normal.set(east ? -slope : 0,1,east ? 0 : slope).normalize();
      }
    }
    return this.normal.copy(d).negate();
  }
  private face(p:THREE.Vector3,box:THREE.Box3) {
    const a=box.min,b=box.max,n=this.normal;
    if (Math.abs(p.x-a.x)<.002) return n.set(-1,0,0);
    if (Math.abs(p.x-b.x)<.002) return n.set(1,0,0);
    if (Math.abs(p.z-a.z)<.002) return n.set(0,0,-1);
    if (Math.abs(p.z-b.z)<.002) return n.set(0,0,1);
    return n.set(0,Math.abs(p.y-a.y)<.002 ? -1 : 1,0);
  }
  impact(at:THREE.Vector3,normal:THREE.Vector3,surface="concrete",exit=false) {
    const metal=surface==="metal", wood=surface==="wood";
    const i=this.nextMark++%80, size=(exit ? .142 : .094)*(.86+Math.random()*.28);
    this.quat.setFromUnitVectors(this.front,normal);
    this.matrix.makeRotationFromQuaternion(this.quat).scale(this.v.set(size,size,1));
    this.matrix.setPosition(this.v.copy(at).addScaledVector(normal,.004));
    this.marks.setMatrixAt(i,this.matrix);
    this.marks.setColorAt(i,this.colour.set(metal ? "#bebeba" : wood ? "#c8905c" : "#dbd0bc"));
    this.marks.count=Math.min(80,this.nextMark); this.marks.visible=true;
    this.marks.instanceMatrix.needsUpdate=this.marks.instanceColor!.needsUpdate=true;
    if (metal) this.bit(at,normal,3,"#ffb741",.21,.093);
    for (let k=0;k<(exit ? 12 : 7);k++) {
      const v=this.v.randomDirection();
      v.addScaledVector(normal,1.12).normalize().multiplyScalar((metal ? 7 : 3)*(.36+Math.random()*.74));
      if (metal) this.bit(at,v,0,k%3 ? "#ffc75d" : "#fff2cf",.022,.12+Math.random()*.19,12);
      else if (wood && k%2===0) this.bit(at,v,2,k%4 ? "#e2a05a" : "#79452b",.011,.31,9);
      else this.bit(at,v.multiplyScalar(.47),4,wood ? "#cca071" : surface==="plaster" ? "#e9decb" : "#bab2a4",.139,.29+Math.random()*.24,1);
    }
  }
  shot(from:THREE.Vector3,to:THREE.Vector3,hit:boolean,tracer=true,surface?:string,normal?:THREE.Vector3,exit?:THREE.Vector3) {
    const d=this.direction.subVectors(to,from), len=d.length();
    if (len<.001) return;
    if (tracer) this.bit(from,d,0,"#ffd588",.027,.073);
    d.divideScalar(len);
    // Pellets from one muzzle share a flash and a case.
    if (tracer && (this.cooldown<=0 || this.last.distanceToSquared(from)>.0004)) {
      this.last.copy(from); this.cooldown=.028; this.fire(from);
    }
    let finish=!hit && len<119;
    this.forward.set(from,d); this.reverse.set(to,this.v.copy(d).negate());
    if (!exit) for (let i=0;i<this.solids.length;i++) {
      const {box,surface:look}=this.solids[i];
      if (box.containsPoint(from) || !this.forward.intersectBox(box,this.entry)) continue;
      if (this.entry.distanceToSquared(to)<.0009) {
        if (finish) this.impact(to,normal ?? this.face(this.entry,box),surface ?? look);
        finish=false;
      } else if (this.entry.distanceToSquared(from)<len*len && !box.containsPoint(to) && this.reverse.intersectBox(box,this.exit)) {
        this.impact(this.entry,this.face(this.entry,box),surface ?? look);
        this.impact(this.exit,this.face(this.exit,box),surface ?? look,true);
      }
    }
    if (finish) {
      // A missed box is usually the street or a sloping floor.
      this.impact(to,normal ?? this.street(to,d),surface);
    }
    if (exit) this.impact(exit,d,surface,true);
  }
  update(dt:number) {
    this.cooldown-=dt; this.light.intensity*=Math.exp(-dt*37);
    let n=0;
    for (let i=0;i<this.shells.length;i++) {
      const s=this.shells[i];
      if (s.life<=0 || (s.life-=dt)<=0) continue;
      s.v.y-=9.81*dt; s.p.addScaledVector(s.v,dt);
      this.quat.setFromEuler(this.angles.set(s.life*22,i,s.life*14));
      this.matrix.makeRotationFromQuaternion(this.quat).setPosition(s.p); this.cases.setMatrixAt(n++,this.matrix);
    }
    this.cases.count=n; this.cases.visible=n>0; if (n) this.cases.instanceMatrix.needsUpdate=true;
    const data=this.buffer.array;
    let j=0;
    for (let i=0;i<this.bits.length;i++) {
      const o=this.bits[i];
      if (o.life<=0) continue;
      const k=o.life/o.full, mobile=o.pull!==0;
      o.life-=dt;
      if (mobile) { o.v.y-=dt*o.pull; o.p.addScaledVector(o.v,dt); }
      const length=mobile ? -.033 : 1;
      data[j++]=o.p.x; data[j++]=o.p.y; data[j++]=o.p.z; data[j++]=o.size*(o.type===4 ? 1.62-k : Math.sqrt(k));
      data[j++]=o.v.x*length; data[j++]=o.v.y*length; data[j++]=o.v.z*length; data[j++]=o.type;
      data[j++]=o.c.r; data[j++]=o.c.g; data[j++]=o.c.b; data[j++]=k*(mobile ? 1 : .68);
    }
    this.spray.visible=j>0; this.batch.instanceCount=j/12;
    if (j) this.buffer.needsUpdate=true;
  }
  dispose() {
    for (const m of [this.spray,this.marks,this.cases]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }
    this.cases.dispose(); this.marks.dispose(); this.light.removeFromParent(); this.light.dispose();
  }
}
export function buildStage(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.antialias, powerPreference: "high-performance" }); renderer.shadowMap.enabled = settings.shadows !== "off"; renderer.shadowMap.autoUpdate = settings.shadows === "live"; renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#b9d3df"); scene.fog = new THREE.Fog("#c9d9dd", 70, 190); scene.add(new THREE.HemisphereLight("#f1efe9", "#b89a76", 2.35));
  // The sky, drawn behind everything. Nearsight darkens it through `dim`.
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2600, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { dim: { value: 0 }, sun: { value: new THREE.Vector3(35, 85, 40).normalize() } }, vertexShader: "varying vec3 way; void main(){ way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 way; uniform float dim; uniform vec3 sun; void main(){ vec3 d = normalize(way); float up = max(d.y, 0.0), glow = pow(max(dot(d, sun), 0.0), 24.0); vec3 c = mix(vec3(0.60, 0.72, 0.78), vec3(0.16, 0.36, 0.62), pow(up, 0.55)) + vec3(0.45, 0.34, 0.18) * glow; gl_FragColor = vec4(mix(c, vec3(0.011, 0.006, 0.005), dim), 1.0);\n#include <colorspace_fragment>\n}" })); dome.renderOrder = -1; dome.frustumCulled = false; dome.position.set(55, 0, -50); scene.add(dome);
  const land = new THREE.Mesh(new THREE.CircleGeometry(1500, 48), new THREE.MeshLambertMaterial({ color: "#a3b8ae" })); land.rotation.x = -Math.PI / 2; land.position.set(55, -5, -50); scene.add(land);
  const small = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer), ground = new THREE.Mesh(new THREE.CircleGeometry(50, 24), new THREE.MeshBasicMaterial({ color: "#7d766b" })), copy = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 16), dome.material); ground.rotation.x = -Math.PI / 2; ground.position.y = -3; small.add(copy, ground); reflect(pmrem.fromScene(small, 0, 0.1, 200).texture); pmrem.dispose();
  const sun = new THREE.DirectionalLight("#ffe2b4", 3.1); sun.position.set(90, 85, -10); sun.target.position.set(55, 0, -50); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 220 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.normalBias = 0.12; scene.add(sun, sun.target); return { renderer, scene, dim: (dome.material as THREE.ShaderMaterial).uniforms.dim, sun };
}
