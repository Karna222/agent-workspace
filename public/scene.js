// The room: furniture, who walks where, and drawing it all.
// The world is 480x288 pixels, scaled up. Text is drawn at full resolution on top.

import { INK, SPRITE_H, SPRITE_W, lookFor, sprite } from './sprites.js';

export const W = 480, H = 288;
const CELL = 8, COLS = W / CELL, ROWS = H / CELL;
const SPEED = 78; // world pixels per second
const SETTLE = 1800; // stay at least this long, so quick tool calls don't cause jitter
const YELLOW = '#ffc933', PAPER = '#fffaf0';

const row = (n, x, gap, y) => Array.from({ length: n }, (_, i) => [x + i * gap, y]);
const DESKS = [...row(6, 132, 43, 144), ...row(6, 132, 43, 202)];
const BOOTHS = row(3, 404, 28, 168);

// Where people stand, per place, and how.
const SPOTS = {
  desk: { at: DESKS, pose: 'type', dir: 'down' },
  library: { at: [...row(4, 26, 30, 78), ...row(4, 41, 30, 104)], pose: 'read', dir: 'down' },
  board: { at: [...row(4, 192, 30, 72), ...row(3, 207, 30, 96)], pose: 'stand', dir: 'up' },
  terminal: { at: [...row(5, 338, 29, 76), ...row(4, 352, 29, 102)], pose: 'stand', dir: 'up' },
  phone: { at: [...BOOTHS, ...row(3, 404, 28, 206)], pose: 'phone', dir: 'down' },
  front: { at: row(6, 178, 29, 254), pose: 'wave', dir: 'down' },
  break: { at: [[24, 170], [48, 170], [72, 170], [24, 268], [48, 268], [72, 268], [92, 200], [30, 212], [62, 212], [100, 240]], pose: 'mug', dir: 'down' },
};
const SEATS = 6; // the first six break spots are on a sofa
const DOOR = [430, 284];

const SIGNS = [
  ['Library', 72, 7], ['Planning', 236, 7], ['Terminals', 396, 7],
  ['Phones', 432, 121], ['Break room', 48, 128], ['Front desk', 251, 276],
];

// Things you can't walk through: x, y, w, h
const SOLID = [
  [0, 0, W, 56],
  ...DESKS.map(([x, y]) => [x - 17, y - 6, 34, 14]),
  ...BOOTHS.map(([x, y]) => [x - 13, y - 40, 26, 40]),
  [10, 150, 76, 22], [10, 248, 76, 22], [160, 256, 184, 32],
];

