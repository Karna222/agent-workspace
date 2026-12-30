// Bhangra, the harvest dance of Punjab: one agent plays the dhol in the middle and the rest dance round them.
// A round is four steps of eight beats: dhamaal, jhummar (the circle moves on by one place), luddi (with
// half turns), then dhamaal again, ending in a full spin. At the start of each step everyone is on one of
// the same nine places, so that's when a newcomer can step in.

const { PI, sin, cos, floor, ceil, min, max } = Math;

export const DHOL = { x: -4.4, z: 10.7 };
export const DANCERS = 10; // one on the dhol, nine around
const RING = DANCERS - 1, RADIUS = 1.65, OUTSIDE = 2.3, BEAT = 0.48, STEP = 8;
export const STEPS = ['dhamaal', 'jhummar', 'luddi', 'finale'];
const BEATS = STEP * STEPS.length;
export const ROUND = BEAT * BEATS; // seconds
const TINY = 1e-6; // so the last moment of one round never counts as the next
const ORDER = [0, 5, 2, 7, 4, 1, 6, 3, 8]; // the first few to join spread out around the circle

/** Which step it is, and the beat within it, from 0 up to 8. */
export function stepAt(seconds) {
  const b = (seconds / BEAT + TINY) % BEATS, i = floor(b / STEP);
  return { step: STEPS[i], beat: b - i * STEP };
}

const ease = (b, from, to) => { const k = max(0, min(1, (b - from) / (to - from))); return k * k * (3 - 2 * k); };

/** Where dancer number `n` is, and which way they face. Number 0 plays the dhol. */
export function dancer(n, seconds) {
  const { step, beat } = stepAt(seconds), round = floor((seconds / BEAT + TINY) / BEATS);
  const spin = step === 'finale' ? 2 * PI * ease(beat, 4, 7.6) : 0;
  if (n % DANCERS === 0) return { ...DHOL, face: spin };
  const moved = step === 'dhamaal' ? 0 : step === 'jhummar' ? ease(beat, 0, 8) : 1;
  const angle = ((ORDER[(n % DANCERS) - 1] + (round % RING) + moved) / RING) * 2 * PI;
  const half = step === 'luddi' ? PI * (ease(beat, 3.4, 4.4) + ease(beat, 7, 8)) : 0;
  return { x: DHOL.x + sin(angle) * RADIUS, z: DHOL.z + cos(angle) * RADIUS, face: angle + PI + half + spin };
}

/** Where dancer `n` waits if they get there at `seconds`, just outside the circle, and when they step in. */
export function joinAt(n, seconds) {
  const starts = ceil(seconds / (BEAT * STEP)) * BEAT * STEP;
  let angle = PI / RING + ((floor((starts / BEAT + TINY) / BEATS) % RING) / RING) * 2 * PI; // the dhol player goes in between two dancers
  if (n % DANCERS) { const gap = dancer(n, starts); angle = Math.atan2(gap.x - DHOL.x, gap.z - DHOL.z); }
  return { x: DHOL.x + sin(angle) * OUTSIDE, z: DHOL.z + cos(angle) * OUTSIDE, starts };
}

export const PLACES = Array.from({ length: DANCERS }, (_, n) => ({ ...dancer(n, 0), pose: n ? 'bhangra' : 'dhol' }));
