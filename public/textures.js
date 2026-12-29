// Floors, screens and signs, painted on canvases.

import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from './vendor/three.module.js';

let seed = 7;
export const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, (col, x, y, ww, hh) => { g.fillStyle = col; g.fillRect(x, y, ww, hh); });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const speckle = (g, w, h, n, dark, light) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rand() > 0.5 ? dark : light;
    g.fillRect(rand() * w, rand() * h, 2, 2);
  }
};
const carpet = (base, dark, light, tile) => () => paint(512, 512, (g, r) => {
  r(base, 0, 0, 512, 512);
  if (tile) for (let i = 0; i < 16; i++) if ((i + (i >> 2)) % 2) r(tile, (i % 4) * 128, (i >> 2) * 128, 128, 128);
  speckle(g, 512, 512, 9000, dark, light);
});

// Each covers `size` metres of floor.
export const FLOORS = {
  wood: { size: 2.4, make: () => paint(768, 768, (g, r) => {
    const tones = ['#c98d55', '#c2854d', '#d1965f', '#ba7d47', '#cc915a'];
    for (let i = 0; i < 8; i++) {
      let x = -rand() * 380;
      const start = x;
      while (x < 768) {
        const w = 260 + rand() * 160;
        const col = tones[Math.floor(rand() * 5)];
        for (const o of x === start ? [0, 768] : [0]) {
          r(col, x + o, i * 96, w, 96);
          g.strokeStyle = 'rgba(110,62,26,.16)';
          for (let k = 0; k < 5; k++) { g.beginPath(); const y = i * 96 + 10 + k * 18 + rand() * 6; g.moveTo(x + o, y); g.bezierCurveTo(x + o + w / 3, y + 6, x + o + w / 1.5, y - 6, x + o + w, y); g.stroke(); }
          r('rgba(84,45,18,.55)', x + o, i * 96, 2, 96);
        }
        x += w;
      }
      r('rgba(84,45,18,.55)', 0, i * 96, 768, 2);
    }
  }) },
  checker: { size: 1.4, make: () => paint(512, 512, (g, r) => {
    for (let i = 0; i < 4; i++) {
      r(i === 1 || i === 2 ? '#e8b04f' : '#fdf6e6', (i % 2) * 256, (i >> 1) * 256, 256, 256);
      r('rgba(120,90,50,.28)', (i % 2) * 256, (i >> 1) * 256, 256, 4);
      r('rgba(120,90,50,.28)', (i % 2) * 256, (i >> 1) * 256, 4, 256);
    }
  }) },
  tiles: { size: 1.6, make: () => paint(512, 512, (g, r) => {
    r('#dfeff0', 0, 0, 512, 512);
    for (let i = 0; i < 64; i++) r(['#ffffff', '#f3fbfb', '#eaf6f7', '#c4e6ea'][Math.floor(rand() * 3.35)], (i % 8) * 64 + 2, (i >> 3) * 64 + 2, 60, 60);
  }) },
  carpet: { size: 3, make: carpet('#6f86ad', 'rgba(30,45,85,.16)', 'rgba(255,255,255,.12)', '#677ea6') },
  lilac: { size: 3, make: carpet('#d9c8ee', 'rgba(110,70,160,.12)', 'rgba(255,255,255,.35)') },
  sand: { size: 3, make: carpet('#eccf9a', 'rgba(150,100,30,.13)', 'rgba(255,255,255,.35)') },
  arcade: { size: 4, make: () => paint(768, 768, (g, r) => {
    r('#3a2f78', 0, 0, 768, 768);
    speckle(g, 768, 768, 9000, 'rgba(20,12,60,.25)', 'rgba(255,255,255,.07)');
    const cols = ['#ff7ab8', '#6fe0d0', '#ffd866', '#8fb8ff'];
    for (let i = 0; i < 36; i++) { // confetti, kept clear of the edges so the pattern repeats
      const x = 64 + (i % 6) * 128 + (rand() - 0.5) * 50, y = 64 + Math.floor(i / 6) * 128 + (rand() - 0.5) * 50;
      g.save(); g.translate(x, y); g.rotate(rand() * 6); g.globalAlpha = 0.8;
      g.strokeStyle = g.fillStyle = cols[(i * 3 + (i >> 2)) % 4]; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round'; g.beginPath();
      if (i % 4 === 0) { g.moveTo(-24, 0); g.lineTo(-8, -13); g.lineTo(8, 13); g.lineTo(24, 0); g.stroke(); }
      if (i % 4 === 1) { g.arc(0, 0, 11, 0, 7); g.stroke(); }
      if (i % 4 === 2) { g.moveTo(0, -15); g.lineTo(14, 11); g.lineTo(-14, 11); g.closePath(); g.stroke(); }
      if (i % 4 === 3) { g.arc(0, 0, 7, 0, 7); g.fill(); }
      g.restore();
    }
  }) },
  grass: { size: 7, make: () => paint(1024, 1024, (g, r) => {
    r('#86bf55', 0, 0, 1024, 1024);
    for (let i = 0; i < 60; i++) {
      const x = rand() * 1024, y = rand() * 1024, s = 60 + rand() * 120;
      for (const [ox, oy] of [[0, 0], [1024, 0], [-1024, 0], [0, 1024], [0, -1024]]) {
        const f = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
        f.addColorStop(0, i % 2 ? 'rgba(160,210,95,.35)' : 'rgba(88,150,62,.3)');
        f.addColorStop(1, 'rgba(120,180,80,0)');
        g.fillStyle = f;
        g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2);
      }
    }
    for (let i = 0; i < 9000; i++) { g.fillStyle = ['#74ae48', '#99cf66', '#6aa342'][i % 3]; g.fillRect(rand() * 1024, rand() * 1024, 2, 4 + rand() * 4); }
  }) },
};

