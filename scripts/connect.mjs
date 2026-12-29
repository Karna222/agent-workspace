// Adds (or with --remove, takes out) the office's hooks in your Claude Code user settings.
// Your other settings and hooks are left as they are, and a backup is written first.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure',
  'PermissionRequest', 'PermissionDenied', 'Notification', 'SubagentStart', 'SubagentStop', 'TeammateIdle',
  'Stop', 'StopFailure', 'Interrupt', 'SessionEnd'];

const remove = process.argv.includes('--remove');
const script = fileURLToPath(new URL('../hooks/office-hook.mjs', import.meta.url));
const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const target = path.join(dir, 'settings.json');

let text = null;
try {
  text = fs.readFileSync(target, 'utf8');
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
let settings = {};
if (text?.trim()) {
  try {
    settings = JSON.parse(text);
  } catch (err) {
    console.error(`${target} isn't valid JSON, so nothing was changed.\n${err.message}`);
    process.exit(1);
  }
}

const isOurs = (h) => (h.args ?? []).some((a) => /[\\/]hooks[\\/]office-hook\.mjs$/.test(a));
const hooks = settings.hooks ?? {};
for (const event of Object.keys(hooks)) {
  if (!Array.isArray(hooks[event])) continue;
  const had = hooks[event].length;
  hooks[event] = hooks[event]
    .map((group) => (group.hooks?.some(isOurs) ? { ...group, hooks: group.hooks.filter((h) => !isOurs(h)) } : group))
    .filter((group) => !Array.isArray(group.hooks) || group.hooks.length);
  if (had && !hooks[event].length) delete hooks[event];
}
if (!remove) {
  for (const event of EVENTS) {
    const hook = { type: 'command', command: process.execPath, args: [script], timeout: 5 };
    // Background hooks add no delay. SessionEnd must finish before Claude Code exits.
    // PermissionRequest waits for your answer, beside the usual question in the terminal.
    if (event === 'PermissionRequest') Object.assign(hook, { args: [script, '--answer'], timeout: 24 * 60 * 60 });
    else if (event !== 'SessionEnd' && event !== 'Interrupt') hook.async = true;
    (hooks[event] ??= []).push({ hooks: [hook] });
  }
}
if (Object.keys(hooks).length) settings.hooks = hooks;
else delete settings.hooks;

fs.mkdirSync(dir, { recursive: true });
if (text !== null) fs.writeFileSync(`${target}.before-agent-office`, text, { mode: 0o600 });
fs.writeFileSync(target, JSON.stringify(settings, null, 2) + '\n');

console.log(remove
  ? `Disconnected. Removed the office's hooks from ${target}.`
  : `Connected. Added hooks to ${target}.\nNow run "npm start", then start a new Claude Code session in any project.`);
if (text !== null) console.log(`Your previous settings are in ${target}.before-agent-office`);
