// The panel where an agent asks you something and you answer.

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// Some characters are invisible or reorder text, so a command could look like another one. Spell them out.
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
export const reveal = (text) => String(text).replace(HIDDEN, (c) => `[U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}]`);

const TITLES = {
  Bash: 'Can I run this command?', PowerShell: 'Can I run this command?', Write: 'Can I write this file?',
  Edit: 'Can I change this file?', MultiEdit: 'Can I change this file?', NotebookEdit: 'Can I change this notebook?',
  Read: 'Can I read this file?', WebFetch: 'Can I open this page?', WebSearch: 'Can I search the web for this?',
  AskUserQuestion: 'I have a question', ExitPlanMode: 'Here’s my plan. Shall I start?',
};
const LABELS = {
  command: 'Command', file_path: 'File', content: 'Contents', old_string: 'Take out', new_string: 'Put in', url: 'Page', query: 'Search',
  notebook_path: 'Notebook', path: 'Folder', prompt: 'Instructions', plan: 'Plan', planFilePath: 'Plan saved in',
};

export function titleFor(tool) {
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool);
  return TITLES[tool] ?? (mcp ? `Can I use ${mcp[1].replace(/_/g, ' ')}: ${mcp[2].replace(/[_-]/g, ' ')}?` : `Can I use ${tool}?`);
}

/** Everything the agent wants to do, with nothing left out: you can't approve what you can't see. */
export function details({ tool, input, cwd }) {
  const parts = Object.entries(input).filter(([k]) => k !== 'description').map(([k, v]) =>
    [LABELS[k] ?? k.replace(/_/g, ' '), reveal(typeof v === 'string' ? v : JSON.stringify(v, null, 2))]);
  if (cwd && tool !== 'ExitPlanMode') parts.push(['In', reveal(cwd)]);
  return parts;
}

/** Builds the form for one question. Calls onReply with { allow, note, answers }. */
export function questionForm(question, onReply) {
  const { tool, input } = question;
  const form = el('form', { className: 'question' }), body = el('div', { className: 'body' });
  const button = (text, className, props = {}) => el('button', { textContent: text, className, type: 'button', ...props });
  form.append(body);
  if (tool === 'AskUserQuestion') {
    const asks = (input.questions ?? []).map((q, n) => choices(q, n));
    body.append(...asks.map((a) => a.node));
    const send = button('Send answer', 'yes', { type: 'submit' });
    form.append(el('div', { className: 'actions' }, send));
    const check = () => { send.disabled = !asks.every((a) => a.value()); };
    form.oninput = check;
    check();
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!send.disabled) onReply({ allow: true, answers: Object.fromEntries(asks.map((a) => [a.question, a.value()])) });
    };
    return form;
  }
  if (input.description) body.append(el('p', { textContent: reveal(input.description) }));
  for (const [label, text] of details(question)) {
    const short = !text.includes('\n') && text.length < 90, lines = text.split('\n').length;
    body.append(el('div', { className: 'part' }, el('b', { textContent: lines > 10 ? `${label} (${lines} lines, scroll to read them all)` : label }), el(short ? 'code' : 'pre', { textContent: text })));
  }
  const plan = tool === 'ExitPlanMode';
  const note = el('input', { type: 'text', maxLength: 1000, autocomplete: 'off', placeholder: plan ? 'What should change?' : 'What should they do instead?' });
  note.setAttribute('aria-label', 'If you say no, tell them why (optional)');
  const no = button(plan ? 'No, keep planning' : 'No', 'no'), yes = button(plan ? 'Yes, start' : 'Yes, just this once', 'yes');
  const refuse = () => onReply({ allow: false, note: note.value.trim() || undefined });
  yes.onclick = () => onReply({ allow: true });
  no.onclick = refuse;
  // Enter in the note box can only ever mean no.
  form.onsubmit = (e) => { e.preventDefault(); if (note.value.trim() && !no.disabled) refuse(); };
  form.append(el('div', { className: 'actions' }, yes, el('span', { className: 'refuse' }, note, no)));
  return form;
}

function choices(q, n) {
  const type = q.multiSelect ? 'checkbox' : 'radio', name = `q${n}`;
  const boxes = (q.options ?? []).map((o) => el('input', { type, name, value: o.label }));
  const other = el('input', { type, name }), text = el('input', { type: 'text', maxLength: 1000, autocomplete: 'off', placeholder: 'Something else' });
  text.setAttribute('aria-label', 'Something else');
  text.addEventListener('input', () => { other.checked = Boolean(text.value.trim()); });
  other.setAttribute('aria-label', 'Something else');
  other.addEventListener('change', () => { if (other.checked) text.focus(); });
  const node = el('fieldset', {}, el('legend', { textContent: reveal(q.question) }),
    ...boxes.map((box, i) => el('label', {}, box, el('span', {}, el('b', { textContent: reveal(q.options[i].label) }),
      el('small', { textContent: reveal(q.options[i].description ?? '') })))),
    el('div', { className: 'other' }, other, text));
  const value = () => [...boxes.filter((b) => b.checked).map((b) => b.value), ...(other.checked ? [text.value.trim() || null] : [])];
  return { node, question: q.question, value: () => (value().includes(null) ? '' : value().join(', ')) };
}
