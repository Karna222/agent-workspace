import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DANCERS, GARBO, ROUND, beatAt, dancer, joinAt } from '../public/garba.js';
import { nearestFree } from '../public/nav.js';
import { FURNITURE, roomAt } from '../public/plan.js';

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const moments = Array.from({ length: 400 }, (_, i) => 1000 + i * 0.053);

test('dancers never bump into each other, the garbo or anything in the garden', () => {
  for (const t of moments) {
    const ring = Array.from({ length: DANCERS }, (_, n) => dancer(n, t));
    ring.forEach((a, i) => {
      for (const b of ring.slice(i + 1)) assert.ok(gap(a, b) > 0.7, `too close at ${t}`);
      assert.equal(roomAt(a.x, a.z).id, 'garden');
      for (const [type, x, z, , w, d] of FURNITURE) if (w) {
        const far = Math.hypot(Math.max(0, Math.abs(a.x - x) - w / 2), Math.max(0, Math.abs(a.z - z) - d / 2));
        assert.ok(far > 0.35, `${type} is ${far.toFixed(2)}m away`);
      }
    });
  }
});

test('the circle goes anticlockwise, faces the garbo to clap, and moves smoothly', () => {
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (const t of moments) {
    const a = dancer(3, t), b = dancer(3, t + 0.02), angle = (p) => Math.atan2(p.x - GARBO.x, p.z - GARBO.z);
    assert.ok(turn(angle(b) - angle(a)) > -1e-9, 'never backwards');
    assert.ok(gap(a, b) < 0.04, 'no jumps');
    if (beatAt(t) > 4.3 && beatAt(t) < 6) assert.ok(Math.abs(turn(a.face - angle(a) - Math.PI)) < 0.01, 'facing in');
  }
});

test('a newcomer waits outside the circle, then steps into a gap', () => {
  for (let n = 0; n < DANCERS; n++) for (const t of [12.3, 500, 7777.7]) {
    const spot = joinAt(n, t);
    assert.ok(spot.starts >= t && spot.starts < t + ROUND + 1e-6);
    assert.ok(gap(spot, dancer(n, spot.starts)) < 0.7, 'one step from their place');
    assert.ok(nearestFree(spot.x, spot.z).distance < 0.3, 'on open ground');
    for (let s = t; s < spot.starts; s += 0.05) for (let m = 0; m < DANCERS; m++) assert.ok(gap(spot, dancer(m, s)) > 0.6, 'out of the way');
  }
});

test('the first dancers spread out around the circle', () => {
  assert.ok(gap(dancer(0, 0), dancer(1, 0)) > 3);
});
