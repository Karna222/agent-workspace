import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Doors, doorAhead } from '../public/doors.js';
import { nearestFree, route } from '../public/nav.js';
import { DOORS, FURNITURE, GATE, LIFE, ROOMS, STROLL, WORK, roomAt } from '../public/plan.js';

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
