import assert from 'node:assert/strict';
import { test } from 'node:test';
import { translate } from '../hooks/translate.mjs';
import { Office } from '../public/office.js';

const T = Date.now() - 100_000;
const hook = (name, extra = {}) => ({ session_id: 's1', cwd: '/home/me/shop', hook_event_name: name, ...extra });
function run(steps, office = new Office()) {
  for (const [at, name, extra] of steps) {
    const e = translate(hook(name, extra), T + at);
    if (e) office.apply(e);
  }
  return office;
}
const bash = (id) => ({ tool_name: 'Bash', tool_use_id: id, tool_input: { command: 'npm test', description: 'Run the tests' } });
const read = (id) => ({ tool_name: 'Read', tool_use_id: id, tool_input: { file_path: '/x/cart.ts' } });
const sub = { agent_id: 'h1', agent_type: 'Explore' };

test('a session walks in, works at the right place, and leaves', () => {
  const o = run([[0, 'SessionStart', { source: 'startup' }], [10, 'UserPromptSubmit', { prompt: 'Fix the cart' }], [20, 'PreToolUse', bash('a')]]);
  const [a] = o.snapshot();
  assert.equal(a.role, 'shop');
  assert.equal(a.task, 'Fix the cart');
  assert.deepEqual([a.status, a.place, a.doing], ['working', 'terminal', 'Run the tests']);
  run([[30, 'SessionEnd']], o);
  assert.equal(o.agents.size, 0);
});

test('a tool finishing before its start arrives does not leave the agent stuck', () => {
  const [a] = run([[0, 'UserPromptSubmit', { prompt: 'x' }], [12, 'PostToolUse', read('a')], [10, 'PreToolUse', read('a')]]).snapshot();
  assert.deepEqual([a.status, a.place, a.log[0].text], ['thinking', 'library', 'Reading cart.ts']);
});

test("Claude Code's own prompts don't replace the task you gave", () => {
  const [a] = run([[0, 'UserPromptSubmit', { prompt: 'Fix the cart' }], [9, 'UserPromptSubmit', { prompt: '<task-notification>\n…' }]]).snapshot();
  assert.equal(a.task, 'Fix the cart');
});

test('a late tool event does not wake an agent that already stopped', () => {
  const [a] = run([[0, 'UserPromptSubmit', { prompt: 'x' }], [50, 'Stop'], [40, 'PreToolUse', read('a')]]).snapshot();
  assert.equal(a.status, 'idle');
});

test('with tools side by side, one finishing shows the other', () => {
  const [a] = run([[0, 'PreToolUse', bash('a')], [1, 'PreToolUse', read('b')], [9, 'PostToolUse', read('b')]]).snapshot();
  assert.equal(a.doing, 'Run the tests');
});

test('waiting for permission holds until that tool runs', () => {
  const o = run([[0, 'PreToolUse', bash('a')], [1, 'PreToolUse', read('b')], [5, 'PermissionRequest', { ...bash(), tool_use_id: undefined }], [9, 'PostToolUse', read('b')]]);
  assert.equal(o.snapshot()[0].status, 'waiting');
  run([[8000, 'PostToolUse', bash('a')]], o);
  assert.equal(o.snapshot()[0].status, 'thinking');
});

test('a declined request clears when the agent moves on', () => {
  const [a] = run([[0, 'PreToolUse', bash('a')], [5, 'PermissionRequest', bash()], [9000, 'PreToolUse', read('b')]]).snapshot();
  assert.deepEqual([a.status, a.doing], ['working', 'Reading cart.ts']);
});

test('questions and plans wait at the front desk until answered', () => {
  const q = { tool_name: 'AskUserQuestion', tool_use_id: 'q', tool_input: {} };
  const o = run([[0, 'PreToolUse', q]]);
  assert.equal(o.snapshot()[0].status, 'waiting');
  run([[4000, 'PostToolUse', q]], o);
  assert.equal(o.snapshot()[0].status, 'thinking');
});

test('an open question keeps its agent on the porch, whatever else it starts', () => {
  const office = new Office();
  const now = Date.now();
  office.apply({ agent: 'a', status: 'waiting', doing: 'Needs your OK', ask: 'q1', at: now - 9000 }, now);
  office.apply({ agent: 'a', status: 'working', doing: 'Briefing a helper', at: now - 5000 }, now);
  office.apply({ agent: 'a', status: 'working', doing: 'Reading', call: 'c1', at: now - 4000 }, now);
  assert.equal(office.snapshot()[0].status, 'waiting');
  office.settle('q1', true, now);
  assert.equal(office.snapshot()[0].doing, 'Reading');
});

test('helpers join their lead with the task they were given, in either order', () => {
  const brief = ['PreToolUse', { tool_name: 'Agent', tool_use_id: 'g', tool_input: { subagent_type: 'Explore', description: 'Find the bug' } }];
  for (const steps of [[[0, ...brief], [5, 'SubagentStart', sub]], [[-9, 'SessionStart'], [5, 'SubagentStart', sub], [0, ...brief]]]) {
    const [lead, helper] = run(steps).snapshot();
    assert.deepEqual([helper.lead, helper.team, helper.role, helper.task], ['s1', lead.team, 'Explore', 'Find the bug']);
  }
});

test('helpers leave when they stop, and stray events do not bring them back', () => {
  const o = run([[0, 'SessionStart'], [5, 'SubagentStart', sub], [50, 'SubagentStop', sub], [40, 'PreToolUse', { ...sub, ...read('z') }]]);
  assert.deepEqual(o.snapshot().map((a) => a.id), ['s1']);
});

test("Claude Code's internal helpers never appear", () => {
  const o = run([[0, 'SessionStart'], [5, 'SubagentStop', { agent_id: 'internal', agent_type: '' }]]);
  assert.equal(o.agents.size, 1);
});

test('the same project gets the same character back, with its saved name', () => {
  const names = {};
  const first = run([[0, 'SessionStart']], new Office(names));
  assert.ok(first.rename('s1', 'Captain'));
  assert.equal(run([[0, 'SessionStart']], new Office(names)).snapshot()[0].name, 'Captain');
});

test('agents that vanish are sent home', () => {
  const o = run([[0, 'SessionStart']]);
  assert.equal(o.sweep(T + 30 * 60_000), false);
  assert.equal(o.sweep(T + 61 * 60_000), true);
  assert.equal(o.agents.size, 0);
});

test('commands are shown by program name only, since they can hold secrets', () => {
  const e = translate(hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'TOKEN=abc123 curl -H "x: s3cret" https://a.b' } }));
  assert.equal(e.doing, 'Running curl');
  assert.ok(!/abc123|s3cret/.test(JSON.stringify(e)));
});
