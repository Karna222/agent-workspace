# Agent house

A 3D house where your AI agents live. Each one is a character with a name and a face, and you can see at a glance who is working, who is relaxing and who needs you.

| Where | What the agent is doing |
| --- | --- |
| Computer room | **Working.** At a desk to write or think, at the bookshelves to read and search files, at the server racks to run commands, on the phone to use the web or a connected service (MCP), and at the whiteboard to plan or brief a helper |
| Front porch | **Waiting for you**: a permission, a question or a plan |
| Everywhere else | On a break: playing in the game room, cooking, eating, watching TV, playing the piano, brushing their teeth, asleep in bed, dancing garba, or out in the garden |

Drag to look around, scroll or pinch to zoom, and right-drag to move. Walls that would block your view drop out of the way. Pick someone to follow them, see their recent steps, or rename them.

Press **Walk around inside** to visit in first person. Walk with W A S D or the arrow keys, hold Shift to run, and move the mouse to look, with no need to click. On a phone, use the stick and drag to look. Press X or **Exit first person** to leave. Doors open for you, and people look up when you come close.

Agents on a break sometimes start dancing **garba** round the lamp in the garden, and others join in. Press **Start garba**, or G, to call everyone who's free. They leave the circle as soon as they have work to do.

## Answer your agents

When an agent needs you, it waits on the front porch. Pick it, press N, or walk up, look at it and press E, and answer right there: say yes or no to a command or an edit, choose an answer to a question, or approve a plan. If you say no, you can tell it what to do instead.

- **Open the link that `npm start` prints.** It ends in a key that changes each time the house starts. Without it you can watch but not answer, so an agent can't approve its own requests.
- The question still shows in your terminal or editor too. Answer in either place, and the first answer counts.
- Yes means just this once. The house never sets up an "always allow".
- You always see the full command or file before you say yes.

## Who's who

Agents from the same session wear the same colour. Leads have a star by their name; helpers (subagents) are a little shorter and wear a badge. A project keeps the same character each time.

## Use it with Claude Code

You need Node 20 or later. There is nothing to install.

```sh
npm run connect   # once: adds hooks to ~/.claude/settings.json (a backup is saved)
npm start         # prints the link to your house
```

Open the link, then start a **new** Claude Code session in any project on the same computer. `npm run disconnect` removes the hooks.

If you connected before the house could answer questions, run `npm run connect` again.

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
- `hooks/answer.mjs`: waits for your answer and hands it to Claude Code. `public/talk.js` is the panel where you give it.
- `public/office.js`: the state. The server and the demo share it.
- `public/plan.js`: the floor plan as plain data. Move furniture, add a room or invent an activity here.
- `public/house.js` and `public/person.js`: the 3D models, all made in code. `public/scene.js` moves everyone around.
- `public/garba.js`: the steps of the dance, and how someone joins a circle that's already moving.
- `public/nav.js`: finds walking routes. `public/doors.js` opens and closes the doors, and `public/walk.js` is first person. The tests check that every spot can be reached.
- `public/vendor/`: a copy of [Three.js](https://threejs.org) 0.188 (MIT), so there is nothing to install.
- `npm test` runs the tests.

## Good to know

- **Privacy:** the server only listens on your computer. Hooks send file names, search terms, command descriptions and the start of your prompts, never file contents, command output or full commands. The exception is when an agent asks for your OK: the full request goes to the house so you can read it, is shown only with your key, and is forgotten once answered. Only names you choose are saved, in `data/`.
- **Speed:** hooks run in the background, and do nothing if the house is closed. Unattended runs (`claude -p`) never wait for the house.
- **After you approve something in the terminal**, the agent stays on the porch until that step finishes, because Claude Code has no "approved" event. Answering it again in the house then does nothing.
- **Some questions can only be answered where you started the session**, such as network access for a sandboxed command or a form from a connected service.
- **Cloud sessions** can't reach a house running on your computer, so only local sessions show up.
