// The office's state: who is in, and what each agent is doing.
// Pure logic with no I/O, so the server and the in-browser demo share it.

export const PLACES = ['desk', 'library', 'terminal', 'phone', 'board'];
export const STATUSES = ['working', 'thinking', 'waiting', 'idle', 'done'];

const NAMES = ('Juno Otis Mabel Kit Priya Bram Wren Theo Lulu Ines Hugo Nori Pip Zadie Omar Faye Gus Mika Cleo ' +
  'Arlo Tess Remy Yuki Dot Ezra Suki Nell Idris Olive Paz Rafi Greta Milo Kofi Bea Lars Vera Tomo').split(' ');
const TEAM_COLOURS = 8;
const LOG_LENGTH = 14;
const MINUTE = 60_000;

export function hash(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

const clip = (value, max) => {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};

export class Office {
  /** @param names saved names by seat, e.g. { "my-app#0": "Ada" } */
  constructor(names = {}) {
    this.names = names;
    this.agents = new Map();
    this.gone = new Map(); // id -> when it left, so late events don't bring it back
    this.briefs = []; // helper tasks announced by a lead, not yet matched to a helper
  }

  /**
   * Apply one event. Returns true if anything changed.
   *
   * Events may arrive out of order (Claude Code runs each background hook as its own
   * process), so everything is judged by `at`, and tool calls are paired by `call`.
   */
  apply(e, now = Date.now()) {
    if (!e || !e.agent) return false;
    const at = Number.isFinite(e.at) ? Math.min(e.at, now) : now;

    if (e.brief) this.#addBrief(e, at);

    let a = this.agents.get(e.agent);
    if (e.status === 'done') {
      if (!a) return false; // Claude Code also reports internal helpers we never saw start
      this.#leave(a, at);
      return true;
    }
    if (!a) {
      if (e.end || at <= (this.gone.get(e.agent) ?? -1)) return false;
      a = this.#arrive(e, at, now);
    }

    if (e.role && !a.role) a.role = clip(e.role, 40);
    if (e.task) a.task = clip(e.task, 160);
    a.seen = Math.max(a.seen, at);
    if (e.alone) for (const h of this.#helpers(a.id)) this.#leave(h, at);
    if (e.helper) this.#nameTask(e.helper);

    if (e.end) this.#endCall(a, e, at);
    else if (e.status) this.#setStatus(a, e, at);
    return true;
  }

  rename(id, name) {
    const a = this.agents.get(id);
    const clean = clip(name, 14);
    if (!a || !clean) return false;
    a.name = clean;
    this.names[a.seat] = clean;
    return true;
  }

  /** A question you can answer from the house is over: answered here, or given up on by its agent. */
  settle(ask, allowed = false, now = Date.now()) {
    const a = [...this.agents.values()].find((b) => b.asks.some((q) => q.id === ask));
    if (!a) return false;
    const { print } = a.asks.find((q) => q.id === ask);
    a.asks = a.asks.filter((q) => q.id !== ask);
    if (!allowed) for (const [call, job] of a.running) if (job.print && job.print === print) a.running.delete(call);
    a.seen = now;
    this.#resume(a, now);
    return true;
  }

  /** Send home agents that went quiet without saying goodbye (a killed terminal, say). */
  sweep(now = Date.now()) {
    let changed = false;
    for (const a of [...this.agents.values()]) {
      const limit = a.lead ? 20 : a.status === 'idle' ? 60 : 180;
      if (now - a.seen > limit * MINUTE && !a.asks.length) { // an open question means it's still there
        this.#leave(a, now);
        changed = true;
      }
    }
    for (const [id, t] of this.gone) if (now - t > 60 * MINUTE) this.gone.delete(id);
    this.briefs = this.briefs.filter((b) => now - b.at < 5 * MINUTE);
    return changed;
  }

  snapshot() {
    return [...this.agents.values()].map(({ running, ended, wait, quietAt, asks, ...a }) => ({ ...a, asks: asks.map((q) => q.id) }));
  }

  #helpers(lead) {
    return [...this.agents.values()].filter((a) => a.lead === lead);
  }

  #arrive(e, at, now) {
    // Seats give recurring characters: the same project or helper type
    // gets the same name and face each time it comes in.
    const kind = clip(e.role || e.agent, 40);
    const taken = new Set([...this.agents.values()].map((a) => a.seat));
    let n = 0;
    while (taken.has(`${kind}#${n}`)) n++;
    const seat = `${kind}#${n}`;

    const a = {
      id: String(e.agent), seat, role: clip(e.role, 40), lead: e.lead ? String(e.lead) : null,
      name: this.names[seat] || clip(e.name, 14) || this.#pickName(seat),
      team: 0, task: '', status: 'idle', place: 'desk', doing: 'Just walked in',
      since: at, seen: at, arrived: now, actions: 0, failedAt: 0, log: [],
      running: new Map(), ended: new Set(), wait: null, quietAt: 0, asks: [],
    };
    const lead = a.lead && this.agents.get(a.lead);
    a.team = lead ? lead.team : this.#pickTeam(seat);
    this.agents.set(a.id, a);
    if (a.lead) {
      const i = this.briefs.findIndex((b) => b.lead === a.lead && b.type === a.role);
      if (i >= 0) a.task = this.briefs.splice(i, 1)[0].task;
    }
    return a;
  }

  #leave(a, at) {
    this.agents.delete(a.id);
    this.gone.set(a.id, at);
    for (const h of this.#helpers(a.id)) this.#leave(h, at);
  }

  #pickName(seat) {
    const used = new Set([...this.agents.values()].map((a) => a.name));
    const start = hash(seat) % NAMES.length;
    for (let i = 0; i < NAMES.length; i++) {
      const name = NAMES[(start + i) % NAMES.length];
      if (!used.has(name)) return name;
    }
    return `${NAMES[start]} ${this.agents.size}`;
  }

  #pickTeam(seat) {
    const used = new Set([...this.agents.values()].map((a) => a.team));
    const start = hash(seat) % TEAM_COLOURS;
    for (let i = 0; i < TEAM_COLOURS; i++) {
      const team = (start + i) % TEAM_COLOURS;
      if (!used.has(team)) return team;
    }
    return start;
  }

  // A lead says "I'm starting an Explore helper to do X" before (or, with
  // out-of-order hooks, just after) the helper itself shows up.
  #addBrief(e, at) {
    const task = clip(e.brief.task, 160);
    const type = clip(e.brief.type, 40);
    if (!task) return;
    const waiting = this.#helpers(e.agent).find((h) => h.role === type && !h.task && Math.abs(h.since - at) < 5000);
    if (waiting) waiting.task = task;
    else this.briefs.push({ lead: e.agent, type, task, at });
  }

  // Exact id-to-task match, known once the Agent tool returns.
  #nameTask({ id, task }) {
    const h = this.agents.get(id);
    if (h && task) h.task = clip(task, 160);
  }

  #setStatus(a, e, at) {
    if (!STATUSES.includes(e.status)) return;
    if (e.status === 'idle') {
      if (at < a.quietAt) return;
      a.quietAt = at;
      a.running.clear();
      a.wait = null;
      a.asks = a.asks.filter((q) => q.at > at);
      this.#show(a, 'idle', 'desk', e.doing || 'Finished, ready for more', at);
      return;
    }
    if (at < a.quietAt) return; // a straggler from the turn that already ended

    if (e.status === 'waiting') {
      if (e.call && a.ended.has(e.call)) return;
      if (e.ask) a.asks.push({ id: e.ask, tool: e.tool, print: e.print, doing: e.doing, at });
      if (e.soft && a.wait) return;
      a.wait = { tool: e.tool, call: e.call, print: e.print, at };
      this.#show(a, 'waiting', 'desk', e.doing || 'Needs your answer', at);
      return;
    }
    if (e.status === 'thinking') {
      a.asks = a.asks.filter((q) => q.at > at);
      if (a.asks.length) return;
      a.running.clear();
      a.wait = null;
      this.#show(a, 'thinking', 'desk', e.doing || 'Thinking', at);
      return;
    }

    // working
    const job = { place: PLACES.includes(e.place) ? e.place : 'desk', doing: clip(e.doing || 'Working', 120), print: e.print };
    if (e.call && a.ended.has(e.call)) { // already over: note it, but don't start it
      a.actions++;
      this.#log(a, job.doing, at, false);
      if (a.status === 'thinking') a.place = job.place;
      return;
    }
    if (a.wait) {
      // Calls made in the same batch as the question don't answer it. A later one does:
      // the agent has moved on, so the question was turned down or settled elsewhere.
      // With a question still open, nothing else moves it off the porch.
      if (a.asks.length || (e.call && at - a.wait.at < 1500)) {
        if (e.call) a.running.set(e.call, job);
        return;
      }
      a.wait = null;
      a.running.clear();
    }
    if (e.call) a.running.set(e.call, job);
    a.actions++;
    this.#show(a, 'working', job.place, job.doing, at);
  }

  #endCall(a, e, at) {
    if (e.call) {
      a.ended.add(e.call);
      if (a.ended.size > 200) a.ended.delete(a.ended.values().next().value);
    }
    const job = a.running.get(e.call);
    a.running.delete(e.call);
    if (e.failed) {
      a.failedAt = at;
      this.#log(a, `Failed: ${job?.doing ?? e.tool ?? 'last step'}`, at, true);
    }
    const asked = a.asks.findIndex((q) => q.tool === e.tool && q.print === e.print && q.at <= at);
    if (asked >= 0) a.asks.splice(asked, 1); // answered in the terminal
    if (at < a.quietAt || a.status === 'idle') return;
    if (a.wait && asked < 0) {
      const { call, print, tool } = a.wait;
      if (call ? call !== e.call : print && e.print ? print !== e.print : tool !== e.tool) return;
    }
    this.#resume(a, at);
  }

  // Back to work, unless there's another question to answer first.
  #resume(a, at) {
    if (a.asks.length) {
      const [q] = a.asks;
      a.wait = { tool: q.tool, print: q.print, at: q.at };
      return this.#show(a, 'waiting', 'desk', q.doing, at);
    }
    a.wait = null;
    if (a.status === 'idle') return;
    const next = [...a.running.values()].at(-1); // tools can run side by side
    if (next) this.#show(a, 'working', next.place, next.doing, at, false);
    else this.#show(a, 'thinking', a.place, 'Thinking', at, false);
  }

  #show(a, status, place, doing, at, log = true) {
    doing = clip(doing, 120);
    if (a.status !== status) a.since = at;
    Object.assign(a, { status, place, doing });
    if (log) this.#log(a, doing, at, false);
  }

  #log(a, text, at, failed) {
    if (a.log[0]?.text === text) return;
    a.log.unshift({ at, text, failed });
    a.log.length = Math.min(a.log.length, LOG_LENGTH);
  }
}
