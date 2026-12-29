import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { attended, decide } from '../hooks/answer.mjs';
import { details, reveal, titleFor } from '../public/talk.js';
import { createServer } from '../server.mjs';

const hook = path.resolve(import.meta.dirname, '../hooks/office-hook.mjs');
const KEY = 'the-key';
let server, base;
before(async () => {
  server = createServer({ key: KEY });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const agent = async (id) => (await (await fetch(base + '/api/state')).json()).agents.find((a) => a.id === id);
const until = async (check) => {
  for (let i = 0; i < 100; i++) { const v = await check(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); }
  assert.fail('waited too long');
};
const answer = (id, reply, key = KEY) =>
  fetch(base + '/api/answer', { method: 'POST', body: JSON.stringify({ id, reply }), headers: key ? { 'x-house-key': key } : {} });

function start(session, event, tool, input, { args = ['--answer'], env = {} } = {}) {
  const clean = { ...process.env, AGENT_OFFICE_URL: base, CLAUDE_CODE_ENTRYPOINT: 'cli', ...env };
  const p = spawn(process.execPath, [hook, ...args], { env: clean });
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.stdin.end(JSON.stringify({ session_id: session, cwd: '/w/shop', hook_event_name: event, tool_name: tool, tool_input: input }));
  const done = new Promise((r) => p.on('close', (code) => r({ code, out })));
  return { p, done };
}
const asks = (session, tool, input, opts) => {
  const h = start(session, 'PermissionRequest', tool, input, opts);
  return until(async () => (await agent(session))?.asks[0]).then((id) => ({ ...h, id }));
};
const decision = async (h) => JSON.parse((await h.done).out).hookSpecificOutput.decision;

test('yes and no reach Claude Code, and the agent goes back to work', async () => {
  const yes = await asks('yes', 'Bash', { command: 'npm test' });
  assert.equal((await agent('yes')).status, 'waiting');
  assert.equal((await answer(yes.id, { allow: true })).status, 200);
  assert.deepEqual(await decision(yes), { behavior: 'allow' });
  assert.equal((await agent('yes')).status, 'thinking');
  const no = await asks('no', 'Bash', { command: 'rm -rf /' });
  await answer(no.id, { allow: false, note: 'Use the bin' });
  const d = await decision(no);
  assert.equal(d.behavior, 'deny');
  assert.match(d.message, /Use the bin/);
  assert.equal((await answer(no.id, { allow: true })).status, 410);
});

test('nobody can see or answer a question without the key', async () => {
  const h = await asks('locked', 'Bash', { command: 'curl secret-command' });
  for (const key of [null, '', 'wrong']) {
    assert.equal((await answer(h.id, { allow: true }, key)).status, 403);
    assert.equal((await fetch(`${base}/api/question?id=${h.id}`, { headers: key ? { 'x-house-key': key } : {} })).status, 403);
  }
  assert.doesNotMatch(await (await fetch(base + '/api/state')).text(), /secret-command|the-key/);
  assert.equal((await (await fetch(`${base}/api/question?id=${h.id}`, { headers: { 'x-house-key': KEY } })).json()).input.command, 'curl secret-command');
  assert.equal((await agent('locked')).status, 'waiting');
  h.p.kill();
});

test('questions need every answer', async () => {
  const input = { questions: [{ question: 'Colour?', options: [{ label: 'Red' }] }, { question: 'Size?', options: [{ label: 'Big' }] }] };
  const h = await asks('quiz', 'AskUserQuestion', input);
  for (const reply of [{}, { allow: true }, { allow: true, answers: { 'Colour?': 'Red' } }, { allow: true, answers: { 'Colour?': 'Red', 'Other?': 'x' } }]) {
    assert.equal((await answer(h.id, reply)).status, 400);
  }
  await answer(h.id, { allow: true, answers: { 'Colour?': 'Red', 'Size?': 'Big' } });
  assert.deepEqual((await decision(h)).updatedInput, { ...input, answers: { 'Colour?': 'Red', 'Size?': 'Big' } });
});

test('answering in the terminal clears the question here, and the hook decides nothing', async () => {
  const input = { command: 'npm run build' };
  const approved = await asks('t1', 'Bash', input);
  await start('t1', 'PostToolUse', 'Bash', { command: 'something else' }).done;
  assert.deepEqual((await agent('t1')).asks, [approved.id], 'another command finishing is not an answer');
  await start('t1', 'PostToolUse', 'Bash', input).done;
  assert.deepEqual(await approved.done, { code: 0, out: '' });
  assert.equal((await agent('t1')).status, 'thinking');
  const declined = await asks('t2', 'Bash', input);
  declined.p.kill(); // what Claude Code does
  await until(async () => !(await agent('t2')).asks.length);
  const left = await asks('t3', 'Bash', input);
  await start('t3', 'SessionEnd').done;
  assert.deepEqual(await left.done, { code: 0, out: '' });
});

test('two questions at once are answered one by one', async () => {
  const a = await asks('two', 'Bash', { command: 'a' });
  const b = start('two', 'PermissionRequest', 'Bash', { command: 'b' });
  await until(async () => (await agent('two')).asks.length === 2);
  await answer(a.id, { allow: true });
  await a.done;
  const now = await agent('two');
  assert.equal(now.status, 'waiting');
  await answer(now.asks[0], { allow: false });
  assert.equal((await decision(b)).behavior, 'deny');
});

test('unattended runs, old settings and a closed house never wait', async () => {
  assert.equal(attended({ CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }), false);
  for (const opts of [{ env: { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' } }, { args: [] }, { env: { AGENT_OFFICE_URL: 'http://127.0.0.1:1' } }]) {
    assert.deepEqual(await start('fast', 'PermissionRequest', 'Bash', { command: 'x' }, opts).done, { code: 0, out: '' });
  }
  assert.deepEqual((await agent('fast')).asks, []);
});

test('an odd reply decides nothing', () => {
  const p = { tool_name: 'Bash', tool_input: { command: 'x' } };
  for (const reply of [null, {}, { allow: 'yes' }, { allow: 1 }]) assert.equal(decide(p, reply), null);
  assert.equal(decide({ tool_name: 'AskUserQuestion', tool_input: {} }, { allow: true }), null);
});

test('you see everything you approve, even hidden characters', () => {
  const text = JSON.stringify(details({ tool: 'Bash', input: { command: 'ls\u202e #\u200b', dangerouslyDisableSandbox: true }, cwd: '/w' }));
  assert.match(text, /U\+202E/);
  assert.match(text, /U\+200B/);
  assert.match(text, /dangerouslyDisableSandbox/);
  assert.equal(reveal('plain\n\ttext é 日本 🎉'), 'plain\n\ttext é 日本 🎉');
  assert.equal(titleFor('mcp__my_mail__send_email'), 'Can I use my mail: send email?');
});
