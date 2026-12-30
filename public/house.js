// Builds the house and garden from plan.js. Everything that never moves is merged
// into a few big meshes with the colours baked in, so the whole scene stays quick to draw.

import * as T from './vendor/three.module.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { DHOL } from './bhangra.js';
import { GARBO } from './garba.js';
import { dhol } from './person.js';
import { DOORS, FRONT_DOOR, FURNITURE, GATE, GROUND, ROOMS, WALLS, roomAt } from './plan.js';
import { pieces } from './nav.js';
import { FLOORS, arcadeGame, rand, screenTexture, television } from './textures.js';

const { PI } = Math;
const LOW = 1.0, HIGH = 2.75, SILL = 1.0, HEAD = 2.15;
const WHITE = '#fffaf2', WOOD = '#a9673a', DARKWOOD = '#74442a', PALEWOOD = '#e2b27c', INK = '#2b2740', STEEL = '#c3cbd6', LEAF = '#4c9a4a';

const MATERIALS = {
  solid: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
  shiny: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.08 }),
  glow: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  glass: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, transparent: true, opacity: 0.32, depthWrite: false }),
};

/** Collects coloured shapes. For boxes and cylinders `y` is the bottom; for balls, the middle. */
export class Builder {
  parts = { solid: [], shiny: [], glow: [], glass: [] };
  at = new T.Matrix4();

  place(x, z, turn = 0, y = 0) {
    this.at.makeRotationY(turn).setPosition(x, y, z);
    return this;
  }
  box(col, x, y, z, w, h, d, o = {}) {
    const r = Math.min(o.r ?? 0.03, w / 2.01, h / 2.01, d / 2.01);
    const g = r < 0.012 ? new T.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, r > 0.06 ? 3 : 1, r);
    return this.#add(g, col, x, y + h / 2, z, o);
  }
  tube(col, x, y, z, r, h, o = {}) {
    return this.#add(new T.CylinderGeometry(o.top ?? r, r, h, o.n ?? 20, 1, false, o.from ?? 0, o.sweep ?? PI * 2), col, x, y + h / 2, z, o);
  }
  ball(col, x, y, z, r, o = {}) {
    const g = new T.SphereGeometry(r, o.n ?? 16, Math.ceil((o.n ?? 16) * 0.7));
    g.scale(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    return this.#add(g, col, x, y, z, o);
  }
  ring(col, x, y, z, r, t, o = {}) {
    return this.#add(new T.TorusGeometry(r, t, 8, o.n ?? 28), col, x, y, z, o);
  }

  #add(g, col, x, y, z, { rx = 0, ry = 0, rz = 0, mat = 'solid', flat = false }) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    g.computeBoundingBox();
    // Darken the foot of each shape a touch: a cheap stand-in for the soft shade where things meet.
    const { min, max } = g.boundingBox, p = g.attributes.position, c = new T.Color(col);
    const colours = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = flat || mat === 'glow' ? 1 : 0.84 + 0.16 * Math.min(1, ((p.getY(i) - min.y) / (max.y - min.y || 1)) * 1.6);
      colours.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(colours, 3));
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz)).setPosition(x, y, z).premultiply(this.at));
    this.parts[mat].push(g);
    return this;
  }

  finish(into) {
    for (const [name, list] of Object.entries(this.parts)) {
      if (!list.length) continue;
      const mesh = new T.Mesh(mergeGeometries(list), MATERIALS[name]);
      mesh.castShadow = name === 'solid' || name === 'shiny';
      mesh.receiveShadow = mesh.castShadow;
      into.add(mesh);
      list.forEach((g) => g.dispose());
    }
    return into;
  }
}

export function buildHouse(scene) {
  const live = []; // things that move: called every frame with the time in seconds
  const b = new Builder();
  floors(scene, b);
  const sides = walls(scene, b);
  const swing = doors(scene, b);
  const ctx = { scene, live, screens: [] };
  for (const [type, x, z, turn, , , ...rest] of FURNITURE) {
    b.place(x, z, turn);
    MAKE[type](b, ctx, ...rest);
  }
  garden(scene, b);
  b.finish(scene);
  return { outlook: outlook(scene), sides, live, screens: ctx.screens, doors: swing };
}

// ---- floors and walls ----

function floors(scene, b) {
  const made = {};
  const lay = (kind, x0, x1, z0, z1, y) => {
    const { size, make } = FLOORS[kind];
    const map = (made[kind] ??= make());
    const g = new T.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2);
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + (x0 + x1) / 2) / size, (p.getZ(i) + (z0 + z1) / 2) / size);
    const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ map, roughness: kind === 'wood' || kind === 'tiles' || kind === 'checker' ? 0.5 : 0.95 }));
    mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  for (const r of ROOMS) lay(r.floor, r.x0, r.x1, r.z0, r.z1, 0.012);
  lay('grass', GROUND.x0, GROUND.x1, GROUND.z0, GROUND.z1, -0.02);
  // the slab of earth it all sits on
  b.place((GROUND.x0 + GROUND.x1) / 2, (GROUND.z0 + GROUND.z1) / 2);
  const w = GROUND.x1 - GROUND.x0, d = GROUND.z1 - GROUND.z0;
  b.box('#6da544', 0, -0.33, 0, w + 0.3, 0.3, d + 0.3, { r: 0.12 });
  b.box('#9a6a44', 0, -1.0, 0, w + 0.1, 0.72, d + 0.1, { r: 0.1 }).box('#7d5234', 0, -1.5, 0, w - 0.1, 0.55, d - 0.1, { r: 0.1 });
  // foundations
  b.place(0, -1).box('#b9b2a6', 0, -0.1, 0, 24.5, 0.105, 14.5, { r: 0 });
  b.place(15.5, -3.6).box('#b9b2a6', 0, -0.1, 0, 6.5, 0.105, 9.3, { r: 0 });
}

function walls(scene, low) {
  const sides = [];
  const edges = [...new Set(ROOMS.flatMap((r) => [r.x0, r.x1]))], edgesZ = [...new Set(ROOMS.flatMap((r) => [r.z0, r.z1]))];
  for (const wall of WALLS) {
    const { along, at, side, doors = [], windows = [] } = wall;
    const alongX = along === 'x';
    // Work along the wall's own direction, so one set of code does all four sides.
    const slab = (b, col, from, to, off, thick, y0, y1, o) => {
      const mid = (from + to) / 2, len = to - from;
      if (alongX) b.box(col, mid, y0, at + off, len, y1 - y0, thick, o);
      else b.box(col, at + off, y0, mid, thick, y1 - y0, len, o);
    };
    const cover = (b, from, to, y0, y1) => { // paint each face to match the room it looks into
      slab(b, WHITE, from, to, 0, 0.16, y0, y1, { r: 0 });
      const cuts = [from, ...(alongX ? edges : edgesZ).filter((e) => e > from + 0.01 && e < to - 0.01).sort((p, q) => p - q), to];
      for (let i = 0; i < cuts.length - 1; i++) for (const s of [-1, 1]) {
        const mid = (cuts[i] + cuts[i + 1]) / 2;
        const room = alongX ? roomAt(mid, at + s * 0.3) : roomAt(at + s * 0.3, mid);
        if (room.wall) {
          slab(b, room.wall, cuts[i], cuts[i + 1], s * 0.09, 0.03, y0, y1, { r: 0, flat: y0 > 0 });
          if (!y0) slab(b, WHITE, cuts[i], cuts[i + 1], s * 0.105, 0.035, 0, 0.13, { r: 0.01 });
        } else for (let y = y0; y < y1 - 0.01; y += 0.25) { // weatherboards
          slab(b, '#f4ead7', cuts[i], cuts[i + 1], s * 0.095, 0.05, y, Math.min(y + 0.235, y1), { r: 0.012 });
        }
      }
    };

    low.place(0, 0);
    for (const [f, t] of pieces(wall, doors)) {
      cover(low, f, t, 0, LOW);
      slab(low, WHITE, f - 0.02, t + 0.02, 0, 0.26, LOW, LOW + 0.05, { r: 0.015 });
    }
    if (!side) { // the top half of an inside wall only shows when you walk around in first person
      const top = new Builder(), Y = LOW + 0.05;
      for (const [f, t] of pieces(wall, doors)) cover(top, f, t, Y, HIGH);
      for (const [c, w] of doors) cover(top, c - w / 2, c + w / 2, HEAD, HIGH);
      sides.push({ group: raise(scene, top, Y), height: 0 });
      continue;
    }

    // The upper half lives in its own group, so it can drop out of the way of the camera.
    const up = new Builder();
    const Y = LOW + 0.05;
    for (const [f, t] of pieces(wall, [...doors, ...windows])) cover(up, f, t, Y, HIGH);
    for (const [c, w] of [...doors, ...windows]) cover(up, c - w / 2, c + w / 2, HEAD, HIGH);
    for (const [c, w] of windows) {
      const f = c - w / 2, t = c + w / 2;
      slab(up, WHITE, f, t, 0, 0.3, SILL + 0.04, SILL + 0.1);
      slab(up, WHITE, f, t, 0, 0.24, HEAD - 0.06, HEAD);
      for (const p of [f + 0.03, c, t - 0.03]) slab(up, WHITE, p - 0.03, p + 0.03, 0, p === c ? 0.08 : 0.24, SILL + 0.1, HEAD - 0.06, { r: 0.01 });
      slab(up, WHITE, f, t, 0, 0.07, 1.6, 1.65, { r: 0.01 });
      slab(up, '#cfeeff', f, t, 0, 0.02, SILL + 0.1, HEAD - 0.06, { r: 0, mat: 'glass' });
      const inside = side === 'north' || side === 'west' ? 1 : -1;
      const cloth = { kitchen: '#e8b04f', living: '#2f8f83', bathroom: '#ffffff', computers: '#f2a541', games: '#ffd23f' }[(alongX ? roomAt(c, at + inside) : roomAt(at + inside, c)).id] ?? '#ef6f8e';
      slab(up, DARKWOOD, f - 0.25, t + 0.25, inside * 0.2, 0.04, HEAD + 0.12, HEAD + 0.16, { r: 0.015 });
      for (const e of [f - 0.18, f - 0.04, t - 0.1, t + 0.04]) slab(up, cloth, e, e + 0.14, inside * 0.19, 0.07, 0.85, HEAD + 0.13, { r: 0.035 });
    }
    slab(up, WHITE, wall.from - 0.1, wall.to + 0.1, 0, 0.3, HIGH, HIGH + 0.07, { r: 0.02 });
    DECOR[side]?.(up);
    const group = raise(scene, up, Y, true);
    const normal = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[side];
    sides.push({ group, normal, at, height: 1 });
  }
  return sides;
}

// A group that grows up from height y.
function raise(scene, b, y, shadows = false) {
  const group = b.finish(new T.Group());
  group.position.y = y;
  for (const m of group.children) { m.position.y = -y; m.castShadow &&= shadows; }
  scene.add(group);
  return group;
}

/** Ceilings, sky and hills: only needed when you're walking around in first person. */
function outlook(scene) {
  const b = new Builder(), group = new T.Group();
  for (const r of ROOMS) {
    const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2, w = r.x1 - r.x0, d = r.z1 - r.z0;
    b.place(x, z).box('#f4ead9', 0, HIGH + 0.05, 0, w, 0.04, d, { r: 0, mat: 'glow' });
    const across = Math.max(1, Math.round(w / 5)), deep = Math.max(1, Math.round(d / 5));
    for (let i = 0; i < across; i++) for (let k = 0; k < deep; k++) {
      const lx = ((i + 0.5) / across - 0.5) * w, lz = ((k + 0.5) / deep - 0.5) * d;
      b.tube(WHITE, lx, HIGH - 0.03, lz, 0.27, 0.08, { n: 28 }).tube(r.id === 'games' ? '#ffd0f0' : '#fff3c4', lx, HIGH - 0.05, lz, 0.21, 0.03, { mat: 'glow', n: 28 });
    }
  }
  // a flat roof with a deep edge
  b.place(0, -1).box('#c96f4a', 0, HIGH + 0.09, 0, 24.9, 0.2, 14.9, { r: 0.05 });
  b.place(15.4, -3.6).box('#c96f4a', 0, HIGH + 0.09, 0, 7.0, 0.2, 9.7, { r: 0.05 });
  b.finish(group);
  for (const m of group.children) { m.castShadow = false; m.receiveShadow = false; }

  const plain = (geometry, material) => { const m = new T.Mesh(geometry, material); group.add(m); return m; };
  plain(new T.CircleGeometry(150, 48).rotateX(-PI / 2), new T.MeshStandardMaterial({ color: '#8cc65c', roughness: 1 })).position.y = -0.09;
  const hill = new T.SphereGeometry(1, 24, 12), greens = ['#7fbf5a', '#93cd68', '#6fb155'].map((color) => new T.MeshStandardMaterial({ color, roughness: 1 }));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2 + rand() * 0.2, r = 72 + rand() * 30, m = plain(hill, greens[i % 3]);
    m.position.set(Math.sin(a) * r, -2, Math.cos(a) * r);
    m.scale.set(16 + rand() * 12, 7 + rand() * 8, 16);
  }
  const wood = new Builder();
  for (let i = 0; i < 44; i++) { const a = (i / 44) * PI * 2, r = 31 + rand() * 24; wood.place(3.7 + Math.sin(a) * r, 1.5 + Math.cos(a) * r, rand() * 6); tree(wood, 1.1 + rand() * 0.7); }
  wood.finish(group);
  for (const m of group.children) m.castShadow = false;

  const dome = new T.SphereGeometry(140, 24, 16), p = dome.attributes.position, colours = new Float32Array(p.count * 3), c = new T.Color();
  for (let i = 0; i < p.count; i++) c.set('#e6f4f4').lerp(new T.Color('#62b8ea'), Math.min(1, Math.max(0, p.getY(i) / 95))).toArray(colours, i * 3);
  dome.setAttribute('color', new T.BufferAttribute(colours, 3));
  plain(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, toneMapped: false, fog: false }));
  const cloud = new T.MeshBasicMaterial({ color: '#ffffff', fog: false, toneMapped: false }), puff = new T.SphereGeometry(1, 14, 10);
  for (let i = 0; i < 9; i++) for (let k = 0; k < 4; k++) {
    const a = i * 0.7, m = plain(puff, cloud);
    m.position.set(Math.sin(a) * 105 + (k - 1.5) * 5 * Math.cos(a), 38 + (i % 3) * 9 + (k % 2) * 1.5, Math.cos(a) * 105 - (k - 1.5) * 5 * Math.sin(a));
    m.scale.set(4.6 - Math.abs(k - 1.5), 2.6 - Math.abs(k - 1.5) * 0.6, 4.6 - Math.abs(k - 1.5));
  }
  group.visible = false;
  scene.add(group);
  return group;
}

