// Lets you answer Claude Code from the house: holds a permission request open until
// the house replies, then turns the reply into the decision Claude Code expects.
// The question also shows in the terminal as usual, and whichever is answered first wins.
// Reference: https://code.claude.com/docs/en/hooks#permissionrequest-decision-control

import http from 'node:http';

/** Unattended runs (claude -p, the Agent SDK) have nobody to ask, so never keep them waiting. */
export const attended = (env) => !/^sdk/.test(env.CLAUDE_CODE_ENTRYPOINT ?? '');

/** Send the question to the house. Resolves to the reply, or null if it was settled elsewhere. */
export function ask(url, event, payload) {
  const { tool_name: tool, tool_input: input, cwd } = payload;
  const body = JSON.stringify({ event, question: { tool, input, cwd } });
  return new Promise((resolve) => {
    // Not fetch: it gives up after five minutes, and people take longer than that.
    const req = http.request(new URL('/api/ask', url), { method: 'POST', headers: { 'content-type': 'application/json' } }, (res) => {
      let text = '';
      res.on('data', (d) => (text += d));
      res.on('close', () => { try { resolve(res.statusCode === 200 ? JSON.parse(text) : null); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.end(body);
  });
}

/** The reply, as Claude Code wants to hear it. Anything unexpected decides nothing. */
export function decide({ tool_name: tool, tool_input: input }, reply) {
  let decision = null;
  const note = typeof reply?.note === 'string' ? reply.note.trim() : '';
  if (reply?.allow === false) decision = { behavior: 'deny', message: note ? `The user said no, and added: ${note}` : 'The user said no.' };
  else if (reply?.allow === true && tool === 'AskUserQuestion') {
    if (reply.answers) decision = { behavior: 'allow', updatedInput: { ...input, answers: reply.answers } };
  } else if (reply?.allow === true) {
    // The house can only say yes to what was asked. It never sends back a changed command.
    decision = tool === 'ExitPlanMode' ? { behavior: 'allow', updatedInput: input } : { behavior: 'allow' };
  }
  return decision && { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } };
}
