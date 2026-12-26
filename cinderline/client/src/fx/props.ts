import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// All the inlays, ferrules and highlights of a prop share one draw.
class Casting {
  parts: T.BufferGeometry[] = [];
  add(g: T.BufferGeometry, hex: string, gain = 1) {
    const c = new T.Color(hex).multiplyScalar(gain), n = g.attributes.position.count;
    const rgb = new T.BufferAttribute(new Float32Array(n * 3), 3);
    for (let i = 0; i < n; i++) rgb.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute("color", rgb);
    g.deleteAttribute("uv");
    this.parts.push(g);
  }
  turn(profile: number[], c: string, gain = 1) {
    const path = [];
    for (let i = 0; i < profile.length; i += 2) path.push(new T.Vector2(profile[i], profile[i + 1]));
    this.add(new T.LatheGeometry(path, 24), c, gain);
  }
  band(y: number, radius: number, width: number, c: string, gain = 1) {
    this.add(new T.TorusGeometry(radius, width, 6, 28).rotateX(Math.PI / 2).translate(0, y, 0), c, gain);
  }
  finish() {
    const g = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    return g;
  }
}

// Offset the strata together, so the quartz vein follows the eroded surface.
function stone(flint: boolean) {
  const p = new Casting(), slate = flint ? "#628399" : "#344d5b";
  p.turn([0,-.58, .36,-.55, .69,-.43, .92,-.24, .98,-.145], slate);
  p.turn([.98,-.145, .99,-.1], "#213844");
  p.turn([.99,-.1, 1,-.04, 1,.015], "#77beeb", 1.8);
  p.turn([1,.015, .99,.055], "#e6faff", 3);
  p.turn([.99,.055, .95,.19, .83,.31], flint ? "#d1e6e9" : "#516c7c");
  p.turn([.83,.31, .8,.335], "#a3dbf6");
  p.turn([.8,.335, .63,.44, .38,.5, 0,.54], slate);
  const geo = p.finish(), a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
    const k = 1 + .055 * Math.sin(z * 4 + x * 2) + .028 * Math.sin(x * 6 - z);
    a.setXYZ(i, x * k + y * .08, y + .09 * x + .055 * Math.cos(z * 4 + x * 3) + .014 * Math.sin(z * 12 - x * 7), z * k * .77);
  }
  geo.computeVertexNormals();
  return geo;
}

// A recurved, double-bevelled quill. +Y points at the target.
function talon() {
  const p = new Casting(), rows = [
    // distance, spine, leading and trailing edges
    [-.47, 0, -.07, .05], [-.29, -.01, -.15, .11], [-.20, -.02, -.17, .07],
    [-.14, -.025, -.17, .145], [.12, -.025, -.166, .135], [.45, .01, -.10, .116],
    [.78, .08, .026, .14], [1, .17, .17, .17],
  ];
  for (const face of [-1, 1]) for (let strip = 0; strip < 4; strip++) {
    const points: number[] = [], index: number[] = [];
    for (const [y, x, left, right] of rows) {
      for (let j = strip; j <= strip + 1; j++) {
        const w = [left, left * .77 + x * .23, x, x + .065 * (right - left), right];
        points.push(w[j], y, face * [0, .083, .18, .18, 0][j] * (right - left));
      }
      const i = points.length / 3 - 2;
      if (i) index.push(i - 2, i - 1, i, i - 1, i + 1, i);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    g.setIndex(face > 0 ? index : index.reverse()); g.computeVertexNormals();
    p.add(g, ["#fff0c2", "#258a90", "#ffd581", "#124957"][strip], strip % 2 ? 1 : 1.7);
  }
  p.turn([0,-.85, .037,-.85, .045,-.43, 0,-.4], "#593928");
  for (let i = 0; i < 5; i++) p.band(-.8 + i * .077, .044, .014, i === 4 ? "#fff0c2" : "#cb8c35");
  p.add(new T.TorusGeometry(.085,.022,6,20).translate(0,-.91,0), "#e6ab48");
  return p.finish();
}

function coil() {
  const p = new Casting();
  p.turn([0,-1, .26,-.96, .33,-.61, .66,-.55, .66,.55, .33,.61, .26,.96, 0,1], "#48291b");
  for (let i = -3; i <= 3; i++) p.band(i * .17, .67, .078, i === 0 ? "#ff8a2b" : "#cb733c", i === 0 ? 3 : 1);
  for (const s of [-1,1]) p.band(.69 * s, .33, .082, "#c8f24a", 2);
  for (const s of [-1,1]) {
    p.band(.86 * s, .31, .042, "#dc9149");
    p.add(new T.SphereGeometry(.145,12,8).translate(0,.98*s,0), "#fff899",2);
  }
  return p.finish();
}

function bell() {
  const p = new Casting();
  p.turn([.76,-.63, .87,-.57, .88,-.46, .68,-.28, .52,.33, .41,.51, .22,.6, 0,.62], "#ae6931");
  p.turn([.76,-.63, .69,-.51, .41,.27, 0,.35], "#48271e");
  p.band(-.44,.84,.045,"#ffce69",1.6);
  p.band(-.25,.67,.04,"#5a3123"); p.band(.36,.51,.025,"#ffce69");
  p.band(-.365,.763,.016,"#52291b");
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    p.add(new T.SphereGeometry(1,8,6).scale(.065,.18,.028).rotateZ(.07).rotateX(-.25).translate(0,.05,.6).rotateY(a), "#633120");
    p.add(new T.SphereGeometry(.038,8,6).translate(0,-.18,.65).rotateY(a), "#ffcf78");
  }
  p.add(new T.TorusGeometry(.18,.055,6,16).translate(0,.75,0), "#d19a50");
  p.add(new T.SphereGeometry(.18,12,8).translate(0,-.64,0), "#edaf49");
  return p.finish();
}