// Double doors, each half on its own hinge. Returns a function per door: 0 is shut, 1 is open.
function doors(scene, b) {
  return DOORS.map(({ id, x, z, width }) => {
    const [main, panel] = id === 'front' ? ['#1f8a8a', '#2ba3a0'] : ['#e8b04f', '#f6cf6d'];
    b.place(x, z);
    for (const s of [-1, 1]) b.box(WHITE, s * (width / 2 + 0.05), 0, 0, 0.13, 2.15, 0.28, { r: 0.02 });
    b.box(WHITE, 0, 2.1, 0, width + 0.23, 0.14, 0.3, { r: 0.02 });
    const halves = [-1, 1].map((s) => {
      const w = width / 2 - 0.015, d = new Builder().place(0, 0), mid = (-s * w) / 2;
      d.box(main, mid, 0.03, 0, w, 2.05, 0.07, { r: 0.015, mat: 'shiny' });
      for (const f of [-1, 1]) {
        d.box(panel, mid, 0.2, f * 0.03, w - 0.2, 0.7, 0.03, { r: 0.012 });
        d.box(WHITE, mid, 1.08, f * 0.028, w - 0.18, 0.84, 0.03, { r: 0.012 }).box('#bfe6f5', mid, 1.13, f * 0.034, w - 0.28, 0.74, 0.03, { r: 0, mat: 'shiny' });
        d.box(WHITE, mid, 1.13, f * 0.04, 0.03, 0.74, 0.03, { r: 0 }).box(WHITE, mid, 1.48, f * 0.04, w - 0.28, 0.03, 0.03, { r: 0 });
        d.ball('#f3c64b', -s * (w - 0.07), 0.98, f * 0.075, 0.042, { mat: 'shiny' });
      }
      const half = d.finish(new T.Group());
      half.position.set(x + (s * width) / 2, 0, z);
      scene.add(half);
      return [half, -s];
    });
    return (open) => { const a = open * open * (3 - 2 * open) * 1.62; for (const [half, way] of halves) half.rotation.y = way * a; };
  });
}

// Things that hang on the tall walls.
const DECOR = {
  north(b) {
    b.place(0, -7.87);
    const frame = (x, y, w, h, col, art) => { b.box(DARKWOOD, x, y, 0, w, h, 0.05); b.box(col, x, y + 0.06, 0.03, w - 0.12, h - 0.12, 0.02, { r: 0 }); art?.(x, y); };
    b.box(STEEL, -9.6, 1.75, 0.2, 1.0, 0.24, 0.5, { mat: 'shiny' }).box(STEEL, -9.6, 1.95, 0.05, 0.42, 0.8, 0.28, { mat: 'shiny' }); // cooker hood
    for (const [x, w] of [[-6.4, 1.1]]) b.box('#f7f1e2', x, 2.0, 0.18, w, 0.6, 0.36).box('#d8b06a', x, 2.08, 0.38, 0.04, 0.16, 0.03);
    frame(5.0, 1.45, 0.75, 0.95, '#ffd866', (x, y) => { b.box('#e4572e', x, y + 0.2, 0.05, 0.36, 0.36, 0.01, { r: 0, rz: 0.78 }); });
    b.box(INK, 2.05, 2.38, 0.02, 0.9, 0.24, 0.05).box('#ff6b4a', 2.05, 2.44, 0.05, 0.7, 0.12, 0.01, { mat: 'glow', r: 0 });
    // game room: a neon sign and the dartboard
    const neon = (col, x, y, w, h, rz = 0) => b.box(col, x, y, 0.05, w, h, 0.04, { mat: 'glow', r: 0.015, rz });
    const letters = { P: ['l', 't', 'm', 'ru'], L: ['l', 'b'], A: ['l', 'r', 't', 'm'], Y: ['lu', 'ru', 'm', 'c'] };
    const stroke = { l: [-0.13, 0, 0.045, 0.44], r: [0.13, 0, 0.045, 0.44], lu: [-0.13, 0.22, 0.045, 0.22], ru: [0.13, 0.22, 0.045, 0.22], t: [0, 0.4, 0.3, 0.045], m: [0, 0.2, 0.3, 0.045], b: [0, 0, 0.3, 0.045], c: [0, 0, 0.045, 0.22] };
    b.box('#35276b', 14.6, 1.97, 0.01, 2.3, 0.68, 0.05);
    [...'PLAY'].forEach((c, i) => letters[c].forEach((k) => { const [x, y, w, h] = stroke[k]; neon(['#ff7ab8', '#ffd866', '#6ff0d0', '#8fd3ff'][i], 13.95 + i * 0.43, 2.09 + y, w, h) && x; b.parts.glow.at(-1).translate(x, 0, 0); }));
    b.box('#3b2a52', 17.6, 1.16, 0.0, 0.94, 0.94, 0.05);
    [['#2b2740', 0.42], ['#fff3d6', 0.36], ['#3f9c4a', 0.29], ['#fff3d6', 0.24], ['#e4442e', 0.15], ['#3f9c4a', 0.08], ['#e4442e', 0.04]].forEach(([c, r], i) => b.tube(c, 17.6, 1.62, 0.04 + i * 0.006, r, 0.012, { rx: PI / 2, n: 28 }));
    for (const [x, y] of [[17.68, 1.73], [17.5, 1.6]]) b.tube('#ffd23f', x, y, 0.16, 0.01, 0.14, { rx: PI / 2, n: 6 }).box('#2f6fde', x, y - 0.015, 0.22, 0.035, 0.035, 0.03, { r: 0 });
    b.box('#e6f6f8', 8.25, 1.15, 0.02, 1.8, 1.0, 0.04, { mat: 'shiny' }).box('#bfe3ea', 8.25, 1.2, 0.045, 1.7, 0.9, 0.01, { mat: 'shiny', r: 0 }); // mirror
    for (const x of [7.7, 8.8]) b.ball('#fff3c4', x, 2.3, 0.12, 0.1, { mat: 'glow' });
  },
  west(b) {
    b.place(-11.87, 0, PI / 2);
    const art = (z, y, w, h, bg, marks) => { b.box('#ffffff', -z, y, 0, w, h, 0.05).box(bg, -z, y + 0.07, 0.03, w - 0.14, h - 0.14, 0.01, { r: 0 }); marks(-z, y + h / 2); };
    art(0.75, 1.5, 0.7, 0.9, '#8fd3db', (x, y) => b.ball('#ffd866', x, y, 0.03, 0.16, { sz: 0.1 }));
    art(4.15, 1.55, 0.6, 0.6, '#f6cf6d', (x, y) => b.ball('#2f6fde', x, y, 0.03, 0.14, { sz: 0.1 }));
    b.ring(WOOD, 4.3, 1.9, 0.02, 0.26, 0.04).tube(WHITE, 4.3, 1.88, 0.0, 0.25, 0.04, { rx: PI / 2 }).box(INK, 4.3, 1.9, 0.05, 0.025, 0.18, 0.01, { r: 0 }).box(INK, 4.24, 1.89, 0.05, 0.13, 0.025, 0.01, { r: 0 });
    for (let i = 0; i < 5; i++) b.tube(['#e4572e', '#c3cbd6', '#e8b04f', '#c3cbd6', '#4c9a4a'][i], 6.65 + i * 0.22, 1.7, 0.08, 0.07, 0.04, { rx: PI / 2 }).box(INK, 6.65 + i * 0.22, 1.4, 0.06, 0.03, 0.28, 0.03);
  },
};

// ---- furniture: each is drawn facing +z, around its own middle ----

const legs = (b, col, w, d, h, t = 0.07) => { for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(col, (x * (w - t * 2)) / 2, 0, (z * (d - t * 2)) / 2, t, h, t, { r: 0.015 }); };
const pot = (b, col, r, h) => b.tube(col, 0, 0, 0, r * 0.72, h, { top: r }).tube(col, 0, h - 0.05, 0, r * 1.08, 0.07).tube('#5b3a28', 0, h - 0.01, 0, r * 0.9, 0.035);
const books = (b, x0, x1, y, z, h) => {
  const cols = ['#e4572e', '#2f6fde', '#f2a541', '#fffaf2', '#1f9e8f', '#8e4fc6', '#d6437a', '#6b8f2a'];
  for (let x = x0; x < x1 - 0.05;) {
    const w = 0.035 + rand() * 0.035;
    if (rand() > 0.12) b.box(cols[Math.floor(rand() * 8)], x + w / 2, y, z, w * 0.94, h * (0.68 + rand() * 0.3), 0.2, { r: 0 });
    x += w;
  }
};

