// Turns a Claude Code hook payload into an office event.
// Only a short description leaves this file: never file contents, tool output or full commands.
// Payload reference: https://code.claude.com/docs/en/hooks

import { createHash } from 'node:crypto';
import path from 'node:path';

const file = (p) => (p ? String(p).split(/[\\/]/).pop() : 'a file');
const quote = (s) => `“${String(s ?? '').slice(0, 60)}”`;
const host = (u) => {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'a page'; }
};
// Commands can hold secrets, so fall back to the program's name only.
const program = (cmd) => {
  const word = String(cmd ?? '').trim().split(/\s+/).find((w) => !/^\w+=/.test(w)) ?? '';
  return /^[\w./-]+$/.test(word) ? file(word) : 'a command';
};

/** What a tool call looks like in the office: where the agent goes and what the bubble says. */
export function describeTool(name = '', input = {}) {
  const at = (place, doing) => ({ place, doing });
  switch (name) {
    case 'Read': return at('library', `Reading ${file(input.file_path)}`);
    case 'Grep': return at('library', `Searching for ${quote(input.pattern)}`);
    case 'Glob': return at('library', `Finding files ${quote(input.pattern)}`);
    case 'Skill': return at('library', `Looking up the ${input.skill ?? ''} skill`);
    case 'ToolSearch': return at('library', 'Looking for a tool');
    case 'Write': return at('desk', `Writing ${file(input.file_path)}`);
    case 'Edit': case 'MultiEdit': return at('desk', `Editing ${file(input.file_path)}`);
    case 'NotebookEdit': return at('desk', `Editing ${file(input.notebook_path)}`);
    case 'Bash': case 'PowerShell': return at('terminal', input.description || `Running ${program(input.command)}`);
    case 'Monitor': case 'BashOutput': case 'TaskOutput': return at('terminal', 'Watching a running job');
    case 'WebFetch': return at('phone', `Reading ${host(input.url)}`);
    case 'WebSearch': return at('phone', `Searching the web for ${quote(input.query)}`);
    case 'Agent': case 'Task': return at('board', `Briefing a helper: ${input.description ?? input.subagent_type ?? ''}`);
    case 'SendMessage': return at('board', 'Messaging a teammate');
    case 'TodoWrite': case 'TaskCreate': case 'TaskUpdate': case 'TaskList': case 'EnterPlanMode':
      return at('board', 'Updating the plan');
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  if (mcp) return at('phone', `Using ${mcp[1].replace(/_/g, ' ')}: ${mcp[2].replace(/[_-]/g, ' ')}`);
  return at('desk', `Using ${name || 'a tool'}`);
}

// Permission requests carry no id. This tells whether a finished call is the one you were asked
// about, without sending what the call was. An answered question comes back with answers added.
const print = (tool, input) => createHash('sha256')
  .update(JSON.stringify([tool, tool === 'AskUserQuestion' ? input.questions : tool === 'ExitPlanMode' ? null : input])).digest('hex').slice(0, 16);

const ASKS = { AskUserQuestion: 'Has a question for you', ExitPlanMode: 'Has a plan for you to approve' };

export function translate(p, at = Date.now()) {
  if (!p?.session_id) return null;
  const helper = Boolean(p.agent_id);
  const base = {
    agent: helper ? `${p.session_id}/${p.agent_id}` : p.session_id,
    lead: helper ? p.session_id : undefined,
    role: helper ? p.agent_type || 'helper' : path.basename(String(p.cwd ?? '').replace(/\\/g, '/')) || 'Claude Code',
    at,
  };
  const tool = p.tool_name;
  const input = p.tool_input ?? {};
  const call = p.tool_use_id;

  switch (p.hook_event_name) {
    case 'SessionStart':
      // Compaction restarts the context mid-turn; the agent hasn't gone anywhere.
      return p.source === 'compact' ? null : { ...base, status: 'idle', doing: 'Just walked in' };
    case 'UserPromptSubmit': {
      // Claude Code also submits prompts of its own, wrapped in tags, such as background results.
      const prompt = String(p.prompt ?? '').trim();
      if (/^<[a-z-]+>/.test(prompt)) return { ...base, status: 'thinking', doing: 'Reading a background result' };
      return { ...base, status: 'thinking', doing: 'Reading your message', task: prompt.slice(0, 200) };
    }
    case 'PreToolUse': {
      if (ASKS[tool]) return { ...base, status: 'waiting', tool, call, doing: ASKS[tool] };
      const brief = tool === 'Agent' || tool === 'Task'
        ? { type: input.subagent_type || 'general-purpose', task: input.description } : undefined;
      return { ...base, status: 'working', tool, call, print: print(tool, input), brief, ...describeTool(tool, input) };
    }
    case 'PermissionRequest':
      if (ASKS[tool]) return { ...base, status: 'waiting', tool, print: print(tool, input), doing: ASKS[tool], soft: true };
      return { ...base, status: 'waiting', tool, print: print(tool, input), doing: `Needs your OK: ${describeTool(tool, input).doing}` };
    case 'PostToolUse': {
      const id = p.tool_response?.agentId;
      const named = id && input.description ? { id: `${p.session_id}/${id}`, task: input.description } : undefined;
      return { ...base, end: true, tool, call, print: print(tool, input), helper: named };
    }
    case 'PostToolUseFailure':
      return { ...base, end: true, tool, call, print: print(tool, input), failed: !p.is_interrupt };
    case 'PermissionDenied':
      return { ...base, end: true, tool, call, print: print(tool, input), failed: true };
    case 'Notification':
      if (!/^(permission_prompt|elicitation_dialog|elicitation_url_dialog|agent_needs_input)$/.test(p.notification_type)) return null;
      return { ...base, status: 'waiting', doing: 'Needs your answer', soft: true };
    case 'SubagentStart':
      return { ...base, status: 'thinking', doing: 'Reading the brief' };
    case 'SubagentStop':
      return { ...base, status: 'done' };
    case 'TeammateIdle':
      return helper ? { ...base, status: 'idle', doing: 'Waiting for the next task' } : null;
    case 'Stop': {
      const tasks = p.background_tasks;
      const alone = Array.isArray(tasks) && !tasks.some((t) => /subagent|teammate|workflow/.test(t.type));
      const doing = tasks?.length
        ? `Waiting on ${tasks.length} background ${tasks.length === 1 ? 'task' : 'tasks'}` : 'Finished, ready for more';
      return { ...base, status: 'idle', doing, alone };
    }
    case 'StopFailure':
      return { ...base, status: 'waiting', doing: `Stopped: ${String(p.error ?? 'error').replace(/_/g, ' ')}` };
    case 'Interrupt':
      return { ...base, status: 'idle', doing: 'Interrupted' };
    case 'SessionEnd':
      return { ...base, status: 'done' };
  }
  return null;
}