function lamp() {
  const p = new Casting(), iron = "#342c24", brass = "#bf8740";
  p.turn([0,0, .13,0, .12,.05, .038,.16, .023,.97, 0,1], iron);
  for (const y of [.16,.51,.94]) p.band(y,.032,.012,brass);
  p.add(new T.TorusGeometry(.087,.016,6,20,Math.PI).translate(.087,.982,0), iron);
  const cage = new Casting();
  cage.turn([0,-.15, .112,-.128, .116,-.088, 0,-.088], iron);
  cage.turn([0,.09, .14,.09, .135,.103, .058,.145, .028,.19, 0,.19], iron);
  for (const s of [-1,1]) {
    cage.band(.095 * s,.109,.009,brass);
    for (const z of [-1,1]) cage.add(new T.CylinderGeometry(.008,.009,.19,6).translate(s*.075,0,z*.075),brass);
  }
  cage.band(-.064,.109,.005,brass);
  cage.band(.065,.109,.005,brass);
  p.parts.push(cage.finish().translate(.174,.816,0));
  return p.finish();
}
function flame() {
  const p = new Casting();
  p.turn([0,-.8, .38,-.67, .5,-.28, .35,.16, .19,.47, 0,1], "#ffc250", 2);
  const g = p.finish(), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + .32 * Math.pow(Math.max(pos.getY(i),0), 2));
  g.computeVertexNormals();
  return g;
}

const forms = { flint: () => stone(true), slate: () => stone(false), talon, coil, bell, lamp, flame };
type Form = keyof typeof forms;
export class Foundry {
  private shapes = new Map<Form, T.BufferGeometry>();
  private material = new T.MeshPhongMaterial({ vertexColors: true, specular: 0x51473a, shininess: 30, side: T.DoubleSide });
  constructor(hand = false) {
    // World projectiles can spawn at eye height. Shrink only their solid cores up close.
    if (!hand) this.material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>",
        "vec3 transformed = position * smoothstep(.32, 1.05, length(modelViewMatrix[3].xyz));");
    };
  }
  make(parent: T.Object3D, form: Form, size = 1) {
    let geometry = this.shapes.get(form);
    if (!geometry) { geometry = forms[form](); this.shapes.set(form, geometry); }
    const o = new T.Mesh(geometry, this.material);
    o.scale.setScalar(size); parent.add(o);
    return o;
  }
  dispose() {
    for (const g of this.shapes.values()) g.dispose();
    this.shapes.clear(); this.material.dispose();
  }
}