export class Scene {
  constructor(canvas, onPick) {
    this.canvas = canvas;
    this.people = new Map();
    this.selected = null;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    this.world = Object.assign(document.createElement('canvas'), { width: W, height: H });
    this.big = document.createElement('canvas');
    this.room = paintRoom();
    this.free = Array.from({ length: ROWS * COLS }, (_, i) => {
      const x = (i % COLS) * CELL + CELL / 2, y = Math.floor(i / COLS) * CELL + CELL / 2;
      return !SOLID.some(([a, b, w, h]) => x > a && x < a + w && y > b && y < b + h);
    });
    canvas.addEventListener('click', (e) => onPick(this.#at(e)));
    canvas.addEventListener('pointermove', (e) => { canvas.style.cursor = this.#at(e) ? 'pointer' : ''; });
    new ResizeObserver(() => this.#resize()).observe(canvas);
    this.#resize();
    let last = performance.now();
    const loop = (now) => {
      this.#step(now, now - last);
      last = now;
      this.#draw(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Take in the latest list of agents. */
  update(agents) {
    const now = performance.now();
    const ids = new Set(agents.map((a) => a.id));
    for (const p of this.people.values()) if (!ids.has(p.agent.id)) p.leaving = true;
    for (const agent of agents) {
      let p = this.people.get(agent.id);
      if (!p) {
        p = { x: DOOR[0], y: DOOR[1], path: [], dir: 'up', spots: {}, place: null, arrived: 0, changed: now, seed: Math.random() * 1000 };
        this.people.set(agent.id, p);
      }
      if (p.agent?.doing !== agent.doing || p.agent?.actions !== agent.actions) p.changed = now;
      p.agent = agent;
      p.look = lookFor(agent);
      p.leaving = false;
    }
  }

  clear() { this.people.clear(); }

  #goal(p, now) {
    if (p.leaving) return 'door';
    const { status, place } = p.agent;
    if (status === 'waiting') return 'front';
    if (status === 'idle') return 'break';
    if (status === 'working') return place;
    // Thinking: `place` is where the last step was. Many steps take milliseconds, so still
    // walk over there, then drift back to the desk.
    return now - p.changed < 6000 ? place : 'desk';
  }

  #claim(p, place) {
    if (place === 'door') return DOOR;
    const spots = SPOTS[place].at;
    // A desk is kept for as long as you're here; other spots are first come, first served.
    for (const k of Object.keys(p.spots)) if (k !== 'desk' && k !== place) delete p.spots[k];
    if (p.spots[place] === undefined) {
      const taken = new Set([...this.people.values()].map((q) => q.spots[place]));
      let i = spots.findIndex((_, n) => !taken.has(n));
      if (i < 0) i = spots.length + Math.floor(Math.random() * spots.length); // full: squeeze in
      p.spots[place] = i;
    }
    const i = p.spots[place];
    const [x, y] = spots[i % spots.length];
    return i < spots.length ? [x, y] : [x + 11, y + (place === 'desk' ? -12 : 7)];
  }

  #step(now, dt) {
    const jump = this.still.matches || dt > 3000; // reduced motion, or back from a hidden tab
    for (const [id, p] of this.people) {
      const goal = this.#goal(p, now);
      const settled = !p.path.length && now - p.arrived > SETTLE;
      if (goal !== p.place && (settled || jump || goal === 'front' || p.place === null)) {
        const [x, y] = this.#claim(p, goal);
        p.place = goal;
        p.path = this.#route(p.x, p.y, x, y);
      }
      let left = jump ? Infinity : (SPEED * dt) / 1000;
      while (p.path.length && left > 0) {
        const [x, y] = p.path[0];
        const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
        if (d > 0.1) p.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        if (d <= left) {
          [p.x, p.y] = [x, y];
          p.path.shift();
          left -= d;
          if (!p.path.length) p.arrived = now;
        } else {
          p.x += (dx / d) * left;
          p.y += (dy / d) * left;
          left = 0;
        }
      }
      if (p.leaving && p.place === 'door' && !p.path.length) this.people.delete(id);
    }
  }

  // Breadth-first search over 8px cells, then keep only the corners.
  #route(x0, y0, x1, y1) {
    const from = this.#nearest(x0, y0), to = this.#nearest(x1, y1);
    const prev = new Int32Array(COLS * ROWS).fill(-1);
    prev[from] = from;
    const queue = [from];
    for (let q = 0; q < queue.length && prev[to] < 0; q++) {
      const c = queue[q], cx = c % COLS;
      for (const n of [cx > 0 && c - 1, cx < COLS - 1 && c + 1, c - COLS, c + COLS]) {
        if (n !== false && n >= 0 && n < prev.length && prev[n] < 0 && this.free[n]) { prev[n] = c; queue.push(n); }
      }
    }
    const cells = [];
    if (prev[to] >= 0) for (let c = to; c !== from; c = prev[c]) cells.unshift(c);
    const path = cells.map((c) => [(c % COLS) * CELL + 4, Math.floor(c / COLS) * CELL + 4]);
    const corners = path.filter(([x, y], i) => {
      const a = path[i - 1], b = path[i + 1];
      return !a || !b || (b[0] - x !== x - a[0]) || (b[1] - y !== y - a[1]);
    });
    return [...corners, [x1, y1]];
  }

  #nearest(x, y) {
    let best = 0, score = Infinity;
    for (let c = 0; c < this.free.length; c++) {
      if (!this.free[c]) continue;
      const d = Math.hypot((c % COLS) * CELL + 4 - x, Math.floor(c / COLS) * CELL + 4 - y);
      if (d < score) { score = d; best = c; }
    }
    return best;
  }

  #resize() {
    const dpr = devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
    this.scale = Math.min(this.canvas.width / W, this.canvas.height / H);
    this.ox = Math.round((this.canvas.width - W * this.scale) / 2);
    this.oy = Math.round((this.canvas.height - H * this.scale) / 2);
    const k = Math.max(1, Math.ceil(this.scale));
    this.big.width = W * k;
    this.big.height = H * k;
  }

  #at(e) {
    const box = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - box.left) * this.dpr - this.ox) / this.scale;
    const y = ((e.clientY - box.top) * this.dpr - this.oy) / this.scale;
    let best = null, score = 20;
    for (const p of this.people.values()) {
      const d = Math.hypot(p.x - x, p.y - 12 - y);
      if (d < score && !p.leaving) { score = d; best = p.agent.id; }
    }
    return best;
  }

  #draw(now) {
    if (!this.scale) return;
    const g = this.world.getContext('2d');
    g.drawImage(this.room.floor, 0, 0);
    lights(g, now, [...this.people.values()], this.still.matches);

    const items = this.room.things.map((t) => ({ y: t.y, draw: () => t.draw(g, now) }));
    for (const p of this.people.values()) items.push({ y: p.y, draw: () => this.#person(g, p, now) });
    items.sort((a, b) => a.y - b.y).forEach((i) => i.draw());

    // Scale up in whole steps first, then down to fit: pixels stay square at any size.
    const b = this.big.getContext('2d');
    b.imageSmoothingEnabled = false;
    b.drawImage(this.world, 0, 0, this.big.width, this.big.height);
    const c = this.canvas.getContext('2d');
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.big, this.ox, this.oy, W * this.scale, H * this.scale);
    this.#words(c);
  }

  #person(g, p, now) {
    const walking = p.path.length > 0;
    const spot = SPOTS[p.place];
    const t = this.still.matches ? 0 : now + p.seed;
    let pose = 'walk', dir = p.dir, frame = Math.floor(t / 130) % 4;
    if (!walking) {
      pose = spot?.pose ?? 'stand';
      dir = spot?.dir ?? 'down';
      frame = Math.floor(t / (pose === 'type' ? 140 : 480)) % 2;
      if (p.place === 'break' && p.spots.break < SEATS) pose = 'sit';
      if (p.place === 'desk' && p.agent.status !== 'working') pose = 'stand';
      if (p.place === 'terminal' && p.agent.status === 'working') { // tapping at the rack
        pose = 'walk';
        frame = Math.floor(t / 300) % 4 === 2 ? 1 : 0;
      }
    }
    const x = Math.round(p.x), y = Math.round(p.y);
    if (pose !== 'sit') { g.fillStyle = 'rgba(35,31,58,.22)'; g.fillRect(x - 6, y - 2, 13, 3); }
    if (p.agent.id === this.selected) {
      g.strokeStyle = PAPER;
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(x + 0.5, y - 0.5, 11, 4.5, 0, 0, 7);
      g.stroke();
    }
    g.drawImage(sprite(p.look, pose, dir, frame), x - SPRITE_W / 2, y - SPRITE_H + 2);
  }

  #words(c) {
    const { scale: s, dpr } = this;
    const X = (x) => this.ox + x * s, Y = (y) => this.oy + y * s;
    const size = (min, k, max) => Math.max(min * dpr, Math.min(max * dpr, k * s));
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `600 ${size(9, 7.4, 20)}px "Pixelify Sans", monospace`;
    for (const [text, x, y] of SIGNS) {
      const w = c.measureText(text).width + 10 * s, h = 11 * s;
      if (y > 100 && y < 200) { // hanging signs, for rooms without a wall to write on
        c.fillStyle = '#8a4b3c';
        c.fillRect(X(x) - w / 2, Y(y) - h / 2, w, h);
      }
      c.fillStyle = PAPER;
      c.fillText(text, X(x), Y(y));
    }

    const people = [...this.people.values()].filter((p) => !p.leaving).sort((a, b) => a.y - b.y);
    const label = size(9, 5.4, 14), pad = label * 0.38;
    c.font = `600 ${label}px "Pixelify Sans", monospace`;
    for (const p of people) {
      const waiting = p.agent.status === 'waiting';
      const w = c.measureText(p.agent.name).width + pad * 2;
      const x = X(p.x), y = Y(p.y + 1) + label * 0.72;
      c.fillStyle = waiting ? YELLOW : p.agent.id === this.selected ? PAPER : INK;
      c.beginPath();
      c.roundRect(x - w / 2, y - label * 0.62, w, label * 1.24, label * 0.25);
      c.fill();
      c.fillStyle = waiting || p.agent.id === this.selected ? INK : PAPER;
      c.fillText(p.agent.name, x, y + label * 0.04);
    }

    // Speech bubbles: the most useful ones first, skipping any that would overlap.
    const now = performance.now(), placed = [];
    const rank = (p) => (p.agent.id === this.selected ? 0 : p.agent.status === 'waiting' ? 1 : 2);
    const talk = people
      .filter((p) => rank(p) < 2 || (!p.path.length && p.place === p.agent.place &&
        (p.agent.status === 'working' || (p.agent.status === 'thinking' && p.agent.log[0] && now - p.changed < 5000))))
      .sort((a, b) => rank(a) - rank(b) || b.changed - a.changed);
    const text = size(10, 5, 14);
    c.font = `500 ${text}px "Atkinson Hyperlegible Next", sans-serif`;
    for (const p of talk) {
      const waiting = p.agent.status === 'waiting';
      const max = rank(p) === 0 ? 46 : 24;
      let words = p.agent.status === 'thinking' ? p.agent.log[0]?.text ?? p.agent.doing : p.agent.doing;
      if (words.length > max) words = words.slice(0, max - 1).trimEnd() + '…';
      const w = c.measureText(words).width + text * 1.1, h = text * 1.65;
      const x = Math.max(4, Math.min(this.canvas.width - w - 4, X(p.x) - w / 2));
      const y = Y(p.y - 27) - h - 3 * dpr;
      const box = [x, y, w, h];
      if (rank(p) > 0 && placed.some(([a, b, ww, hh]) => x < a + ww + 4 && a < x + w + 4 && y < b + hh + 4 && b < y + h + 4)) continue;
      placed.push(box);
      const failed = Date.now() - p.agent.failedAt < 4000 && p.agent.status !== 'waiting';
      c.fillStyle = waiting ? YELLOW : failed ? '#ffd2c7' : PAPER;
      c.strokeStyle = INK;
      c.lineWidth = 1.5 * dpr;
      c.beginPath();
      c.roundRect(...box, 4 * dpr);
      c.fill();
      c.stroke();
      const tail = 4 * dpr, tx = X(p.x);
      c.beginPath();
      c.moveTo(tx - tail, y + h - dpr * 0.8);
      c.lineTo(tx, y + h + tail);
      c.lineTo(tx + tail, y + h - dpr * 0.8);
      c.fill();
      c.beginPath();
      c.moveTo(tx - tail, y + h);
      c.lineTo(tx, y + h + tail);
      c.lineTo(tx + tail, y + h);
      c.stroke();
      c.fillStyle = INK;
      c.fillText(words, x + w / 2, y + h / 2 + text * 0.04);
    }
  }
}

