// Garba, the circle dance of Navratri: everyone goes round the garbo (a clay pot with a lamp inside),
// steps in for three claps, and spins back out. This says where each dancer is at any moment.
// A round is eight beats, and moves the whole circle on by exactly one place. So at the start of a
// round every dancer stands on one of the same ten places, and a newcomer can walk to one that will be free.

const { PI, sin, cos, floor, ceil, min, max } = Math;

export const GARBO = { x: 3.2, z: 10.5 };
export const DANCERS = 10;
const RADIUS = 1.75, STEP_IN = 0.5, OUTSIDE = 2.4, BEAT = 0.53, BEATS = 8;
export const ROUND = BEAT * BEATS; // seconds
const ORDER = [0, 5, 2, 7, 4, 9, 1, 6, 3, 8]; // the first few to join spread out around the circle

/** Which beat of the round it is, from 0 up to 8. */
export const beatAt = (seconds) => (seconds / BEAT) % BEATS;

const ease = (b, from, to) => { const k = max(0, min(1, (b - from) / (to - from))); return k * k * (3 - 2 * k); };

/** Where dancer number `n` is, and which way they face. Anticlockwise seen from above, as garba is danced. */
export function dancer(n, seconds) {
  const b = beatAt(seconds), round = floor(seconds / ROUND + 1e-9);
  const along = 0.75 * min(1, b / 4) + 0.25 * ease(b, 6.3, 8);
  const angle = ((ORDER[n % DANCERS] + round + along) / DANCERS) * 2 * PI;
  const r = RADIUS - STEP_IN * (ease(b, 3.4, 4.2) - ease(b, 6.2, 7.4));
  // Ahead, then a quarter turn to the garbo for the claps, then the rest of the way round as a spin.
  const turn = (PI / 2) * ease(b, 3.4, 4.1) + ((3 * PI) / 2) * ease(b, 6.2, 7.9);
  return { x: GARBO.x + sin(angle) * r, z: GARBO.z + cos(angle) * r, face: angle + PI / 2 + turn };
}

/** Where dancer `n` waits if they get there at `seconds`, just outside their gap, and when their first round starts. */
export function joinAt(n, seconds) {
  const starts = ceil(seconds / ROUND) * ROUND;
  const gap = dancer(n, starts), k = OUTSIDE / RADIUS;
  return { x: GARBO.x + (gap.x - GARBO.x) * k, z: GARBO.z + (gap.z - GARBO.z) * k, starts };
}

export const PLACES = Array.from({ length: DANCERS }, (_, n) => ({ ...dancer(n, 0), pose: 'garba' }));
