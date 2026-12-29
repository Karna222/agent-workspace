import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Doors, doorAhead } from '../public/doors.js';
import { inSight, nearestFree, push, route } from '../public/nav.js';
import { DOORS, FURNITURE, GATE, LIFE, ROOMS, STROLL, WORK, roomAt } from '../public/plan.js';
import { Visitor } from '../public/walk.js';

const spots = [
  ...Object.entries(WORK).flatMap(([id, list]) => list.map((s, i) => [`${id} ${i}`, s])),
  ...LIFE.flatMap((l) => l.spots.map((s, i) => [`${l.id} ${i}`, s])),
  ...STROLL.map(([x, z], i) => [`stroll ${i}`, { x, z }]),
];

test('every spot in the house can be reached from the gate', () => {
  for (const [name, s] of spots) {
    assert.ok(route(GATE.x, GATE.z, s.x, s.z), `no way to ${name}`);
    const near = nearestFree(s.x, s.z).distance;
    // Seats and beds are inside their furniture; everything else is on open floor.
    const limit = ['sleep', 'lie'].includes(s.pose) ? 1 : ['type', 'sofa', 'eat', 'readSit', 'bench'].includes(s.pose) ? 0.75 : 0.3;
    assert.ok(near < limit, `${name} is ${near.toFixed(2)}m from open floor`);
  }
});

test('nobody steps through a wall to reach their seat', () => {
  for (const [name, s] of spots) {
    const path = route(GATE.x, GATE.z, s.x, s.z);
    const [x, z] = path.at(-2) ?? [GATE.x, GATE.z];
    assert.equal(roomAt(x, z).id, roomAt(s.x, s.z).id, name);
  }
});

test('all work happens in the computer room, and furniture stays in its room', () => {
  for (const [place, list] of Object.entries(WORK)) for (const s of list) {
    assert.equal(roomAt(s.x, s.z).id, place === 'front' ? 'porch' : 'computers', place);
  }
  for (const [type, x, z, , w, d] of FURNITURE) {
    const r = roomAt(x, z);
    if (!w || r.id === 'garden') continue;
    const room = ROOMS.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
    assert.ok(x - w / 2 >= room.x0 - 0.01 && x + w / 2 <= room.x1 + 0.01 && z - d / 2 >= room.z0 - 0.01 && z + d / 2 <= room.z1 + 0.01, `${type} pokes out of the ${r.name}`);
  }
});

// Walks a path the way the page does, and reports how open each door was when crossed.
function walkThrough(start, end, doors = new Doors()) {
  const p = { x: start.x, z: start.z, path: route(start.x, start.z, end.x, end.z) }, crossed = [];
  let waited = 0;
  for (let ms = 0; p.path.length && ms < 60_000; ms += 16) {
    const i = doorAhead(p);
    if (i >= 0 && !doors.isOpen(i)) waited += 16;
    else {
      const [x, z] = p.path[0], d = Math.hypot(x - p.x, z - p.z), step = Math.min(d, 0.05), before = p.z;
      if (d) { p.x += ((x - p.x) / d) * step; p.z += ((z - p.z) / d) * step; }
      if (d <= 0.05) p.path.shift();
      DOORS.forEach((q, k) => { if ((before - q.z) * (p.z - q.z) <= 0 && before !== p.z && Math.abs(p.x - q.x) < q.width / 2) crossed.push([q.id, doors.state[k].open]); });
    }
    doors.step(16, [p]);
  }
  return { p, crossed, waited, doors };
}

test('doors are shut, open for people both ways, and shut again', () => {
  const kitchen = LIFE.find((l) => l.id === 'cook').spots[0], pool = { x: 13.7, z: 4 };
  for (const [from, to, id] of [[GATE, kitchen, 'front'], [kitchen, GATE, 'front'], [pool, kitchen, 'garden'], [kitchen, pool, 'garden']]) {
    const { p, crossed, waited, doors } = walkThrough(from, to);
    assert.equal(p.path.length, 0, 'arrived');
    assert.ok(crossed.length && crossed.every(([name, open]) => name === id && open > 0.85), JSON.stringify(crossed));
    assert.ok(waited > 200, 'stopped to open it');
    for (let ms = 0; ms < 2000; ms += 16) doors.step(16, [p]);
    assert.ok(doors.state.every((s) => s.open === 0), 'closed behind them');
  }
});

