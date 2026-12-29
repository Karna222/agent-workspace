// The doors that open and close. Everyone stops, reaches out, and waits for them to swing.

import { DOORS } from './plan.js';

const OPENING = 420, CLOSING = 650, LINGER = 450; // milliseconds

const beside = (d, x) => Math.abs(x - d.x) < d.width / 2;

/** The door someone is about to walk through on this stretch of their path, if any. */
export function doorAhead({ x, z, path }) {
  if (!path.length) return -1;
  const [nx, nz] = path[0];
  return DOORS.findIndex((d) => (z - d.z) * (nz - d.z) < 0 && beside(d, x) && beside(d, nx));
}

export class Doors {
  state = DOORS.map(() => ({ open: 0, left: Infinity }));

  isOpen(i) { return this.state[i].open > 0.85; }

  /** `visitor` is you, in first person. Doors open by themselves as you come up to them. */
  step(dt, people, visitor) {
    DOORS.forEach((d, i) => {
      const s = this.state[i];
      // Never close on anyone: doors swing inwards, so keep the space inside clear too.
      const busy = people.some((p) => doorAhead(p) === i || (beside(d, p.x) && p.z > d.z - d.width / 2 - 0.3 && p.z < d.z + 0.45)) ||
        Boolean(visitor && Math.abs(visitor.x - d.x) < d.width / 2 + 0.3 && Math.abs(visitor.z - d.z) < 1.6);
      s.left = busy ? 0 : s.left + dt;
      if (busy) s.open = Math.min(1, s.open + dt / OPENING);
      else if (s.left > LINGER) s.open = Math.max(0, s.open - dt / CLOSING);
    });
  }
}