const MAKE = {
  desk(b, { scene, screens }, i) {
    b.box(PALEWOOD, 0, 0.7, 0, 1.68, 0.055, 0.84, { r: 0.02 });
    legs(b, WHITE, 1.6, 0.76, 0.7, 0.06);
    b.box(WHITE, 0.56, 0.26, 0.02, 0.42, 0.44, 0.6).box('#d5dae4', 0.56, 0.47, 0.33, 0.36, 0.18, 0.02).box('#d5dae4', 0.56, 0.29, 0.33, 0.36, 0.15, 0.02);
    b.box('#8d99b3', 0, 0.4, -0.38, 1.4, 0.3, 0.02);
    // monitor, keyboard, mouse
    b.tube(INK, 0, 0.755, -0.2, 0.13, 0.02).box(INK, 0, 0.76, -0.22, 0.05, 0.14, 0.04).box(INK, 0, 0.86, -0.2, 0.78, 0.48, 0.045, { r: 0.02, mat: 'shiny' });
    b.box('#565d78', 0, 1.0, -0.235, 0.2, 0.2, 0.03);
    b.box('#f3f4f8', -0.03, 0.756, 0.16, 0.48, 0.022, 0.16, { r: 0.01 }).box('#b9c0d0', -0.03, 0.775, 0.16, 0.44, 0.008, 0.12, { r: 0 }).box('#f3f4f8', 0.34, 0.756, 0.17, 0.07, 0.025, 0.1, { r: 0.012 });
    const kind = i % 4;
    if (kind === 0) b.tube('#e4572e', -0.62, 0.755, 0.1, 0.05, 0.1).tube('#4a2b1a', -0.62, 0.852, 0.1, 0.042, 0.006);
    if (kind === 1) b.box('#f2a541', -0.6, 0.755, -0.05, 0.24, 0.035, 0.18, { ry: 0.2 }).box('#2f6fde', -0.6, 0.79, -0.05, 0.22, 0.035, 0.17, { ry: -0.1 }).box('#ffd866', 0.55, 0.756, 0.02, 0.11, 0.012, 0.11, { ry: 0.3 });
    if (kind === 2) { b.tube('#f3f0e8', -0.62, 0.755, -0.12, 0.065, 0.1, { top: 0.08 }); for (let k = 0; k < 6; k++) b.ball('#4fae5a', -0.62 + Math.cos(k) * 0.05, 0.91 + (k % 3) * 0.03, -0.12 + Math.sin(k) * 0.05, 0.045, { sy: 1.5, n: 8 }); }
    if (kind === 3) b.tube('#f2a541', 0.62, 0.755, -0.22, 0.08, 0.02).tube('#f2a541', 0.62, 0.77, -0.22, 0.014, 0.3).tube('#f2a541', 0.56, 1.05, -0.18, 0.1, 0.1, { top: 0.04, rz: -0.5 });
    const face = new T.Mesh(SCREEN, screenOff);
    face.applyMatrix4(b.at.clone().multiply(new T.Matrix4().makeTranslation(0, 1.1, -0.174)));
    scene.add(face);
    screens[i] = face;
    face.userData.on = screenOn[i % 3];
  },
  officeChair(b, _, i) {
    const col = ['#e4572e', '#f2a541', '#2ba3a0', '#8e4fc6', '#d6437a'][i % 5];
    for (let k = 0; k < 5; k++) b.box(INK, Math.sin(k * 1.257) * 0.14, 0.04, Math.cos(k * 1.257) * 0.14, 0.05, 0.04, 0.3, { ry: k * 1.257 });
    b.tube('#7f879c', 0, 0.06, 0, 0.035, 0.34).box(col, 0, 0.38, 0, 0.5, 0.1, 0.48, { r: 0.045 });
    b.box(INK, 0, 0.42, -0.26, 0.07, 0.24, 0.04).box(col, 0, 0.58, -0.27, 0.46, 0.44, 0.08, { r: 0.038, rx: -0.08 });
  },
  bookshelf(b, _, i) {
    b.box(DARKWOOD, 0, 0, -0.2, 1.28, 2.2, 0.04).box(WOOD, -0.62, 0, 0, 0.05, 2.25, 0.42).box(WOOD, 0.62, 0, 0, 0.05, 2.25, 0.42);
    for (let s = 0; s < 6; s++) b.box(WOOD, 0, 0.02 + s * 0.44, 0, 1.24, 0.04, 0.42, { r: 0.01 });
    for (let s = 0; s < 5; s++) {
      const gap = (s * 2 + i) % 4 === 0;
      books(b, gap ? -0.2 : -0.58, 0.58, 0.06 + s * 0.44, 0.02, 0.37);
      if (gap) { if (s % 2) b.ball('#5aa7d8', -0.4, 0.24 + s * 0.44, 0.05, 0.12, { mat: 'shiny' }).tube(INK, -0.4, 0.06 + s * 0.44, 0.05, 0.08, 0.05); else b.box('#f2a541', -0.4, 0.06 + s * 0.44, 0.03, 0.26, 0.22, 0.24); }
    }
  },
  whiteboard(b) {
    b.box('#c9cfdb', 0, 0.95, 0, 3.7, 1.35, 0.06, { r: 0.03 }).box('#fdfefe', 0, 1.02, 0.035, 3.54, 1.2, 0.01, { r: 0, flat: true }).box('#c9cfdb', 0, 0.92, 0.09, 3.0, 0.03, 0.14);
    const m = (col, x, y, w, h, rz = 0) => b.box(col, x, y, 0.045, w, h, 0.008, { r: 0, rz, flat: true });
    for (let i = 0; i < 4; i++) m('#33405c', -1.25 - (i % 2) * 0.06, 1.95 - i * 0.16, 0.7 - (i % 3) * 0.12, 0.035);
    m('#e4572e', -0.25, 1.72, 0.42, 0.26); m('#1f9e8f', 0.6, 1.72, 0.42, 0.26); m('#f2a541', 0.18, 1.18, 0.42, 0.26);
    m(INK, 0.17, 1.83, 0.42, 0.025); m(INK, 0.17, 1.46, 0.025, 0.37);
    [['#ffe27a', 1.2, 1.8], ['#ffb3a1', 1.48, 1.84], ['#a9e3c6', 1.22, 1.5], ['#bcd2ff', 1.5, 1.52], ['#ffe27a', 1.35, 1.2]].forEach(([c, x, y], i) => m(c, x, y, 0.2, 0.2, (i % 3 - 1) * 0.08));
    [['#e4572e', -0.6], ['#2f6fde', -0.4], ['#1f9e8f', -0.2]].forEach(([c, x]) => b.box(c, x, 0.95, 0.1, 0.14, 0.03, 0.03));
  },
  serverRack(b, { scene, live }, i) {
    b.box('#6b7fb5', 0, 0, -0.02, 0.98, 1.56, 0.68, { r: 0.04 }).box('#54669a', 0, 1.555, -0.02, 0.84, 0.02, 0.54, { r: 0.008 });
    for (const x of [-0.22, 0.22]) { b.tube('#2a3350', x, 1.57, -0.02, 0.16, 0.012); for (let k = 0; k < 3; k++) b.box('#8fa3d8', x, 1.58, -0.02, 0.3, 0.01, 0.03, { r: 0, ry: k * 1.047 }); }
    for (let k = 0; k < 5; k++) b.box('#54669a', 0, 1.1 + k * 0.08, -0.362, 0.7, 0.035, 0.01, { r: 0 });
    b.tube(['#e4572e', '#ffd23f', '#5dcf9a', '#ef6f8e'][i], 0.36, 1.45, -0.26, 0.022, 0.32, { n: 8 }).box('#2a3350', 0, 0.06, 0.315, 0.92, 1.42, 0.02, { r: 0 });
    for (let u = 0; u < 7; u++) {
      b.box(u % 4 === 3 ? '#4a587f' : '#3a4569', 0, 0.12 + u * 0.195, 0.33, 0.86, 0.16, 0.04, { r: 0.01 });
      b.box('#1c2238', 0.12, 0.17 + u * 0.195, 0.352, 0.5, 0.05, 0.01, { r: 0 });
    }
    const lamps = new T.InstancedMesh(new T.BoxGeometry(0.035, 0.035, 0.02), new T.MeshBasicMaterial({ toneMapped: false }), 21);
    const m = new T.Matrix4(), on = new T.Color('#5dffa8'), amber = new T.Color('#ffc14d'), off = new T.Color('#24523f');
    for (let k = 0; k < 21; k++) lamps.setMatrixAt(k, m.makeTranslation(-0.36 + (k % 3) * 0.065, 0.2 + Math.floor(k / 3) * 0.195, 0.355));
    lamps.applyMatrix4(b.at);
    scene.add(lamps);
    live.push((t, house) => {
      const speed = house.busyRacks ? 7 : 1.2;
      for (let k = 0; k < 21; k++) lamps.setColorAt(k, Math.sin(Math.floor(t * speed) * (k + 3) * 1.7 + i * 5) > 0.1 ? (k % 7 ? on : amber) : off);
      lamps.instanceColor.needsUpdate = true;
    });
  },
  beanbag(b, _, col) { b.ball(col, 0, 0.24, 0, 0.44, { sy: 0.62 }).ball(col, 0, 0.42, -0.22, 0.32, { sy: 0.85, sz: 0.7 }); },
  phoneBar(b) {
    b.box(PALEWOOD, 0, 0.62, 0, 4.2, 0.05, 0.34).box('#2ba3a0', 0, 0, 0, 4.0, 0.62, 0.22);
    b.ball('#5aa7d8', -1.75, 0.88, 0, 0.17, { mat: 'shiny' }).ball('#4fae5a', -1.71, 0.92, 0.04, 0.15).tube(WOOD, -1.75, 0.67, 0, 0.1, 0.04);
    b.box(WHITE, 1.7, 0.67, 0, 0.36, 0.07, 0.2).tube(INK, 1.58, 0.72, -0.05, 0.012, 0.28).tube(INK, 1.82, 0.72, -0.05, 0.012, 0.28).box('#5dffa8', 1.7, 0.69, 0.105, 0.05, 0.02, 0.01, { mat: 'glow', r: 0 });
    b.box('#e4572e', -0.55, 0.67, 0, 0.3, 0.09, 0.2, { mat: 'shiny' }).box('#e4572e', -0.55, 0.78, 0, 0.36, 0.06, 0.09, { mat: 'shiny' });
    b.box('#ffd866', 0.55, 0.67, 0, 0.26, 0.03, 0.2, { ry: 0.3 }).tube('#fffaf2', 0.95, 0.67, 0.02, 0.05, 0.1);
  },
  plant(b, _, size) {
    pot(b, ['#e4793e', '#fffaf2', '#4f8fe0'][Math.floor(rand() * 3)], 0.2, 0.34);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, lean = 0.25 + (i % 3) * 0.2, h = size * (0.5 + (i % 4) * 0.1);
      b.tube('#3f8a45', Math.sin(a) * lean * 0.22, 0.32, Math.cos(a) * lean * 0.22, 0.014, h * 0.7, { rx: Math.cos(a) * lean, rz: -Math.sin(a) * lean, n: 6 });
      b.ball(i % 2 ? '#4fae5a' : '#3c9450', Math.sin(a) * lean * h * 0.75, 0.32 + h * 0.72, Math.cos(a) * lean * h * 0.75, 0.17, { sx: 0.55, sy: 1.35, sz: 0.3, ry: a, rx: lean * 0.6, n: 10 });
    }
  },

  counter(b) {
    const front = '#3f8f86';
    b.box('#2f6f68', 0, 0, 0, 4.7, 0.1, 0.55).box(front, 0, 0.1, 0, 4.7, 0.76, 0.6, { r: 0.01 });
    b.box('#fbf3e4', 0, 0.86, 0.01, 4.74, 0.06, 0.66, { r: 0.02, mat: 'shiny' });
    for (let i = 0; i < 6; i++) if (i !== 3 && i !== 2) b.box('#4aa399', -2.0 + i * 0.8, 0.16, 0.3, 0.7, 0.62, 0.03).box('#f3c64b', -2.0 + i * 0.8, 0.66, 0.33, 0.22, 0.03, 0.03, { mat: 'shiny' });
    // oven and hob
    b.box('#e9edf2', -0.05, 0.1, 0.02, 0.9, 0.79, 0.62, { mat: 'shiny' }).box(INK, -0.05, 0.22, 0.335, 0.66, 0.36, 0.02, { mat: 'shiny' }).box('#ff9f4a', -0.05, 0.28, 0.347, 0.5, 0.2, 0.005, { mat: 'glow', r: 0 }).box(STEEL, -0.05, 0.63, 0.37, 0.66, 0.03, 0.03, { mat: 'shiny' });
    for (let i = 0; i < 4; i++) b.tube(INK, -0.32 + i * 0.18, 0.77, 0.34, 0.025, 0.03, { rx: PI / 2, n: 10 });
    b.box(INK, -0.05, 0.92, 0, 0.8, 0.015, 0.5, { r: 0 });
    b.tube('#e4572e', -0.24, 0.935, -0.08, 0.15, 0.16, { mat: 'shiny' }).tube('#fbe3b0', -0.24, 1.09, -0.08, 0.13, 0.01).tube('#3b3f52', 0.16, 0.935, 0.08, 0.14, 0.04).box('#3b3f52', 0.36, 0.95, 0.14, 0.24, 0.025, 0.04, { ry: -0.3 });
    b.ball('#fff', 0.14, 0.975, 0.07, 0.07, { sy: 0.2 }).ball('#ffc933', 0.14, 0.985, 0.07, 0.032, { sy: 0.6 });
    // sink, chopping board, coffee machine
    b.box('#9aa5b5', -1.4, 0.91, 0.02, 0.62, 0.02, 0.42, { mat: 'shiny' }).box('#6d788c', -1.4, 0.922, 0.02, 0.52, 0.005, 0.32, { r: 0 }).tube(STEEL, -1.4, 0.92, -0.24, 0.022, 0.26, { mat: 'shiny' }).box(STEEL, -1.4, 1.16, -0.15, 0.035, 0.035, 0.2, { mat: 'shiny' });
    b.box(WOOD, 0.95, 0.92, 0.05, 0.5, 0.03, 0.32).ball('#e4442e', 0.85, 0.99, 0.02, 0.055).ball('#e4442e', 1.0, 0.985, 0.1, 0.05).box('#7cc04f', 1.08, 0.95, 0.0, 0.14, 0.04, 0.06, { ry: 0.5 });
    b.box('#d6402f', 1.8, 0.92, -0.05, 0.36, 0.42, 0.34, { mat: 'shiny', r: 0.05 }).box(INK, 1.8, 0.98, 0.12, 0.24, 0.17, 0.06).tube(WHITE, 1.8, 0.99, 0.13, 0.045, 0.08).box(STEEL, 1.8, 1.34, -0.05, 0.3, 0.03, 0.28);
    for (let i = 0; i < 3; i++) b.tube(['#f2a541', '#fffaf2', '#8fd3db'][i], 2.1 + (i % 2) * 0.1, 0.92, -0.18 + i * 0.14, 0.045, 0.1);
    b.box('#d9efe9', 0, 0.92, -0.31, 4.7, 0.14, 0.02, { r: 0 });
  },
  fridge(b) {
    b.box('#f6e2b8', 0, 0.04, 0, 0.95, 1.85, 0.76, { r: 0.07, mat: 'shiny' }).box('#d9c190', 0, 1.24, 0.375, 0.93, 0.018, 0.02, { r: 0 });
    b.box(STEEL, -0.36, 1.36, 0.4, 0.04, 0.36, 0.05, { mat: 'shiny' }).box(STEEL, -0.36, 0.72, 0.4, 0.04, 0.42, 0.05, { mat: 'shiny' });
    b.box('#ffffff', 0.12, 1.42, 0.385, 0.24, 0.28, 0.01, { r: 0, rz: 0.06 }).ball('#e4572e', 0.12, 1.7, 0.39, 0.025).box('#ffd866', 0.28, 0.86, 0.385, 0.13, 0.13, 0.01, { r: 0, rz: -0.1 }).box('#8fd3db', 0.1, 0.98, 0.385, 0.13, 0.13, 0.01, { r: 0, rz: 0.12 });
    b.box(WOOD, 0, 1.89, 0, 0.5, 0.2, 0.36).ball('#e4442e', -0.12, 2.1, 0, 0.09).ball('#f2a541', 0.06, 2.1, 0.05, 0.09).ball('#9ccc4a', 0.0, 2.1, -0.1, 0.09);
  },
  sideCounter(b) {
    b.box('#3f8f86', 0, 0, 0, 2.4, 0.86, 0.55, { r: 0.01 }).box('#fbf3e4', 0, 0.86, 0.01, 2.44, 0.06, 0.62, { r: 0.02, mat: 'shiny' });
    for (const x of [-0.8, 0, 0.8]) b.box('#4aa399', x, 0.14, 0.28, 0.72, 0.64, 0.03).box('#f3c64b', x, 0.66, 0.31, 0.22, 0.03, 0.03, { mat: 'shiny' });
    b.box('#e9edf2', 0.75, 0.92, 0, 0.62, 0.34, 0.42, { mat: 'shiny' }).box(INK, 0.68, 0.97, 0.212, 0.4, 0.24, 0.01, { mat: 'shiny' });
    b.box('#f0803c', -0.1, 0.92, 0, 0.34, 0.22, 0.2, { mat: 'shiny', r: 0.05 }).box('#c98d55', -0.1, 1.08, 0, 0.24, 0.12, 0.05, { r: 0.02 });
    b.tube('#4f8fe0', -0.8, 0.92, 0, 0.12, 0.05, { top: 0.2 }).ball('#ffc933', -0.84, 1.02, 0, 0.08).ball('#e4442e', -0.72, 1.02, 0.04, 0.08).ball('#9ccc4a', -0.78, 1.03, -0.08, 0.08);
  },
  diningTable(b) {
    b.box(WOOD, 0, 0.7, 0, 2.3, 0.07, 1.15, { r: 0.035 });
    legs(b, WOOD, 2.1, 0.95, 0.7, 0.1);
    b.box('#fff3dc', 0, 0.772, 0, 0.5, 0.008, 1.14, { r: 0 }).box('#e4572e', -0.2, 0.774, 0, 0.03, 0.008, 1.14, { r: 0 }).box('#e4572e', 0.2, 0.774, 0, 0.03, 0.008, 1.14, { r: 0 });
    for (const x of [-0.6, 0.6]) for (const z of [-0.33, 0.33]) b.tube('#ffffff', x, 0.77, z, 0.15, 0.02).tube('#8fd3db', x, 0.785, z, 0.1, 0.012).tube('#cfeeff', x + 0.24, 0.77, z - 0.05, 0.04, 0.12, { mat: 'glass' });
    b.tube('#e9d8f7', 0, 0.78, 0, 0.07, 0.2, { top: 0.05 });
    for (let i = 0; i < 6; i++) b.tube(LEAF, Math.cos(i) * 0.05, 0.96, Math.sin(i) * 0.05, 0.008, 0.18, { n: 5 }).ball(['#ef6f8e', '#ffd866', '#ffffff'][i % 3], Math.cos(i) * 0.09, 1.15 + (i % 2) * 0.05, Math.sin(i) * 0.09, 0.055, { n: 10 });
  },
  chair(b) {
    legs(b, DARKWOOD, 0.46, 0.46, 0.44, 0.05);
    b.box(WOOD, 0, 0.42, 0, 0.48, 0.05, 0.46).box('#e4572e', 0, 0.46, 0.01, 0.42, 0.05, 0.4, { r: 0.024 });
    for (const x of [-0.2, 0.2]) b.box(DARKWOOD, x, 0.44, -0.21, 0.05, 0.55, 0.05);
    b.box(WOOD, 0, 0.82, -0.21, 0.46, 0.14, 0.05).box(WOOD, 0, 0.64, -0.21, 0.4, 0.07, 0.04);
  },

  rug(b) {
    b.box('#1f6f78', 0, 0.012, 0, 3.7, 0.02, 4.2, { r: 0.01 }).box('#f6e2b8', 0, 0.016, 0, 3.4, 0.022, 3.9, { r: 0.01 }).box('#e4793e', 0, 0.02, 0, 3.1, 0.024, 3.6, { r: 0.01 }).box('#f6e2b8', 0, 0.024, 0, 2.4, 0.026, 2.9, { r: 0.01 }).box('#1f6f78', 0, 0.028, 0, 2.2, 0.028, 2.7, { r: 0.01 });
    for (let i = 0; i < 17; i++) for (const s of [-1, 1]) b.box('#f6e2b8', -1.75 + i * 0.219, 0.012, s * 2.15, 0.05, 0.015, 0.14, { r: 0 });
  },
  runner(b) {
    b.box('#b23a48', 0, 0.012, 0, 1.3, 0.02, 4.3, { r: 0.01 }).box('#f6cf6d', 0, 0.016, 0, 1.12, 0.022, 4.1, { r: 0.01 }).box('#b23a48', 0, 0.02, 0, 1.02, 0.024, 4.0, { r: 0.01 });
    for (let i = 0; i < 6; i++) b.box('#f6cf6d', 0, 0.024, -1.6 + i * 0.64, 0.3, 0.026, 0.3, { r: 0, ry: 0.785 }).box('#1f6f78', 0, 0.028, -1.6 + i * 0.64, 0.16, 0.026, 0.16, { r: 0, ry: 0.785 });
  },
  tv(b, { scene, live }) {
    b.box(DARKWOOD, 0, 0.08, 0, 2.7, 0.42, 0.5, { r: 0.03 }).box(PALEWOOD, 0, 0.5, 0, 2.76, 0.05, 0.54);
    for (const x of [-0.88, 0, 0.88]) b.box(WOOD, x, 0.14, 0.25, 0.82, 0.3, 0.02).ball('#f3c64b', x, 0.3, 0.275, 0.02);
    b.box(INK, 0, 0.55, 0, 0.7, 0.03, 0.26).box(INK, 0, 0.56, -0.02, 0.14, 0.12, 0.05).box(INK, 0, 0.66, 0, 2.1, 1.2, 0.07, { r: 0.03, mat: 'shiny' });
    b.box(INK, -1.2, 0.55, 0.05, 0.2, 0.5, 0.2).tube('#565d78', -1.2, 0.78, 0.15, 0.06, 0.02, { rx: PI / 2 }).box(INK, 1.2, 0.55, 0.05, 0.2, 0.5, 0.2).tube('#565d78', 1.2, 0.78, 0.15, 0.06, 0.02, { rx: PI / 2 });
    b.box('#f3f4f8', 0.62, 0.55, 0.16, 0.3, 0.05, 0.16);
    const [map, draw] = television();
    const face = new T.Mesh(new T.PlaneGeometry(2.0, 1.1), new T.MeshBasicMaterial({ map, toneMapped: false }));
    face.applyMatrix4(b.at.clone().multiply(new T.Matrix4().makeTranslation(0, 1.26, 0.042)));
    scene.add(face);
    let last = -1;
    live.push((t) => { if (t - last > 0.1) { last = t; draw(t); } });
  },
  sofa(b, _, seats) {
    const w = seats * 0.82 + 0.4, c = '#2f8f83', d = '#27786e';
    for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) for (const z of [-0.36, 0.36]) b.tube(DARKWOOD, x, 0, z, 0.03, 0.12);
    b.box(d, 0, 0.1, 0, w - 0.08, 0.24, 0.92, { r: 0.05 }).box(c, 0, 0.2, -0.36, w - 0.1, 0.72, 0.26, { r: 0.11 });
    for (const s of [-1, 1]) b.box(c, s * (w / 2 - 0.12), 0.12, 0.02, 0.24, 0.52, 0.94, { r: 0.1 });
    for (let i = 0; i < seats; i++) b.box('#37a094', (i - (seats - 1) / 2) * 0.82, 0.3, 0.08, 0.8, 0.17, 0.74, { r: 0.07 }).box('#37a094', (i - (seats - 1) / 2) * 0.82, 0.5, -0.2, 0.76, 0.44, 0.18, { r: 0.08, rx: -0.12 });
    b.box('#ffd866', -w / 2 + 0.36, 0.5, -0.05, 0.36, 0.36, 0.12, { r: 0.055, rx: -0.3, rz: 0.2 });
    if (seats > 2) b.box('#ef6f8e', w / 2 - 0.36, 0.5, -0.05, 0.36, 0.36, 0.12, { r: 0.055, rx: -0.3, rz: -0.25 });
  },
  armchair(b) {
    const c = '#f2a541', d = '#d98a26';
    b.box(d, 0, 0.08, 0, 0.96, 0.26, 0.9, { r: 0.05 }).box(c, 0, 0.2, -0.34, 0.98, 0.78, 0.26, { r: 0.11 }).box(c, -0.42, 0.12, 0.04, 0.22, 0.5, 0.88, { r: 0.09 }).box(c, 0.42, 0.12, 0.04, 0.22, 0.5, 0.88, { r: 0.09 }).box('#f8b95e', 0, 0.3, 0.08, 0.62, 0.17, 0.72, { r: 0.07 });
  },
  coffeeTable(b) {
    b.box(PALEWOOD, 0, 0.36, 0, 0.85, 0.06, 1.5, { r: 0.028 });
    legs(b, DARKWOOD, 0.7, 1.3, 0.36, 0.06);
    b.box('#e4572e', 0.1, 0.42, 0.35, 0.3, 0.03, 0.22, { ry: 0.4 }).box('#2f6fde', 0.08, 0.45, 0.35, 0.26, 0.03, 0.2, { ry: 0.1 }).tube('#fffaf2', -0.15, 0.42, -0.1, 0.05, 0.09).box(INK, 0.2, 0.42, -0.1, 0.07, 0.025, 0.2, { ry: 0.3 });
    b.tube('#d6402f', 0, 0.42, -0.45, 0.11, 0.09, { top: 0.17 }); for (let i = 0; i < 9; i++) b.ball('#fff0c2', Math.cos(i * 2.4) * 0.09, 0.53 + (i % 3) * 0.02, -0.45 + Math.sin(i * 2.4) * 0.09, 0.045, { n: 7 });
  },
  floorLamp(b) { b.tube(INK, 0, 0, 0, 0.17, 0.04).tube(INK, 0, 0.03, 0, 0.02, 1.45).tube('#ffe2a0', 0, 1.42, 0, 0.26, 0.34, { top: 0.16, mat: 'glow' }); },
  recordPlayer(b, { scene, live }) {
    b.box(WOOD, 0, 0.12, 0, 1.45, 0.5, 0.46).box('#fbf3e4', -0.36, 0.17, 0.235, 0.66, 0.4, 0.015);
    for (const x of [-0.6, 0.6]) for (const z of [-0.16, 0.16]) b.tube(DARKWOOD, x, 0, z, 0.025, 0.12);
    books(b, 0.04, 0.68, 0.17, 0.12, 0.36);
    b.box('#e4572e', -0.3, 0.62, 0, 0.5, 0.09, 0.4, { mat: 'shiny' }).box(STEEL, -0.12, 0.73, 0.02, 0.02, 0.02, 0.24, { ry: 0.4 });
    b.tube('#4c9a4a', 0.45, 0.62, 0, 0.09, 0.14, { top: 0.11 }); for (let i = 0; i < 5; i++) b.ball('#4fae5a', 0.45 + Math.cos(i * 1.3) * 0.08, 0.86, Math.sin(i * 1.3) * 0.08, 0.08, { sy: 1.4, n: 8 });
    const disc = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.012, 28), [new T.MeshStandardMaterial({ color: INK, roughness: 0.3 }), new T.MeshStandardMaterial({ color: INK, roughness: 0.3 }), new T.MeshStandardMaterial({ color: INK })]);
    const label = new T.Mesh(new T.BoxGeometry(0.09, 0.014, 0.06), new T.MeshStandardMaterial({ color: '#ffd866' }));
    disc.add(label);
    disc.applyMatrix4(b.at.clone().multiply(new T.Matrix4().makeTranslation(-0.34, 0.72, 0)));
    scene.add(disc);
    live.push((t) => { disc.rotation.y = -t * 3.4; });
  },
  fishTank(b, { scene, live }) {
    b.box(DARKWOOD, 0, 0, 0, 1.05, 0.62, 0.5).box(WOOD, -0.25, 0.08, 0.25, 0.46, 0.46, 0.02).box(WOOD, 0.25, 0.08, 0.25, 0.46, 0.46, 0.02);
    b.box(INK, 0, 0.62, 0, 1.02, 0.04, 0.46).box('#f6d99a', 0, 0.66, 0, 0.96, 0.06, 0.4, { r: 0 }).box('#6fd0f0', 0, 0.7, 0, 0.96, 0.42, 0.4, { r: 0, mat: 'glass' }).box(INK, 0, 1.12, 0, 1.02, 0.06, 0.46);
    for (let i = 0; i < 4; i++) b.ball('#3c9450', -0.34 + i * 0.07, 0.8, -0.08, 0.035, { sy: 3.4, n: 8 }); b.ball('#ef6f8e', 0.3, 0.74, 0.02, 0.07);
    for (let i = 0; i < 3; i++) {
      const fish = new T.Group(), m = new T.MeshStandardMaterial({ color: ['#ff7a2e', '#ffd84a', '#f04f7a'][i], roughness: 0.4 });
      const body = new T.Mesh(new T.SphereGeometry(0.045, 10, 8), m), tail = new T.Mesh(new T.ConeGeometry(0.035, 0.06, 6), m);
      body.scale.set(1.5, 0.9, 0.5); tail.rotation.z = -PI / 2; tail.position.x = -0.08; fish.add(body, tail);
      const base = b.at.clone(); scene.add(fish);
      live.push((t) => {
        const a = t * (0.5 + i * 0.17) + i * 2;
        fish.position.set(Math.sin(a) * 0.34, 0.86 + i * 0.09 + Math.sin(a * 2.3) * 0.02, Math.cos(a) * 0.1).applyMatrix4(base);
        fish.rotation.y = PI / 2 + (Math.cos(a) > 0 ? 0 : PI);
      });
    }
  },
  piano(b) {
    b.box(DARKWOOD, 0, 0, -0.12, 1.65, 1.2, 0.36, { mat: 'shiny' }).box(DARKWOOD, 0, 0.62, 0.17, 1.65, 0.12, 0.34, { mat: 'shiny' }).box(WHITE, 0, 0.74, 0.2, 1.45, 0.025, 0.2, { r: 0 });
    for (let i = 0; i < 17; i++) if (![2, 6, 9, 13, 16].includes(i)) b.box(INK, -0.68 + i * 0.085, 0.76, 0.15, 0.035, 0.02, 0.12, { r: 0 });
    b.box('#fffdf5', 0, 0.86, 0.09, 0.44, 0.3, 0.015, { rx: -0.15, r: 0 }).box(DARKWOOD, -0.72, 0, 0.26, 0.08, 0.62, 0.08).box(DARKWOOD, 0.72, 0, 0.26, 0.08, 0.62, 0.08);
    b.box('#8fd3db', -0.55, 1.2, -0.1, 0.22, 0.26, 0.03, { rx: -0.2 }).tube('#f2a541', 0.55, 1.2, -0.12, 0.06, 0.14, { top: 0.08 });
  },
  shoeRack(b) {
    b.box(PALEWOOD, 0, 0.36, 0, 1.55, 0.05, 0.4).box(PALEWOOD, 0, 0.1, 0, 1.55, 0.04, 0.4).box(PALEWOOD, -0.75, 0, 0, 0.05, 0.4, 0.4).box(PALEWOOD, 0.75, 0, 0, 0.05, 0.4, 0.4).box('#ef6f8e', 0, 0.4, 0, 1.4, 0.07, 0.36, { r: 0.03 });
    ['#e4572e', '#2f6fde', '#f2a541', '#fffaf2'].forEach((c, i) => { for (const s of [-0.06, 0.06]) b.box(c, -0.54 + i * 0.36 + s, 0.14, 0.04, 0.09, 0.1, 0.25, { r: 0.04 }); });
  },

  bed(b, _, col) { // head end is away from +z after turning, so it is drawn along z
    b.box(WOOD, 0, 0.1, 0, 1.12, 0.24, 2.08, { r: 0.04 }).box(WOOD, 0, 0, -1.0, 1.16, 1.0, 0.1, { r: 0.045 }).box(WOOD, 0, 0, 1.0, 1.16, 0.55, 0.08, { r: 0.035 });
    b.box('#fffdf8', 0, 0.32, 0, 1.04, 0.2, 1.92, { r: 0.07 }).box('#ffffff', 0, 0.5, -0.7, 0.8, 0.14, 0.42, { r: 0.065 });
    b.box(col, 0, 0.36, 0.33, 1.12, 0.2, 1.26, { r: 0.08 }).box('#fffdf8', 0, 0.5, -0.26, 1.13, 0.075, 0.24, { r: 0.035 });
    for (let i = 0; i < 3; i++) b.box('#fffdf8', 0, 0.545, 0.1 + i * 0.34, 1.06, 0.022, 0.07, { r: 0.008 });
  },
  nightstand(b) {
    b.box(WOOD, 0, 0.06, 0, 0.46, 0.46, 0.44).box(PALEWOOD, 0, 0.3, 0.22, 0.38, 0.16, 0.02).box(PALEWOOD, 0, 0.1, 0.22, 0.38, 0.16, 0.02).ball('#f3c64b', 0, 0.38, 0.24, 0.02).ball('#f3c64b', 0, 0.18, 0.24, 0.02);
    b.tube('#ef6f8e', 0, 0.52, -0.04, 0.08, 0.14, { top: 0.04 }).tube('#ffe2a0', 0, 0.66, -0.04, 0.15, 0.2, { top: 0.09, mat: 'glow' }).box('#2f6fde', 0.1, 0.52, 0.14, 0.14, 0.03, 0.1);
  },
  wardrobe(b) {
    b.box(WHITE, 0, 0.05, 0, 1.65, 1.9, 0.6, { r: 0.03 });
    for (const s of [-1, 1]) b.box('#f1e4d0', s * 0.41, 0.14, 0.3, 0.76, 1.72, 0.03, { r: 0.012 }).box('#e2d0b4', s * 0.41, 1.02, 0.32, 0.56, 0.7, 0.012, { r: 0 }).box('#e2d0b4', s * 0.41, 0.24, 0.32, 0.56, 0.62, 0.012, { r: 0 }).ball('#f3c64b', s * 0.09, 0.95, 0.34, 0.035);
    b.box('#c98d55', -0.35, 1.95, 0, 0.6, 0.24, 0.42).box('#8fd3db', 0.4, 1.95, 0, 0.5, 0.18, 0.4);
  },
  roundRug(b, _, col) { b.tube(col, 0, 0.012, 0, 1.15, 0.022, { n: 40 }).tube('#f2a541', 0, 0.016, 0, 0.85, 0.024, { n: 40 }).tube(col, 0, 0.02, 0, 0.68, 0.026, { n: 40 }); },
  toys(b) {
    b.box('#e4572e', 0, 0.01, 0, 0.2, 0.2, 0.2, { ry: 0.3 }).box('#2f6fde', 0.24, 0.01, 0.06, 0.2, 0.2, 0.2, { ry: -0.2 }).box('#ffd866', 0.12, 0.21, 0.03, 0.2, 0.2, 0.2, { ry: 0.6 });
    b.ball('#c98d55', -0.55, 0.17, 0, 0.17).ball('#c98d55', -0.55, 0.42, 0.02, 0.14).ball('#c98d55', -0.65, 0.54, 0, 0.05).ball('#c98d55', -0.45, 0.54, 0, 0.05).ball('#f3dcb8', -0.55, 0.39, 0.14, 0.06).ball(INK, -0.55, 0.41, 0.195, 0.018).ball('#c98d55', -0.66, 0.08, 0.14, 0.08).ball('#c98d55', -0.44, 0.08, 0.14, 0.08);
  },
  guitar(b) { b.tube('#d9772e', 0, 0.02, 0, 0.2, 0.09, { rx: -1.35, mat: 'shiny' }).ball('#d9772e', 0, 0.26, 0, 0.21, { sz: 0.3, mat: 'shiny' }).ball('#d9772e', 0, 0.52, -0.05, 0.16, { sz: 0.35, mat: 'shiny' }).tube(INK, 0, 0.4, 0.045, 0.06, 0.012, { rx: PI / 2 - 0.2 }).box(DARKWOOD, 0, 0.6, -0.08, 0.06, 0.6, 0.035, { rx: -0.15 }).box(INK, 0, 1.16, -0.16, 0.1, 0.14, 0.03, { rx: -0.15 }); },

  sinks(b) {
    b.box('#4f9fb0', 0, 0.12, 0, 1.96, 0.66, 0.52).box('#ffffff', 0, 0.78, 0.01, 2.0, 0.07, 0.6, { r: 0.03, mat: 'shiny' });
    for (const x of [-0.72, -0.24, 0.24, 0.72]) b.box('#66b4c4', x, 0.18, 0.26, 0.42, 0.52, 0.02).ball('#f3c64b', x, 0.6, 0.285, 0.022);
    for (const x of [-0.45, 0.45]) b.tube('#dcecf0', x, 0.85, 0.02, 0.22, 0.01, { mat: 'shiny' }).tube('#a9c4cc', x, 0.856, 0.02, 0.17, 0.008).tube(STEEL, x, 0.85, -0.2, 0.02, 0.16, { mat: 'shiny' }).box(STEEL, x, 0.99, -0.13, 0.03, 0.03, 0.16, { mat: 'shiny' });
    b.tube('#ef6f8e', 0, 0.85, -0.08, 0.045, 0.1).box('#ffd866', 0.02, 0.9, -0.08, 0.018, 0.14, 0.018, { rz: 0.2 }).box('#4c9a4a', -0.02, 0.9, -0.08, 0.018, 0.14, 0.018, { rz: -0.2 }).box('#f2a541', -0.88, 0.85, 0, 0.1, 0.05, 0.14);
  },
  bathtub(b) {
    b.box('#ffffff', 0, 0.06, 0, 2.1, 0.52, 0.92, { r: 0.16, mat: 'shiny' }).box('#e6f3f6', 0, 0.56, 0, 2.14, 0.07, 0.96, { r: 0.034, mat: 'shiny' }).box('#a6e0ee', 0, 0.6, 0, 1.84, 0.035, 0.7, { r: 0.015, mat: 'shiny' });
    for (let i = 0; i < 26; i++) b.ball('#ffffff', -0.8 + rand() * 1.5, 0.64, -0.26 + rand() * 0.52, 0.05 + rand() * 0.07, { n: 9 });
    b.ball('#ffd23f', 0.55, 0.72, 0.12, 0.085, { sy: 0.8 }).ball('#ffd23f', 0.6, 0.83, 0.13, 0.055).ball('#f0803c', 0.655, 0.825, 0.135, 0.022);
    b.tube(STEEL, -0.95, 0.6, -0.3, 0.025, 1.4, { mat: 'shiny' }).box(STEEL, -0.8, 1.96, -0.3, 0.34, 0.035, 0.035, { mat: 'shiny' }).tube(STEEL, -0.64, 1.9, -0.3, 0.1, 0.05, { mat: 'shiny' });
  },
  toilet(b) { b.box('#ffffff', 0, 0.36, -0.28, 0.44, 0.4, 0.2, { r: 0.05, mat: 'shiny' }).tube('#ffffff', 0, 0, 0.02, 0.14, 0.36, { top: 0.2, mat: 'shiny' }).tube('#f0f7f8', 0, 0.36, 0.06, 0.24, 0.05, { mat: 'shiny' }).tube('#e6c39a', 0, 0.41, 0.06, 0.235, 0.025).box(STEEL, 0, 0.77, -0.28, 0.1, 0.02, 0.06, { mat: 'shiny' }); },
  screen(b) { b.box('#fffaf2', 0, 0, 0, 1.5, 1.15, 0.07).box('#e8b04f', 0, 1.14, 0, 1.54, 0.05, 0.1); },
  washer(b) {
    for (const x of [-0.36, 0.38]) b.box('#f7f9fb', x, 0.02, 0, 0.7, 0.88, 0.64, { r: 0.04, mat: 'shiny' }).ring(STEEL, x, 0.44, 0.325, 0.2, 0.03, { mat: 'shiny' }).tube('#3b5a73', x, 0.43, 0.31, 0.19, 0.02, { rx: PI / 2, mat: 'shiny' }).box('#d5dee6', x, 0.76, 0.325, 0.6, 0.09, 0.01).tube('#4f8fe0', x + 0.2, 0.795, 0.33, 0.03, 0.02, { rx: PI / 2 });
    b.box('#e2b27c', 0.36, 0.9, 0, 0.5, 0.2, 0.4).ball('#ef6f8e', 0.26, 1.1, 0, 0.13, { sy: 0.7 }).ball('#4f8fe0', 0.45, 1.1, 0.05, 0.13, { sy: 0.7 }).ball('#ffffff', 0.38, 1.13, -0.08, 0.12, { sy: 0.7 }).box('#2f9ad6', -0.4, 0.9, -0.1, 0.2, 0.26, 0.12);
  },
  bathMat(b) { b.box('#ef6f8e', 0, 0.012, 0, 1.1, 0.035, 0.6, { r: 0.017 }).box('#f9b3c4', 0, 0.02, 0, 0.9, 0.035, 0.42, { r: 0.017 }); },


  // game room
  arcade(b, { scene, live }, i) {
    const [side, trim] = [['#e4427d', '#ffd866'], ['#2b7de0', '#7df0ff'], ['#f08a2c', '#fff0a8'], ['#1fa88a', '#c8ffe6']][i];
    for (const s of [-1, 1]) b.box(side, s * 0.41, 0, -0.08, 0.06, 1.9, 0.7, { r: 0.02, mat: 'shiny' }).box(side, s * 0.41, 0, 0.2, 0.06, 0.98, 0.42, { r: 0.02, mat: 'shiny' }).box(trim, s * 0.445, 0.3, -0.08, 0.012, 1.3, 0.05, { r: 0, mat: 'glow' });
    b.box('#2b2740', 0, 0, -0.05, 0.78, 0.86, 0.72).box('#2b2740', 0, 0.86, -0.25, 0.78, 1.0, 0.32);
    b.box('#3d3660', 0, 0.84, 0.2, 0.78, 0.07, 0.42, { rx: 0.14 }).box(side, 0, 1.62, -0.02, 0.78, 0.26, 0.4, { r: 0.03, mat: 'shiny' }).box(trim, 0, 1.67, 0.185, 0.66, 0.16, 0.012, { r: 0, mat: 'glow' });
    b.tube(STEEL, -0.2, 0.91, 0.2, 0.012, 0.11).ball('#e4442e', -0.2, 1.04, 0.2, 0.04, { mat: 'shiny' });
    ['#ffd23f', '#5dcf9a', '#ff7ab8', '#8fd3ff'].forEach((c, k) => b.tube(c, 0.06 + (k % 2) * 0.12, 0.905, 0.14 + (k >> 1) * 0.12, 0.035, 0.03, { rx: 0.14, mat: 'shiny' }));
    b.box('#4b4470', 0, 0.3, 0.315, 0.34, 0.36, 0.02).box('#ffb52e', -0.07, 0.5, 0.33, 0.05, 0.08, 0.01, { mat: 'glow', r: 0 }).box('#ffb52e', 0.07, 0.5, 0.33, 0.05, 0.08, 0.01, { mat: 'glow', r: 0 });
    const [map, draw] = arcadeGame(i);
    const face = new T.Mesh(new T.PlaneGeometry(0.7, 0.62), new T.MeshBasicMaterial({ map, toneMapped: false }));
    face.applyMatrix4(b.at.clone().multiply(new T.Matrix4().makeRotationX(-0.16).setPosition(0, 1.28, -0.03)));
    scene.add(face);
    let last = -1;
    live.push((t) => { if (t - last > 0.09) { last = t; draw(t + i * 3); } });
  },
  poolTable(b) {
    b.at.elements[13] = -0.17; // the height that suits people this size
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.tube(DARKWOOD, x * 1.05, 0, z * 0.5, 0.06, 0.6, { top: 0.1 });
    b.box(WOOD, 0, 0.5, 0, 2.6, 0.24, 1.45, { r: 0.06, mat: 'shiny' }).box('#1f9c74', 0, 0.72, 0, 2.3, 0.04, 1.15, { r: 0, flat: true });
    for (const s of [-1, 1]) b.box(WOOD, 0, 0.72, s * 0.655, 2.6, 0.09, 0.14, { mat: 'shiny' }).box(WOOD, s * 1.23, 0.72, 0, 0.14, 0.09, 1.45, { mat: 'shiny' }).box('#18805f', 0, 0.74, s * 0.565, 2.2, 0.05, 0.05).box('#18805f', s * 1.14, 0.74, 0, 0.05, 0.05, 1.05);
    for (const x of [-1.13, 0, 1.13]) for (const z of [-0.56, 0.56]) b.tube(INK, x, 0.745, z, 0.075, 0.075);
    const cols = ['#ffd23f', '#2f6fde', '#e4442e', '#8e4fc6', '#f0803c', '#1f9e5f', '#8a2f3a', '#2b2740', '#ffd23f', '#5aa7d8'];
    let n = 0;
    for (let row = 0; row < 4; row++) for (let k = 0; k <= row; k++) b.ball(cols[n++], 0.4 + row * 0.105, 0.81, (k - row / 2) * 0.12, 0.055, { mat: 'shiny', n: 12 });
    b.ball('#ffffff', -0.6, 0.81, 0.05, 0.055, { mat: 'shiny', n: 12 }).box('#4f8fe0', 0.85, 0.81, 0.66, 0.07, 0.06, 0.07);
  },
  footballTable(b, { scene, live }) {
    for (const x of [-0.6, 0.6]) for (const z of [-0.28, 0.28]) b.box(INK, x, 0, z, 0.09, 0.62, 0.09);
    b.box('#e4572e', 0, 0.58, 0, 1.5, 0.12, 0.8, { mat: 'shiny' }).box('#4bb35a', 0, 0.69, 0, 1.4, 0.02, 0.7, { r: 0, flat: true }).box(WHITE, 0, 0.7, 0, 0.02, 0.015, 0.7, { r: 0 }).ring(WHITE, 0, 0.712, 0, 0.12, 0.008, { rx: PI / 2 });
    for (const s of [-1, 1]) b.box('#e4572e', 0, 0.68, s * 0.38, 1.5, 0.2, 0.05, { mat: 'shiny' }).box('#e4572e', s * 0.73, 0.68, 0, 0.05, 0.2, 0.8, { mat: 'shiny' }).box(INK, s * 0.7, 0.7, 0, 0.02, 0.12, 0.24, { r: 0 });
    const rods = [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].map((x, i) => {
      const r = new Builder().place(0, 0), own = i % 2 ? 1 : -1;
      r.tube(STEEL, 0, -0.6, 0, 0.012, 1.2, { rx: PI / 2, mat: 'shiny', n: 8 });
      r.parts.shiny.at(-1).translate(0, 0.6, 0).translate(0, 0, 0);
      r.parts.shiny.at(-1).computeBoundingBox();
      const box = r.parts.shiny.at(-1).boundingBox;
      r.parts.shiny.at(-1).translate(0, -(box.min.y + box.max.y) / 2, -(box.min.z + box.max.z) / 2);
      r.box(INK, 0, -0.025, own * 0.6, 0.05, 0.05, 0.12);
      for (let k = 0; k < (i % 5 ? 3 : 1); k++) { const z = i % 5 ? (k - 1) * 0.2 : 0; r.box(own > 0 ? '#2f6fde' : '#ffd23f', 0, -0.11, z, 0.05, 0.15, 0.07).ball('#f0bd96', 0, 0.07, z, 0.035, { n: 8 }); }
      const rod = r.finish(new T.Group());
      rod.position.set(b.at.elements[12] + x, 0.86, b.at.elements[14]);
      scene.add(rod);
      return rod;
    });
    const ball = new T.Mesh(new T.SphereGeometry(0.03, 10, 8), new T.MeshStandardMaterial({ color: '#ffffff' }));
    ball.position.set(b.at.elements[12], 0.735, b.at.elements[14]);
    scene.add(ball);
    const [x0, z0] = [ball.position.x, ball.position.z];
    let clock = 0, last = 0;
    live.push((t, house) => {
      if (house.playing?.has('football')) clock += Math.min(t - last, 0.1); // stops when nobody is playing
      last = t;
      rods.forEach((r, i) => { r.rotation.z = Math.sin(clock * (5 + i) + i) * 0.7; r.position.z = z0 + Math.sin(clock * 1.7 + i * 2) * 0.05; });
      ball.position.set(x0 + Math.sin(clock * 2.3) * 0.6, 0.735, z0 + Math.sin(clock * 3.7) * 0.28);
    });
  },
  clawMachine(b, { scene, live }) {
    b.box('#ff5f9e', 0, 0, 0, 1.0, 0.8, 0.9, { r: 0.05, mat: 'shiny' }).box('#ff5f9e', 0, 1.72, 0, 1.0, 0.26, 0.9, { r: 0.05, mat: 'shiny' }).box('#fff0a8', 0, 1.77, 0.455, 0.8, 0.15, 0.012, { mat: 'glow', r: 0 });
    for (const x of [-0.46, 0.46]) for (const z of [-0.41, 0.41]) b.box('#ffd23f', x, 0.78, z, 0.06, 0.96, 0.06);
    b.box('#cfeeff', 0, 0.8, 0, 0.9, 0.93, 0.8, { mat: 'glass', r: 0 }).box('#3d3660', -0.24, 0.72, 0.5, 0.42, 0.07, 0.2, { rx: 0.15 }).tube(STEEL, -0.3, 0.78, 0.5, 0.01, 0.1).ball('#2f6fde', -0.3, 0.9, 0.5, 0.035, { mat: 'shiny' }).tube('#5dcf9a', -0.14, 0.785, 0.5, 0.035, 0.03).box(INK, 0.24, 0.2, 0.452, 0.34, 0.32, 0.01, { r: 0 });
    const cols = ['#ffd23f', '#8fd3ff', '#c08cf0', '#5dcf9a', '#ff8f70', '#ffffff'];
    for (let i = 0; i < 22; i++) { const x = (rand() - 0.5) * 0.7, z = (rand() - 0.5) * 0.6, y = 0.88 + rand() * 0.14, c = cols[i % 6]; b.ball(c, x, y, z, 0.1, { n: 10 }); for (const s of [-1, 1]) b.ball(c, x + s * 0.07, y + 0.08, z, 0.035, { n: 7 }).ball(INK, x + s * 0.035, y + 0.02, z + 0.092, 0.012, { n: 6 }); }
    const c = new Builder().place(0, 0);
    c.tube(STEEL, 0, 0, 0, 0.012, 0.5, { mat: 'shiny' }).tube(STEEL, 0, -0.05, 0, 0.05, 0.07, { mat: 'shiny' });
    for (let k = 0; k < 3; k++) c.box(STEEL, Math.sin(k * 2.09) * 0.06, -0.16, Math.cos(k * 2.09) * 0.06, 0.02, 0.13, 0.02, { rx: -Math.cos(k * 2.09) * 0.35, rz: Math.sin(k * 2.09) * 0.35, mat: 'shiny' });
    const claw = c.finish(new T.Group()), [x, z] = [b.at.elements[12], b.at.elements[14]];
    claw.position.set(x, 1.4, z); scene.add(claw);
    let clock = 0, last = 0;
    live.push((t, house) => { if (house.playing?.has('claw')) clock += Math.min(t - last, 0.1); last = t; claw.position.set(x + Math.sin(clock * 0.9) * 0.22, 1.4 - Math.max(0, Math.sin(clock * 0.7)) ** 6 * 0.24, z + Math.cos(clock * 0.6) * 0.25); });
  },
  jukebox(b) {
    b.box(WOOD, 0, 0, 0, 0.95, 1.05, 0.5, { r: 0.05, mat: 'shiny' }).tube(WOOD, 0, 0.8, 0, 0.475, 0.5, { rx: PI / 2, n: 32, mat: 'shiny' });
    [['#ff7ab8', 0.43], ['#ffd866', 0.36], ['#6ff0d0', 0.29]].forEach(([c, r]) => { b.ring(c, 0, 1.05, 0.25, r, 0.022, { mat: 'glow' }); for (const s of [-1, 1]) b.box(c, s * r, 0.35, 0.25, 0.044, 0.7, 0.04, { mat: 'glow', r: 0.015 }); });
    b.box('#fff3d6', 0, 0.78, 0.255, 0.46, 0.24, 0.02, { r: 0 }).box('#3b2a52', 0, 0.36, 0.255, 0.48, 0.36, 0.02, { r: 0 }).tube(INK, 0, 1.1, 0.26, 0.17, 0.02, { rx: PI / 2 }).tube('#e4442e', 0, 1.1, 0.27, 0.055, 0.02, { rx: PI / 2 });
    for (let i = 0; i < 5; i++) b.box(STEEL, 0, 0.4 + i * 0.065, 0.27, 0.42, 0.02, 0.01, { r: 0, mat: 'shiny' }).box(['#e4572e', '#2f6fde'][i % 2], -0.16 + i * 0.08, 0.85, 0.27, 0.05, 0.1, 0.01, { r: 0 });
  },
  popcornCart(b) {
    b.box('#e4442e', 0, 0.22, 0, 0.8, 0.6, 0.5, { mat: 'shiny' }).box('#e4442e', 0, 1.42, 0, 0.86, 0.12, 0.56, { mat: 'shiny' }).box('#ffd866', 0, 1.54, 0, 0.6, 0.16, 0.06).box('#cfeeff', 0, 0.82, 0, 0.74, 0.6, 0.46, { mat: 'glass', r: 0 });
    for (const x of [-0.38, 0.38]) { for (const z of [-0.22, 0.22]) b.box('#ffd23f', x, 0.82, z, 0.04, 0.6, 0.04); b.ring(INK, x * 1.12, 0.2, 0, 0.18, 0.025, { ry: PI / 2 }); for (let k = 0; k < 3; k++) b.box('#ffd23f', x * 1.12, 0.185, 0, 0.02, 0.03, 0.34, { r: 0, rx: k * 1.05 }); }
    for (let i = 0; i < 4; i++) b.box(WHITE, -0.3 + i * 0.2, 0.26, 0.252, 0.08, 0.5, 0.01, { r: 0 });
    for (let i = 0; i < 40; i++) b.ball(i % 3 ? '#fff6d8' : '#ffe08a', (rand() - 0.5) * 0.62, 0.86 + rand() * 0.24, (rand() - 0.5) * 0.36, 0.045, { n: 7 });
  },

  tree(b, _, s) { tree(b, s); },
  appleTree(b, _, s) { tree(b, s, '#e4442e'); },
  pond(b, { scene, live }) {
    const rock = ['#b7b3ad', '#a39e98', '#c9c5be'];
    for (let i = 0; i < 26; i++) { const a = (i / 26) * PI * 2; b.ball(rock[i % 3], Math.cos(a) * 2.15, 0.04, Math.sin(a) * 1.35, 0.2 + rand() * 0.09, { sy: 0.65, n: 9 }); }
    b.tube('#3f93ad', 0, -0.015, 0, 1, 0.02, { n: 40 }); // under the water, replaced below by the surface
    b.parts.solid.at(-1).applyMatrix4(b.at.clone().invert()).scale(2.15, 1, 1.35).applyMatrix4(b.at);
    for (const [x, z, r] of [[-0.9, 0.4, 0.26], [-0.45, 0.65, 0.2], [1.1, -0.4, 0.27], [0.8, 0.55, 0.18]]) b.tube('#57b05a', x, 0.045, z, r, 0.018, { n: 18 });
    for (const [x, z] of [[-0.9, 0.4], [1.1, -0.4]]) for (let i = 0; i < 6; i++) b.ball('#f9a8c0', x + Math.cos(i * 1.05) * 0.07, 0.11, z + Math.sin(i * 1.05) * 0.07, 0.06, { sy: 1.2, sx: 0.7, n: 8 });
    for (let i = 0; i < 7; i++) b.tube('#5f9a3f', -1.85 + rand() * 0.4, 0, -0.75 + rand() * 0.5, 0.015, 0.7 + rand() * 0.4, { n: 5 }).tube(DARKWOOD, -1.85 + rand() * 0.4, 0.62, -0.75 + rand() * 0.5, 0.035, 0.2, { n: 8 });
    const water = new T.Mesh(new T.CircleGeometry(1, 48).rotateX(-PI / 2).scale(2.12, 1, 1.32), new T.MeshStandardMaterial({ color: '#5cc3da', roughness: 0.12, transparent: true, opacity: 0.72 }));
    water.applyMatrix4(b.at); water.position.y = 0.035; water.receiveShadow = true; scene.add(water);
    for (let i = 0; i < 3; i++) {
      const ring = new T.Mesh(new T.RingGeometry(0.94, 1, 40).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }));
      ring.position.set(b.at.elements[12] + [-0.2, 0.5, 0.1][i], 0.05, b.at.elements[14] + [-0.3, 0.1, 0.6][i]); scene.add(ring);
      live.push((t) => { const k = (t * 0.28 + i / 3) % 1; ring.scale.setScalar(0.05 + k * 0.6); ring.material.opacity = 0.5 * (1 - k); });
    }
    const duck = new T.Group(), bd = new Builder();
    bd.ball('#fffdf5', 0, 0.09, 0, 0.17, { sz: 1.4, sy: 0.8 }).ball('#fffdf5', 0, 0.16, -0.2, 0.08).ball('#3f8a5a', 0, 0.28, 0.17, 0.095).ball('#f2a02e', 0, 0.265, 0.27, 0.045, { sy: 0.5, sz: 1.4 }).ball(INK, 0.06, 0.31, 0.23, 0.014).ball(INK, -0.06, 0.31, 0.23, 0.014);
    bd.finish(duck); scene.add(duck);
    const [px, pz] = [b.at.elements[12], b.at.elements[14]];
    live.push((t) => { const a = t * 0.22; duck.position.set(px + Math.cos(a) * 1.2, 0.03 + Math.sin(t * 2) * 0.008, pz + Math.sin(a) * 0.6); duck.rotation.y = Math.atan2(-Math.sin(a) * 1.2, Math.cos(a) * 0.6); });
  },
  gardenBench(b) {
    for (const x of [-0.8, 0.8]) b.box(INK, x, 0, 0.18, 0.06, 0.44, 0.06).box(INK, x, 0, -0.2, 0.06, 0.95, 0.06, { rx: -0.08 }).box(INK, x, 0.62, 0, 0.06, 0.04, 0.46);
    for (let i = 0; i < 4; i++) b.box('#d98a4f', 0, 0.43, -0.16 + i * 0.12, 1.9, 0.04, 0.1);
    for (let i = 0; i < 3; i++) b.box('#d98a4f', 0, 0.58 + i * 0.14, -0.23 - i * 0.012, 1.9, 0.1, 0.035);
  },
  vegPatch(b) {
    b.box(WOOD, 0, 0, 0, 3.0, 0.24, 4.2, { r: 0.03 }).box('#5e3b27', 0, 0.12, 0, 2.8, 0.15, 4.0, { r: 0.02 });
    for (let row = 0; row < 5; row++) {
      const x = -1.1 + row * 0.55;
      b.box('#6e4730', x, 0.24, 0, 0.3, 0.07, 3.8, { r: 0.034 });
      for (let i = 0; i < 7; i++) {
        const z = -1.65 + i * 0.55;
        if (row === 0) b.ball('#7ac25a', x, 0.38, z, 0.17, { sy: 0.75, n: 10 }).ball('#a5d977', x, 0.45, z, 0.11, { n: 10 });
        if (row === 1) { b.tube('#f0803c', x, 0.27, z, 0.05, 0.07); for (let k = 0; k < 3; k++) b.tube('#57a845', x, 0.32, z, 0.012, 0.24, { rz: (k - 1) * 0.35, n: 5 }); }
        if (row === 2) { b.tube('#8a6a44', x, 0.27, z, 0.013, 0.8, { n: 5 }).ball('#4c9a4a', x, 0.62, z, 0.14, { sy: 1.7, n: 9 }); for (let k = 0; k < 4; k++) b.ball('#e4442e', x + Math.cos(k * 1.7) * 0.13, 0.5 + k * 0.11, z + Math.sin(k * 1.7) * 0.13, 0.05, { n: 8, mat: 'shiny' }); }
        if (row === 3 && i % 2 === 0) b.ball('#f0893a', x, 0.41, z, 0.19, { sy: 0.78, n: 12 }).tube('#57803a', x, 0.53, z, 0.025, 0.09, { n: 6 });
        if (row === 4) b.tube('#5f9a3f', x, 0.27, z, 0.02, 0.95, { n: 6 }).ball('#ffc933', x, 1.25, z, 0.15, { sz: 0.3, rx: -0.3, n: 12 }).ball('#74442a', x, 1.26, z + 0.035, 0.075, { sz: 0.4, rx: -0.3, n: 10 });
      }
    }
  },
  hammock(b) {
    for (const s of [-1, 1]) b.tube(WOOD, s * 1.65, 0, 0, 0.07, 1.5).ball(WOOD, s * 1.65, 1.52, 0, 0.09).box('#f3ead7', s * 1.38, 0.98, 0, 0.6, 0.02, 0.02, { rz: s * 0.72 });
    for (let i = 0; i < 12; i++) { const x = -1.15 + i * 0.209, y = 0.55 + (x / 1.15) ** 2 * 0.24; b.box(['#ef6f8e', '#fff6e6', '#4fc0c0', '#fff6e6'][i % 4], x, y, 0, 0.225, 0.045, 0.8, { r: 0.02, rz: x * 0.38 }); }
    b.box('#ffd866', 0.95, 0.74, 0, 0.3, 0.12, 0.46, { r: 0.055, rz: 0.4 });
  },
  picnicTable(b) {
    b.box('#d98a4f', 0, 0.7, 0, 1.9, 0.06, 0.95).box('#ffffff', 0, 0.762, 0, 1.0, 0.012, 0.96, { r: 0 });
    for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) if ((i + k) % 2) b.box('#e4572e', -0.4 + i * 0.2, 0.772, -0.384 + k * 0.192, 0.2, 0.006, 0.192, { r: 0 });
    for (const x of [-0.7, 0.7]) b.box(WOOD, x, 0, 0, 0.09, 0.7, 0.7).box(WOOD, x, 0.36, 0, 0.08, 0.07, 1.9);
    for (const z of [-0.95, 0.95]) b.box('#d98a4f', 0, 0.42, z, 1.9, 0.06, 0.34);
    b.tube('#fffaf2', 0, 0.76, 0, 0.03, 1.75);
    for (let i = 0; i < 12; i++) b.tube(i % 2 ? '#fffaf2' : '#2ba3a0', 0, 2.02, 0, 1.5, 0.52, { top: 0.03, n: 3, from: i * PI / 6, sweep: PI / 6 });
    b.ball('#ffd866', 0, 2.56, 0, 0.07).box('#e2b27c', -0.6, 0.77, 0.1, 0.42, 0.22, 0.3).box(DARKWOOD, -0.6, 1.08, 0.1, 0.42, 0.025, 0.03).ball('#e4442e', 0.62, 0.84, 0.1, 0.08).ball('#9ccc4a', 0.72, 0.83, -0.05, 0.08);
  },
  barbecue(b, { scene, live }) {
    b.tube(INK, 0, 0.68, 0, 0.26, 0.2, { top: 0.36, mat: 'shiny' }).tube('#6d788c', 0, 0.88, 0, 0.35, 0.02);
    for (let i = 0; i < 3; i++) b.tube(INK, Math.sin(i * 2.1) * 0.2, 0, Math.cos(i * 2.1) * 0.2, 0.025, 0.72, { rx: -Math.cos(i * 2.1) * 0.12, rz: Math.sin(i * 2.1) * 0.12 });
    for (let i = 0; i < 4; i++) b.box(i % 2 ? '#a5482c' : '#c25a2e', -0.15 + i * 0.1, 0.9, 0.02, 0.055, 0.05, 0.24, { r: 0.025 });
    const [x, z] = [b.at.elements[12], b.at.elements[14]];
    for (let i = 0; i < 5; i++) {
      const puff = new T.Mesh(new T.SphereGeometry(0.13, 10, 8), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }));
      scene.add(puff);
      live.push((t) => { const k = (t * 0.22 + i / 5) % 1; puff.position.set(x + Math.sin(t + i * 2) * 0.12 * k + k * 0.4, 1.0 + k * 1.6, z); puff.scale.setScalar(0.4 + k * 1.3); puff.material.opacity = 0.34 * Math.sin(k * PI); });
    }
  },
  flowerBed(b) {
    const e = b.at.elements, len = Math.abs(e[0]) > 0.5 ? (e[12] < 0 ? 6.5 : 7.5) : 4.2;
    b.box('#c9b79b', 0, 0, 0, len, 0.16, 0.6, { r: 0.05 }).box('#5e3b27', 0, 0.08, 0, len - 0.14, 0.12, 0.46, { r: 0.02 });
    const cols = ['#ef6f8e', '#ffd23f', '#ffffff', '#e4572e', '#b07fe6', '#ff9fb8'];
    for (let i = 0; i < len * 7; i++) {
      const x = -len / 2 + 0.15 + rand() * (len - 0.3), z = (rand() - 0.5) * 0.36, h = 0.16 + rand() * 0.24;
      b.ball(i % 2 ? '#5aa845' : '#4a963c', x, 0.24, z, 0.09, { n: 7 }).tube('#4a963c', x, 0.2, z, 0.012, h, { n: 5 }).ball(cols[Math.floor(rand() * 6)], x, 0.22 + h, z, 0.07 + rand() * 0.02, { sy: 0.7, n: 8 }).ball('#ffb52e', x, 0.265 + h, z, 0.03, { n: 6 });
    }
  },
  garbo(b, { scene, live }) { // a clay pot with holes and a lamp inside, on a rangoli with eight diyas
    const rangoli = [[2.55, '#f7e3bd'], [2.47, '#d81e5b'], [2.36, '#f7e3bd'], [1.12, '#f59a0c'], [1.04, '#fff6e6'], [0.92, '#0f9d8a'], [0.7, '#fff6e6'], [0.62, '#d81e5b']];
    rangoli.forEach(([r, col], i) => b.tube(col, 0, 0.004 + i * 0.003, 0, r, 0.006, { n: 72, flat: true }));
    for (let i = 0; i < 20; i++) { const a = (i / 20) * PI * 2; b.ball(i % 2 ? '#d81e5b' : '#f59a0c', Math.sin(a) * 2.18, 0.012, Math.cos(a) * 2.18, 0.1, { sy: 0.12, sx: 0.55, ry: a }); }
    for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2; b.ball(i % 2 ? '#7b3fc4' : '#ffc62e', Math.sin(a) * 0.81, 0.03, Math.cos(a) * 0.81, 0.07, { sy: 0.12, sx: 0.5, ry: a }); }
    b.box('#c8261c', 0, 0.02, 0, 0.56, 0.16, 0.56, { r: 0.03 }).box('#ffc62e', 0, 0.15, 0, 0.6, 0.04, 0.6, { r: 0.015 });
    const clay = '#c4622d';
    b.tube(clay, 0, 0.19, 0, 0.13, 0.05, { top: 0.17 }).ball(clay, 0, 0.42, 0, 0.25, { sy: 0.86, n: 26 }).tube(clay, 0, 0.6, 0, 0.13, 0.08, { top: 0.12 }).tube('#a44d20', 0, 0.67, 0, 0.17, 0.035);
    for (const [y, r, col] of [[0.55, 0.205, '#fff6e6'], [0.3, 0.215, '#fff6e6'], [0.425, 0.25, '#ffc62e']]) b.ring(col, 0, y, 0, r, 0.009, { rx: PI / 2 });
    const { x, z } = new T.Vector3().setFromMatrixPosition(b.at);
    const lit = new T.Group(), bright = new T.MeshBasicMaterial({ color: '#ffd45c', toneMapped: false });
    const hole = new T.SphereGeometry(0.024, 8, 6), flame = new T.SphereGeometry(0.03, 10, 8).scale(0.75, 1.7, 0.75).translate(0, 0.045, 0), flames = [];
    const add = (g, px, py, pz) => { const m = new T.Mesh(g, bright); m.position.set(px, py, pz); lit.add(m); return m; };
    for (let i = 0; i < 24; i++) { const a = ((i + (i % 2) / 2) / 12) * PI, y = i % 2 ? 0.49 : 0.36; add(hole, Math.sin(a) * 0.236, y, Math.cos(a) * 0.236); }
    flames.push(add(flame, 0, 0.7, 0));
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * PI * 2, dx = Math.sin(a) * 1.08, dz = Math.cos(a) * 1.08;
      b.tube(clay, dx, 0.02, dz, 0.045, 0.045, { top: 0.075, n: 12 });
      flames.push(add(flame, dx, 0.065, dz));
    }
    lit.position.set(x, 0, z);
    scene.add(lit);
    live.push((t, house) => { // the lamps are lit while someone dances
      lit.visible = Boolean(house.playing?.has('garba'));
      flames.forEach((f, i) => f.scale.set(1, 1 + Math.sin(t * 11 + i * 2.3) * 0.12 + Math.sin(t * 17 + i) * 0.08, 1));
    });
  },
  danceFloor(b, { scene, live }) { // for bhangra: a round of phulkari, Punjab's flower embroidery, with the dhol in the middle
    const rounds = [[2.5, '#ffc62e'], [2.42, '#b3174d'], [1.98, '#ffc62e'], [1.92, '#ef6c1a'], [1.3, '#ffc62e'], [1.24, '#b3174d'], [0.72, '#ffc62e'], [0.66, '#16805f']];
    rounds.forEach(([r, col], i) => b.tube(col, 0, 0.004 + i * 0.003, 0, r, 0.006, { n: 72, flat: true }));
    const stitch = (n, r, size, y, cols, turn = 0) => { for (let i = 0; i < n; i++) { const a = ((i + turn) / n) * PI * 2; b.tube(cols[i % cols.length], Math.sin(a) * r, y, Math.cos(a) * r, size, 0.006, { n: 4, ry: a }); } };
    stitch(26, 2.2, 0.17, 0.012, ['#ffc62e', '#ff8fb8']); stitch(26, 2.2, 0.08, 0.017, ['#16805f', '#fff6e6']);
    stitch(18, 1.61, 0.22, 0.018, ['#ffc62e', '#fff6e6']); stitch(18, 1.61, 0.12, 0.023, ['#b3174d', '#16805f']);
    stitch(12, 0.98, 0.18, 0.024, ['#ffc62e', '#ff8fb8']); stitch(12, 0.98, 0.09, 0.029, ['#16805f', '#fff6e6']);
    const spare = dhol(), { x, z } = new T.Vector3().setFromMatrixPosition(b.at);
    spare.position.set(x, 0.2, z);
    spare.rotation.y = 0.5;
    scene.add(spare);
    live.push((t, house) => { spare.visible = !house.playing?.has('dhol'); }); // until someone picks it up
  },
  mailbox(b) { b.box(WHITE, 0, 0, 0, 0.09, 0.95, 0.09).box('#e4572e', 0, 0.92, 0, 0.26, 0.24, 0.42, { r: 0.09, mat: 'shiny' }).box('#ffd866', 0.145, 1.02, -0.02, 0.02, 0.2, 0.03); },
  cat(b) {
    const c = '#f0953f', p = '#fff3df';
    b.ball(c, 0, 0.2, 0, 0.2, { sx: 1.55, sy: 0.75 }).ball(c, 0.3, 0.3, 0.05, 0.145).ball(p, 0.34, 0.26, 0.15, 0.07).ball(INK, 0.29, 0.33, 0.185, 0.013).ball(INK, 0.39, 0.33, 0.175, 0.013);
    for (const s of [-1, 1]) b.tube(c, 0.3 + s * 0.08, 0.39, 0.03, 0.05, 0.1, { top: 0.005, n: 8 });
    for (let i = 0; i < 6; i++) b.ball(c, -0.3 - Math.sin(i * 0.4) * 0.1, 0.12, 0.02 + i * 0.05, 0.05, { n: 8 });
    b.box('#2f6fde', 0, 0.01, 0, 0.95, 0.06, 0.6, { r: 0.03 });
  },
  ball(b) { b.ball('#ffffff', 0, 0.2, 0, 0.2, { n: 20 }); for (let i = 0; i < 6; i++) b.ball('#e4572e', Math.cos(i * 2.1) * 0.13, 0.2 + Math.sin(i * 1.7) * 0.13, Math.sin(i * 2.1) * 0.13, 0.075, { n: 10 }); },
  steppingStones(b) {
    const put = (x, z, r) => b.tube(['#d8cfbf', '#cbc1af', '#e2dacb'][Math.floor(rand() * 3)], x, -0.02, z, r, 0.05, { n: 9, ry: rand() * 3 });
    for (let i = 0; i < 9; i++) for (const s of [-0.42, 0.42]) put(FRONT_DOOR + s + (rand() - 0.5) * 0.1, 8.45 + i * 0.56, 0.36 + rand() * 0.05);
    for (const [x, z] of [[13.6, 2.2], [13.7, 2.95], [13.7, 3.7], [13.6, 4.6], [13.3, 5.5], [12.8, 6.3], [12.1, 7.0], [11.3, 7.6], [10.4, 7.95], [9.5, 8.1], [8.5, 8.2], [7.5, 8.3], [6.5, 8.4], [5.8, 8.5]]) put(x, z, 0.3 + rand() * 0.06);
  },
};

