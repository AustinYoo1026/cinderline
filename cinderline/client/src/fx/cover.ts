import * as T from "three";
import { KITS, kitOf } from "../../../shared/src/agents.js";
import { fading } from "../audio.js";
import type { EntityView } from "../../../shared/src/protocol.js";

const dust = kitOf("kestrel")!.abilities.C, snuff = kitOf("wick")!.abilities.E, jar = kitOf("hollow")!.abilities.E;
export type Look = { ability: { name: string; duration: number }; shadow: string; light: string; air: T.Color; style: number };
const looks: Look[] = [
  { ability:dust, shadow:"#94603e", light:"#ffe6b1", air:new T.Color("#c6a272"), style:0 },
  { ability:snuff, shadow:"#272b21", light:"#9da05d", air:new T.Color("#575d3c"), style:1 },
  { ability:jar, shadow:"#2f3633", light:"#cfc7b0", air:new T.Color("#7d837a"), style:2 },
];
export function coverQuad() {
  const quad = new T.PlaneGeometry();
  // Culling must include the virtual box's depth as well as its width.
  quad.boundingSphere = new T.Sphere(new T.Vector3(), Math.sqrt(3)*.5);
  return quad;
}
const byName = new Map(looks.map((l) => [l.ability.name, l]));
// 0–2 are the original clouds. Material only affects radiance, never
// intersection, coverage, clipping, the skirt, or fragment depth.
const materials = new Map<string,number>([
  ["Ash Curtain",3],["Weir",4],["Diving Bell",4],["Lime Pit",5],["Hide Rack",5],["The Vat",5],
  ["Meridian",6],["Eclipse",6],["Fog Machine",7],["Dust Sheet",8],["Shutter",9],
]);
for (const k of KITS.slice(5)) for (const ability of Object.values(k.abilities)) {
  const mix = (a: string, b: string, n: number) => new T.Color(a).lerp(new T.Color(b), n);
  byName.set(ability.name, { ability, shadow:`#${mix(k.look.primary,"#17181c",.35).getHexString()}`, light:`#${mix(k.look.accent,"#f2efe6",.4).getHexString()}`, air:mix(k.look.primary,k.look.accent,.35), style:materials.get(ability.name) ?? (ability.kind === "curtain" ? 3 : 0) });
}
export function smokeLook(name: string) { return byName.get(name) ?? looks[2]; }

