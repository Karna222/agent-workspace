// Claude Code runs this on each event. It must never slow down or break a session:
// it prints nothing, gives up quickly, and always exits 0, even when the office is closed.

import { translate } from './translate.mjs';

const at = Date.now();
const url = process.env.AGENT_OFFICE_URL || 'http://127.0.0.1:4545';
try {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const event = translate(JSON.parse(raw), at);
  if (event) {
    await fetch(new URL('/api/events', url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(900),
    });
  }
} catch {}
process.exit(0);
