import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nearestFree, route } from '../public/nav.js';
import { FURNITURE, GATE, LIFE, ROOMS, STROLL, WORK, roomAt } from '../public/plan.js';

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