// A small periodic value field. Trilinear filtering does the eight corner reads.
export function turbulence() {
  const n = 32, voxels = new Uint8Array(n*n*n);
  let seed = 4231;
  for (let i=0; i<voxels.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    voxels[i] = seed >>> 24;
  }
  const texture = new T.Data3DTexture(voxels,n,n,n);
  texture.format = T.RedFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = T.RepeatWrapping;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Project the eight bounds corners to a conservative rectangle. Even when
// the eye crosses a boundary, the rasterizer sees only a clipped quad.
// Each fragment tests its ray analytically and writes the true surface depth.
const vertexShader = `
varying vec3 eye, point;
varying vec2 depthAB;
void main() {
  vec3 size = vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));
  vec2 lo = vec2(1.), hi = vec2(-1.);
  bool crossesEye = false;
  for (int i=0; i<8; i++) {
    vec3 corner = vec3(float(i&1),float((i>>1)&1),float((i>>2)&1))-.5;
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(corner,1.);
    if (clip.w <= .00001) crossesEye = true;
    vec2 projected = clip.xy / max(clip.w,.00001);
    lo = min(lo,projected);
    hi = max(hi,projected);
  }
  // Edges crossing w=0 can reach infinity between corners.
  if (crossesEye) {
    lo = mix(lo,vec2(-1.),lessThanEqual(lo,vec2(0.)));
    hi = mix(hi,vec2(1.),greaterThanEqual(hi,vec2(0.)));
  }
  vec2 ndc = clamp(mix(lo,hi,position.xy+.5),-1.,1.);
  gl_Position = vec4(ndc,0.,1.);
  eye = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix) / size;
  vec2 focal = vec2(projectionMatrix[0].x,projectionMatrix[1].y);
  point = vec3(ndc/focal,-1.) * mat3(modelViewMatrix) / size;
  depthAB = vec2(projectionMatrix[2].z, projectionMatrix[3].z);
}`;
const common = `
varying vec3 eye, point;
varying vec2 depthAB;
uniform highp sampler3D field;
uniform float age, warning;
float cloud(vec3 p) { return texture(field,p*(1./32.)).r; }
// Condensation, soot and pin stars share the periodic field.
vec3 surface(float mode,vec3 p,float f,float fine,float rim,vec3 dark,vec3 light){
  float t=age;
  if(mode==4.){
    vec3 drift=p*vec3(2.2,1.3,2.2)+vec3(.25*t,1.6*t,0.);
    float surge=cloud(drift+f);
    float crest=sin(8.*p.y+2.8*t+4.*surge+2.*fine);
    float foam=smoothstep(.61,.85,surge*.53+f*.35+.17*crest+.19*rim);
    float caustic=1.-smoothstep(.01,.16,abs(crest-.58));
    return mix(dark,light,.08+.44*f+.17*surge)+vec3(.66,.92,.87)*(foam+.16*caustic+.17*rim);
  }
  if(mode==5.){
    float roil=cloud(p*vec3(.8,1.32,.8)+vec3(.1*t,.54*t,f*1.7));
    float acid=smoothstep(.24,.79,roil*.55+.45*f);
    return mix(dark,light,acid*acid*.69)+vec3(.42,.23,.06)*smoothstep(.65,.84,fine)*(.23+acid);
  }
  if(mode==6.){
    float star=cloud(p*10.+vec3(t*.16,0.,0.));
    float orbit=smoothstep(.987,1.,cos(p.y*4.+sin(p.x*.89+p.z)+.34*t));
    vec3 sky=mix(vec3(.012,.01,.054),vec3(.175,.09,.34),smoothstep(.23,.82,f));
    return sky+vec3(1.,.73,.31)*(.37*orbit+smoothstep(.866,.96,star)*(.71+.29*sin(t*4.+p.x*23.)));
  }
  if(mode==7.){
    float fold=cloud(p*vec3(.55,2.1,.55)+vec3(t*.63,f,t*.23));
    return mix(vec3(.083,.046,.16),vec3(.67,.84,.92),.18+.42*f+.3*fold)+vec3(.24,.043,.13)*fine;
  }
  if(mode==8.){
    float seam=smoothstep(.91,.999,cos(p.y*9.+f*5.+t));
    return mix(dark,light,.18+.55*f+.09*seam)+vec3(.31,.18,.04)*smoothstep(.57,.85,fine);
  }
  if(mode==9.){
    float slats=fract(p.y*2.1+t*.3+.13*f);
    return mix(dark,light,.1+.38*f+.22*slats)+vec3(.11,.28,.37)*smoothstep(.93,1.,slats);
  }
  float ember=cloud(p*vec3(11.,4.,11.)-vec3(0.,t*6.,0.)+f);
  return mix(vec3(.037,.023,.025),vec3(.29,.104,.042),f*f)
    +vec3(1.,.26,.027)*(smoothstep(.71,.89,ember)+.44*smoothstep(.56,.8,f));
}
float depthAt(float distanceAlongRay) {
  float z = max(.0001, distanceAlongRay / length(point));
  return clamp(.5 * (1. - depthAB.x + depthAB.y/z),0.,1.);
}
`;
const smoke = common + `
uniform vec3 darkTint, lightTint, air;
uniform float radius, style;
void main() {
  vec3 ray = normalize(point);
  float along = -dot(ray,eye);
  float delta = radius*radius-dot(eye,eye);
  float disc = along*along+delta;
  if(disc < 0.) discard;
  float chord = sqrt(disc);
  float back = along + chord;
  if(back < -.00001) discard;
  bool within = delta >= 0.;
  float dist = within ? min(back,2.05) : max(0.,along-chord);
  gl_FragDepth = depthAt(dist);

  vec3 n = (eye+ray*dist)/radius;
  float rim = 1.-clamp(chord/radius,0.,1.);
  float birth = smoothstep(0.,.42,age);
  float pulse = warning*(.62+.38*cos(14.*age));
  // The opaque shell is always at full radius. The inner layer rises into it.
  vec3 q = n * mix(7.8,4.1,birth);
  q.y -= age*.29;
  if(style < .5) { q.y *= 1.44; q.xz += vec2(q.z,-q.x)*(.28*sin(age*.84+n.y*4.)); }
  if(style > 1.5) q.y += .34*sin(age*2.3+n.y*8.);
  float curlNoise = cloud(q*.68+vec3(age*.15,0.,0.));
  q += (curlNoise-.5)*vec3(1.57,-.89,1.13);
  float eddy = cloud(q+vec3(0.,0.,age*.17));
  // A second shell grows beneath the skin. The shorter chord gives
  // parallax without changing the outer silhouette or sampling scene depth.
  float innerRadius = radius * mix(.19,.91,birth);
  float innerDisc = disc - (radius*radius - innerRadius*innerRadius);
  float inset = chord - sqrt(max(0.,innerDisc));
  vec3 inner = q + ray * inset + eddy*.91;
  float billow = cloud(inner*1.83-vec3(age*.24,0.,0.));
  float fine = cloud(q*5.8+billow*1.73);
  float f = .5*eddy+.32*billow+.18*fine;
  f += .18*(1.-birth)*(1.-smoothstep(0.,.74,abs(innerDisc)));
  if(within) {
    gl_FragColor = vec4(air*(.88+.24*f+.24*pulse),1.);
  } else {
    float sun = dot(n,vec3(.36,.84,.40));
    // Sample towards the sun to shade individual lobes, keeping the
    // silhouette and its depth independent of all turbulence.
    float slope = billow - cloud(inner*1.83-vec3(age*.24,0.,0.)+vec3(.14,.43,.19));
    float crest = smoothstep(.47,.64,f);
    float lit = clamp(.29+.31*sun+1.13*(f-.47)+.21*crest+.38*slope+.38*rim*rim,0.,1.);
    vec3 c = mix(darkTint,lightTint,lit*lit);
    float loops = sin(19.*n.y+age*2.+(f-.5)*5.);
    if(style > 2.5) c=surface(style,n*radius,f,fine,rim,darkTint,lightTint);
    else if(style > 1.5) c += vec3(.17,.18,.15)*smoothstep(.905,1.,loops)*(.17+rim+crest*.61);
    else if(style > .5) c += vec3(.63,.24,.018)*smoothstep(.65,.83,f)*(.93-n.y*.84);
    else c += vec3(.15,.105,.05)*smoothstep(.72,.98,loops)*rim;
    float curl = 1.-smoothstep(0.,.075,abs(n.y+1.2-birth*2.6+.35*(f-.5)));
    c += lightTint * (.44*curl + .46*rim*rim + pulse*(.27+.9*rim));
    gl_FragColor = vec4(c,1.);
  }
  #include <colorspace_fragment>
}`;

const rail = common + `
uniform vec3 darkTint, lightTint;
uniform float style;
uniform vec3 halfSize;
void main() {
  vec3 ray = normalize(point);
  vec3 inv = mix(vec3(-1.),vec3(1.),step(vec3(0.),ray)) / max(abs(ray),vec3(.000001));
  vec3 a = (-halfSize-eye)*inv, b = (halfSize-eye)*inv;
  vec3 lo = min(a,b), hi = max(a,b);
  float start = max(0.,max(max(lo.x,lo.y),lo.z)), stop = min(min(hi.x,hi.y),hi.z);
  if(stop < start) discard;
  gl_FragDepth = depthAt(start);
  vec3 p = eye + ray * start;
  float y = p.y + halfSize.y - 1.6;
  float edge = min(abs(y),halfSize.y-p.y);
  float endCap = halfSize.x-abs(p.x);
  if(style>2.5){
    float f=cloud(vec3(p.x*.89,y*.86-age*.46,p.z+age*.13));
    float fine=cloud(vec3(p.x*3.,y*2.-age*.73,age*.23)+f*2.);
    float lip=exp(-abs(edge)*3.);
    vec3 col=surface(style,vec3(p.x,y,p.z),f,fine,lip,darkTint,lightTint);
    col+=lightTint*lip*(.37+.38*f+warning*(.52+.32*cos(14.*age)));
    col+=lightTint*(1.-smoothstep(.02,.06,abs(y-age*9.)))*.34;
    if(style==3.)col+=vec3(.85,.16,.008)*exp(-max(0.,y)*2.)*(.37+fine);
    if(style==4.)col+=vec3(.68,.94,.92)*smoothstep(.75,1.,lip+fine*.4);
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
    return;
  }
  // Hot busbars feed rising sheets of copper vapour and short filings.
  vec3 flow = vec3(p.x*1.26,y*.82-age*.92,age*.25);
  float warp = cloud(flow);
  float heat = cloud(flow*2.7+warp*.92);
  float wisp = cloud(vec3(p.x*5.+heat,y*.62-age*2.,age*.32));
  float grain = cloud(vec3(p.x*27.+warp*3.3,y*2.1-age*8.+heat,age*.55+warp*2.7));
  vec3 c = mix(vec3(.044,.016,.015),vec3(.54,.153,.037),(.32*warp+.39*heat+.29*wisp)*.81);
  c += vec3(.62,.24,.032)*exp(-max(0.,edge)*3.)*(.42+heat);
  c += vec3(.94,.47,.10)*(1.-smoothstep(.012,.043,min(abs(edge-.09),endCap)));
  c += vec3(.57,.183,.022)*smoothstep(.54,.93,wisp)*(.22+heat);
  c += vec3(.93,.47,.066)*smoothstep(.7,.96,grain)*(.28+heat);
  c += vec3(.53,.95,.14)*smoothstep(.85,.99,grain);
  c += vec3(.86,.27,.026)*smoothstep(.94,1.,cos(35.*y+sin(6.*warp)+age*2.))*heat*heat*.24;
  gl_FragColor = vec4(c,1.);
  #include <colorspace_fragment>
}`;

// The quad owns the material pool. Releasing the warm-up meshes must
// not release the renderer's last reference to either compiled program.
function createCover(wall:boolean){
  const uniforms={
    field:{value:null as T.Data3DTexture|null}, radius:{value:0}, halfSize:{value:new T.Vector3()},
    age:{value:0}, warning:{value:0}, style:{value:0},
    darkTint:{value:new T.Color()}, lightTint:{value:new T.Color()}, air:{value:new T.Color()},
  };
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:wall ? rail : smoke,
    side:T.FrontSide,depthWrite:true,transparent:false});
  return {uniforms,material,wall,free:false};
}
const pools=new WeakMap<T.PlaneGeometry,ReturnType<typeof createCover>[]>();
export function cover(e: EntityView, noise: T.Data3DTexture, quad: T.PlaneGeometry) {
  const born = performance.now(); let warned = false;
  const wall = e.kind === "rail", look = smokeLook(e.name);
  let pool=pools.get(quad);
  if(!pool){
    const entries:ReturnType<typeof createCover>[]=[];
    pools.set(quad,pool=entries);
    quad.addEventListener("dispose",()=>{
      for(const entry of entries)entry.material.dispose();
      pools.delete(quad);
    });
  }
  let item=pool.find(v=>v.wall===wall && v.free);
  if(!item)pool.push(item=createCover(wall));
  const lease=item, {uniforms,material}=lease;
  lease.free=false;
  uniforms.field.value=noise;
  uniforms.age.value=uniforms.warning.value=0;
  uniforms.style.value=look.style;
  uniforms.darkTint.value.set(look.shadow);
  uniforms.lightTint.value.set(look.light);
  uniforms.air.value.copy(look.air);
  const root = new T.Mesh(quad,material);
  function fit(x: EntityView) {
    root.position.set(x.x,x.y,x.z);
    if (wall) {
      root.visible = x.len > 0; root.rotation.y = x.yaw;
      // Server steps can descend by 1.6 m. Bury the skirt without lowering
      // the top. A small overlap absorbs rounded centres and yaw at joints.
      root.position.y += (x.h-1.6)*.5;
      uniforms.halfSize.value.set(x.len*.5+.025,(x.h+1.6)*.5,.07);
      root.scale.copy(uniforms.halfSize.value).multiplyScalar(2).addScalar(.004);
    } else {
      uniforms.radius.value = x.r;
      root.scale.setScalar(x.r*2+.004);
    }
  }
  fit(e);
  return {root, tick(x: EntityView, dt: number) {
    fit(x);
    // Snapshots omit lifetime. Track first sight with a wall clock too,
    // since the render loop clamps dt after a background tab wakes up.
    uniforms.age.value = Math.max(uniforms.age.value+dt,(performance.now()-born)*.001);
    uniforms.warning.value = T.MathUtils.smoothstep(uniforms.age.value,look.ability.duration-1,look.ability.duration-.68);
    if (!wall && !warned && uniforms.warning.value > 0) { warned = true; fading(x); }
  }, dispose() { lease.free=true; }};
}
