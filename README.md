# Agent office

A pixel office where your AI agents walk around while they work. Each one has a name, a face and a desk, and where they stand tells you what they're doing.

| Where | What the agent is doing |
| --- | --- |
| Desk | Writing or editing files, or thinking |
| Library | Reading and searching files |
| Terminals | Running commands |
| Phones | Using the web or a connected service (MCP) |
| Planning | Planning, or briefing a helper |
| Front desk | **Waiting for you**: a permission, a question or a plan |
| Break room | Finished, ready for more |

Agents from the same session wear the same colour. Leads wear a tie and helpers (subagents) wear a badge. A project keeps the same character each time, and you can click anyone to see their recent steps or rename them.

## Use it with Claude Code

You need Node 20 or later. There is nothing to install.

```sh
npm run connect   # once: adds hooks to ~/.claude/settings.json (a backup is saved)
npm start         # opens the office at http://localhost:4545
```

Then start a **new** Claude Code session in any project on the same computer. `npm run disconnect` removes the hooks.

If you move this folder or change your Node install, run `npm run connect` again. Set `PORT` to use another port, and set `AGENT_OFFICE_URL` (for example `http://127.0.0.1:5000`) where Claude Code runs so its hooks can find it.

## Add any other agent

Post JSON whenever the agent does something:

```sh
curl localhost:4545/api/events -H 'content-type: application/json' -d '{
  "agent": "scraper-1", "name": "Robo", "role": "price scraper",
  "status": "working", "place": "phone", "doing": "Checking today'\''s prices"
}'
```

| Field | Meaning |
| --- | --- |
| `agent` | Required. Any id that stays the same for this agent |
| `status` | `working`, `thinking`, `waiting` (needs you), `idle` or `done` (leaves) |
| `place` | With `working`: `desk`, `library`, `terminal`, `phone` or `board` |
| `doing`, `task` | The current step, and the overall job |
| `name`, `role` | Shown on the name tag and staff list |
| `lead` | The id of the agent it helps, to put it on that team |

## How it works

```
Claude Code ──hook──▶ hooks/office-hook.mjs ──POST──▶ server.mjs ──stream──▶ the page
                      (translate.mjs: tool → place)   (public/office.js: who is doing what)
```

- `hooks/translate.mjs`: turns a hook payload into "go to the library, reading cart.ts". Change where tools send agents here.
- `public/office.js`: the state. The server and the demo share it.
- `public/scene.js` and `public/sprites.js`: the room and the people, all drawn in code.
- `npm test` runs the tests.

## Good to know

- **Privacy:** the server only listens on your computer. Hooks send file names, search terms, command descriptions and the start of your prompts, never file contents, command output or full commands. Only names you choose are saved, in `data/`.
- **Speed:** hooks run in the background, and do nothing if the office is closed.
- **After you approve something**, the agent stays at the front desk until that step finishes, because Claude Code has no "approved" event.
- **Cloud sessions** can't reach an office running on your computer, so only local sessions show up.
