/** Grid paths over Vanguard, for route checks and for abilities that move along the ground. Plan coordinates: [east, north]. */
import { MOVE } from "./config.js";
import { heightAt, MAP } from "./world.js";
type P = [number, number];
const CELL = 0.25, [E0, N0, E1, N1] = MAP.extent as [number, number, number, number];
const W = Math.ceil((E1 - E0) / CELL), H = Math.ceil((N1 - N0) / CELL);
let heights: Float32Array | null = null;

function grid() {
  if (heights) return heights;
  const raw = new Float32Array(W * H).fill(NaN), out = new Float32Array(W * H).fill(NaN);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const e = E0 + (i + 0.5) * CELL, n = N0 + (j + 0.5) * CELL, z = heightAt(e, n);
    if (z === null) continue;
    const blocked = MAP.props.some((p) => p.h > MOVE.step && e > p.rect[0] && e < p.rect[2] && n > p.rect[1] && n < p.rect[3]);
    if (!blocked) raw[j * W + i] = z;
  }
  // Keep a body's width away from walls, props and drops.
  const reach = Math.ceil((MOVE.radius + 0.08) / CELL);
  for (let j = reach; j < H - reach; j++) for (let i = reach; i < W - reach; i++) {
    const z = raw[j * W + i]; let ok = !Number.isNaN(z);
    for (let y = -reach; y <= reach && ok; y++) for (let x = -reach; x <= reach && ok; x++) ok = Math.abs(raw[(j + y) * W + i + x] - z) <= MOVE.step;
    if (ok) out[j * W + i] = z;
  }
  return (heights = out);
}
const cellOf = ([e, n]: P): P => [Math.floor((e - E0) / CELL), Math.floor((n - N0) / CELL)];
const centre = (k: number): P => [E0 + ((k % W) + 0.5) * CELL, N0 + (Math.floor(k / W) + 0.5) * CELL];
function nearest(p: P): number {
  const g = grid(), [i, j] = cellOf(p); let best = -1, far = Infinity;
  for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
    const a = i + x, b = j + y, d = x * x + y * y;
    if (a >= 0 && b >= 0 && a < W && b < H && d < far && !Number.isNaN(g[b * W + a])) { far = d; best = b * W + a; }
  }
  return best;
}
function clear(a: P, b: P) {
  const g = grid(), steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2)); let last = NaN;
  for (let s = 0; s <= steps; s++) {
    const [i, j] = cellOf([a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps]), z = g[j * W + i];
    if (Number.isNaN(z) || Math.abs(z - last) > MOVE.step) return false;
    last = z;
  }
  return true;
}

/** Shortest walkable path, corners only, or null. */
export function findPath(from: P, to: P): P[] | null {
  const g = grid(), start = nearest(from), goal = nearest(to);
  if (start < 0 || goal < 0) return null;
  const cost = new Float32Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
  const heap: [number, number][] = [], gx = goal % W, gy = Math.floor(goal / W);
  const push = (f: number, k: number) => { let i = heap.push([f, k]) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) { heap[0] = last; for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
    return top[1];
  };
  cost[start] = 0; push(0, start);
  while (heap.length) {
    const k = pop(); if (done[k]) continue; done[k] = 1; if (k === goal) break;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
      if (!x && !y) continue;
      const q = k + y * W + x;
      if (q < 0 || q >= W * H || Number.isNaN(g[q]) || Math.abs(g[q] - g[k]) > MOVE.step) continue;
      const c = cost[k] + Math.hypot(x, y);
      if (c < cost[q]) { cost[q] = c; prev[q] = k; push(c + Math.hypot(q % W - gx, Math.floor(q / W) - gy), q); }
    }
  }
  if (!done[goal]) return null;
  const cells: P[] = []; for (let k = goal; k >= 0; k = prev[k]) cells.push(centre(k));
  cells.reverse();
  const out: P[] = [cells[0]];
  for (let i = 0; i < cells.length - 1;) { let j = cells.length - 1; while (j > i + 1 && !clear(cells[i], cells[j])) j--; out.push(cells[j]); i = j; }
  return out;
}
