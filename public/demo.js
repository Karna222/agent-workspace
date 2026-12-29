// Made-up agents, run through the same office logic as real ones.

import { Office } from './office.js';

const CREW = [
  { agent: 'blog', role: 'cooking-blog', task: 'Tidy up the recipe pages', relaxed: true, helpers: [] },
  { agent: 'game', role: 'puzzle-game', task: 'Add a daily challenge', relaxed: true, helpers: [] },
  { agent: 'shop', role: 'checkout-app', task: 'Add gift cards to the checkout page', helpers: [
    ['Explore', 'Find where discounts are applied'], ['test-writer', 'Cover gift card edge cases'], ['general-purpose', 'Compare gift card providers']] },
  { agent: 'site', role: 'marketing-site', task: 'Make the pricing page load faster', helpers: [
    ['code-reviewer', 'Review the image loading change'], ['Explore', 'List every large image']] },
  { agent: 'data', role: 'weekly-report', task: 'Build the Friday sales report', helpers: [['Plan', 'Outline the report sections']] },
];
const STEPS = {
  library: ['Reading checkout.ts', 'Searching for “applyDiscount”', 'Reading README.md', 'Finding files “*.test.ts”', 'Reading prices.json'],
  desk: ['Editing checkout.ts', 'Writing gift-card.test.ts', 'Editing pricing.css', 'Writing report.md'],
  terminal: ['Running the tests', 'Installing packages', 'Building the site', 'Checking types'],
  phone: ['Reading docs.example.com', 'Searching the web for “lazy loading”', 'Using calendar: list events'],
  board: ['Updating the plan', 'Messaging a teammate'],
};
const ASKS = [
  ['Needs your OK: Install the payment library', 'Bash', { command: 'npm install gift-card-kit', description: 'Install the payment library' }],
  ['Has a question for you', 'AskUserQuestion', { questions: [
    { question: 'When should a gift card expire?', header: 'Expiry', options: [
      { label: 'Never', description: 'Simplest for customers' }, { label: 'After 1 year', description: 'Common in shops' }, { label: 'After 5 years', description: 'Required in some places' }] },
    { question: 'Which amounts should we sell?', header: 'Amounts', multiSelect: true, options: [
      { label: '$10', description: 'A small thank-you' }, { label: '$25', description: 'The usual choice' }, { label: '$100', description: 'For big occasions' }] }] }],
  ['Needs your OK: Editing pricing.css', 'Edit', { file_path: '/projects/shop/pricing.css', old_string: '.price {\n  color: gray;\n}', new_string: '.price {\n  color: black;\n  font-weight: 600;\n}' }],
  ['Has a plan for you to approve', 'ExitPlanMode', { plan: '1. Add a gift card box to the checkout page\n2. Take the gift card off the total\n3. Test cards that are empty, expired or used twice' }],
];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function startDemo(onState) {
  const office = new Office();
  const timers = new Set();
  let calls = 0, asked = 0;
  const questions = new Map(); // id -> { question, seen, done }
  const send = (e) => { office.apply(e); onState({ now: Date.now(), agents: office.snapshot() }); };
  const later = (ms, fn) => {
    const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
    timers.add(t);
  };

  function work(who, left, end) {
    if (left <= 0) return end();
    const next = () => later(900 + Math.random() * 2200, () => work(who, left - 1, end));
    if (!asked || Math.random() < 0.09) {
      const [doing, tool, input] = ASKS[asked++ % ASKS.length], id = `ask${asked}`;
      const settle = (allow) => {
        if (!questions.delete(id)) return;
        office.settle(id, allow);
        send({ ...who, status: 'thinking', doing: allow ? 'Getting on with it' : 'Trying something else' });
        next();
      };
      const q = { question: { tool, input, cwd: '/projects/shop' }, seen: false, settle };
      questions.set(id, q);
      send({ ...who, status: 'waiting', doing, ask: id });
      return later(45000 + Math.random() * 15000, () => { if (!q.seen) settle(true); }); // answered in a terminal, say
    }
    const place = pick(['library', 'library', 'desk', 'desk', 'desk', 'terminal', 'terminal', 'phone', 'board']);
    const call = `c${calls++}`;
    send({ ...who, status: 'working', place, doing: pick(STEPS[place]), call });
    later(4000 + Math.random() * 6000, () => {
      send({ ...who, end: true, call, failed: place === 'terminal' && Math.random() < 0.3 });
      next();
    });
  }

  function lead({ helpers, relaxed, ...who }) {
    const { agent, role, task } = who;
    send({ agent, role, status: 'thinking', doing: 'Reading your message', task });
    helpers.forEach(([type, job], i) => later(2500 + i * 3500 + Math.random() * 2000, () => {
      const helper = { agent: `${agent}/${i}-${calls++}`, lead: agent, role: type };
      send({ agent, status: 'working', place: 'board', doing: `Briefing a helper: ${job}`, brief: { type, task: job } });
      send({ ...helper, status: 'thinking', doing: 'Reading the brief' });
      later(1500, () => work(helper, 6 + Math.floor(Math.random() * 8), () => send({ ...helper, status: 'done' })));
    }));
    later(3000, () => work({ agent, role }, (relaxed ? 3 : 12) + Math.floor(Math.random() * 6), () => {
      send({ agent, status: 'idle', doing: 'Finished, ready for more' });
      later((relaxed ? 70000 : 30000) + Math.random() * 20000, () => lead({ helpers, relaxed, ...who }));
    }));
  }

  // Open mid-day: some are already home and relaxing when you arrive.
  onState({ now: Date.now(), agents: [] });
  CREW.forEach((c, i) => {
    if (!c.relaxed) return later(i * 900, () => lead(c));
    send({ agent: c.agent, role: c.role, task: c.task, status: 'idle', doing: 'Finished, ready for more' });
    later(35000 + i * 15000, () => lead(c));
  });
  const reply = (body) => ({ ok: Boolean(body), status: body ? 200 : 410, json: () => body });
  return {
    question: (id) => { const q = questions.get(id); if (q) q.seen = true; return reply(q?.question); },
    answer: (id, { allow }) => { const q = questions.get(id); q?.settle(allow); return reply(q && {}); },
    rename: (agent, name) => { office.rename(agent, name); onState({ now: Date.now(), agents: office.snapshot() }); },
    stop: () => timers.forEach(clearTimeout),
  };
}