const SCREEN = new T.PlaneGeometry(0.72, 0.42);
const screenOff = new T.MeshStandardMaterial({ color: '#2d3350', roughness: 0.25 });
const screenOn = [0, 1, 2].map((k) => new T.MeshBasicMaterial({ map: screenTexture(k), toneMapped: false }));
export const setScreen = (mesh, on) => { mesh.material = on ? mesh.userData.on : screenOff; };

function tree(b, s, fruit) {
  b.tube('#8a5a38', 0, 0, 0, 0.24 * s, 1.5 * s, { top: 0.15 * s, n: 10 });
  for (let i = 0; i < 4; i++) b.box('#8a5a38', Math.sin(i * 1.6) * 0.22 * s, -0.02, Math.cos(i * 1.6) * 0.22 * s, 0.13 * s, 0.13 * s, 0.34 * s, { ry: i * 1.6, r: 0.04 });
  const blobs = [[0, 2.35, 0, 1.0], [0.72, 1.95, 0.2, 0.68], [-0.68, 2.0, 0.3, 0.7], [0.1, 1.9, 0.72, 0.64], [-0.1, 2.05, -0.7, 0.7], [0.35, 2.95, 0.1, 0.62], [-0.35, 2.8, -0.2, 0.6]];
  blobs.forEach(([x, y, z, r], i) => b.ball(['#5fae4a', '#4f9c42', '#6dbb52', '#57a647'][i % 4], x * s, y * s, z * s, r * s, { n: 14 }));
  if (fruit) for (let i = 0; i < 14; i++) { const [x, y, z, r] = blobs[i % 7], a = i * 2.4; b.ball(fruit, (x + Math.sin(a) * r * 0.8) * s, (y - 0.1 + Math.sin(i) * r * 0.4) * s, (z + Math.cos(a) * r * 0.85) * s, 0.09 * s, { n: 9, mat: 'shiny' }); }
}

