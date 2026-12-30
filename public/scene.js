// Runs the house: who goes where, the camera, name tags, and drawing each frame.

import * as T from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { Doors, doorAhead } from './doors.js';
import { buildHouse, setScreen } from './house.js';
import * as bhangra from './bhangra.js';
import * as garba from './garba.js';
import { inSight, route } from './nav.js';
import { Person, lookFor } from './person.js';
import { DOORS, GATE, LIFE, STROLL, WORK, roomAt } from './plan.js';
import { EYES, Visitor, controls } from './walk.js';

const DANCES = { garba: { ...garba, MIDDLE: garba.GARBO }, bhangra: { ...bhangra, MIDDLE: bhangra.DHOL } };
const SPEED = 3.1; // metres a second
const SETTLE = 1800; // stay at least this long, so quick tool calls don't cause jitter
const VIEW = { target: [3.2, 0, 0.9], from: [0.33, 0.93, 1.02] };

export class Scene {
  constructor(stage, { onPick, onChange, onLeave, onEscape, prompt, paused }) {
    this.stage = stage;
    Object.assign(this, { onLeave, onEscape, prompt, paused });
    this.near = null; // on foot: whoever you're looking at that needs an answer
    this.onChange = onChange;
    this.people = new Map();
    this.selected = null;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');

    const r = (this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    r.toneMapping = T.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.domElement.setAttribute('role', 'img');
    r.domElement.setAttribute('aria-label', '3D house showing where each agent is. The staff list has the same information as text.');
    this.tags = document.createElement('div');
    this.tags.className = 'tags';
    stage.append(r.domElement, this.tags);

    this.scene = new T.Scene();
    const env = new T.PMREMGenerator(r);
    this.scene.environment = env.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.34;
    this.sky = new T.HemisphereLight('#e4f3ff', '#d9b98c', 1.15);
    this.scene.add(this.sky);
    const sun = new T.DirectionalLight('#ffe6bd', 2.9);
    sun.position.set(15.2, 21, 12);
    sun.target.position.set(3.7, 0, 1);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(innerWidth < 900 ? 2048 : 4096);
    Object.assign(sun.shadow.camera, { left: -22.5, right: 22.5, top: 20, bottom: -20, near: 4, far: 52 });
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 2.5;
    this.scene.add(sun, sun.target);
    this.house = buildHouse(this.scene);
    this.doors = new Doors();

    this.camera = new T.PerspectiveCamera(26, 1, 1, 160);
    const c = (this.controls = new OrbitControls(this.camera, r.domElement));
    Object.assign(c, { enableDamping: true, dampingFactor: 0.08, minDistance: 9, maxDistance: 92, minPolarAngle: 0.15, maxPolarAngle: 1.36, zoomSpeed: 0.8 });
    c.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.PAN };
    c.addEventListener('start', () => { this.flight = null; this.follow = false; });

    let down = null;
    r.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    r.domElement.addEventListener('pointerup', (e) => {
      if (!this.visitor && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const id = this.#at(e); if (id) onPick(id); }
    });
    this.pick = onPick;
    new ResizeObserver(() => this.#resize()).observe(stage);
    this.#resize();
    this.overview(true);

    let last = performance.now();
    r.setAnimationLoop((now) => {
      const dt = now - last;
      last = now;
      this.#step(now, dt);
      this.#draw(now, Math.min(dt / 1000, 0.1));
    });
  }

  /** Take in the latest list of agents. */
  update(agents) {
    const now = performance.now();
    const ids = new Set(agents.map((a) => a.id));
    for (const p of this.people.values()) if (!ids.has(p.agent.id)) p.leaving = true;
    for (const agent of agents) {
      let p = this.people.get(agent.id);
      if (!p) {
        p = { x: GATE.x, z: GATE.z, face: GATE.face, path: [], spots: {}, goal: null, spot: null, arrived: 0, changed: now, seed: Math.random() * 100 };
        this.people.set(agent.id, p);
      }
      if (p.agent?.doing !== agent.doing || p.agent?.actions !== agent.actions) p.changed = now;
      p.agent = agent;
      p.leaving = false;
      const look = lookFor(agent), key = JSON.stringify(look);
      if (p.key !== key) {
        if (p.body) this.scene.remove(p.body.root);
        p.key = key;
        p.body = new Person(look);
        p.body.root.traverse((o) => { o.userData.agent = agent.id; });
        this.scene.add(p.body.root);
      }
      if (!p.tag) this.#makeTag(p);
    }
  }

  clear() { for (const [id, p] of this.people) this.#remove(id, p); }

  /** Which room someone is in, and what they're up to if they're on a break. */
  whereabouts(id) {
    const p = this.people.get(id);
    if (!p) return {};
    const break_ = p.agent.status === 'idle' && p.life && p.goal === p.life.id;
    return { room: roomAt(p.x, p.z).name, activity: break_ && !p.path.length ? p.life.doing : break_ ? 'Taking a break' : null };
  }

  get walking() { return Boolean(this.visitor); }

  /** Step into the house in first person, starting on the front path. */
  walk() {
    if (this.visitor) return;
    this.flight = null;
    this.follow = false;
    this.controls.enabled = false;
    this.visitor = new Visitor();
    this.house.outlook.visible = true;
    this.scene.fog = new T.Fog('#dff0ee', 45, 135);
    this.#lens();
    this.steering = controls(this.visitor, this.renderer.domElement, this.stage, {
      onClick: (e) => { const id = this.#at(e); if (id) this.pick(id); return id; },
      onLeave: () => this.onLeave(),
      onEscape: () => this.onEscape(),
      paused: this.paused,
    });
  }

  /** Let the mouse look around again, after it was needed for something else. */
  capture() { this.steering?.capture(); }

  /** Back to looking at the house from above. */
  leave() {
    if (!this.visitor) return;
    this.steering.stop();
    this.steering = null;
    this.visitor = null;
    this.#meet();
    this.house.outlook.visible = false;
    this.scene.fog = null;
    this.controls.enabled = true;
    this.settled = false; // put the walls back at once
    this.#lens();
    this.overview(true);
  }

  // From above, a long lens keeps the house looking like a model. On foot, a wide one.
  #lens() {
    this.sky.intensity = this.visitor ? 2 : 1.15; // indoors needs more light
    Object.assign(this.camera, this.visitor ? { fov: 64, near: 0.07, far: 260 } : { fov: 26, near: 1, far: 160 });
    this.camera.updateProjectionMatrix();
  }

  overview(now = false) {
    if (this.visitor) return;
    this.follow = false;
    const wide = this.camera.aspect;
    // Fit the whole plot, or on a narrow screen most of the house.
    const distance = wide > 1.35 ? 54 : wide > 1 ? 62 : 84;
    const from = new T.Vector3(...VIEW.from).normalize().multiplyScalar(distance);
    this.#fly(new T.Vector3(...VIEW.target), from, now);
  }

  /** Call everyone who's free to dance garba or bhangra. Returns how many are dancing or on their way. */
  dance(id) {
    const now = performance.now(), life = LIFE.find((l) => l.id === id), { x, z } = DANCES[id].MIDDLE;
    const free = [...this.people.values()].filter((p) => p.agent.status === 'idle' && !p.leaving);
    free.sort((a, b) => (b.life === life) - (a.life === life)); // whoever is dancing already stays in
    const dancers = free.slice(0, DANCES[id].DANCERS);
    for (const p of dancers) Object.assign(p, { life, lifeUntil: now + 90_000 });
    if (dancers.length && !this.visitor) {
      this.follow = false;
      const from = this.camera.position.clone().sub(this.controls.target);
      this.#fly(new T.Vector3(x, 0.6, z), from.setLength(Math.min(from.length(), 17)));
    }
    return dancers.length;
  }

  focus(id) {
    const p = this.people.get(id);
    if (!p || this.visitor) return;
    this.follow = true;
    const from = this.camera.position.clone().sub(this.controls.target);
    this.#fly(new T.Vector3(p.x, 0.8, p.z), from.setLength(Math.min(from.length(), 19)));
  }

  #fly(target, offset, now) {
    if (now || this.still.matches) {
      this.controls.target.copy(target);
      this.camera.position.copy(target).add(offset);
      this.controls.update();
      this.flight = null;
    } else this.flight = { target, offset };
  }

  /** A small picture of someone, for the staff list. */
  portrait(agent, canvas) {
    const look = lookFor(agent), key = JSON.stringify(look);
    this.faces ??= new Map();
    if (!this.faces.has(key)) {
      if (!this.studio) {
        const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        r.setSize(160, 160, false);
        r.toneMapping = T.NeutralToneMapping;
        const s = new T.Scene(), light = new T.DirectionalLight('#fff0d8', 2.6), cam = new T.PerspectiveCamera(20, 1, 0.1, 20);
        light.position.set(2, 3, 4);
        s.add(new T.HemisphereLight('#ffffff', '#e0c8a8', 2.1), light);
        cam.position.set(0.75, 1.42, 3.3);
        cam.lookAt(0, 1.1, 0);
        this.studio = { r, s, cam };
      }
      const { r, s, cam } = this.studio, body = new Person({ ...look, helper: false });
      body.pose('stand', 0, 0, { still: true });
      s.add(body.root);
      r.render(s, cam);
      s.remove(body.root);
      const copy = Object.assign(document.createElement('canvas'), { width: 160, height: 160 });
      copy.getContext('2d').drawImage(r.domElement, 0, 0);
      this.faces.set(key, copy);
    }
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(this.faces.get(key), 0, 0, canvas.width, canvas.height);
  }

  // ---- deciding where to go ----

  #goal(p, now) {
    if (p.leaving) return 'gate';
    const { status, place } = p.agent;
    if (status !== 'idle') p.life = null;
    if (status === 'waiting') return 'front';
    if (status === 'working') return place;
    // Thinking: `place` is where the last step was. Many steps take milliseconds, so still
    // walk over there, then drift back to the desk.
    if (status === 'thinking') return now - p.changed < 6000 ? place : 'desk';
    if (!p.life || (now > p.lifeUntil && !p.path.length)) this.#pickLife(p, now);
    return p.life.id;
  }

  #pickLife(p, now) {
    const used = (l) => [...this.people.values()].filter((q) => q !== p && q.life === l).length;
    const options = LIFE.filter((l) => l !== p.life && used(l) < l.spots.length);
    // Nobody can resist a dance once it has started.
    const pull = (l) => l.weight * (DANCES[l.id] && used(l) ? 4 : 1);
    let n = Math.random() * options.reduce((sum, l) => sum + pull(l), 0);
    p.life = options.find((l) => (n -= pull(l)) <= 0) ?? options[0] ?? LIFE[0];
    p.lifeUntil = now + (DANCES[p.life.id] ? 60_000 : 22_000) + Math.random() * 20_000;
  }

