// The people. Each one is put together from simple shapes, and posed by turning
// a handful of joints towards the angles its current activity asks for.

import * as T from './vendor/three.module.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { stepAt } from './bhangra.js';
import { beatAt } from './garba.js';
import { hash } from './office.js';

const { PI, sin, cos, abs } = Math;
export const TEAMS = ['#e4572e', '#2f6fde', '#f2a020', '#8e4fc6', '#1f9e8f', '#e0457b', '#5f9a2f', '#3d4f7d'];
const SKIN = ['#fbd9bd', '#f0bd96', '#d99b6c', '#a86c45', '#774a31'];
const HAIR = ['#2b2230', '#5a3420', '#b05a2a', '#edbd55', '#e6e0d8', '#c23b4a', '#3c7f9c', '#ef8fb0'];
const TROUSERS = ['#3d4a73', '#7a5a45', '#4a4458', '#5f7f8f', '#c9a36b'];
const SHOES = ['#ffffff', '#2b2740', '#e4572e', '#ffd23f'];
const FESTIVE = ['#d81e5b', '#f59a0c', '#0f9d8a', '#7b3fc4', '#1f62d6', '#c8261c'];
const HAIRSTYLES = 8, INK = '#2b2233';

export function lookFor(agent) {
  const h = hash(agent.seat + '/look');
  return {
    skin: SKIN[h % 5], hair: HAIR[(h >>> 4) % 8], style: (h >>> 8) % HAIRSTYLES, outfit: (h >>> 12) % 4,
    trousers: TROUSERS[(h >>> 16) % 5], shoes: SHOES[(h >>> 19) % 4], glasses: (h >>> 22) % 4 === 0,
    top: TEAMS[agent.team % TEAMS.length], festive: FESTIVE[(h >>> 24) % 6], long: (h >>> 27) % 2 === 0, bhangra: FESTIVE[hash(agent.seat + '/bhangra') % 6], helper: Boolean(agent.lead),
  };
}

