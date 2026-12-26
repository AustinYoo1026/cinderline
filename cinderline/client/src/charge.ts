/** The charge: a six-sided steel canister with a glowing core, painted panels and a lid light that blinks once it is set. */
import * as THREE from "three";

function skin() {
  const paint = (glow: boolean) => {
    const cv = document.createElement("canvas"); cv.width = 1536; cv.height = 512; const g = cv.getContext("2d")!; g.fillStyle = glow ? "#000" : "#3a4149"; g.fillRect(0, 0, 1536, 512);
    for (let i = 0; i < 6; i++) {
      g.save(); g.translate(i * 256, 0);
      if (!glow) {
        const shade = g.createLinearGradient(0, 0, 0, 512); shade.addColorStop(0, "#56606a"); shade.addColorStop(0.5, "#434b54"); shade.addColorStop(1, "#2b3138"); g.fillStyle = shade; g.fillRect(6, 0, 244, 512); g.strokeStyle = "#1a1e23"; g.lineWidth = 5; g.strokeRect(22, 74, 212, 330); g.strokeStyle = "#7b8792"; g.lineWidth = 2; g.strokeRect(26, 78, 204, 322);
        // Hazard band round the foot.
        g.beginPath(); g.rect(6, 428, 244, 50); g.clip(); g.fillStyle = "#e8a23a"; g.fillRect(0, 428, 256, 50); g.fillStyle = "#1d2126"; for (let k = -2; k < 9; k++) { g.beginPath(); g.moveTo(k * 40, 478); g.lineTo(k * 40 + 20, 478); g.lineTo(k * 40 + 50, 428); g.lineTo(k * 40 + 30, 428); g.fill(); } g.restore(); g.save(); g.translate(i * 256, 0);
        g.fillStyle = "#aab4bd"; for (const [x, y] of [[36, 90], [220, 90], [36, 388], [220, 388]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
        g.strokeStyle = "rgba(200,210,220,.22)"; g.lineWidth = 1.5; for (let k = 0; k < 26; k++) { const r = (n: number) => Math.abs(Math.sin((k + i * 31) * n) * 43758.5) % 1, x = r(12.9) * 240, y = r(78.2) * 500; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r(3.7) * 34 - 12, y + r(5.1) * 16 - 8); g.stroke(); }
      }
      g.fillStyle = g.strokeStyle = glow ? "#ff9a45" : "#ffb35f";
      if (i % 2 === 0) { g.fillRect(100, 108, 56, 250); g.fillStyle = glow ? "#000" : "#20252b"; for (let y = 128; y < 350; y += 38) g.fillRect(94, y, 68, 12); }
      else if (i === 1) { if (!glow) { g.fillStyle = "#12161a"; g.fillRect(48, 120, 160, 84); } g.fillStyle = "#ff9a45"; g.font = "700 46px ui-monospace,monospace"; g.textAlign = "center"; g.fillText("ARMED", 128, 178, 140); for (let k = 0; k < 5; k++) g.fillRect(56 + k * 30, 236, 20, 12); }
      else if (!glow) { g.fillStyle = "#d8dee3"; g.font = "800 34px system-ui"; g.textAlign = "center"; g.fillText("CINDERLINE", 128, 200, 190); g.font = "600 24px system-ui"; g.fillText("KEEP UPRIGHT", 128, 240, 180); g.beginPath(); g.moveTo(128, 268); g.lineTo(152, 306); g.lineTo(136, 306); g.lineTo(136, 344); g.lineTo(120, 344); g.lineTo(120, 306); g.lineTo(104, 306); g.fill(); }
      g.restore();
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  };
  return new THREE.MeshStandardMaterial({ map: paint(false), emissiveMap: paint(true), emissive: "#ffffff", emissiveIntensity: 1, metalness: 0.45, roughness: 0.45 });
}
export function buildCharge() {
  const root = new THREE.Group(), body = skin(), steel = new THREE.MeshStandardMaterial({ color: "#8d979f", metalness: 0.7, roughness: 0.35 }), dark = new THREE.MeshStandardMaterial({ color: "#22272d", metalness: 0.4, roughness: 0.6 }), light = new THREE.MeshBasicMaterial({ color: "#ff8b3d" });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; root.add(mesh); return mesh; };
  const can = new THREE.CylinderGeometry(0.135, 0.155, 0.32, 6, 1, true).toNonIndexed(); can.computeVertexNormals(); add(can, body);
  add(new THREE.CylinderGeometry(0.17, 0.19, 0.05, 6), dark, 0, -0.185); add(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 6), steel, 0, 0.165); add(new THREE.CylinderGeometry(0.09, 0.125, 0.035, 6), dark, 0, 0.195);
  const lamp = add(new THREE.SphereGeometry(0.035, 12, 8), light, 0, 0.215), handle = new THREE.TorusGeometry(0.075, 0.011, 6, 14, Math.PI);
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3, post = add(new THREE.BoxGeometry(0.028, 0.35, 0.028), steel, Math.sin(a) * 0.155, 0, Math.cos(a) * 0.155); post.rotation.y = a; }
  add(handle, steel, 0, 0.175); const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.44, 6), new THREE.MeshBasicMaterial({ color: "#d9c8ff", side: THREE.BackSide })); halo.visible = false; root.add(halo); root.visible = false;
  return { root, halo, /** `since` is the seconds after the last beep. */ blink(planted: boolean, since: number) { const k = planted ? Math.max(0, 1 - since * 5) : 0.35; body.emissiveIntensity = 0.5 + k * 1.8; lamp.scale.setScalar(1 + (planted ? k * 0.5 : 0)); light.color.setRGB(1 * (0.35 + k * 0.9), 0.3 * (0.35 + k), 0.12); } };
}
