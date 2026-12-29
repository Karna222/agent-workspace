// The office server: takes events in, streams the office's state to open pages.
// It listens on this computer only.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Office } from './public/office.js';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const MAX_BODY = 64 * 1024;
const MAX_QUESTION = 2 * 1024 * 1024; // a question can hold a whole file

/** @param key needed to see or answer a question, so that agents can't approve their own requests */
export function createServer({ namesFile, key = crypto.randomBytes(18).toString('base64url') } = {}) {
  let names = {};
  if (namesFile) {
    try { names = JSON.parse(fs.readFileSync(namesFile, 'utf8')); } catch {}
  }
  const office = new Office(names);
  const pages = new Set();
  const questions = new Map(); // id -> { question, reply } for each hook that is waiting
  let pending = null;

  const state = () => JSON.stringify({ now: Date.now(), agents: office.snapshot() });
  const changed = () => {
    // Let go of questions that were settled elsewhere. Their hooks then decide nothing.
    const open = new Set(office.snapshot().flatMap((a) => a.asks));
    for (const [id, q] of questions) if (!open.has(id)) { questions.delete(id); q.reply(null); }
    pending ??= setTimeout(() => {
      pending = null;
      const message = `data: ${state()}\n\n`;
      for (const page of pages) page.write(message);
    }, 40);
  };
  const sweeper = setInterval(() => {
    if (office.sweep()) changed();
    for (const page of pages) page.write(': still here\n\n');
  }, 20_000);
  sweeper.unref();

  const server = http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    // Other websites open in your browser must not be able to read or post to the office.
    const hostname = (req.headers.host ?? '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return send(403, { error: 'Open the house at localhost.' });
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(403, { error: 'Wrong origin.' });

    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    const trusted = same(req.headers['x-house-key'], key);
    try {
      if (req.method === 'GET' && pathname === '/api/state') return send(200, state());
      if (req.method === 'GET' && pathname === '/api/stream') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        res.write(`data: ${state()}\n\n`);
        pages.add(res);
        res.on('close', () => pages.delete(res));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/events') {
        const event = await readJson(req);
        if (typeof event?.agent !== 'string' || !event.agent) return send(400, { error: 'Send JSON with an "agent" id.' });
        delete event.ask; // only /api/ask can ask, since someone must be waiting for the answer
        if (office.apply(event)) changed();
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && pathname === '/api/ask') {
        const { event, question } = (await readJson(req, MAX_QUESTION)) ?? {};
        if (typeof event?.agent !== 'string' || !event.agent || typeof question?.tool !== 'string' || !question.input) {
          return send(400, { error: 'Send JSON with an "event" and a "question".' });
        }
        const id = crypto.randomUUID();
        questions.set(id, { question, reply: (r) => (r ? send(200, r) : send(410, { error: 'Settled elsewhere.' })) });
        res.on('close', () => { // the hook was stopped, so it was answered in the terminal
          if (questions.delete(id) && office.settle(id)) changed();
        });
        office.apply({ ...event, status: 'waiting', ask: id });
        changed();
        return;
      }
      if (pathname === '/api/question' || pathname === '/api/answer') {
        if (!trusted) return send(403, { error: 'Open the link that npm start printed.' });
        if (req.method === 'GET') {
          const q = questions.get(searchParams.get('id'));
          return q ? send(200, q.question) : send(410, { error: 'Already answered.' });
        }
        const { id, reply } = (await readJson(req)) ?? {};
        const q = questions.get(id);
        if (!q) return send(410, { error: 'Already answered.' });
        const problem = checkReply(q.question, reply);
        if (problem) return send(400, { error: problem });
        questions.delete(id);
        q.reply({ allow: reply.allow, note: reply.note, answers: reply.answers });
        office.settle(id, reply.allow);
        changed();
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && pathname === '/api/rename') {
        const { agent, name } = (await readJson(req)) ?? {};
        if (!office.rename(agent, name)) return send(404, { error: 'That agent has left, or the name is empty.' });
        if (namesFile) {
          fs.mkdirSync(path.dirname(namesFile), { recursive: true });
          fs.writeFileSync(namesFile, JSON.stringify(office.names, null, 2));
        }
        changed();
        return send(200, { ok: true });
      }
      if (req.method === 'GET') {
        const target = path.join(PUBLIC, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
        if (target.startsWith(PUBLIC) && fs.statSync(target, { throwIfNoEntry: false })?.isFile()) {
          return send(200, fs.readFileSync(target), TYPES[path.extname(target)] ?? 'application/octet-stream');
        }
      }
      send(404, { error: 'Not found.' });
    } catch (err) {
      send(err.status ?? 500, { error: err.status ? err.message : 'Something broke in the house server.' });
      if (!err.status) console.error(err);
    }
  });
  server.on('close', () => clearInterval(sweeper));
  return server;
}

const same = (a, b) => {
  const [x, y] = [a, b].map((s) => crypto.createHash('sha256').update(String(s ?? '')).digest());
  return Boolean(a) && crypto.timingSafeEqual(x, y);
};

function checkReply({ tool, input }, reply) {
  if (typeof reply?.allow !== 'boolean') return 'Say yes or no.';
  if (reply.note !== undefined && typeof reply.note !== 'string') return 'The note must be text.';
  if (!reply.allow || tool !== 'AskUserQuestion') return null;
  const wanted = (input.questions ?? []).map((q) => q.question);
  const given = Object.entries(reply.answers ?? {});
  const complete = given.length === new Set(wanted).size && given.every(([q, a]) => wanted.includes(q) && typeof a === 'string' && a.trim());
  return complete ? null : 'Answer every question.';
}

async function readJson(req, limit = MAX_BODY) {
  const fail = (status, message) => Object.assign(new Error(message), { status });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw fail(413, 'That event is too big.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw fail(400, 'Send valid JSON.'); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4545;
  const key = crypto.randomBytes(18).toString('base64url');
  const server = createServer({ key, namesFile: fileURLToPath(new URL('./data/names.json', import.meta.url)) });
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is taken. Is the house already open?` : err.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => console.log(
    `The house is open. Use this link, so you can answer your agents from inside:\n\n  http://localhost:${port}/#${key}\n`));
}
