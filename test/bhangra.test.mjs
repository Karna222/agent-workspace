import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DANCERS, DHOL, ROUND, STEPS, dancer, joinAt, stepAt } from '../public/bhangra.js';
import * as garba from '../public/garba.js';
import { nearestFree } from '../public/nav.js';
import { FURNITURE, roomAt } from '../public/plan.js';

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const everyone = [...Array(DANCERS).keys()];
const moments = Array.from({ length: 700 }, (_, i) => 1000 + i * 0.053);

test('dancers stay clear of each other, the garba circle and everything in the garden', () => {
  for (const t of moments) {
    const ring = everyone.map((n) => dancer(n, t));
    ring.forEach((a, i) => {
      for (const b of ring.slice(i + 1)) assert.ok(gap(a, b) > 0.9, `too close at ${t}`);
      assert.equal(roomAt(a.x, a.z).id, 'garden');
      for (let n = 0; n < garba.DANCERS; n++) assert.ok(gap(a, garba.dancer(n, t)) > 2);
      for (const [type, x, z, , w, d] of FURNITURE) if (w) {
        const far = Math.hypot(Math.max(0, Math.abs(a.x - x) - w / 2), Math.max(0, Math.abs(a.z - z) - d / 2));
        assert.ok(far > 0.35, `${type} is ${far.toFixed(2)}m away`);
      }
    });
  }
});

test('the dance runs through its steps without jumps, round the dhol', () => {
  assert.deepEqual([...new Set(moments.map((t) => stepAt(t).step))].sort(), [...STEPS].sort());
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (const n of [0, 1, 6]) for (let t = 0; t < ROUND * 10; t += 0.02) {
    const a = dancer(n, t), b = dancer(n, t + 0.02);
    assert.ok(gap(a, b) < 0.03, `jumped at ${t}`);
    assert.ok(Math.abs(turn(b.face - a.face)) < 0.2, `snapped round at ${t}`);
    if (n === 0) assert.ok(gap(a, DHOL) < 1e-9, 'the dhol stays in the middle');
  }
});

test('a newcomer waits outside the circle, then steps into a gap', () => {
  for (const n of everyone) for (const t of [12.3, 500, 7777.7]) {
    const spot = joinAt(n, t);
    assert.ok(spot.starts >= t && spot.starts < t + ROUND / 4 + 1e-6);
    assert.ok(nearestFree(spot.x, spot.z).distance < 0.3, 'on open ground');
    if (n) assert.ok(gap(spot, dancer(n, spot.starts)) < 0.7, 'one step from their place');
    for (let s = t; s < spot.starts; s += 0.05) for (const m of everyone) assert.ok(gap(spot, dancer(m, s)) > 0.6, 'out of the way');
    if (n === 0) for (let k = 0; k < 1; k += 0.05) for (const m of everyone.slice(1)) {
      const p = { x: spot.x + (DHOL.x - spot.x) * k, z: spot.z + (DHOL.z - spot.z) * k };
      assert.ok(gap(p, dancer(m, spot.starts)) > 0.45, 'the dhol player fits between two dancers');
    }
  }
});
