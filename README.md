# Agent house

**See what your Claude Code agents are doing, in a 3D house where they live.** Each agent is a character with a name and a face. They work at computers, relax on their breaks, and wait on the front porch when they need you. You can answer them from inside the house.

![The house from above, with agents working in the computer room and two waiting on the porch](docs/house.jpg)

## Set it up

You need [Node.js](https://nodejs.org) 20 or later and [Claude Code](https://code.claude.com/docs/en/quickstart). There is nothing else to install.

**1. Get the project**

```sh
git clone https://github.com/Karna222/agent-workspace.git
cd agent-workspace
```

**2. Connect it to Claude Code** (only once)

```sh
npm run connect
```

This adds a few hooks to your Claude Code settings, so Claude Code can tell the house what it's doing. Your old settings are backed up first.

**3. Open the house**

```sh
npm start
```

Open the link it prints, and keep this terminal running.

**4. Start a new Claude Code session** in any project on the same computer, and give it something to do. Your agent walks in through the gate.

> **Just want a look?** Skip steps 2 and 4, and press **Watch a demo** on the page.

## Where to find your agents

| Place | What it means |
| --- | --- |
| **Computer room** | Working: writing at a desk, reading at the bookshelves, running commands at the servers, or using the web on the phone |
| **Front porch** | Waiting for you to answer something |
| **Anywhere else** | On a break: cooking, watching TV, playing games, sleeping, or out in the garden |

Agents from the same session wear the same colour. The main agent has a star by its name, and its helpers (subagents) are a little shorter and wear a badge.

## Controls

| To do this | Do this |
| --- | --- |
| Look around | Drag to turn, scroll to zoom, right-drag to move |
| Follow or rename an agent | Click it |
| Go to the next agent who needs you | Press **N** |
| Walk around inside | Click **Walk around inside** |
| Start a dance | Click **Start garba** or **Start bhangra**, or press **G** or **B** |

**While you walk around:** use W A S D or the arrow keys to walk, Shift to run, and the mouse to look. Look at an agent who needs you and press **E** to talk. Press **X** to leave. On a phone, use the stick to walk and drag to look.

## Answer your agents

When an agent is on the porch, click it. You can allow or refuse a command or an edit, answer a question, or approve a plan. If you say no, you can tell it what to do instead.

- The question also shows in your terminal. Answer in either place, and the first answer counts.
- You always see the whole command or change before you say yes.
- Yes means just this once. The house never sets up an "always allow".
- Use the link that `npm start` prints. It ends in a key, new each time, that lets you answer. Without it you can only watch, so an agent can't approve its own requests.

## Garba and bhangra

![Ten agents in festive clothes dancing garba in a circle around a lamp](docs/garba.jpg)

Agents on a break sometimes start dancing in the garden, and others join in. **Start garba** or **Start bhangra** calls everyone who's free, up to 10. They leave when they have work to do.

- **Garba**, from Gujarat: round the lamp, in for three claps, and spin back out.
- **Bhangra**, from Punjab: one agent plays the dhol, and the rest dance around them, one finger up and pumping to the beat.

No free agents? Send in ten made-up ones while the house is open:

```sh
node -e "for(let i=1;i<11;i++)fetch('http://localhost:4545/api/events',{method:'POST',body:JSON.stringify({agent:'garba'+i,role:'dancer '+i,status:'idle',doing:'Ready to dance'})})"
```

They go home when you restart the house, or after about an hour.

## If something isn't working

| Problem | Try this |
| --- | --- |
| **The house is empty** | Start a **new** Claude Code session. Ones that were open before `npm run connect` don't show up. |
| **It says to open the link to answer** | Open the newest link from `npm start`. The key changes each time. |
| **Port 4545 is taken** | The house is probably open in another terminal. To use another port, see [Settings](#settings). |
| **It stopped working after you moved the folder or updated Node** | Run `npm run connect` again. |
| **An agent stays on the porch after you said yes in the terminal** | That's normal. It goes back to work when that step finishes. |
| **A question can't be answered in the house** | Answer it where you started the session. A few kinds only work there. |
| **A cloud session doesn't show up** | Only sessions on this computer do. |

To disconnect the house from Claude Code, run `npm run disconnect`.

## Privacy

- The house runs only on your computer, and nothing is sent anywhere else.
- It gets short descriptions: file names, search terms, what a command is for, and the start of your prompts. It doesn't get file contents, command output or full commands.
- The one exception is when an agent asks for your OK. The full request goes to the house so you can read it, and is forgotten once answered.
- The names you give agents are saved in `data/`.

The house doesn't slow Claude Code down, and Claude Code works as usual when the house is closed.

---

## For developers

### Settings

| Setting | What it does |
| --- | --- |
| `PORT` | The port for `npm start`. The default is 4545. |
| `AGENT_OFFICE_URL` | Where Claude Code finds the house, for example `http://127.0.0.1:5000`. Set it where you run Claude Code if you change the port. |

### Add any other agent

Send JSON whenever the agent does something:

```sh
curl localhost:4545/api/events -H 'content-type: application/json' -d '{
  "agent": "scraper-1", "name": "Robo", "role": "price scraper",
  "status": "working", "place": "phone", "doing": "Checking prices"
}'
```

| Field | Meaning |
| --- | --- |
| `agent` | Required. An id that stays the same for this agent |
| `status` | `working`, `thinking`, `waiting` (needs you), `idle` or `done` (leaves) |
| `place` | With `working`: `desk`, `library`, `terminal`, `phone` or `board` |
| `doing`, `task` | The current step, and the overall job |
| `name`, `role` | Shown on the name tag and in the list |
| `lead` | The id of the agent it helps, to put it on that team |

### How it works

```
Claude Code ──hook──▶ hooks/office-hook.mjs ──▶ server.mjs ──▶ the page in your browser
```

| File | What it's for |
| --- | --- |
| `hooks/translate.mjs` | Turns a Claude Code event into a place and a short description |
| `hooks/answer.mjs`, `public/talk.js` | Waiting for your answer, and the panel where you give it |
| `public/office.js` | Keeps track of who is doing what |
| `public/plan.js` | The floor plan and break activities. Move furniture or add a room here |
| `public/house.js`, `public/person.js` | The 3D models, all made in code |
| `public/scene.js` | Moves everyone around and draws the house |
| `public/nav.js`, `public/doors.js`, `public/walk.js` | Finding a way around, doors, and first person |
| `public/garba.js`, `public/bhangra.js` | Where each dancer is on every beat. The arm and leg moves are in `person.js` |

Run the tests with `npm test`. The 3D uses [Three.js](https://threejs.org) (MIT), and a copy is included. The fonts are Fredoka and Atkinson Hyperlegible Next.
