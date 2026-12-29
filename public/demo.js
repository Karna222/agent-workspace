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
const ASKS = ['Needs your OK: Installing packages', 'Has a question for you', 'Has a plan for you to approve'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function startDemo(onState) {
  const office = new Office();
  const timers = new Set();
  let calls = 0;
  const send = (e) => { office.apply(e); onState({ now: Date.now(), agents: office.snapshot() }); };
  const later = (ms, fn) => {
    const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
    timers.add(t);
  };

  function work(who, left, end) {
    if (left <= 0) return end();
    const next = () => later(900 + Math.random() * 2200, () => work(who, left - 1, end));
    if (Math.random() < 0.09) {
      send({ ...who, status: 'waiting', doing: pick(ASKS) });
      return later(9000 + Math.random() * 7000, () => { send({ ...who, status: 'thinking' }); next(); });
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
  return {
    rename: (agent, name) => { office.rename(agent, name); onState({ now: Date.now(), agents: office.snapshot() }); },
    stop: () => timers.forEach(clearTimeout),
  };
}
