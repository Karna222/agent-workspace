// First person: you, walking round the house. Keyboard and mouse, or touch.

import { Doors } from './doors.js';
import { push } from './nav.js';
import { DOORS, GATE } from './plan.js';

export const EYES = 1.34; // a little taller than the agents
const WALK = 2.7, RUN = 4.8, TURN = 2.2, LOOK = 0.0024, EDGE = 0.12;
const KEYS = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', KeyD: 'right',
  ArrowLeft: 'turnLeft', ArrowRight: 'turnRight', ShiftLeft: 'run', ShiftRight: 'run',
};

/** Where you are and which way you face. Knows nothing about the page, so it can be tested alone. */
export class Visitor {
  x = GATE.x + 2.5; // on the lawn, just off the path people use
  z = 11;
  yaw = 0.3; // 0 looks north, at the house
  pitch = 0;
  keys = new Set();
  stick = [0, 0]; // touch: right, forward
  turning = 0; // mouse resting at the edge of the view: 1 turns left, -1 right

  look(dx, dy) {
    this.yaw -= dx * LOOK;
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * LOOK));
  }

  step(dt, doors = new Doors(), people = []) {
    const on = (k) => (this.keys.has(k) ? 1 : 0);
    this.yaw += (on('turnLeft') - on('turnRight') + this.turning) * TURN * dt;
    let side = on('right') - on('left') + this.stick[0], ahead = on('forward') - on('back') + this.stick[1];
    const size = Math.hypot(side, ahead);
    if (size > 1) { side /= size; ahead /= size; }
    const far = (on('run') ? RUN : WALK) * dt, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const shut = DOORS.filter((_, i) => !doors.isOpen(i)).map((d) => [d.x - d.width / 2, d.x + d.width / 2, d.z - 0.05, d.z + 0.05]);
    // Small steps, so a slow frame can't carry you through a wall.
    const n = Math.max(1, Math.ceil(far / 0.08));
    for (let i = 0; i < n; i++) {
      [this.x, this.z] = push(this.x, this.z, ((side * cos - ahead * sin) * far) / n, ((-side * sin - ahead * cos) * far) / n, shut, people);
    }
  }
}

/** Connects the visitor to the keyboard, mouse and touch. `paused` says when to leave the mouse alone.
 * Returns { capture, update, stop }. */
export function controls(visitor, view, stage, { onClick, onLeave, onEscape, paused }) {
  const off = new AbortController(), listen = (target, type, f, o = {}) => target.addEventListener(type, f, { ...o, signal: off.signal });
  const locked = () => document.pointerLockElement === view;
  // Hides the pointer, so you can keep turning forever. Not every browser or embedded page
  // allows it. Without it, moving the mouse still looks around, and its edges keep you turning.
  const lock = () => { if (locked() || paused() || !mouse.matches) return; try { view.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
  // While you look around, the pointer is hidden and a dot marks the middle of the view. It comes
  // back for a question, or when you press Esc.
  let freed = false;
  const mouse = matchMedia('(pointer: fine)');
  const aiming = () => mouse.matches && !freed && !paused();
  const update = () => stage.classList.toggle('aiming', aiming());
  const capture = () => { freed = false; lock(); update(); };
  const typing = (e) => e.target.closest?.('input, textarea');

  listen(window, 'keydown', (e) => {
    if (e.code === 'Escape' && !locked()) return onEscape();
    const key = KEYS[e.code];
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyX') return onLeave(); // the exit button can't be clicked while the mouse is steering
    if (!key) return;
    if (!e.repeat && !paused()) capture(); // walking on after Esc takes the mouse back
    visitor.keys.add(key);
    e.preventDefault();
  });
  listen(window, 'keyup', (e) => visitor.keys.delete(KEYS[e.code]));
  listen(window, 'blur', () => { visitor.keys.clear(); visitor.turning = 0; });

  let drag = null;
  listen(view, 'pointerdown', (e) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    if (!locked()) view.setPointerCapture(e.pointerId);
  });
  listen(document, 'pointermove', (e) => {
    visitor.turning = 0;
    if (locked()) return visitor.look(e.movementX, e.movementY);
    const dx = e.clientX - (drag?.x ?? 0), dy = e.clientY - (drag?.y ?? 0);
    if (e.pointerType === 'mouse') {
      const over = e.target === view || e.target.closest?.('.tags');
      if (over && !paused()) {
        visitor.look(e.movementX * 1.6, e.movementY * 1.6);
        const box = view.getBoundingClientRect(), x = (e.clientX - box.left) / box.width;
        visitor.turning = Math.max(0, 1 - x / EDGE) - Math.max(0, 1 - (1 - x) / EDGE);
      }
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (e.pointerType !== 'mouse') visitor.look(-dx * 2.6, -dy * 2.6); // drag the view, as in a street map
    Object.assign(drag, { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) });
  });
  listen(document, 'pointerup', (e) => {
    if (drag?.id !== e.pointerId) return;
    if (drag.moved < 6 && !onClick(e.pointerType === 'mouse' && aiming() ? null : e) && e.pointerType === 'mouse' && !paused()) capture();
    drag = null;
  });
  listen(document, 'pointercancel', () => { drag = null; });
  listen(document.documentElement, 'pointerleave', () => { visitor.turning = 0; });
  listen(document, 'pointerlockchange', () => {
    if (locked() && paused()) document.exitPointerLock(); // a question opened in the meantime
    else if (!paused()) freed = !locked();
    update();
  });

  // A thumb stick, which the stylesheet shows on touch screens.
  const stick = Object.assign(document.createElement('div'), { className: 'stick' }), knob = document.createElement('i');
  stick.append(knob);
  stage.append(stick);
  let thumb = null;
  const steer = (e) => {
    const box = stick.getBoundingClientRect(), r = box.width / 2;
    let x = (e.clientX - box.left - r) / r, y = (e.clientY - box.top - r) / r;
    const size = Math.max(1, Math.hypot(x, y));
    [x, y] = [x / size, y / size];
    visitor.stick = [x, -y];
    knob.style.translate = `${x * r * 0.6}px ${y * r * 0.6}px`;
  };
  const release = () => { thumb = null; visitor.stick = [0, 0]; knob.style.translate = ''; };
  listen(stick, 'pointerdown', (e) => { thumb = e.pointerId; stick.setPointerCapture(thumb); steer(e); });
  listen(stick, 'pointermove', (e) => { if (e.pointerId === thumb) steer(e); });
  listen(stick, 'pointerup', release);
  listen(stick, 'pointercancel', release);

  capture();
  const stop = () => {
    off.abort();
    stick.remove();
    visitor.keys.clear();
    if (locked()) document.exitPointerLock();
    stage.classList.remove('aiming');
  };
  return { capture, update, stop };
}