// ---- porch, fence, bushes, tufts of grass ----

function garden(scene, b) {
  b.place(-0.75, 7.0);
  for (let i = 0; i < 8; i++) b.box(i % 2 ? '#d39a63' : '#c98f58', 0, -0.03, -0.83 + i * 0.25, 7.6, 0.05, 0.24, { r: 0.01 });
  b.place(FRONT_DOOR, 6.55).box('#7a4a35', 0, 0.02, 0, 1.3, 0.03, 0.6).box('#e8c07a', 0, 0.03, 0, 1.1, 0.03, 0.42);
  b.place(13.6, 1.45).box('#d8cfbf', 0, -0.03, 0, 1.7, 0.05, 1.0);
  for (const x of [-4.35, 2.85]) { b.place(x, 7.75); pot(b, '#e4793e', 0.24, 0.42); for (let i = 0; i < 9; i++) b.ball(i % 3 ? '#4fae5a' : '#ef6f8e', Math.cos(i * 2.4) * 0.17, 0.52 + (i % 3) * 0.1, Math.sin(i * 2.4) * 0.17, 0.12, { n: 9 }); }

  // white picket fence, with a gap at the gate
  b.place(0, 0);
  const { x0, x1, z0, z1 } = GROUND, inset = 0.3;
  const run = (from, to, at, alongX) => {
    const n = Math.max(1, Math.round((to - from) / 0.34)), step = (to - from) / n;
    for (let i = 0; i <= n; i++) {
      const p = from + i * step, post = i % 6 === 0 || i === n, h = post ? 0.86 : 0.7, w = post ? 0.13 : 0.1;
      b.box(WHITE, alongX ? p : at, 0, alongX ? at : p, alongX ? w : 0.05, h, alongX ? 0.05 : w, { r: 0.012 });
      b.ball(WHITE, alongX ? p : at, h, alongX ? at : p, w * 0.52, { n: 7 });
    }
    for (const y of [0.2, 0.5]) b.box(WHITE, alongX ? (from + to) / 2 : at, y, alongX ? at : (from + to) / 2, alongX ? to - from : 0.04, 0.07, alongX ? 0.04 : to - from, { r: 0.01 });
  };
  run(x0 + inset, GATE.x - 0.9, z1 - inset, true); run(GATE.x + 0.9, x1 - inset, z1 - inset, true); run(x0 + inset, x1 - inset, z0 + inset, true);
  run(z0 + inset, z1 - inset, x0 + inset, false); run(z0 + inset, z1 - inset, x1 - inset, false);
  for (const s of [-1, 1]) b.box(WHITE, GATE.x + s * 0.95, 0, z1 - inset, 0.18, 1.15, 0.18).ball('#ffd866', GATE.x + s * 0.95, 1.22, z1 - inset, 0.11);

  // hydrangea bushes along the back and sides
  const bush = (x, z, s, col) => { b.place(x, z); for (let i = 0; i < 5; i++) b.ball(i % 2 ? '#4f9c42' : '#5fae4a', Math.cos(i * 1.26) * 0.34 * s, 0.32 * s, Math.sin(i * 1.26) * 0.34 * s, 0.4 * s, { n: 10 }); b.ball('#69b84f', 0, 0.58 * s, 0, 0.4 * s, { n: 10 }); if (col) for (let i = 0; i < 9; i++) b.ball(col, Math.cos(i * 2.4) * 0.5 * s, (0.4 + (i % 3) * 0.2) * s, Math.sin(i * 2.4) * 0.5 * s, 0.11 * s, { n: 8 }); };
  const blooms = ['#7f9cf0', '#f08fb0', null, '#ffffff', '#b07fe6'];
  for (let i = 0; i < 18; i++) if (Math.abs(-11.6 + i * 1.9 - 8) > 1) bush(-11.6 + i * 1.9, -9.85 + (i % 2) * 0.05, 0.62 + (i % 3) * 0.1, blooms[i % 5]);
  for (const [x, z, s, c] of [[-14, -8.6, 0.7, 1], [-14, -3, 0.75, 0], [-14, 3.4, 0.8, 3], [21.4, 10, 0.75, 1], [21.4, 2.6, 0.65, 0], [21.4, -3.6, 0.7, 4], [5.9, 12.8, 0.55, 3], [-2.15, 12.95, 0.45, 1], [10.5, 12.7, 0.7, 4], [-6.8, 12.9, 0.5, 2]]) bush(x, z, s, blooms[c]);

  // grass tufts and daisies, away from the house and paths
  const spot = () => { for (;;) { const x = x0 + 0.6 + rand() * (x1 - x0 - 1.2), z = z0 + 0.6 + rand() * (z1 - z0 - 1.2); const near = (a, c, e, f) => x > a && x < c && z > e && z < f; if (!near(-12.5, 13.6, -8.4, 8.3) && !near(11.4, 19, -8.4, 1.9) && !near(15.2, 18.8, 1.8, 6.6) && Math.abs(x - GATE.x) > 1.1 && Math.hypot(x - GARBO.x, z - GARBO.z) > 2.65 && Math.hypot(x - DHOL.x, z - DHOL.z) > 2.6 && Math.hypot((x + 9.4) / 2.5, (z - 10.2) / 1.7) > 1 && !near(-1, 13, 7.4, 9.9) && !near(11, 14.4, 0, 8)) return [x, z]; } };
  const scatter = (geometry, colours, n, y, size) => {
    const mesh = new T.InstancedMesh(geometry, new T.MeshStandardMaterial({ roughness: 0.9 }), n), o = new T.Object3D(), c = new T.Color();
    for (let i = 0; i < n; i++) { const [x, z] = spot(); o.position.set(x, y, z); o.rotation.set((rand() - 0.5) * 0.5, rand() * 6, (rand() - 0.5) * 0.5); o.scale.setScalar(size * (0.7 + rand() * 0.7)); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.set(colours[i % colours.length])); }
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  scatter(new T.ConeGeometry(0.035, 0.24, 4).translate(0, 0.1, 0), ['#6bab42', '#7cbd50', '#5d9c3a', '#93cf62'], 1500, -0.02, 1);
  scatter(new T.SphereGeometry(0.06, 7, 5).scale(1, 0.5, 1), ['#ffffff', '#ffe27a', '#ffffff', '#f7a8c0'], 170, 0.12, 0.9);
}