// Parts of the room that react: server lights blink and laptops glow when in use.
function lights(g, now, people, still) {
  const busy = people.filter((p) => p.place === 'terminal' && !p.path.length && p.agent.status === 'working').length;
  for (let rack = 0; rack < 5; rack++) for (let i = 0; i < 6; i++) {
    const on = still ? i % 2 : Math.sin(now / (busy ? 90 : 700) + rack * 9 + i * 5) > 0;
    g.fillStyle = on ? (busy ? '#7dffb2' : '#4fae86') : '#2c4a4c';
    g.fillRect(329 + rack * 29 + (i % 3) * 3, 23 + Math.floor(i / 3) * 14, 2, 2);
  }
}

function paintRoom() {
  const floor = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = floor.getContext('2d');
  const on = (ctx) => (col, x, y, w, h) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const r = on(g);

  // floors
  for (let y = 0; y < H; y += 8) for (let x = -32; x < W; x += 32) {
    const off = (y / 8) % 2 ? 16 : 0;
    r((x / 32 + y / 8 + 1) % 3 ? '#dcae78' : '#d5a56d', x + off, y, 32, 8);
    r('#c99659', x + off, y, 1, 8);
    r('#c99659', x, y, 32, 1);
  }
  r('#b5483a', 6, 58, 134, 56); r('#d9775f', 9, 61, 128, 50); r('#b5483a', 12, 64, 122, 44); // library rug
  for (let y = 52; y < 116; y += 8) for (let x = 320; x < W; x += 8) r((x + y) % 16 ? '#4d6475' : '#455a6a', x, y, 8, 8);
  for (let y = 120; y < H; y += 12) for (let x = 0; x < 112; x += 12) {
    r(((x + y) / 12) % 2 ? '#f3efe2' : '#a9d3c6', x, y, Math.min(12, 112 - x), 12);
  }
  r('#7a5a3c', 112, 120, 2, H - 120);
  r('#3a62a8', 384, 172, 96, 48); r('#4a75c0', 386, 174, 92, 44);

  // back wall
  r('#f4a98c', 0, 0, W, 50); r('#e8937a', 0, 14, W, 1); r('#8a4b3c', 0, 47, W, 4);
  r('#8a4b3c', 0, 0, W, 14);
  r('#c9705a', 146, 14, 3, 36); r('#c9705a', 316, 14, 3, 36);

  // library shelves
  const spines = ['#e4572e', '#2f6fde', '#f2a541', '#fffaf0', '#1f9e8f', '#8e4fc6', '#d6437a'];
  for (let s = 0; s < 4; s++) {
    const x = 10 + s * 32;
    r(INK, x - 1, 16, 32, 39); r('#8f5a34', x, 17, 30, 37); r('#5d381f', x + 2, 19, 26, 15); r('#5d381f', x + 2, 36, 26, 15);
    for (let b = 0; b < 12; b++) {
      const h = 9 + ((b * 7 + s * 3) % 5);
      r(spines[(b * 3 + s) % 7], x + 3 + b * 2, 34 - h, 2, h);
      if (b % 5 !== 4) r(spines[(b * 5 + s + 2) % 7], x + 3 + b * 2, 51 - h, 2, h);
    }
  }
  // whiteboard
  r(INK, 187, 17, 98, 30); r('#cdd3da', 188, 18, 96, 28); r('#fbfdff', 190, 20, 92, 24);
  r('#2f6fde', 196, 25, 22, 2); r('#2f6fde', 196, 30, 16, 2); r('#2f6fde', 196, 35, 19, 2);
  r('#e4572e', 230, 24, 12, 8); r('#1f9e8f', 256, 24, 12, 8); r('#f2a541', 243, 35, 12, 7);
  r(INK, 242, 28, 14, 1); r(INK, 249, 28, 1, 7);
  r('#ffe27a', 160, 20, 8, 8); r('#ffb3a1', 171, 24, 8, 8); r('#a9d3c6', 162, 32, 8, 8);
  r(INK, 294, 18, 14, 14); r('#fffaf0', 295, 19, 12, 12); r(INK, 301, 21, 1, 5); r(INK, 301, 25, 4, 1); // clock
  // server racks
  for (let i = 0; i < 5; i++) {
    const x = 326 + i * 29;
    r(INK, x - 1, 15, 26, 41); r('#33505a', x, 16, 24, 39);
    for (let u = 0; u < 5; u++) { r('#22383f', x + 2, 18 + u * 7, 20, 5); r('#4c707a', x + 14, 20 + u * 7, 6, 1); }
  }
  // doorway and mat
  r('#7a3f33', 412, 270, 38, 18); r('#a65a48', 414, 272, 34, 16);

  const things = [];
  const thing = (y, draw) => things.push({ y, draw: (ctx, now) => draw(on(ctx), now) });

  DESKS.forEach(([x, y], i) => thing(y + 6, (r) => {
    r('rgba(35,31,58,.2)', x - 17, y + 7, 36, 3);
    r(INK, x - 19, y - 7, 38, 15); r('#f7e3bd', x - 18, y - 6, 36, 5); r('#c98a4f', x - 18, y - 1, 36, 8);
    r(INK, x - 8, y - 13, 16, 10); r('#aeb9c9', x - 7, y - 12, 14, 8); r('#7f8ca3', x - 1, y - 9, 2, 2);
    if (i % 3 === 0) { r('#e4572e', x + 11, y - 8, 4, 4); }
    if (i % 3 === 1) { r('#fffaf0', x - 16, y - 5, 6, 3); r('#1f9e8f', x + 12, y - 11, 3, 4); r('#c98a4f', x + 12, y - 7, 3, 3); }
    if (i % 3 === 2) { r('#2f6fde', x - 16, y - 7, 5, 2); r('#f2a541', x - 15, y - 5, 5, 2); }
  }));

  for (const [x, y] of BOOTHS) thing(y - 6, (r) => {
    r(INK, x - 13, y - 42, 26, 42); r('#2f6fde', x - 12, y - 41, 24, 40); r('#1c3f86', x - 9, y - 33, 18, 32);
    r('#fffaf0', x - 9, y - 40, 18, 5); r(INK, x - 4, y - 39, 8, 1); r(INK, x - 5, y - 38, 2, 2); r(INK, x + 3, y - 38, 2, 2);
  });

  for (const y of [166, 264]) thing(y, (r) => {
    r('rgba(35,31,58,.2)', 10, y + 6, 78, 3);
    r(INK, 9, y - 18, 78, 25); r('#d6437a', 10, y - 17, 76, 12); r('#e8648f', 10, y - 5, 76, 8); r('#a82e5b', 10, y + 3, 76, 3);
    r('#a82e5b', 35, y - 5, 1, 8); r('#a82e5b', 60, y - 5, 1, 8); r('#d6437a', 6, y - 10, 6, 15); r('#d6437a', 84, y - 10, 6, 15);
  });

  thing(286, (r) => {
    r(INK, 159, 256, 184, 32); r('#f7e3bd', 160, 257, 182, 7); r('#1f6f70', 160, 264, 182, 24); r('#185a5b', 160, 264, 182, 2);
    r(INK, 326, 251, 10, 8); r(YELLOW, 327, 253, 8, 5); r(YELLOW, 330, 251, 2, 2); // bell
  });

  for (const [x, y] of [[122, 116], [310, 116], [376, 282], [466, 280], [104, 282]]) thing(y, (r) => {
    r('rgba(35,31,58,.2)', x - 5, y - 1, 12, 3);
    r(INK, x - 5, y - 9, 11, 10); r('#c9705a', x - 4, y - 8, 9, 8);
    r('#2e7d4f', x - 6, y - 19, 5, 8); r('#3f9c64', x - 2, y - 24, 5, 15); r('#2e7d4f', x + 3, y - 18, 5, 7);
  });

  return { floor, things };
}
