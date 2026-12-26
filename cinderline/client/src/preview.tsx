/** The turning figure on the selection screen, and a portrait of every agent taken from the same models. */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { AGENTS, WEAPONS } from "../../shared/src/config.js";
import { ACT } from "../../shared/src/protocol.js";
import { preloadAgents } from "./agent-model.js";
import { buildFigure, gunModel, preloadGuns, type Figure } from "./scene.js";
const still = { speed: 0, crouch: 0, pitch: 0, alive: true, ground: true, weapon: "tern", rise: 0, act: ACT.none as number };
let shared: { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null, faces: Promise<Record<string, string>> | null = null;
function studio() {
  if (shared) return shared; const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 30), key = new THREE.DirectionalLight("#ffe7bf", 3), rim = new THREE.DirectionalLight("#8fc4d6", 2.2);
  key.position.set(2, 3, -4); rim.position.set(-3, 2, 3); scene.add(new THREE.HemisphereLight("#e6f0f7", "#8a7460", 1.9), key, rim); return (shared = { r, scene, cam });
}
/** Loads everything once and photographs each head and shoulders by agent id, and each gun from the side by weapon id. */
function portraits() {
  return (faces ??= Promise.all([preloadAgents(), preloadGuns()]).then(async () => {
    const { r, scene, cam } = studio(), out: Record<string, string> = {}; const all = AGENTS.map((a) => [a.id, buildFigure(a.id, false)] as const); await new Promise((f) => setTimeout(f, 60));
    const size = r.getSize(new THREE.Vector2()); r.setSize(150, 130, false); cam.aspect = 150 / 130; cam.updateProjectionMatrix(); const hidden = scene.children.filter((o) => o.userData.figure && o.visible); hidden.forEach((o) => (o.visible = false));
    for (const [id, f] of all) { scene.add(f.root); f.root.rotation.y = 0.45; f.animate(still, 0.02); f.animate(still, 0.3); cam.position.set(0, 1.62, -1.75); cam.lookAt(0, 1.55, 0); r.render(scene, cam); out[id] = r.domElement.toDataURL("image/png"); scene.remove(f.root); }
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10), box = new THREE.Box3(), mid = new THREE.Vector3(), full = new THREE.Vector3(); r.setSize(300, 120, false); scene.overrideMaterial = new THREE.MeshStandardMaterial({ color: "#d9d2c4", roughness: 0.65 });
    for (const w of WEAPONS) { const g = await gunModel(w.id); scene.add(g); box.setFromObject(g).getCenter(mid); box.getSize(full); const half = Math.max(full.z / 2, full.y / 2 * 2.5) * 1.04; flat.left = -half; flat.right = half; flat.top = half / 2.5; flat.bottom = -half / 2.5; flat.updateProjectionMatrix(); flat.position.set(3, mid.y, mid.z); flat.lookAt(mid); r.render(scene, flat); out[w.id] = r.domElement.toDataURL("image/png"); scene.remove(g); }
    scene.overrideMaterial = null; hidden.forEach((o) => (o.visible = true)); if (size.x) r.setSize(size.x, size.y, false); return out;
  }));
}
export function usePortraits() { const [p, set] = useState<Record<string, string>>({}); useEffect(() => { let on = true; void portraits().then((x) => on && set(x)); return () => { on = false; }; }, []); return p; }
export function Preview({ id, locked }: { id: string; locked: boolean }) {
  const box = useRef<HTMLDivElement>(null), show = useRef({ id, locked }); show.current = { id, locked };
  useEffect(() => {
    let going = true, last = performance.now(), shown = "", figure: Figure | null = null, since = 0, spin = 0, drag: number | null = null, was = false; const { r, scene, cam } = studio(), el = box.current!, c = r.domElement;
    const down = (e: PointerEvent) => { drag = e.clientX; el.setPointerCapture(e.pointerId); }, move = (e: PointerEvent) => { if (drag !== null) { spin += (e.clientX - drag) * 0.012; drag = e.clientX; } }, up = () => { drag = null; }; el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
    void portraits().then(() => { if (!going) return; el.append(c); const frame = () => {
      if (!going) return; requestAnimationFrame(frame); const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t; const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; r.setPixelRatio(Math.min(devicePixelRatio, 1.5)); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
      const s = show.current; if (s.id !== shown) { if (figure) scene.remove(figure.root); shown = s.id; since = 0; figure = s.id ? buildFigure(s.id, false) : null; if (figure) { figure.root.userData.figure = true; scene.add(figure.root); } } if (s.locked && !was) since = 0; was = s.locked; since += dt; if (drag === null) spin += dt * 0.25;
      // Show who they are first: their ultimate gesture, then the gun in hand.
      if (figure) { figure.root.rotation.y = 0.5 + spin; figure.animate({ ...still, act: since > 0.25 && since < 2 ? ACT.ultimate : ACT.none }, dt); } cam.position.set(0, 1.15, -5.1); cam.lookAt(0, 0.95, 0); r.render(scene, cam); }; frame(); });
    return () => { going = false; if (figure) scene.remove(figure.root); if (c.parentNode === el) c.remove(); };
  }, []);
  return <div className="stage3d" ref={box} aria-label="Turn the figure by dragging" />;
}
