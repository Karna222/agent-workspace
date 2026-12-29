// Claude Code runs this on each event. It must never slow down or break a session:
// it always exits 0, even when the house is closed. It prints nothing, except your
// answer to a permission request (with --answer), which it waits for beside the
// question in the terminal.

import { ask, attended, decide } from './answer.mjs';
import { translate } from './translate.mjs';

const at = Date.now(), parent = process.ppid;
const url = process.env.AGENT_OFFICE_URL || 'http://127.0.0.1:4545';
try {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const payload = JSON.parse(raw);
  const event = translate(payload, at);
  if (event && payload.hook_event_name === 'PermissionRequest' && process.argv.includes('--answer') && attended(process.env)) {
    // If Claude Code dies without telling us, stop waiting.
    setInterval(() => { try { process.kill(parent, 0); } catch { process.exit(0); } if (process.ppid !== parent) process.exit(0); }, 5000);
    const decision = decide(payload, await ask(url, event, payload));
    if (decision) await new Promise((done) => process.stdout.write(JSON.stringify(decision), done));
  } else if (event) {
    await fetch(new URL('/api/events', url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(900),
    });
  }
} catch {}
process.exit(0);
