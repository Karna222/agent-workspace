// Pixel people. Each is drawn from a few rectangles, outlined, and cached.

import { hash } from './office.js';

export const INK = '#231f3a';
export const TEAMS = ['#e4572e', '#2f6fde', '#f2a541', '#8e4fc6', '#1f9e8f', '#d6437a', '#6b8f2a', '#4b5a78'];
const SKIN = ['#f6d3b3', '#e8b48a', '#c98a5e', '#9a6240', '#6d432c'];
const HAIR = ['#2a2230', '#5b3522', '#a8562a', '#e2b04a', '#d9d4cf', '#b23a48', '#3d6f8e'];
const STYLES = 6;
export const SPRITE_W = 20, SPRITE_H = 30; // feet at (10, 28)

export function lookFor(agent) {
  const h = hash(agent.seat + '/look');
  return {
    skin: SKIN[h % SKIN.length],
    hair: HAIR[(h >>> 5) % HAIR.length],
    style: (h >>> 10) % STYLES,
    glasses: (h >>> 15) % 4 === 0,
    shirt: TEAMS[agent.team % TEAMS.length],
    helper: Boolean(agent.lead),
  };
}

const shade = (hex, by) => '#' + [1, 3, 5].map((i) =>
  Math.max(0, Math.min(255, parseInt(hex.slice(i, i + 2), 16) + by)).toString(16).padStart(2, '0')).join('');

const cache = new Map();

/** pose: stand | walk | sit | type | read | phone | mug | wave; dir: down | up | left | right */
export function sprite(look, pose, dir, frame) {
  const key = `${Object.values(look).join()}|${pose}|${dir}|${frame}`;
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = SPRITE_W;
  c.height = SPRITE_H;
  const g = c.getContext('2d');
  const flip = dir === 'left';
  if (flip) { g.translate(SPRITE_W, 0); g.scale(-1, 1); }
  paint(g, look, pose, flip ? 'right' : dir, frame);
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(g);
  cache.set(key, c);
  return c;
}

function paint(g, look, pose, dir, f) {
  const r = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x + 2, y + 5, w, h); };
  const { skin, hair, shirt } = look;
  const dark = shade(shirt, -36);
  const trousers = '#3f4663';
  const shoes = '#2c2438';
  const side = dir === 'right', back = dir === 'up';
  const bob = pose === 'walk' && f % 2 ? 1 : 0;
  const y = pose === 'sit' ? 3 : bob;

  // legs
  if (pose === 'sit') {
    r(trousers, 4, 20, 8, 2); r(shoes, 4, 22, 3, 1); r(shoes, 9, 22, 3, 1);
  } else if (side && pose === 'walk') {
    const s = [0, 2, 0, -2][f];
    r(trousers, 6 - s, 18, 3, 4); r(trousers, 7 + s, 18, 3, 4);
    r(shoes, 6 - s, 22, 4, 1); r(shoes, 7 + s, 22, 4, 1);
  } else {
    const l = pose === 'walk' && f === 1 ? 1 : 0, q = pose === 'walk' && f === 3 ? 1 : 0;
    r(trousers, 4, 18, 3, 4 - l); r(trousers, 9, 18, 3, 4 - q); r(trousers, 4, 18, 8, 1);
    r(shoes, 4, 22 - l, 3, 1); r(shoes, 9, 22 - q, 3, 1);
  }

  // body
  if (side) r(shirt, 5, 12 + y, 6, 7 - (y > 2 ? 1 : 0));
  else r(shirt, 3, 12 + y, 10, 7 - (y > 2 ? 1 : 0));
  r(dark, side ? 5 : 3, 17 + y, side ? 6 : 10, 1);
  if (!side && !back && !look.helper) { r('#fff8ea', 7, 12 + y, 2, 2); r(INK, 7, 14 + y, 2, 3); } // leads wear a tie
  if (!side && !back && look.helper) { r('#fff8ea', 9, 14 + y, 2, 2); } // helpers wear a badge

  // arms
  const arm = (x, top, len) => { r(dark, x, top + y, 2, len); r(skin, x, top + len + y, 2, 1); };
  if (side) {
    const s = pose === 'walk' ? [0, -1, 0, 1][f] : 0;
    arm(7 + s, 13, 4);
  } else if (pose === 'wave') {
    arm(1, 13, 4);
    r(dark, 13, 9 - f, 2, 5 + f); r(skin, 13, 7 - f, 2, 2);
  } else if (pose === 'type') {
    r(dark, 1, 13, 2, 4); r(dark, 13, 13, 2, 4);
    r(skin, 3, 16 + (f % 2), 3, 2); r(skin, 10, 17 - (f % 2), 3, 2);
  } else if (pose === 'read') {
    r(dark, 1, 13, 2, 3); r(dark, 13, 13, 2, 3);
    r('#fff8ea', 3, 13, 10, 5); r('#b8432f', 3, 17, 10, 1); r('#cfc4b2', 7 + (f % 2), 13, 1, 4);
    r(skin, 2, 15, 1, 2); r(skin, 13, 15, 1, 2);
  } else if (pose === 'phone') {
    arm(1, 13, 4); r(dark, 13, 10, 2, 5); r(skin, 13, 9, 2, 2); r(INK, 13, 5, 2, 5);
  } else if (pose === 'mug') {
    arm(1, 13, 4); r(dark, 13, 13, 2, 3); r(skin, 12, 15, 2, 2); r('#fff8ea', 10, 13 - f, 3, 3);
  } else {
    arm(1, 13, 4); arm(13, 13, 4);
  }

  // head
  r(skin, 3, 3 + y, 10, 9);
  if (back) {
    r(hair, 3, 1 + y, 10, look.style === 1 ? 12 : 9);
  } else if (side) {
    r(INK, 10, 7 + y, 1, 2);
    r(hair, 3, 1 + y, 9, 3); r(hair, 3, 4 + y, 3, look.style === 1 ? 8 : 4);
  } else {
    r(INK, 5, 7 + y, 1, 2); r(INK, 10, 7 + y, 1, 2);
    r(shade(skin, -34), 7, 10 + y, 2, 1);
    r(hair, 3, 1 + y, 10, 3);
    if (look.style === 0) r(hair, 3, 4 + y, 2, 2);
    if (look.style === 1) { r(hair, 2, 3 + y, 2, 9); r(hair, 12, 3 + y, 2, 9); }
    if (look.style === 2) { r(hair, 3, 4 + y, 6, 1); r(hair, 3, 5 + y, 1, 2); }
    if (look.style === 4) { r(hair, 1, 2 + y, 3, 4); r(hair, 12, 2 + y, 3, 4); }
    if (look.glasses) { r(INK, 4, 6 + y, 3, 1); r(INK, 9, 6 + y, 3, 1); r(INK, 7, 7 + y, 2, 1); }
  }
  if (look.style === 3) r(hair, 6, -2 + y, 4, 3); // bun
  if (look.style === 5) { r(shirt, 3, y, 10, 3); r(dark, side ? 8 : 3, 3 + y, side ? 6 : 10, 1); } // cap
}

function outline(g) {
  const { width: w, height: h } = g.canvas;
  const img = g.getImageData(0, 0, w, h);
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && img.data[(y * w + x) * 4 + 3] > 0;
  g.fillStyle = INK;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) g.fillRect(x, y, 1, 1);
  }
}