/** Computer screens: 0 code, 1 a terminal, 2 a web page. */
export const screenTexture = (kind) => paint(256, 160, (g, r) => {
  if (kind === 2) {
    r('#fdfdfb', 0, 0, 256, 160); r('#e4572e', 0, 0, 256, 34); r('#ffd9cc', 14, 12, 70, 10);
    r('#33405c', 14, 48, 120, 12); for (let i = 0; i < 4; i++) r('#c6ccd8', 14, 70 + i * 13, 105 - i * 12, 6);
    r('#8fd3db', 150, 48, 92, 62); r('#2f6fde', 14, 130, 60, 18); return;
  }
  r(kind ? '#10201c' : '#1f2540', 0, 0, 256, 160);
  if (!kind) r('#171c33', 0, 0, 36, 160);
  const cols = kind ? ['#6ff0a6', '#c9ffe0', '#6ff0a6', '#ffd866'] : ['#ff8f70', '#8fd3ff', '#ffd866', '#b8f28c', '#d7b3ff'];
  for (let y = 0; y < 11; y++) {
    let x = (kind ? 12 : 50) + (kind ? 0 : Math.floor(rand() * 3) * 14);
    if (!kind) r('#4a5480', 12, 12 + y * 13, 10, 5);
    for (let k = 0; k < 1 + rand() * 4; k++) { const w = 14 + rand() * 42; if (x + w < 246) r(cols[Math.floor(rand() * cols.length)], x, 12 + y * 13, w, 6); x += w + 8; }
  }
});