  #claim(p, goal) {
    if (goal === 'gate') return { ...GATE, pose: 'stand' };
    const spots = WORK[goal] ?? p.life.spots;
    // A desk is kept for as long as you're here; other spots are first come, first served.
    for (const k of Object.keys(p.spots)) if (k !== 'desk' && k !== goal) delete p.spots[k];
    if (p.spots[goal] === undefined) {
      const taken = new Set([...this.people.values()].map((q) => q.spots[goal]));
      const open = spots.map((_, i) => i).filter((i) => !taken.has(i));
      p.spots[goal] = open.length ? open[['front', 'desk', 'garba', 'bhangra'].includes(goal) ? 0 : Math.floor(Math.random() * open.length)] : spots.length + Math.floor(Math.random() * spots.length);
    }
    const i = p.spots[goal], s = spots[i % spots.length];
    if (i < spots.length) return s;
    return { ...s, x: s.x + 0.55, z: s.z + (Math.cos(s.face) < 0 ? 0.55 : -0.55), pose: s.pose === 'type' ? 'read' : s.pose }; // full: stand beside
  }

  // Garba and bhangra are danced in a circle that keeps moving, so head for where your gap will be by the time you get there.
  #meetRing(p, now) {
    let far = 0, [x, z] = [p.x, p.z];
    for (const [nx, nz] of route(x, z, p.spot.x, p.spot.z) ?? []) { far += Math.hypot(nx - x, nz - z); [x, z] = [nx, nz]; }
    p.spot = { ...p.spot, ...DANCES[p.goal].joinAt(p.spots[p.goal], now / 1000 + far / SPEED + 0.6) };
  }

  // One step of the dance. Until there's a gap for them, newcomers keep time where they stand.
  #dance(p, now, dt, jump) {
    const { MIDDLE, dancer } = DANCES[p.goal];
    if (now / 1000 < p.spot.starts && !jump) return Math.atan2(MIDDLE.x - p.x, MIDDLE.z - p.z);
    const to = dancer(p.spots[p.goal], this.still.matches ? 0 : now / 1000), dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
    const k = jump || !d ? 1 : Math.min(1, (0.8 * SPEED * dt) / 1000 / d); // step in, or catch up if they got there late
    p.x += dx * k;
    p.z += dz * k;
    return k < 1 ? Math.atan2(dx, dz) : to.face;
  }

  #step(now, dt) {
    const jump = this.still.matches || dt > 3000; // reduced motion, or back from a hidden tab
    for (const [id, p] of this.people) {
      const goal = this.#goal(p, now);
      const settled = !p.path.length && now - p.arrived > SETTLE;
      if (goal !== p.goal && (settled || jump || goal === 'front' || p.goal === null)) {
        p.goal = goal;
        p.spot = this.#claim(p, goal);
        if (DANCES[goal]) this.#meetRing(p, now);
        p.path = route(p.x, p.z, p.spot.x, p.spot.z) ?? [[p.spot.x, p.spot.z]];
        this.onChange();
      } else if (goal === 'walk' && !p.path.length && now - p.arrived > 700 && !this.still.matches) {
        const [x, z] = STROLL[Math.floor(Math.random() * STROLL.length)]; // keep strolling
        p.path = route(p.x, p.z, x, z) ?? [];
      }
      let left = jump ? Infinity : ((p.goal === 'walk' ? 1.5 : SPEED) * dt) / 1000;
      let aim = null;
      p.held = false;
      while (p.path.length && left > 0) {
        const door = jump ? -1 : doorAhead(p);
        if (door >= 0 && !this.doors.isOpen(door)) { // stop and open it first
          p.held = true;
          aim = p.path[0][1] < p.z ? Math.PI : 0;
          break;
        }
        const [x, z] = p.path[0], dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
        if (d > 0.02) aim = Math.atan2(dx, dz);
        if (d <= left) {
          [p.x, p.z] = [x, z];
          p.path.shift();
          left -= d;
          if (!p.path.length) { p.arrived = now; this.onChange(); }
        } else {
          p.x += (dx / d) * left;
          p.z += (dz / d) * left;
          left = 0;
        }
      }
      if (!p.path.length && DANCES[p.goal]) aim = this.#dance(p, now, dt, jump);
      else if (!p.path.length && p.goal !== 'walk') aim = this.near === id ? Math.atan2(this.visitor.x - p.x, this.visitor.z - p.z) : p.spot.face;
      if (aim !== null) {
        const turn = Math.atan2(Math.sin(aim - p.face), Math.cos(aim - p.face));
        p.face += turn * (jump ? 1 : 1 - Math.exp(-dt / 75));
      }
      if (p.leaving && p.goal === 'gate' && !p.path.length) this.#remove(id, p);
    }
    const people = [...this.people.values()];
    this.#keepDrumming(people, now);
    this.doors.step(dt, people, this.visitor);
    this.steering?.update();
    if (this.visitor && this.paused()) this.visitor.turning = 0;
    this.visitor?.step(Math.min(dt, 250) / 1000, this.doors, people);
    this.#meet();
  }

  // If whoever plays the dhol goes back to work, one of the dancers takes over.
  #keepDrumming(people, now) {
    if (people.some((p) => p.spots.bhangra === 0)) return;
    const next = people.find((p) => p.goal === 'bhangra' && !p.path.length && now / 1000 > p.spot.starts);
    if (next) { next.spots.bhangra = 0; next.spot = { ...next.spot, pose: 'dhol' }; }
  }

  // Look at someone who needs you and they turn to talk. Of several, the one nearest the middle of your view.
  #meet() {
    let near = null, best = 0;
    if (this.visitor) for (const [id, p] of this.people) {
      if (p.agent.status !== 'waiting' || p.path.length || p.leaving) continue;
      const dx = p.x - this.visitor.x, dz = p.z - this.visitor.z, d = Math.hypot(dx, dz);
      const facing = (-dx * Math.sin(this.visitor.yaw) - dz * Math.cos(this.visitor.yaw)) / d;
      // From across the porch you must look right at them. Up close, roughly is enough.
      if (d < 6 && facing > best && facing > (d < 1.5 ? 0.6 : 0.95) && this.#visible(p)) { best = facing; near = id; }
    }
    this.near = near;
  }

  #remove(id, p) {
    this.scene.remove(p.body.root);
    p.tag.remove();
    p.bubble.remove();
    this.people.delete(id);
  }

  // ---- drawing ----

  #poseOf(p) {
    if (p.held) return 'open';
    if (p.path.length) return 'walk';
    if (p.goal === 'desk' && p.spot.pose === 'type' && p.agent.status !== 'working') return 'think';
    if (DANCES[p.goal] && !this.still.matches && performance.now() / 1000 < p.spot.starts) return p.goal === 'garba' ? 'clap' : 'bounce';
    return p.goal === 'walk' ? 'stand' : p.spot?.pose ?? 'stand';
  }

  #draw(now, dt) {
    const t = now / 1000, still = this.still.matches;
    const typing = new Set();
    this.house.busyRacks = false;
    this.house.playing = new Set();
    for (const p of this.people.values()) {
      const pose = this.#poseOf(p);
      p.body.root.position.set(p.x, 0.01, p.z);
      p.body.root.rotation.y = p.face;
      const together = DANCES[p.goal] && !p.path.length; // on the same beat as everyone else
      p.body.pose(pose, together ? t : t + p.seed, dt, { y: p.spot?.y, still, gaze: this.#gaze(p) });
      if (!p.path.length) this.house.playing.add(p.goal);
      if (pose === 'dhol') this.house.playing.add('dhol');
      if (!p.path.length && p.goal === 'desk') typing.add(p.spots.desk);
      if (!p.path.length && p.goal === 'terminal' && p.agent.status === 'working') this.house.busyRacks = true;
    }
    this.house.screens.forEach((s, i) => setScreen(s, typing.has(i)));
    if (!still || !this.drawnOnce) for (const f of this.house.live) f(t, this.house);
    this.drawnOnce = true;

    this.house.doors.forEach((swing, i) => swing(this.doors.state[i].open));

    // Tall walls drop when they stand between you and the rooms.
    const { x, z } = this.camera.position.clone().sub(this.controls.target).setY(0).normalize();
    for (const s of this.house.sides) {
      const want = this.visitor ? 1 : !s.normal ? 0 : x * s.normal[0] + z * s.normal[1] > 0.12 ? 0 : 1;
      s.height += (want - s.height) * (still || this.visitor || !this.settled ? 1 : 1 - Math.exp(-dt * 9));
      s.group.scale.y = Math.max(s.height, 0.001);
      s.group.visible = s.height > 0.02;
    }
    this.settled = true;

    if (this.visitor) {
      const { x: vx, z: vz, yaw, pitch } = this.visitor;
      this.camera.position.set(vx, EYES, vz);
      this.camera.rotation.set(pitch, yaw, 0, 'YXZ');
    } else if (this.follow && this.selected) {
      const p = this.people.get(this.selected);
      if (p) {
        const to = new T.Vector3(p.x, 0.8, p.z);
        if (this.flight) this.flight.target = to;
        else {
          const step = to.sub(this.controls.target).multiplyScalar(1 - Math.exp(-dt * 4));
          this.controls.target.add(step);
          this.camera.position.add(step);
        }
      }
    }
    if (this.flight) {
      const k = 1 - Math.exp(-dt * 4.5), offset = this.camera.position.clone().sub(this.controls.target);
      this.controls.target.lerp(this.flight.target, k);
      const length = T.MathUtils.lerp(offset.length(), this.flight.offset.length(), k);
      offset.lerp(this.flight.offset, k).setLength(length);
      this.camera.position.copy(this.controls.target).add(offset);
      if (offset.distanceTo(this.flight.offset) < 0.05 && this.controls.target.distanceTo(this.flight.target) < 0.05) this.flight = null;
    }
    if (!this.visitor) this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.#labels(now);
  }

  #resize() {
    const { clientWidth: w, clientHeight: h } = this.stage;
    if (!w || !h) return;
    const before = this.camera.aspect;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.size = [w, h];
    if (!this.follow && Math.abs(before - w / h) > 0.15) this.overview(true);
  }

  // People look up when you come close, if you're roughly in front of them.
  #gaze(p) {
    if (!this.visitor || p.path.length || p.spot?.y) return null;
    const dx = this.visitor.x - p.x, dz = this.visitor.z - p.z;
    if (Math.hypot(dx, dz) > 2.4 || !this.#visible(p)) return null;
    const turn = Math.atan2(Math.sin(Math.atan2(dx, dz) - p.face), Math.cos(Math.atan2(dx, dz) - p.face));
    return Math.abs(turn) < 1.9 ? Math.max(-1.1, Math.min(1.1, turn)) : null;
  }

  // On foot you can't see through walls, so names behind them stay hidden too.
  #visible(p) {
    if (!this.visitor) return true;
    const shut = DOORS.filter((_, i) => !this.doors.isOpen(i)).map((d) => [d.x - d.width / 2, d.x + d.width / 2, d.z - 0.05, d.z + 0.05]);
    return inSight(this.visitor.x, this.visitor.z, p.x, p.z, shut);
  }

  /** Who is under the pointer, or in the middle of the view if there is no pointer. */
  #at(e) {
    const box = this.stage.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(e ? new T.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2) : new T.Vector2(), this.camera);
    let best = null, score = this.visitor ? 0.5 : 0.75;
    for (const p of this.people.values()) {
      const d = ray.ray.distanceToPoint(new T.Vector3(p.x, 0.8, p.z));
      if (d < score && !p.leaving && this.#visible(p)) { score = d; best = p.agent.id; }
    }
    return best;
  }

  #makeTag(p) {
    p.tag = document.createElement('button');
    p.tag.type = 'button';
    p.tag.tabIndex = -1; // the staff list is the keyboard route
    p.tag.onclick = () => this.pick(p.agent.id);
    p.bubble = document.createElement('div');
    this.tags.append(p.tag, p.bubble);
  }

  // Name tags and speech bubbles are ordinary page elements floating over the picture.
  #labels(now) {
    const [w, h] = this.size, v = new T.Vector3();
    const ahead = this.near && !this.paused() && this.people.get(this.near);
    this.prompt.hidden = !ahead;
    if (ahead) { // floats on their chest, clear of the face and the speech bubble
      this.prompt.setAttribute('aria-label', `Talk to ${ahead.agent.name}`);
      v.set(ahead.x, 0.62, ahead.z).project(this.camera);
      const { offsetWidth: pw, offsetHeight: ph } = this.prompt;
      const x = Math.max(8, Math.min(w - pw - 8, (v.x * 0.5 + 0.5) * w - pw / 2)), y = Math.max(8, Math.min(h - ph - 16, (0.5 - v.y * 0.5) * h - ph / 2));
      this.prompt.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    const zoom = this.visitor ? 1.1 : 30 / this.camera.position.distanceTo(this.controls.target);
    const rank = (p) => (p.agent.id === this.selected ? 0 : p.agent.status === 'waiting' ? 1 : p.agent.status === 'idle' ? 3 : 2);
    const list = [...this.people.values()].sort((a, b) => rank(a) - rank(b) || b.changed - a.changed);
    const boxes = [];
    const hits = (x, y, ww, hh) => boxes.some(([a, b, c, d]) => x < a + c && a < x + ww && y < b + d && b < y + hh);
    const measure = (el, key, text, cls) => {
      if (el.dataset.key !== key) { el.dataset.key = key; el.textContent = text; el.className = cls; el.size = [el.offsetWidth, el.offsetHeight]; }
      return el.size;
    };
    for (const p of list) {
      const lying = !p.path.length && p.spot?.y;
      const tall = lying ? 1.35 : p.agent.lead ? 1.5 : 1.68;
      const sit = !p.path.length && ['type', 'sofa', 'eat', 'readSit', 'bench'].includes(p.spot?.pose) ? 0.12 : 0;
      v.set(p.x + (lying ? 1.3 : 0), tall + sit, p.z).project(this.camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h;
      const off = p.leaving || v.z > 1 || !this.#visible(p) || x < 0 || y < 0 || x > w || y > h;
      const { status, name, doing, id } = p.agent, chosen = id === this.selected, waiting = status === 'waiting';
      const [tw, th] = measure(p.tag, `${name}|${waiting}|${chosen}|${p.agent.lead}`, name, `tag${waiting ? ' waiting' : ''}${chosen ? ' chosen' : ''}${p.agent.lead ? '' : ' lead'}`);
      let ty = y - th - 2;
      for (let i = 0; i < 4 && hits(x - tw / 2, ty, tw, th); i++) ty -= th + 1;
      p.tag.style.visibility = off ? 'hidden' : '';
      if (!off) { p.tag.style.transform = `translate(${(x - tw / 2).toFixed(1)}px, ${ty.toFixed(1)}px)`; boxes.push([x - tw / 2, ty, tw, th]); }
      p.at = off ? null : [x, ty];

      const there = !p.path.length && p.goal === p.agent.place;
      let words = null;
      if (waiting || chosen) words = doing;
      else if (there && status === 'working') words = doing;
      else if (there && status === 'thinking' && now - p.changed < 5000) words = p.agent.log[0]?.text;
      if (chosen && status === 'idle') words = this.whereabouts(id).activity ?? doing;
      if (status === 'idle' && !chosen && !p.path.length && p.life?.id === 'sleep') words = 'Zzz';
      p.words = words;
    }
    for (const p of list) {
      const { status, id } = p.agent, chosen = id === this.selected;
      let show = Boolean(p.words && p.at);
      if (show) {
        const max = chosen ? 60 : zoom > 1 ? 40 : 26;
        const text = p.words.length > max ? p.words.slice(0, max - 1).trimEnd() + '…' : p.words;
        const failed = status !== 'waiting' && Date.now() - p.agent.failedAt < 4000;
        const [bw, bh] = measure(p.bubble, `${text}|${status === 'waiting'}|${failed}`, text, `bubble${status === 'waiting' ? ' waiting' : ''}${failed ? ' failed' : ''}`);
        const x = Math.max(6, Math.min(w - bw - 6, p.at[0] - bw / 2)), y = Math.max(4, p.at[1] - bh - 7);
        show = chosen || !hits(x - 2, y - 2, bw + 4, bh + 8);
        if (show) {
          boxes.push([x, y, bw, bh + 6]);
          p.bubble.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
          p.bubble.style.setProperty('--tail', `${(p.at[0] - x).toFixed(1)}px`);
        }
      }
      p.bubble.style.visibility = show ? '' : 'hidden';
    }
  }
}
