import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createServer } from '../server.mjs';

const root = path.resolve(import.meta.dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'office-'));
const namesFile = path.join(tmp, 'names.json');
let server, base;
before(async () => {
  server = createServer({ namesFile });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(tmp, { recursive: true }); });

const post = (url, body, headers = {}) =>
  fetch(base + url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });
const state = async () => (await (await fetch(base + '/api/state')).json()).agents;

test('any program can post an agent, and the page hears about it', async () => {
  const stream = (await fetch(base + '/api/stream')).body.getReader();
  await stream.read();
  assert.equal((await post('/api/events', { agent: 'bot', name: 'Robo', role: 'scraper', status: 'working', place: 'phone', doing: 'Calling the API' })).status, 200);
  assert.match(new TextDecoder().decode((await stream.read()).value), /Calling the API/);
  await stream.cancel();
  assert.equal((await post('/api/rename', { agent: 'bot', name: 'Beep' })).status, 200);
  assert.equal((await state()).find((a) => a.id === 'bot').name, 'Beep');
  assert.equal(JSON.parse(fs.readFileSync(namesFile))['scraper#0'], 'Beep');
});

test('bad input and outside websites are turned away', async () => {
  assert.equal((await post('/api/events', 'nope')).status, 400);
  assert.equal((await post('/api/events', {})).status, 400);
  assert.equal((await post('/api/events', 'x'.repeat(70_000))).status, 413);
  assert.equal((await post('/api/events', { agent: 'x' }, { origin: 'https://evil.example' })).status, 403);
  const status = await new Promise((resolve) => http.get(base + '/api/state', { headers: { host: 'evil.example' } }, (r) => { r.resume(); resolve(r.statusCode); }));
  assert.equal(status, 403);
  const escape = await new Promise((resolve) => http.get(base + '/..%2fpackage.json', (r) => { r.resume(); resolve(r.statusCode); }));
  assert.equal(escape, 404);
});

const runHook = (url, payload) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(root, 'hooks/office-hook.mjs')], { env: { ...process.env, AGENT_OFFICE_URL: url } });
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => resolve([code, out]));
  p.stdin.end(payload);
});

test('the hook delivers events, and stays silent when the office is closed', async () => {
  const payload = JSON.stringify({ session_id: 'live', cwd: '/w/blog', hook_event_name: 'SessionStart' });
  assert.deepEqual(await runHook(base, payload), [0, '']);
  assert.ok((await state()).some((a) => a.id === 'live' && a.role === 'blog'));
  assert.deepEqual(await runHook('http://127.0.0.1:1', payload), [0, '']);
  assert.deepEqual(await runHook(base, 'not json'), [0, '']);
});

test('connect keeps other settings, is safe to repeat, and can be undone', () => {
  const file = path.join(tmp, 'settings.json');
  const original = { model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } };
  fs.writeFileSync(file, JSON.stringify(original));
  const connect = (...args) => spawnSync(process.execPath, [path.join(root, 'scripts/connect.mjs'), ...args], { env: { ...process.env, CLAUDE_CONFIG_DIR: tmp } });
  const read = () => JSON.parse(fs.readFileSync(file));
  connect();
  const once = read();
  assert.equal(once.hooks.Stop.length, 2);
  assert.equal(once.model, 'opus');
  connect();
  assert.deepEqual(read(), once);
  connect('--remove');
  assert.deepEqual(read(), original);
  fs.writeFileSync(file, '{ broken');
  assert.equal(connect().status, 1);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ broken');
});