test('every route goes through the middle of a door, never the edge', () => {
  const all = [GATE, ...spots.map(([, s]) => s)];
  for (const a of [GATE, spots[0][1], LIFE.find((l) => l.id === 'arcade').spots[0], { x: 13.7, z: 4 }]) for (const b of all) {
    let [x, z] = [a.x, a.z];
    for (const [nx, nz] of route(a.x, a.z, b.x, b.z)) {
      for (const d of DOORS) if ((z - d.z) * (nz - d.z) < 0) {
        const at = x + ((nx - x) * (d.z - z)) / (nz - z);
        if (Math.abs(at - d.x) < d.width / 2) assert.ok(Math.abs(at - d.x) < 0.01, `${d.id} at ${at}`);
      }
      [x, z] = [nx, nz];
    }
  }
});

test('nobody stops in a doorway, and the game room has things to play', () => {
  for (const [name, s] of spots) for (const d of DOORS) assert.ok(Math.abs(s.x - d.x) > d.width / 2 || Math.abs(s.z - d.z) > 1, `${name} blocks the ${d.id} door`);
  const games = LIFE.filter((l) => roomAt(l.spots[0].x, l.spots[0].z).id === 'games');
  assert.equal(games.length, 5);
});

// Steers a first-person visitor along a route with the "forward" key held down.
function visit(v, doors, x1, z1) {
  const path = route(v.x, v.z, x1, z1);
  v.keys.add('forward');
  for (let ms = 0; path.length && ms < 60_000; ms += 16) {
    const [x, z] = path[0];
    if (Math.hypot(x - v.x, z - v.z) < 0.12) { path.shift(); continue; }
    v.yaw = Math.atan2(-(x - v.x), -(z - v.z));
    v.step(0.016, doors);
    doors.step(16, [], v);
  }
  v.keys.clear();
  return path.length === 0;
}

test('in first person you can walk from the front path into every room and back out', () => {
  const v = new Visitor(), doors = new Doors();
  for (const [x, z, room] of [[-8.3, -6.4, 'kitchen'], [3, -2.4, 'computers'], [9.5, -4.5, 'bathroom'], [-7.9, 2.6, 'living'], [3.1, 3.4, 'bed1'], [8.8, 3.4, 'bed2'], [14.5, -2.2, 'games'], [13.7, 4, 'garden'], [-0.75, 10, 'garden']]) {
    assert.ok(visit(v, doors, x, z), `stuck on the way to the ${room}, at ${v.x.toFixed(2)}, ${v.z.toFixed(2)}`);
    assert.equal(roomAt(v.x, v.z).id, room);
  }
});

test('in first person you cannot walk through walls, furniture or shut doors, even on slow frames', () => {
  for (const dt of [0.016, 0.25]) {
    const v = Object.assign(new Visitor(), { x: 4, z: 9, yaw: 0 }); // straight at the bedroom wall
    v.keys.add('forward').add('run');
    for (let i = 0; i < 200; i++) v.step(dt);
    assert.ok(v.z > 6.3, `went through the wall to ${v.z}`);
    const w = Object.assign(new Visitor(), { x: -0.75, yaw: 0 }), shut = new Doors(); // the doors never get to open here
    w.keys.add('forward');
    for (let i = 0; i < 200; i++) w.step(dt, shut);
    assert.ok(w.z > 6.2, `went through the shut door to ${w.z}`);
  }
  // Wander at random for a while: never end up inside a wall or outside the fence.
  const v = Object.assign(new Visitor(), { x: 0, z: 0 });
  v.keys.add('forward').add('run');
  for (let i = 0; i < 6000; i++) {
    v.yaw += Math.sin(i * 1.7) * 0.4;
    v.step(0.05);
    const [x, z] = push(v.x, v.z, 0, 0);
    assert.ok(Math.hypot(x - v.x, z - v.z) < 1e-3, `overlapping something at ${v.x}, ${v.z}`);
  }
});

test('walls block the view, and doorways do not', () => {
  assert.equal(inSight(-8, -5, 0, -5), false);
  assert.equal(inSight(-0.75, 3, -0.75, -2), true);
  assert.equal(inSight(-0.75, 9, -0.75, 3), true);
  assert.equal(inSight(-0.75, 9, -0.75, 3, [[-1.55, 0.05, 5.95, 6.05]]), false);
});
