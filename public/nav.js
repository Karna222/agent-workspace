// Finds walking routes around walls and furniture.

import { DOORS, FURNITURE, GROUND, WALLS } from './plan.js';

const CELL = 0.25;
const BODY = 0.2; // how close to a wall or table people walk
const COLS = Math.round((GROUND.x1 - GROUND.x0) / CELL);
const ROWS = Math.round((GROUND.z1 - GROUND.z0) / CELL);
const cx = (c) => GROUND.x0 + ((c % COLS) + 0.5) * CELL;
const cz = (c) => GROUND.z0 + (Math.floor(c / COLS) + 0.5) * CELL;

/** Splits a wall into solid pieces between its gaps: [[from, to], …] */
export function pieces({ from, to }, gaps = []) {
  const out = [];
  let start = from;
  for (const [centre, width] of [...gaps].sort((a, b) => a[0] - b[0])) {
    if (centre - width / 2 > start) out.push([start, centre - width / 2]);
    start = centre + width / 2;
  }
  if (to > start) out.push([start, to]);
  return out;
}

const free = new Uint8Array(COLS * ROWS).fill(1);
const block = (x0, x1, z0, z1) => {
  for (let c = 0; c < free.length; c++) if (cx(c) > x0 && cx(c) < x1 && cz(c) > z0 && cz(c) < z1) free[c] = 0;
};
for (const w of WALLS) for (const [a, b] of pieces(w, w.doors)) {
  const t = 0.1 + BODY;
  if (w.along === 'x') block(a - 0.1, b + 0.1, w.at - t, w.at + t);
  else block(w.at - t, w.at + t, a - 0.1, b + 0.1);
}
for (const [, x, z, , w, d] of FURNITURE) if (w) block(x - w / 2 - BODY / 2, x + w / 2 + BODY / 2, z - d / 2 - BODY / 2, z + d / 2 + BODY / 2);
for (let c = 0; c < free.length; c++) {
  if (cx(c) < GROUND.x0 + 0.6 || cx(c) > GROUND.x1 - 0.6 || cz(c) < GROUND.z0 + 0.6 || cz(c) > GROUND.z1 - 0.2) free[c] = 0;
}

export function nearestFree(x, z) {
  let best = -1, score = Infinity;
  for (let c = 0; c < free.length; c++) {
    if (!free[c]) continue;
    const d = (cx(c) - x) ** 2 + (cz(c) - z) ** 2;
    if (d < score) { score = d; best = c; }
  }
  return { cell: best, distance: Math.sqrt(score) };
}

const clear = (x0, z0, x1, z1) => {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.08);
  for (let i = 0; i <= n; i++) {
    const c = Math.floor((x0 + ((x1 - x0) * i) / n - GROUND.x0) / CELL) + Math.floor((z0 + ((z1 - z0) * i) / n - GROUND.z0) / CELL) * COLS;
    if (!free[c]) return false;
  }
  return true;
};

/**
 * Points to walk through to get from one place to another, or null if there is no way.
 * Doors are always met square on: up to the door, straight through the middle, and on.
 */
export function route(x0, z0, x1, z1) {
  const path = walk(x0, z0, x1, z1);
  if (!path) return null;
  let [x, z] = [x0, z0];
  for (const [nx, nz] of path) {
    const d = DOORS.find((q) => {
      const k = (q.z - z) / (nz - z);
      return (z - q.z) * (nz - q.z) < 0 && Math.abs(x + (nx - x) * k - q.x) < q.width / 2;
    });
    if (d) {
      const inside = d.z - d.width / 2 - 0.4, outside = d.z + 0.6;
      const [near, far] = z < d.z ? [inside, outside] : [outside, inside];
      const inDoorway = Math.abs(x0 - d.x) < d.width / 2 && z0 > inside && z0 < outside;
      return [...(inDoorway ? [] : walk(x0, z0, d.x, near)), [d.x, far], ...route(d.x, far, x1, z1)];
    }
    [x, z] = [nx, nz];
  }
  return path;
}

function walk(x0, z0, x1, z1) {
  const from = nearestFree(x0, z0).cell, to = nearestFree(x1, z1).cell;
  const cost = new Float32Array(free.length).fill(Infinity);
  const prev = new Int32Array(free.length).fill(-1);
  const guess = (c) => Math.hypot(cx(c) - cx(to), cz(c) - cz(to)) / CELL;
  const heap = new Heap();
  cost[from] = 0;
  heap.push(from, guess(from));
  while (heap.size) {
    const c = heap.pop();
    if (c === to) break;
    const x = c % COLS, z = Math.floor(c / COLS);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dz) || x + dx < 0 || x + dx >= COLS || z + dz < 0 || z + dz >= ROWS) continue;
      const n = c + dx + dz * COLS;
      if (!free[n] || (dx && dz && (!free[c + dx] || !free[c + dz * COLS]))) continue;
      const next = cost[c] + (dx && dz ? Math.SQRT2 : 1);
      if (next < cost[n] - 1e-4) { cost[n] = next; prev[n] = c; heap.push(n, next + guess(n)); }
    }
  }
  if (from !== to && prev[to] < 0) return null;

  const cells = [];
  for (let c = to; c >= 0; c = prev[c]) cells.unshift([cx(c), cz(c)]);
  // Pull the path tight: skip any point you can walk straight past.
  const path = [];
  let at = cells[0], i = 0;
  while (i < cells.length - 1) {
    let j = cells.length - 1;
    while (j > i + 1 && !clear(...at, ...cells[j])) j--;
    at = cells[j];
    i = j;
    path.push(at);
  }
  return [...path, [x1, z1]];
}

class Heap {
  items = [];
  get size() { return this.items.length; }
  push(value, key) {
    const a = this.items;
    let i = a.push([key, value]) - 1;
    while (i && a[(i - 1) >> 1][0] > a[i][0]) { const p = (i - 1) >> 1; [a[i], a[p]] = [a[p], a[i]]; i = p; }
  }
  pop() {
    const a = this.items, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        let m = i;
        for (const k of [2 * i + 1, 2 * i + 2]) if (k < a.length && a[k][0] < a[m][0]) m = k;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top[1];
  }
}
