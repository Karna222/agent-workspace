import { startDemo } from './demo.js';
import { Scene } from './scene.js';
import { questionForm, titleFor } from './talk.js';

const $ = (id) => document.getElementById(id);
const WORDS = { working: 'Working', thinking: 'Thinking', waiting: 'Needs you', idle: 'On a break' };

let state = { now: Date.now(), agents: [] };
let skew = 0; // server clock minus ours
let demo = null, stream = null, hasServer = false, lost = false;
let selected = null;

let scene = null;
try {
  scene = new Scene($('view'), { onPick: select, onChange: () => setTimeout(render), 
    onLeave: () => walk(false), onEscape: () => ($('talk').hidden ? walk(false) : select(null)), prompt: $('near'),
    paused: () => !$('talk').hidden });
} catch (err) { // no 3D graphics here: the list still works
  console.error(err);
  $('view').textContent = 'This browser can’t draw 3D graphics, but the list still shows what everyone is doing.';
  $('overview').hidden = $('walk').hidden = $('garba').hidden = $('bhangra').hidden = true;
}

function take(next) {
  state = next;
  skew = next.now - Date.now();
  if (selected && !state.agents.some((a) => a.id === selected)) selected = null;
  scene?.update(state.agents);
  render();
}

function select(id) {
  selected = id === selected ? null : id;
  const agent = state.agents.find((a) => a.id === selected);
  if (agent) {
    $('agent-name').value = agent.name;
    scene?.focus(agent.id);
  } else scene?.overview();
  render();
  if (agent?.asks?.length) $('talk-title').focus({ preventScroll: true });
}

// ---- answering agents ----

// The link that npm start prints ends in a key. Without it you can watch, but not answer.
const KEY = 'house-key';
function readKey() {
  if (location.hash.length < 10) return;
  try { localStorage.setItem(KEY, location.hash.slice(1)); } catch {}
  history.replaceState(null, '', location.pathname + location.search);
  shown = null; // try again with the new key
  render();
}
const key = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
const live = {
  question: (id) => fetch(`api/question?id=${encodeURIComponent(id)}`, { headers: { 'x-house-key': key() } }),
  answer: (id, reply) => fetch('api/answer', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-house-key': key() }, body: JSON.stringify({ id, reply }),
  }),
};

let shown = null; // the question in the panel
async function renderTalk(agent) {
  const id = agent?.asks?.[0] ?? null;
  $('talk').hidden = !id;
  $('talk-name').textContent = agent?.name ?? '';
  if (id === shown) return;
  shown = id;
  if (!id) { if (!document.activeElement?.matches('#card input')) scene?.capture(); return; }
  document.exitPointerLock?.();
  $('hint').hidden = true;
  $('talk-title').textContent = agent.doing;
  $('talk-body').replaceChildren();
  let res = null;
  try { res = demo ? demo.question(id) : await live.question(id); } catch {}
  if (shown !== id) return;
  if (!res?.ok) {
    $('talk-body').textContent = res?.status === 403 ? 'To answer from here, open the link that “npm start” printed. You can also answer where you started the session.'
      : res?.status === 410 ? 'This was just answered somewhere else.' : 'Couldn’t reach the house server. You can answer where you started the session.';
    return;
  }
  const question = await res.json();
  if (shown !== id) return;
  $('talk-title').textContent = titleFor(question.tool);
  const form = questionForm(question, async (reply) => {
    form.inert = true;
    let sent = null;
    try { sent = demo ? demo.answer(id, reply) : await live.answer(id, reply); } catch {}
    if (sent?.ok) return;
    form.inert = false;
    say(sent?.status === 410 ? 'That was already answered somewhere else.' : 'Your answer didn’t get through. Try again, or answer where you started the session.');
  });
  // One question can follow another, so ignore clicks meant for the last one.
  form.inert = true;
  setTimeout(() => { form.inert = false; }, 700);
  $('talk-body').replaceChildren(form);
}

const talkToNear = () => { if (scene.near && scene.near !== selected) select(scene.near); };
$('near').onclick = talkToNear;
$('talk-close').onclick = () => select(null);
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input') && e.code !== 'Escape') return;
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat;
  if (e.code === 'KeyE' && scene?.walking && plain) talkToNear();
  if (e.code === 'KeyN' && plain) nextInNeed();
  if (e.code === 'KeyG' && plain && $('talk').hidden) startDance('garba');
  if (e.code === 'KeyB' && plain && $('talk').hidden) startDance('bhangra');
  if (e.code === 'Escape' && !scene?.walking && !$('talk').hidden) select(null);
});
addEventListener('hashchange', readKey);

function say(text, ms = 7000) {
  $('hint').textContent = text;
  $('hint').hidden = false;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => { $('hint').hidden = true; }, ms);
}