/** An arcade game that plays itself: 0 space shooter, 1 maze chase, 2 racing, 3 falling blocks. */
export function arcadeGame(kind) {
  const t = paint(128, 112, () => {});
  const g = t.image.getContext('2d');
  const r = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), w, h); };
  const disc = (col, x, y, s, a = 0, b = 7) => { g.fillStyle = col; g.beginPath(); g.moveTo(x, y); g.arc(x, y, s, a, b); g.fill(); };
  return [t, (time) => {
    r(['#141033', '#10142e', '#7fd0f5', '#1b1238'][kind], 0, 0, 128, 112);
    if (kind === 0) {
      for (let i = 0; i < 24; i++) r('#8f8ad0', (i * 37) % 128, (i * 23 + time * 26) % 112, 2, 2);
      for (let i = 0; i < 15; i++) { const x = 14 + (i % 5) * 21 + Math.sin(time * 1.5) * 9, y = 14 + Math.floor(i / 5) * 16; r(['#ff7ab8', '#6ff0d0', '#ffd866'][Math.floor(i / 5)], x, y, 12, 7); r('#141033', x + 3, y + 2, 2, 2); r('#141033', x + 7, y + 2, 2, 2); }
      const x = 64 + Math.sin(time * 1.1) * 44; r('#8fd3ff', x - 7, 98, 14, 6); r('#8fd3ff', x - 2, 93, 4, 5); r('#ffffff', x - 1, 90 - ((time * 90) % 56), 2, 8);
    } else if (kind === 1) {
      for (const [x, y, w, h] of [[4, 4, 120, 3], [4, 105, 120, 3], [4, 4, 3, 104], [121, 4, 3, 104], [22, 24, 34, 14], [72, 24, 34, 14], [22, 74, 34, 14], [72, 74, 34, 14]]) r('#4a63ff', x, y, w, h);
      const x = (time * 34) % 150 - 10, bite = Math.abs(Math.sin(time * 9)) * 0.6;
      for (let i = 0; i < 11; i++) if (14 + i * 10 > x) r('#ffe9b0', 14 + i * 10, 55, 4, 4);
      disc('#ffd23f', x, 57, 8, bite, 6.28 - bite); disc('#ff6b6b', x - 26, 56, 7); r('#ff6b6b', x - 33, 56, 14, 8); r('#fff', x - 29, 53, 3, 4); r('#fff', x - 23, 53, 3, 4);
    } else if (kind === 2) {
      disc('#fff2b8', 98, 24, 11); r('#6dbb52', 0, 48, 128, 64);
      for (let y = 0; y < 64; y++) { const k = y / 64, w = 10 + k * 100, mid = 64 + Math.sin(time * 0.8) * 30 * (1 - k) ** 2, on = Math.sin(9 / (k + 0.12) + time * 12) > 0; r(on ? '#ffffff' : '#e4442e', mid - w / 2 - 3 - k * 5, 48 + y, w + 6 + k * 10, 1); r('#5b6076', mid - w / 2, 48 + y, w, 1); if (on) r('#ffffff', mid - 1, 48 + y, 2 + k * 2, 1); }
      const x = 64 + Math.sin(time * 1.3) * 18; r('#e4442e', x - 12, 88, 24, 10); r('#ffb3a1', x - 7, 82, 14, 7); r('#1b1b2b', x - 13, 96, 6, 6); r('#1b1b2b', x + 7, 96, 6, 6);
    } else {
      const cols = ['#ff7ab8', '#6ff0d0', '#ffd866', '#8fb8ff', '#ff9f5a'];
      r('#2a1f55', 32, 0, 64, 112);
      for (let c = 0; c < 8; c++) for (let h = 0; h < 2 + ((c * 5) % 4); h++) r(cols[(c + h * 2) % 5], 33 + c * 8, 105 - h * 8, 7, 7);
      const y = Math.floor((time * 2.2) % 9) * 8, x = 33 + ((Math.floor((time * 2.2) / 9) * 3) % 5) * 8; for (const [a, b] of [[0, 0], [1, 0], [2, 0], [1, 1]]) r('#ffffff', x + a * 8, y + b * 8, 7, 7);
    }
    t.needsUpdate = true;
  }];
}

/** A television that keeps changing channel. Call the returned function to redraw it. */
export function television() {
  const t = paint(256, 144, () => {});
  const g = t.image.getContext('2d');
  const r = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const disc = (col, x, y, s) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); };
  return [t, (time) => {
    const show = Math.floor(time / 9) % 3, s = time % 9;
    if (show === 0) { // football
      r('#3f9c4a', 0, 0, 256, 144); for (let i = 0; i < 4; i++) r('#48aa53', i * 64, 0, 32, 144);
      r('#fff', 127, 0, 2, 144); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(128, 72, 28, 0, 7); g.stroke();
      for (let i = 0; i < 8; i++) disc(i % 2 ? '#e4572e' : '#2f6fde', 30 + i * 28 + Math.sin(s * 2 + i * 2) * 14, 30 + ((i * 47) % 90) + Math.cos(s * 1.7 + i) * 10, 6);
      disc('#fff', 128 + Math.sin(s * 1.9) * 90, 72 + Math.cos(s * 2.6) * 40, 4);
    } else if (show === 1) { // sunset cartoon
      r('#ff9f6b', 0, 0, 256, 144); r('#ffd08a', 0, 60, 256, 84); disc('#fff2b8', 180, 84 - s * 2, 24); r('#2c6f8f', 0, 98, 256, 46);
      const x = ((s * 40) % 320) - 40; r('#8a3b2a', x, 90, 46, 12); r('#fffaf0', x + 22, 56, 3, 34); r('#fffaf0', x + 26, 62, 18, 22);
    } else { // news
      r('#23397a', 0, 0, 256, 144); r('#3c5bb8', 150, 16, 90, 62); disc('#f0bd96', 80, 58, 18); r('#5b3522', 62, 38, 36, 12); r('#e4572e', 54, 78, 52, 40);
      r('#fff', 0, 116, 256, 18); r('#e4572e', 0, 116, 44, 18); for (let i = 0; i < 9; i++) r('#33405c', 52 + ((i * 38 - s * 30 + 342) % 342), 122, 26, 6);
    }
    t.needsUpdate = true;
  }];
}
