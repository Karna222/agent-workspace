import { startDemo } from './demo.js';
import { Scene } from './scene.js';
import { lookFor, sprite } from './sprites.js';

const $ = (id) => document.getElementById(id);
const WORDS = { working: 'Working', thinking: 'Thinking', waiting: 'Needs you', idle: 'On a break' };

let state = { now: Date.now(), agents: [] };
let skew = 0; // server clock minus ours
let demo = null, stream = null, hasServer = false, lost = false;
let selected = null;

const scene = new Scene($('room'), (id) => select(id));
document.fonts.load('600 16px "Pixelify Sans"');
document.fonts.load('500 16px "Atkinson Hyperlegible Next"');

function take(next) {
  state = next;
  skew = next.now - Date.now();
  if (selected && !state.agents.some((a) => a.id === selected)) selected = null;
  scene.update(state.agents);
  render();
}

function select(id) {
  selected = id === selected ? null : id;
  const agent = state.agents.find((a) => a.id === selected);
  if (agent) $('agent-name').value = agent.name;
  render();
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
  scene.selected = selected;
  const waiting = agents.filter((a) => a.status === 'waiting');
  const busy = agents.filter((a) => a.status === 'working' || a.status === 'thinking').length;
  const summary = agents.length ? `${agents.length} in, ${busy} busy` : 'The office is empty';
  if ($('summary').textContent !== summary) $('summary').textContent = summary;
  $('needs').hidden = !waiting.length;
  $('needs').textContent = waiting.length === 1 ? `${waiting[0].name} needs you` : `${waiting.length} agents need you`;
  document.title = (waiting.length ? `(${waiting.length}) ` : '') + 'Agent office';

  $('empty').hidden = Boolean(demo) || agents.length > 0 || !hasServer;
  $('notice').hidden = !demo && !lost;
  $('notice-text').textContent = demo ? 'Demo: these agents are made up.' : 'Lost contact with the office server. Trying again.';
  $('go-live').hidden = !demo || !hasServer;

  renderStaff(agents);
  renderCard(agents.find((a) => a.id === selected));
}

function renderStaff(agents) {
  const focused = document.activeElement?.dataset?.agent;
  const leads = agents.filter((a) => !agents.some((b) => b.id === a.lead));
  const ordered = leads.flatMap((l) => [l, ...agents.filter((a) => a.lead === l.id)]);
  $('staff').replaceChildren(...ordered.map((a) => {
    const face = el('canvas', { width: 20, height: 30 });
    face.getContext('2d').drawImage(sprite(lookFor(a), 'stand', 'down', 0), 0, 0);
    const button = el('button', { type: 'button', onclick: () => select(a.id) }, face,
      el('span', { className: 'who' },
        el('b', { textContent: a.name }), el('small', { textContent: a.role }),
        el('span', { className: 'doing', textContent: a.doing })),
      el('span', { className: 'state' }, el('b', { textContent: WORDS[a.status] }), el('span', { textContent: ago(a.since) })));
    button.dataset.agent = a.id;
    button.setAttribute('aria-pressed', a.id === selected);
    return el('li', { className: `${leads.includes(a) ? 'lead' : 'helper'} ${a.status}` }, button);
  }));
  if (focused) document.querySelector(`[data-agent="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

function renderCard(a) {
  $('card').hidden = !a;
  if (!a) return;
  $('card-task').textContent = a.task || a.doing;
  $('card-log').replaceChildren(...a.log.map((l) =>
    el('li', { className: l.failed ? 'failed' : '' }, el('span', { textContent: l.text }), el('time', { textContent: ago(l.at) }))));
}

$('close').onclick = () => select(null);
$('needs').onclick = () => {
  const next = state.agents.find((a) => a.status === 'waiting');
  if (next && next.id !== selected) select(next.id);
};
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
  scene.clear();
  demo = startDemo(take);
}

function goLive() {
  demo?.stop();
  demo = null;
  selected = null;
  scene.clear();
  stream = new EventSource('api/stream');
  stream.onmessage = (e) => { lost = false; take(JSON.parse(e.data)); };
  stream.onerror = () => { lost = true; render(); };
}

setInterval(render, 5000); // keep the "12s" labels moving

// With a server behind the page, show real agents. On its own, show the demo.
try {
  const res = await fetch('api/state');
  hasServer = res.ok && Array.isArray((await res.json()).agents);
} catch {}
if (hasServer) goLive();
else goDemo();