const ago = (t) => {
  const s = Math.max(0, Math.round((Date.now() + skew - t) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function render() {
  const { agents } = state;
  if (scene) scene.selected = selected;
  const waiting = agents.filter((a) => a.status === 'waiting');
  const busy = agents.filter((a) => a.status === 'working' || a.status === 'thinking').length;
  const summary = agents.length ? `${agents.length} home, ${busy} busy` : 'The house is empty';
  if ($('summary').textContent !== summary) $('summary').textContent = summary;
  $('needs').hidden = !waiting.length;
  setText($('needs').firstElementChild, waiting.length === 1 ? `${waiting[0].name} needs you` : `${waiting.length} agents need you`);
  document.title = (waiting.length ? `(${waiting.length}) ` : '') + 'Agent house';

  $('empty').hidden = Boolean(demo) || agents.length > 0 || !hasServer;
  $('notice').hidden = !demo && !lost;
  $('notice-text').textContent = demo ? 'Demo: these agents are made up.' : 'Lost contact with the house server. Trying again.';
  $('go-live').hidden = !demo || !hasServer;

  renderStaff(agents);
  renderCard(agents.find((a) => a.id === selected));
  renderTalk(agents.find((a) => a.id === selected));
}

// Rows are updated in place, never rebuilt, so a click or keyboard focus isn't lost mid-update.
const rows = new Map();
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

function makeRow(id) {
  const [face, name, role, doing, status, where] =
    [el('canvas', { width: 112, height: 112 }), el('b'), el('small'), el('span', { className: 'doing' }), el('b'), el('span')];
  const button = el('button', { type: 'button', onclick: () => select(id) }, face,
    el('span', { className: 'who' }, name, role, doing), el('span', { className: 'state' }, status, where));
  return { item: el('li', {}, button), button, face, name, role, doing, status, where };
}

function renderStaff(agents) {
  const leads = agents.filter((a) => !agents.some((b) => b.id === a.lead));
  const ordered = leads.flatMap((l) => [l, ...agents.filter((a) => a.lead === l.id)]);
  for (const [id, row] of rows) if (!agents.some((a) => a.id === id)) { row.item.remove(); rows.delete(id); }
  ordered.forEach((a, i) => {
    let row = rows.get(a.id);
    if (!row) rows.set(a.id, (row = makeRow(a.id)));
    const { room, activity } = scene?.whereabouts(a.id) ?? {};
    const look = `${a.seat}|${a.team}|${a.lead}`;
    if (row.look !== look) { row.look = look; scene?.portrait(a, row.face); }
    setText(row.name, a.name);
    setText(row.role, a.role);
    setText(row.doing, activity ?? a.doing);
    setText(row.status, WORDS[a.status]);
    setText(row.where, room ?? ago(a.since));
    row.button.setAttribute('aria-pressed', a.id === selected);
    row.item.className = `${leads.includes(a) ? 'lead' : 'helper'} ${a.status}`;
    if ($('staff').children[i] !== row.item) $('staff').insertBefore(row.item, $('staff').children[i] ?? null);
  });
}

function renderCard(a) {
  $('card').hidden = !a;
  if (!a) return;
  $('card-task').textContent = a.task || a.doing;
  $('card-where').hidden = a.status !== 'waiting' || a.asks?.length > 0 || a.doing.startsWith('Stopped');
  $('card-log').replaceChildren(...a.log.map((l) =>
    el('li', { className: l.failed ? 'failed' : '' }, el('span', { textContent: l.text }), el('time', { textContent: ago(l.at) }))));
}

$('overview').onclick = () => { if (selected) select(null); else scene.overview(); };
$('walk').onclick = () => walk(true);
$('exit').onclick = () => walk(false);
for (const id of ['garba', 'bhangra']) $(id).onclick = () => startDance(id);

function startDance(id) {
  if (selected) select(null);
  if (scene && !scene.dance(id)) say('Everyone is busy right now. Agents dance when they’re on a break.');
}

function walk(on) {
  const touch = matchMedia('(pointer: coarse)').matches;
  $('stage').classList.toggle('walking', on);
  $('overview').hidden = $('walk').hidden = $('garba').hidden = $('bhangra').hidden = on;
  $('exit').hidden = !on;
  $('walk').blur(); // so Space and Enter don't press it again
  $('hint').hidden = true;
  if (on) say(touch
    ? 'Use the stick to walk and drag to look. Tap someone to see what they’re doing.'
    : 'Walk with W A S D or the arrow keys, and hold Shift to run. Move the mouse to look. Click someone to see what they’re doing. Press G for garba or B for bhangra. Press X to exit, or Esc to free the mouse.', 14_000);
  if (on) scene.walk(); else scene.leave();
}
$('close').onclick = () => select(null);
// Each press moves on to the next one, so you can go through everybody who is waiting.
function nextInNeed() {
  const waiting = state.agents.filter((a) => a.status === 'waiting');
  const next = waiting[(waiting.findIndex((a) => a.id === selected) + 1) % waiting.length];
  if (next && next.id !== selected) select(next.id);
}
$('needs').onclick = nextInNeed;
$('rename').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('agent-name').value.trim();
  if (!name || !selected) return;
  if (demo) return demo.rename(selected, name);
  await fetch('api/rename', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: selected, name }),
  }).catch(() => {});
};
$('try-demo').onclick = goDemo;
$('go-live').onclick = goLive;

function goDemo() {
  stream?.close();
  stream = null;
  lost = false;
  selected = null;
  scene?.clear();
  demo = startDemo(take);
}

function goLive() {
  demo?.stop();
  demo = null;
  selected = null;
  scene?.clear();
  stream = new EventSource('api/stream');
  stream.onmessage = (e) => { lost = false; take(JSON.parse(e.data)); };
  stream.onerror = () => { lost = true; render(); };
}

setInterval(render, 5000); // keep the "12s" labels moving

readKey();
// With a server behind the page, show real agents. On its own, show the demo.
try {
  const res = await fetch('api/state');
  hasServer = res.ok && Array.isArray((await res.json()).agents);
} catch {}
if (hasServer) goLive();
else goDemo();