const mats = new Map(), geos = new Map();
const mat = (col, rough = 0.75) => {
  const k = col + rough;
  if (!mats.has(k)) mats.set(k, new T.MeshStandardMaterial({ color: col, roughness: rough }));
  return mats.get(k);
};
const geo = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };
const ball = (r) => geo(`b${r}`, () => new T.SphereGeometry(r, 24, 18));
const pill = (r, l) => geo(`p${r},${l}`, () => new T.CapsuleGeometry(r, l, 6, 16));
const tube = (a, b, h) => geo(`t${a},${b},${h}`, () => new T.CylinderGeometry(a, b, h, 20));
const slab = (w, h, d, r) => geo(`s${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r));
const hoop = (r, t, arc = PI * 2) => geo(`h${r},${t},${arc}`, () => new T.TorusGeometry(r, t, 8, 28, arc));
const cone = (r, h) => geo(`c${r},${h}`, () => new T.ConeGeometry(r, h, 12));
const cap = (r, to) => geo(`k${r},${to}`, () => new T.SphereGeometry(r, 28, 18, 0, PI * 2, 0, to));

function put(parent, g, m, x = 0, y = 0, z = 0, o = {}) {
  const mesh = new T.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  mesh.scale.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
  mesh.castShadow = !o.small;
  mesh.receiveShadow = !o.small;
  parent.add(mesh);
  return mesh;
}
const joint = (parent, x, y, z) => {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

const HIP = 0.44;

/** A dhol: a barrel drum with ropes, lying on its side. Its ends point left and right. */
export function dhol() {
  const g = new T.Group(), wood = mat('#8a3f1d', 0.5), rope = mat('#fff1cf'), skin = mat('#fbf3e2');
  put(g, geo('dhol', () => new T.LatheGeometry([[0.125, -0.21], [0.155, -0.12], [0.168, 0], [0.155, 0.12], [0.125, 0.21]].map(([r, y]) => new T.Vector2(r, y)), 28)), wood, 0, 0, 0, { rz: PI / 2 });
  for (const s of [-1, 1]) {
    put(g, tube(0.122, 0.122, 0.012), skin, s * 0.211, 0, 0, { rz: PI / 2 });
    put(g, hoop(0.127, 0.016), mat('#ffc62e', 0.35), s * 0.207, 0, 0, { ry: PI / 2 });
  }
  for (let i = 0; i < 14; i++) { const a = (i / 14) * PI * 2; put(g, tube(0.007, 0.007, 0.4), rope, 0, sin(a) * 0.158, cos(a) * 0.158, { rz: PI / 2 + (i % 2 ? 0.16 : -0.16) * cos(a), ry: (i % 2 ? 0.16 : -0.16) * sin(a), small: 1 }); }
  return g;
}

export class Person {
  constructor(look) {
    this.root = new T.Group(); // stands at the feet, facing +z
    this.tilt = joint(this.root, 0, 0, 0); // tips back for lying down
    this.hips = joint(this.tilt, 0, HIP, 0);
    this.chest = joint(this.hips, 0, 0, 0);
    this.head = joint(this.chest, 0, 0.5, 0);
    this.armL = joint(this.chest, 0.225, 0.4, 0);
    this.armR = joint(this.chest, -0.225, 0.4, 0);
    this.legL = joint(this.hips, 0.1, 0, 0);
    this.legR = joint(this.hips, -0.1, 0, 0);
    this.root.scale.setScalar(look.helper ? 0.88 : 1);
    this.now = {};
    this.#body(look);
    this.#face(look);
    this.#hair(look);
    this.#props(look);
    this.#suit(look);
  }

  #body({ skin, top, trousers, shoes, outfit, helper }) {
    const cloth = mat(top), dark = mat('#' + new T.Color(top).multiplyScalar(0.62).getHexString()), white = mat('#fffaf2');
    put(this.chest, geo('torso', () => {
      const p = [[0, -0.04], [0.17, -0.04], [0.205, 0.02], [0.21, 0.12], [0.195, 0.28], [0.17, 0.38], [0.11, 0.445], [0, 0.46]].map(([x, y]) => new T.Vector2(x, y));
      return new T.LatheGeometry(new T.SplineCurve(p).getPoints(24), 28);
    }), cloth, 0, 0, 0, { sz: 0.82 });
    put(this.hips, ball(0.185), mat(trousers), 0, -0.01, 0, { sy: 0.62, sz: 0.85 });
    if (outfit === 0) { // hoodie
      put(this.chest, hoop(0.115, 0.042), dark, 0, 0.415, -0.015, { rx: PI / 2 - 0.25 });
      put(this.chest, slab(0.22, 0.1, 0.06, 0.03), dark, 0, 0.09, 0.145);
      for (const s of [-1, 1]) put(this.chest, tube(0.008, 0.008, 0.11), white, s * 0.04, 0.34, 0.155, { rx: -0.2, small: 1 });
    } else if (outfit === 1) { // striped jumper
      for (const [y, r] of [[0.08, 0.222], [0.19, 0.216], [0.295, 0.2]]) put(this.chest, tube(r, r + 0.004, 0.042), white, 0, y, 0, { sz: 0.83, small: 1 });
    } else if (outfit === 2) { // dungarees
      const denim = mat('#4a76b8');
      put(this.chest, tube(0.222, 0.222, 0.17), denim, 0, 0.05, 0, { sz: 0.84 });
      put(this.chest, slab(0.21, 0.19, 0.04, 0.018), denim, 0, 0.2, 0.162, { rx: -0.08 });
      for (const s of [-1, 1]) { put(this.chest, slab(0.045, 0.26, 0.025, 0.012), denim, s * 0.095, 0.325, 0.13, { rx: -0.42 }); put(this.chest, ball(0.017), mat('#ffd23f', 0.3), s * 0.08, 0.275, 0.17, { small: 1 }); }
    } else { // open shirt over a white tee
      put(this.chest, slab(0.13, 0.38, 0.05, 0.022), white, 0, 0.19, 0.143, { rx: -0.1 });
      for (const s of [-1, 1]) put(this.chest, slab(0.07, 0.1, 0.03, 0.014), dark, s * 0.075, 0.395, 0.105, { rx: -0.5, rz: s * -0.5 });
    }
    put(this.chest, tube(0.062, 0.07, 0.1), mat(skin), 0, 0.46, 0);

    for (const [arm, s] of [[this.armL, 1], [this.armR, -1]]) {
      put(arm, pill(0.062, 0.2), cloth, s * 0.012, -0.12, 0);
      put(arm, tube(0.066, 0.066, 0.035), dark, s * 0.012, -0.245, 0, { small: 1 });
      put(arm, ball(0.062), mat(skin), s * 0.012, -0.3, 0);
      put(arm, ball(0.024), mat(skin), s * -0.035, -0.285, 0.035, { small: 1 });
    }
    for (const leg of [this.legL, this.legR]) {
      put(leg, pill(0.078, 0.2), mat(trousers), 0, -0.17, 0);
      put(leg, slab(0.145, 0.105, 0.24, 0.048), mat(shoes, 0.5), 0, -0.385, 0.035);
      put(leg, slab(0.15, 0.034, 0.25, 0.016), mat(shoes === '#ffffff' ? '#9aa5b5' : '#ffffff'), 0, -0.425, 0.035, { small: 1 });
    }
    if (helper) { // a lanyard and badge
      put(this.chest, hoop(0.105, 0.009), white, 0, 0.36, 0.055, { rx: 1.05, small: 1 });
      put(this.chest, slab(0.085, 0.11, 0.014, 0.006), white, 0.055, 0.2, 0.178, { rx: -0.06 });
      put(this.chest, slab(0.05, 0.035, 0.006, 0.002), mat('#ffc933'), 0.055, 0.215, 0.188, { rx: -0.06, small: 1 });
    }
  }

  #face({ skin, glasses }) {
    const s = mat(skin, 0.65), ink = mat(INK, 0.25), white = new T.MeshBasicMaterial({ color: '#ffffff' });
    const blush = mat('#' + new T.Color(skin).lerp(new T.Color('#ff5f6d'), 0.38).getHexString());
    put(this.head, ball(0.29), s, 0, 0.26, 0, { sx: 1.04, sy: 0.97, sz: 0.96 });
    put(this.head, ball(0.034), s, 0, 0.215, 0.285, { small: 1 });
    this.eyes = joint(this.head, 0, 0.255, 0);
    for (const k of [-1, 1]) {
      put(this.head, ball(0.06), s, k * 0.295, 0.23, 0, { sx: 0.6 });
      put(this.eyes, ball(0.04), ink, k * 0.105, 0, 0.25, { sy: 1.35, sz: 0.5, ry: k * 0.36, small: 1 });
      put(this.eyes, ball(0.013), white, k * 0.105 + 0.012, 0.022, 0.274, { small: 1 });
      put(this.head, ball(0.042), blush, k * 0.17, 0.175, 0.217, { sy: 0.62, sz: 0.3, ry: k * 0.62, small: 1 });
      put(this.head, pill(0.0105, 0.05), mat(INK), k * 0.108, 0.345, 0.252, { rz: PI / 2 + k * 0.14, rx: -0.3, small: 1 });
      if (glasses) put(this.head, hoop(0.068, 0.0095), mat('#7a2f3a', 0.3), k * 0.105, 0.255, 0.279, { ry: k * 0.3, small: 1 });
    }
    if (glasses) put(this.head, tube(0.008, 0.008, 0.07), mat('#7a2f3a', 0.3), 0, 0.262, 0.3, { rz: PI / 2, small: 1 });
    this.mouth = put(this.head, hoop(0.04, 0.0095, PI), mat('#8d3140'), 0, 0.155, 0.268, { rz: PI, rx: -0.15, small: 1 });
  }

  #hair({ hair, style, top }) {
    const m = mat(hair, 0.6), h = (this.locks = joint(this.head, 0, 0, 0));
    const base = (to = 1.5, tip = -0.34) => put(h, cap(0.315, to), m, 0, 0.27, -0.012, { rx: tip, sx: 1.04 });
    const fringe = (list) => list.forEach(([x, y, z, r]) => put(h, ball(r), m, x, y, z, { sy: 0.7 }));
    if (style === 0) { base(); fringe([[-0.13, 0.44, 0.185, 0.095], [0.02, 0.465, 0.205, 0.1], [0.15, 0.44, 0.17, 0.09]]); } // short
    if (style === 1) { // bob
      base(1.75); fringe([[-0.12, 0.44, 0.2, 0.11], [0.04, 0.455, 0.21, 0.11], [0.17, 0.42, 0.16, 0.09]]);
      put(h, slab(0.56, 0.36, 0.26, 0.12), m, 0, 0.18, -0.16);
      for (const s of [-1, 1]) put(h, pill(0.075, 0.18), m, s * 0.285, 0.17, 0.02);
    }
    if (style === 2) { base(1.62); fringe([[-0.1, 0.455, 0.19, 0.1], [0.1, 0.455, 0.19, 0.1]]); put(h, ball(0.13), m, 0, 0.63, -0.06); put(h, hoop(0.075, 0.022), mat(top), 0, 0.555, -0.05, { rx: PI / 2 - 0.2 }); } // bun
    if (style === 3) { // spiky
      base(1.45);
      for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 0.06 + (i % 4) * 0.055; put(h, cone(0.085, 0.24), m, sin(a) * r * 1.1, 0.585 - r * 0.42, cos(a) * r - 0.01, { rx: cos(a) * r * 4.2, rz: -sin(a) * r * 4.2 }); }
      fringe([[-0.12, 0.45, 0.19, 0.075], [0, 0.465, 0.21, 0.075], [0.12, 0.45, 0.19, 0.075]]);
    }
    if (style === 4) for (let i = 0; i < 26; i++) { // curls
      const y = 1 - i * 0.047, r = Math.sqrt(1 - y * y), a = i * 2.4, z = cos(a) * r;
      if (z < 0.62 || y > 0.55) put(h, ball(0.108), m, sin(a) * r * 0.29, 0.3 + y * 0.27, z * 0.27 - 0.02);
    }
    if (style === 5) { // beanie
      put(h, cap(0.33, 1.45), mat(top), 0, 0.31, -0.015, { rx: -0.2 }); put(h, hoop(0.292, 0.045), mat('#fffaf2'), 0, 0.37, 0.005, { rx: PI / 2 - 0.2 }); put(h, ball(0.075), mat('#fffaf2'), 0, 0.66, -0.08);
      for (const s of [-1, 1]) put(h, ball(0.08), m, s * 0.245, 0.29, 0.09, { sx: 0.6 }); put(h, slab(0.46, 0.2, 0.16, 0.07), m, 0, 0.2, -0.19);
    }
    if (style === 6) { // ponytail
      base(1.6); fringe([[-0.15, 0.43, 0.175, 0.1], [0.0, 0.47, 0.2, 0.09], [0.13, 0.45, 0.185, 0.09]]);
      put(h, hoop(0.06, 0.024), mat(top), 0, 0.42, -0.315, { rx: -0.5 }); put(h, pill(0.085, 0.24), m, 0, 0.27, -0.4, { rx: 0.35 }); put(h, cone(0.07, 0.16), m, 0, 0.075, -0.45, { rx: PI + 0.25 });
    }
    if (style === 7) { // baseball cap
      put(h, slab(0.5, 0.26, 0.2, 0.09), m, 0, 0.21, -0.17); for (const s of [-1, 1]) put(h, ball(0.075), m, s * 0.26, 0.28, 0.06, { sx: 0.6 });
      put(h, cap(0.325, 1.5), mat(top), 0, 0.31, -0.01, { rx: -0.12 }); put(h, tube(0.2, 0.2, 0.022), mat(top), 0, 0.375, 0.25, { rx: 0.12, sx: 1.05 }); put(h, ball(0.024), mat('#fffaf2'), 0, 0.64, -0.045);
    }
  }

  // Things people hold or wear. Only the ones a pose asks for are shown.
  #props({ skin, top, festive, long }) {
    const p = (this.props = {}), white = mat('#fffaf2'), ink = mat(INK, 0.4);
    const make = (name, parent, x, y, z) => { p[name] = joint(parent, x, y, z); p[name].visible = false; return p[name]; };
    let g = make('book', this.chest, 0, 0.17, 0.33);
    g.rotation.x = -0.75;
    for (const s of [-1, 1]) { put(g, slab(0.17, 0.23, 0.022, 0.006), mat('#c8402f'), s * 0.084, 0, 0, { ry: s * -0.22 }); put(g, slab(0.15, 0.21, 0.022, 0.006), white, s * 0.08, 0, 0.014, { ry: s * -0.22 }); }
    g = make('mug', this.armR, 0, -0.33, 0.06);
    put(g, tube(0.05, 0.045, 0.1), mat('#ffd23f', 0.4)); put(g, hoop(0.032, 0.011), mat('#ffd23f', 0.4), -0.06, 0, 0, { small: 1 });
    g = make('phone', this.armR, 0.03, -0.34, 0.02);
    put(g, slab(0.055, 0.19, 0.028, 0.013), ink);
    g = make('brush', this.armR, 0, -0.34, 0.02);
    put(g, slab(0.02, 0.02, 0.2, 0.008), mat('#4fc0c0'), 0, 0, 0.06); put(g, slab(0.024, 0.036, 0.05, 0.008), white, 0, 0.022, 0.145);
    g = make('pen', this.armR, 0, -0.34, 0.03);
    put(g, tube(0.013, 0.013, 0.14), mat('#e4572e'), 0, -0.02, 0);
    g = make('spoon', this.armR, 0, -0.34, 0.03);
    put(g, tube(0.012, 0.012, 0.26), mat('#c98d55'), 0, -0.08, 0); put(g, ball(0.032), mat('#c98d55'), 0, -0.21, 0, { sz: 0.5 });
    g = make('cue', this.chest, -0.17, 0.56, 0.52);
    g.rotation.x = -0.34; // level, although the player leans
    put(g, tube(0.011, 0.018, 1.15), mat('#d9a05f', 0.4), 0, 0, 0, { rx: PI / 2 + 0.12 }); put(g, tube(0.02, 0.022, 0.36), mat('#3b2a52', 0.4), 0, 0.055, -0.45, { rx: PI / 2 + 0.12 });
    g = make('dart', this.armR, 0, -0.34, 0.04);
    put(g, tube(0.012, 0.012, 0.15), mat('#ffd23f', 0.3), 0, 0, 0, { rx: PI / 2 }); put(g, slab(0.055, 0.055, 0.05, 0.004), mat('#e4572e'), 0, 0, -0.08);
    g = make('can', this.armR, 0, -0.39, 0.08);
    put(g, tube(0.09, 0.1, 0.16), mat('#3fae8f', 0.4), 0, -0.05, 0); put(g, hoop(0.075, 0.013), mat('#3fae8f', 0.4), 0, 0.045, 0, { ry: PI / 2 }); put(g, tube(0.014, 0.024, 0.24), mat('#3fae8f', 0.4), 0, 0.01, 0.16, { rx: 1.05 }); put(g, tube(0.045, 0.02, 0.05), mat('#3fae8f', 0.4), 0, 0.075, 0.275, { rx: 1.05 });
    this.drops = Array.from({ length: 6 }, () => put(g, ball(0.013), mat('#8fdcff', 0.2), 0, 0, 0, { small: 1 }));
    g = make('headphones', this.head, 0, 0.27, 0);
    put(g, hoop(0.335, 0.024, PI), ink, 0, 0, -0.01); for (const s of [-1, 1]) put(g, tube(0.082, 0.082, 0.07), mat(top, 0.4), s * 0.325, -0.02, 0, { rz: PI / 2 });
    // For garba: a chaniya (long skirt) or a kediyu (short flared top), with gold borders and little mirrors.
    g = make('skirt', this.hips, 0, 0, 0);
    const cloth = mat(long ? festive : '#fff6e6'), trim = mat(long ? '#fff6e6' : festive), gold = mat('#ffc62e', 0.35), mirror = mat('#e8f7ff', 0.08);
    const hem = long ? -0.3 : -0.1, wide = long ? 0.42 : 0.37, at = (k) => 0.2 + (wide - 0.2) * k ** 1.25, down = (k) => 0.09 + (hem - 0.09) * k;
    put(g, geo(`skirt${long}`, () => {
      const s = new T.LatheGeometry(Array.from({ length: 13 }, (_, i) => new T.Vector2(at(1 - i / 12), down(1 - i / 12))), 72), v = s.attributes.position;
      for (let i = 0; i < v.count; i++) { // pleats, deeper towards the hem
        const k = (0.09 - v.getY(i)) / (0.09 - hem), f = 1 + 0.045 * k * cos(Math.atan2(v.getX(i), v.getZ(i)) * 18);
        v.setXYZ(i, v.getX(i) * f, v.getY(i), v.getZ(i) * f);
      }
      s.computeVertexNormals();
      return s;
    }), cloth);
    for (const [k, r, m] of [[1, 0.014, gold], [0.86, 0.017, trim], [0.72, 0.009, gold]]) put(g, hoop(at(k) + 0.006, r), m, 0, down(k), 0, { rx: PI / 2, small: 1 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2, r = at(0.52) + 0.008; put(g, ball(0.017), i % 2 ? mirror : gold, sin(a) * r, down(0.52), cos(a) * r, { small: 1 }); }
    g = make('sash', this.chest, 0, 0.21, 0); // the dupatta, over one shoulder
    put(g, hoop(0.235, 0.024), long ? trim : cloth, 0, 0, 0, { rx: PI / 2, ry: 0.72, sz: 1.5, sy: 0.86 });
    put(g, hoop(0.243, 0.009), gold, 0, 0, 0, { rx: PI / 2, ry: 0.72, sz: 1.5, sy: 0.86, small: 1 });
    for (const [id, arm, s] of [['L', this.armL, 1], ['R', this.armR, -1]]) { // a raised index finger, for bhangra
      g = make(`finger${id}`, arm, s * 0.012, -0.31, 0);
      put(g, pill(0.023, 0.1), mat(skin), 0, -0.09, 0);
    }
    g = make('dhol', this.chest, 0, 0.09, 0.33);
    g.add(dhol());
    put(g, hoop(0.235, 0.016), mat('#c8261c'), 0, 0.23, -0.22, { rx: 0.95, sy: 1.3 }); // its strap, round the neck
    g = make('sticks', this.armR, -0.01, -0.31, 0.02); // the dagga, thick and curved, for the bass side
    put(g, hoop(0.13, 0.014, 1.9), mat('#6e4020'), 0.06, 0.05, 0.03, { ry: PI / 2, rz: 2.6 });
    p.tilli = joint(this.armL, 0.01, -0.31, 0.02); // the tilli, a thin cane, for the treble
    put(p.tilli, tube(0.006, 0.006, 0.3), mat('#e9cf96'), -0.02, -0.02, 0.07, { rx: 1.2, rz: 0.4, small: 1 });
    p.tilli.visible = false;
    g = make('blanket', this.hips, 0, 0.08, 0.1);
    put(g, slab(0.92, 0.95, 0.24, 0.11), mat(top), 0, -0.2, 0); put(g, slab(0.94, 0.16, 0.26, 0.075), white, 0, 0.24, 0.005);
  }

  // For bhangra: loose trousers, a kurta and pom-poms at the wrists. Then either a pagg (turban) with
  // its fan and a waistcoat, or a chunni (scarf) over the shoulders.
  #suit({ hair, bhangra: festive, long }) {
    this.suit = [];
    this.turban = !long;
    const wear = (parent, x = 0, y = 0, z = 0) => { const g = joint(parent, x, y, z); g.visible = false; this.suit.push(g); return g; };
    const bright = mat(festive), cream = mat('#fff6e6'), gold = mat('#ffc62e', 0.35), other = mat(FESTIVE[(FESTIVE.indexOf(festive) + 2) % 6]);
    const kurta = long ? bright : cream, legs = long ? cream : bright;
    let g = wear(this.hips);
    put(g, tube(0.205, 0.285, 0.24), kurta, 0, -0.02, 0, { sz: 0.92 });
    put(g, hoop(0.283, 0.013), gold, 0, -0.135, 0, { rx: PI / 2, sy: 0.92, small: 1 });
    for (const [leg, arm, s] of [[this.legL, this.armL, 1], [this.legR, this.armR, -1]]) {
      g = wear(leg);
      put(g, tube(0.1, 0.128, 0.27), legs, 0, -0.19, 0);
      put(g, hoop(0.126, 0.012), gold, 0, -0.318, 0, { rx: PI / 2, small: 1 });
      g = wear(arm, s * 0.012, -0.235, 0);
      put(g, hoop(0.07, 0.014), gold, 0, 0, 0, { rx: PI / 2, small: 1 });
      for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; put(g, ball(0.03), i % 2 ? other : gold, sin(a) * 0.082, -0.012, cos(a) * 0.082, { small: 1 }); }
    }
    if (long) {
      g = wear(this.chest, 0, 0.35, 0);
      put(g, hoop(0.16, 0.05), other, 0, 0, 0, { rx: PI / 2 + 0.22, sz: 0.8, sy: 0.88 });
      for (const s of [-1, 1]) { put(g, slab(0.12, 0.44, 0.03, 0.014), other, s * 0.125, -0.22, -0.19, { rx: 0.1, rz: s * 0.1 }); put(g, slab(0.125, 0.035, 0.034, 0.01), gold, s * 0.147, -0.42, -0.21, { rx: 0.1, rz: s * 0.1, small: 1 }); }
      return;
    }
    g = wear(this.chest);
    const open = 0.42;
    put(g, geo('waistcoat', () => new T.LatheGeometry([[0.25, 0.075], [0.246, 0.1], [0.238, 0.15], [0.22, 0.27], [0.192, 0.37]].map(([r, y]) => new T.Vector2(r, y)), 30, open, PI * 2 - open * 2)), mat('#2c2350'), 0, 0, 0, { sz: 0.84 });
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const y = 0.09 + i * 0.054, r = 0.25 - i * i * 0.0021; put(g, ball(0.019), gold, s * sin(open) * r, y, cos(open) * r * 0.84, { small: 1 }); }
    g = wear(this.head, 0, 0.27, -0.01);
    put(g, cap(0.325, 1.42), bright, 0, 0.05, 0, { rx: -0.12 });
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) put(g, hoop(0.298 - i * i * 0.013, 0.048), bright, 0, 0.115 + i * 0.062, -0.012, { rx: PI / 2 - 0.2, ry: s * (0.2 - i * 0.03), sx: 1.04 }); // wraps that cross at the front
    put(g, geo('turla', () => { // the pleated fan on top
      const s = new T.CylinderGeometry(0.17, 0.035, 0.24, 48, 1), v = s.attributes.position;
      for (let i = 0; i < v.count; i++) v.setZ(i, v.getZ(i) * 0.16 + sin(v.getX(i) * 150) * 0.008);
      s.computeVertexNormals();
      return s;
    }), bright, 0, 0.47, -0.02, { rx: -0.08 });
    put(g, tube(0.176, 0.17, 0.022), gold, 0, 0.592, -0.03, { sz: 0.2, rx: -0.08, small: 1 });
    put(g, ball(0.035), gold, 0, 0.3, 0.262, { sz: 0.5, small: 1 });
    put(g, slab(0.13, 0.34, 0.03, 0.014), bright, 0, -0.13, -0.33, { rx: 0.1 });
    put(g, slab(0.44, 0.17, 0.15, 0.07), mat(hair, 0.6), 0, -0.1, -0.19);
  }

  /** Move towards a pose. `t` is time in seconds, `dt` the step; still = no motion. */
  pose(name, t, dt, { y = 0, still = false, gaze = null } = {}) {
    if (still) t = 0;
    const want = POSES[name](t);
    const k = still || this.now.name === undefined ? 1 : 1 - Math.exp(-dt * 11);
    const go = (key, to) => (this.now[key] = (this.now[key] ?? to) + (to - (this.now[key] ?? to)) * k);
    const blink = !still && (t * 0.31) % 1 < 0.035;
    this.now.name = name;
    this.tilt.rotation.x = go('tilt', want.lie ? -PI / 2 : 0);
    this.tilt.position.y = go('lift', want.lie ? y / this.root.scale.y : 0);
    this.hips.position.y = go('hip', HIP + (want.sit ? 0.12 : 0) + (want.bob ?? 0));
    this.hips.rotation.y = go('hipTurn', want.hipTurn ?? 0);
    this.chest.rotation.set(go('lean', want.lean ?? 0), go('twist', want.twist ?? 0), go('sway', want.sway ?? 0));
    this.head.rotation.set(go('nod', want.nod ?? 0), go('look', gaze ?? want.look ?? 0), go('cock', want.cock ?? 0));
    for (const [arm, id, s] of [[this.armL, 'L', 1], [this.armR, 'R', -1]]) {
      const [x, z, turn = 0] = want['arm' + id] ?? [0, 0.12];
      arm.rotation.set(go('ax' + id, x), go('ay' + id, turn * s), go('az' + id, z * s));
      arm.scale.y = 1 + go('reach' + id, want['reach' + id] ?? 0) * 0.75; // stretch up past those big heads
      this.props['finger' + id].rotation.z = s * PI - arm.rotation.z; // fingers point straight up, whatever the arm does
    }
    this.legL.rotation.x = go('lL', want.sit ? -1.45 : want.legL ?? 0);
    this.legR.rotation.x = go('lR', want.sit ? -1.45 : want.legR ?? 0);
    this.legL.rotation.z = go('lzL', want.sit ? 0.09 : want.outL ?? 0.02);
    this.legR.rotation.z = -go('lzR', want.sit ? 0.09 : want.outR ?? 0.02);
    this.legL.scale.y = 1 - go('kneeL', want.kneeL ?? 0) * 0.3; // legs have no knees, so bending one shortens it
    this.legR.scale.y = 1 - go('kneeR', want.kneeR ?? 0) * 0.3;
    this.eyes.scale.y = want.asleep || blink ? 0.12 : 1;
    for (const [id, prop] of Object.entries(this.props)) prop.visible = id === want.hold || Boolean(want.wear?.includes(id));
    const suited = Boolean(want.wear?.includes('suit'));
    for (const piece of this.suit) piece.visible = suited;
    this.locks.visible = !(suited && this.turban);
    const flare = go('flare', want.flare ?? 0); // skirts fly out in a spin
    this.props.skirt.scale.set(1 + flare * 0.24, 1 - flare * 0.22, 1 + flare * 0.24);
    this.props.cue.position.z = 0.5 + (want.slide ?? 0);
    if (want.hold === 'can') this.drops.forEach((d, i) => { const f = (t * 1.6 + i / 6) % 1; d.position.set(sin(i * 5) * 0.03, 0.09 - f * f * 0.62, 0.3 + f * 0.17); });
  }
}

// Hands meet on every beat.
const clap = (b) => { const k = abs(cos(b * PI)) ** 3; return { bob: (1 - k) * 0.03, armL: [-1.3, -0.05 - k * 0.72], armR: [-1.3, -0.05 - k * 0.72] }; };

// The finger step. One arm is up and pumps on every beat, and the opposite knee lifts with it. The other arm
// sweeps from the chest out to the side and back. `left` is how far it has swapped over, from 0 to 1.
const PUMP = (b) => 0.5 + 0.5 * cos(b * PI * 2);
const finger = (b, left) => {
  const up = PUMP(b), out = 0.5 - 0.5 * cos(b * PI), side = 1 - 2 * left;
  const high = [-0.3, 2.05 + up * 0.75], low = [-1.15 + out * 0.95, -0.35 + out * 1.8];
  const mix = (k) => high.map((v, i) => v * k + low[i] * (1 - k));
  const kneeL = up * (1 - left), kneeR = up * left, pointing = left < 0.5 ? 'fingerR' : 'fingerL';
  return {
    bob: up * 0.07, sway: side * (-0.07 - out * 0.05), twist: side * (out - 0.5) * 0.35, cock: side * -0.12, look: side * -0.2,
    armR: mix(1 - left), armL: mix(left), reachR: (1 - left) * (0.25 + up * 0.75), reachL: left * (0.25 + up * 0.75),
    legL: -kneeL * 0.95, legR: -kneeR * 0.95, outL: 0.13 + kneeL * 0.16, outR: 0.13 + kneeR * 0.16, kneeL, kneeR, wear: ['suit', pointing],
  };
};
const BHANGRA = {
  right: (b) => finger(b, 0),
  left: (b) => finger(b, 1),
  both: (b) => finger(b, b % 4 < 2 ? 0 : 1), // swap hands every two beats
  // Feet in a V, hop on one foot and lift the other knee, both arms high, shoulders shaking twice a beat.
  dhamaal: (b) => {
    const s = sin(b * PI), l = Math.max(0, s), r = Math.max(0, -s), shake = sin(b * PI * 4), up = PUMP(b), arm = [-0.3, 2.2 + up * 0.6], reach = 0.4 + up * 0.6;
    return { bob: abs(s) * 0.1, legL: -l * 1.05, legR: -r * 1.05, outL: 0.14 + l * 0.2, outR: 0.14 + r * 0.2, kneeL: l, kneeR: r, sway: shake * 0.05 + s * 0.05, twist: shake * 0.07, cock: -s * 0.09, nod: -0.06, armL: arm, armR: arm, reachL: reach, reachR: reach, wear: ['suit', 'fingerL', 'fingerR'] };
  },
};

// Arms are [swing, spread, turn]: swing -1.57 points straight ahead, -3.1 straight up.
const POSES = {
  stand: (t) => ({ bob: sin(t * 2) * 0.005, look: sin(t * 0.5) * 0.35, armL: [sin(t) * 0.05, 0.13], armR: [-sin(t) * 0.05, 0.13] }),
  walk: (t) => { const s = sin(t * 10.5); return { legL: s * 0.75, legR: -s * 0.75, armL: [-s * 0.65, 0.14], armR: [s * 0.65, 0.14], bob: abs(cos(t * 10.5)) * 0.035 - 0.012, sway: cos(t * 10.5) * 0.03, lean: 0.06, hipTurn: s * 0.1 }; },
  open: () => ({ lean: 0.12, armL: [-1.45, 0], armR: [-1.45, 0], legL: -0.18, legR: 0.18 }),
  arcade: (t) => ({ lean: 0.09, nod: 0.08, sway: sin(t * 2.3) * 0.07, bob: abs(sin(t * 5)) * 0.012, armL: [-1.12 + sin(t * 7) * 0.08, 0.02 + cos(t * 5) * 0.1], armR: [-1.12 + sin(t * 21) * 0.07, 0.02] }),
  pool: (t) => { const s = sin(t * 2.2) * (sin(t * 0.55) > 0 ? 0.09 : 0.02); return { lean: 0.42, nod: -0.3, slide: s, armL: [-2.15, -0.28], armR: [-1.35 - s * 3, 0.12], legL: -0.3, legR: 0.12, hold: 'cue' }; },
  spin: (t) => ({ lean: 0.2, nod: 0.12, look: sin(t * 3) * 0.2, sway: sin(t * 4) * 0.05, armL: [-1.15 + sin(t * 9) * 0.2, 0.06], armR: [-1.15 + cos(t * 7) * 0.2, 0.06], bob: abs(sin(t * 6)) * 0.015 }),
  darts: (t) => { const f = (t * 0.45) % 1, throwing = f > 0.72; return { lean: throwing ? 0.1 : -0.03, legL: -0.15, legR: 0.12, armL: [0.1, 0.14], armR: [throwing ? -1.45 : -2.35 + sin(t * 5) * 0.05, -0.04], hold: throwing ? null : 'dart' }; },
  type: (t) => ({ sit: true, lean: 0.1, nod: 0.05 + sin(t * 0.9) * 0.04, look: sin(t * 0.7) * 0.12, armL: [-1.18 + sin(t * 17) * 0.07, 0.02, -0.28], armR: [-1.18 + cos(t * 19) * 0.07, 0.02, -0.28], wear: ['headphones'] }),
  think: (t) => ({ sit: true, lean: -0.03, nod: -0.16, look: sin(t * 0.6) * 0.4, cock: 0.13, armL: [-0.9, -0.3], armR: [-2.05, -0.32, 0.15] }),
  read: (t) => ({ nod: 0.3, look: sin(t * 1.4) * 0.12, armL: [-1.0, -0.22], armR: [-1.0, -0.22], hold: 'book', bob: sin(t * 2) * 0.004 }),
  readSit: (t) => ({ sit: true, lean: -0.2, nod: 0.36, look: sin(t * 1.4) * 0.12, armL: [-0.95, -0.22], armR: [-0.95, -0.22], hold: 'book' }),
  write: (t) => ({ look: -0.1 + sin(t * 0.8) * 0.2, armL: [0, 0.14], armR: [-1.95 + sin(t * 5) * 0.12, -0.05 + cos(t * 4) * 0.2], hold: 'pen' }),
  poke: (t) => ({ nod: 0.1 + sin(t * 1.1) * 0.2, armL: [-1.35 + sin(t * 6) * 0.13, 0], armR: [-1.45 + cos(t * 5) * 0.13, 0], lean: 0.04 }),
  phone: (t) => ({ look: sin(t * 0.8) * 0.3, cock: -0.12, armR: [-2.85, 0.24], armL: [-0.55 + sin(t * 3) * 0.25, 0.18], hold: 'phone', bob: sin(t * 2) * 0.005 }),
  wave: (t) => ({ armR: [-0.25, 2.15 + sin(t * 9) * 0.3], armL: [0, 0.16], cock: 0.08, bob: abs(sin(t * 4.5)) * 0.035 }),
  sofa: (t) => ({ sit: true, lean: -0.16, nod: 0.08, look: sin(t * 0.4) * 0.15, armL: [-0.55, 0.15], armR: [-0.75 - Math.max(0, sin(t * 0.8)) * 0.9, -0.05], hold: 'mug' }),
  bench: (t) => ({ sit: true, lean: -0.08, look: sin(t * 0.4) * 0.5, armL: [-0.6, 0.04], armR: [-0.6, 0.04] }),
  eat: (t) => ({ sit: true, lean: 0.06, nod: 0.12, look: sin(t * 0.7) * 0.3, armL: [-1.0, -0.1], armR: [-1.05 - Math.max(0, sin(t * 1.6)) * 1.1, -0.18], hold: 'mug' }),
  cook: (t) => ({ nod: 0.25, lean: 0.06, armL: [-0.95, -0.05], armR: [-1.05 + sin(t * 4) * 0.12, -0.1 + cos(t * 4) * 0.16], hold: 'spoon' }),
  brush: (t) => ({ nod: -0.03, armL: [-0.3, 0.1], armR: [-1.95 + sin(t * 13) * 0.06, -0.42, 0.2 + sin(t * 13) * 0.12], hold: 'brush' }),
  water: (t) => ({ nod: 0.25, look: sin(t * 0.8) * 0.25, armL: [0, 0.14], armR: [-1.05, 0.02 + sin(t * 0.8) * 0.12], hold: 'can' }),
  dance: (t) => { const s = sin(t * 6); return { bob: abs(s) * 0.06, sway: s * 0.14, hipTurn: s * 0.35, cock: -s * 0.15, armL: [-0.7 - s * 0.7, 1.0 + s * 0.8], armR: [-0.7 + s * 0.7, 1.0 - s * 0.8], legL: Math.max(0, s) * -0.45, legR: Math.max(0, -s) * -0.45 }; },
  garba: (t) => {
    const b = beatAt(t), wear = ['skirt', 'sash'], s = sin(b * PI);
    if (b < 3.6) { // round the circle, arms sweeping from side to side
      const w = sin((b * PI) / 2);
      return { wear, bob: abs(s) * 0.045, legL: s * 0.42, legR: -s * 0.42, sway: w * 0.13, hipTurn: w * 0.22, cock: -w * 0.12, armL: [-1.0 - w * 0.9, 0.55 + w * 0.25], armR: [-1.0 + w * 0.9, 0.55 - w * 0.25] };
    }
    if (b < 6.3) return { wear, ...clap(b), lean: 0.3, nod: 0.1, legL: -0.22, legR: 0.18 }; // in to the garbo: one, two, three
    return { wear, flare: 1, bob: abs(s) * 0.05, legL: s * 0.3, legR: -s * 0.3, lean: -0.04, armL: [-2.6, 0.45], armR: [-2.6, 0.45], cock: 0.1 }; // and spin out
  },
  clap: (t) => ({ wear: ['skirt', 'sash'], ...clap(beatAt(t)), sway: sin(beatAt(t) * PI) * 0.05 }),
  bhangra: (t) => { const { step, beat } = stepAt(t); return BHANGRA[step](beat); },
  bounce: (t) => { const s = sin(stepAt(t).beat * PI); return { wear: ['suit'], ...clap(stepAt(t).beat), sway: s * 0.08, legL: -Math.max(0, s) * 0.3, legR: -Math.max(0, -s) * 0.3 }; },
  dhol: (t) => { // bass on the beat with the right hand, treble twice as fast with the left
    const b = stepAt(t).beat, s = sin(b * PI);
    return { wear: ['suit', 'dhol', 'sticks', 'tilli'], bob: abs(s) * 0.045, lean: -0.1, sway: s * 0.07, cock: s * 0.12, nod: -0.05, legL: -Math.max(0, s) * 0.35, legR: -Math.max(0, -s) * 0.35, outL: 0.12, outR: 0.12, armL: [-0.95, 0.12 + abs(sin(b * PI * 2)) * 0.3], armR: [-0.95, 0.12 + abs(s) * 0.55] };
  },
  lie: (t) => ({ lie: true, armL: [-0.15, 0.2], armR: [-0.15, 0.2], legL: 0.04, nod: 0.12, asleep: true, sway: sin(t * 1.2) * 0.02 }),
  sleep: (t) => ({ lie: true, armL: [0, 0.1], armR: [0, 0.1], asleep: true, hold: 'blanket', cock: 0.1, bob: sin(t * 1.4) * 0.004 }),
};
