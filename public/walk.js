// First person: you, walking round the house. Keyboard and mouse, or touch.

import { Doors } from './doors.js';
import { push } from './nav.js';
import { DOORS, GATE } from './plan.js';

export const EYES = 1.34; // a little taller than the agents
const WALK = 2.7, RUN = 4.8, TURN = 2.2, LOOK = 0.0024;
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

  look(dx, dy) {
    this.yaw -= dx * LOOK;
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * LOOK));
  }

  step(dt, doors = new Doors(), people = []) {
    const on = (k) => (this.keys.has(k) ? 1 : 0);
    this.yaw += (on('turnLeft') - on('turnRight')) * TURN * dt;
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

/** Connects the visitor to the keyboard, mouse and touch. Returns a function that disconnects it. */
export function controls(visitor, view, stage, { onClick, onLeave, onEscape }) {
  const off = new AbortController(), listen = (target, type, f, o = {}) => target.addEventListener(type, f, { ...o, signal: off.signal });
  const locked = () => document.pointerLockElement === view;
  // Not every browser or embedded page allows this. Dragging to look works either way.
  const lock = () => { try { view.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
  const typing = (e) => e.target.closest?.('input, textarea');

  listen(window, 'keydown', (e) => {
    if (e.code === 'Escape' && !locked()) return onEscape();
    const key = KEYS[e.code];
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyX') return onLeave(); // the exit button can't be clicked while the mouse is steering
    if (!key) return;
    visitor.keys.add(key);
    e.preventDefault();
  });
  listen(window, 'keyup', (e) => visitor.keys.delete(KEYS[e.code]));
  listen(window, 'blur', () => visitor.keys.clear());

  let drag = null;
  listen(view, 'pointerdown', (e) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    if (!locked()) view.setPointerCapture(e.pointerId);
  });
  listen(document, 'pointermove', (e) => {
    if (locked()) return visitor.look(e.movementX, e.movementY);
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, k = e.pointerType === 'touch' ? 2.6 : 1.8;
    visitor.look(-dx * k, -dy * k); // drag the view, as in a street map
    Object.assign(drag, { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) });
  });
  listen(document, 'pointerup', (e) => {
    if (drag?.id !== e.pointerId) return;
    if (drag.moved < 6 && !onClick(locked() ? null : e) && e.pointerType === 'mouse' && !locked()) lock();
    drag = null;
  });
  listen(document, 'pointercancel', () => { drag = null; });
  listen(document, 'pointerlockchange', () => stage.classList.toggle('locked', locked()));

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

  if (matchMedia('(pointer: fine)').matches) lock();
  return () => {
    off.abort();
    stick.remove();
    visitor.keys.clear();
    if (locked()) document.exitPointerLock();
    stage.classList.remove('locked');
  };
}
