# 0328. The Design studio asks Claude for designs through Jarvis, and what comes back is data

- Date: 2026-12-24
- Status: proposed

## Context
Phil wants to say what he's after and see four different takes as real designs, pick one and have the next four grow from it, and say "make that 5 mm thicker" to the design that's open. Later, the same route builds a working model of a real thing from its name. That needs a model that can design, so his words and the open design leave the house, and every ask costs money on Jarvis's API key. Both make it security-sensitive: a switch of its own, off unless set, and this record.

`MODEL_DESIGN` (record 0317) already does this for one OpenSCAD part: the hub holds a request, Jarvis asks Claude with his own key, the answer comes back through a checker. This follows that pattern.

## Options considered
Who calls Claude:
- **Jarvis, with his own key, taking work from a desk on the hub:** chosen. The API keeps having no Claude key, there is one place that spends money on Claude, and its spend watcher already counts it.
- **The hub calls Claude itself:** not chosen. A second key in a second process, on the machine that holds everything else.
- **The phone calls Claude:** not chosen. A key in a web page.

What Claude may send back:
- **Designs and changes in the studio's own format, through the strict reader:** chosen. `readDesign` takes exactly its keys and nothing else, works out every number with its own small reader, and never runs anything. A take is a whole design; a change is a list of the same ops the phone uses, tried on the design before the phone sees them.
- **OpenSCAD, as `MODEL_DESIGN` does:** not chosen. It can't be edited by touch, checked or run as a machine here, and it needs a renderer on the server.
- **Free text describing a design:** not chosen. Nothing to check.

How a change lands:
- **The phone applies it, one op a step:** chosen, so Undo is the phone's own and a change the design has moved on from is simply not made.
- **The hub applies it to the saved design:** not chosen. It would fight the phone's autosave and have no Undo.

Jarvis's and Claude Code's tools (`get_studio_design`, `change_studio_design`) need no switch: they call nothing outside the house and go through the ops route. Jarvis asks before changing once words from outside are in the chat, as with the circuit and PC studios (records 0271's gate).

## Decision
`FORGE_IDEAS` in `api/.env`, `off` unless `on`, refused at start unless `LOGIN_SESSIONS=on` and `JARVIS_API_TOKEN` is set, a desk setting. `FORGE_IDEAS_A_DAY` (1 to 200, 20) caps asks. Off, every `/forge/ideas` route is a 404. On: the phone's login, from the hub's own page, asks for four takes, four more from one, a change, or a model of a named thing; one request at a time, held in memory; Jarvis takes it with his own token, sends one Messages request with no tools, and posts back `{ answer }` or one of a fixed list of failure words; the hub reads the answer strictly and throws it away whole if anything is off. Takes are kept as one tree in `api/data/forge-ideas.json`. Guest mode and a lockdown ask nothing and drop a waiting request unsent.

What goes: the words typed; for a grown take or a change, the design with `does` and `note` blanked. Part names go with it.

## Confidence and the case against
High that nothing Claude sends can run or reach beyond the design: the reader is the same one every saved design goes through, tests hold who may ask, take and answer, and a refused answer leaves nothing behind. High that the money is capped while the API stays up: every ask is counted before it's held. The count is in memory, so a restart starts the day again.

Not known: whether Claude's designs are any good. Nothing here called Claude. The format is new to it, taught in one system prompt with two worked examples that are tested to be real; a strict reader means a near miss is a wasted ask, and the first week's log will say how often. `claude-opus-5-5` is the constant the other workers use; if it's wrong every ask ends `claude-failed` and costs nothing.

The case against:
- **It costs money per tap.** Four whole designs is a long answer (up to 24,000 tokens out). The cap is 20 asks a day unless raised; the spend watcher sees each one; nothing stops a day of 20.
- **Words and designs go to Anthropic.** What's typed is whatever Phil types. Part names go with a design.
- **Claude's text reaches the screen**: take names, `why`, each part's `does`, a model's `note`. It's held to plain characters and short lengths and drawn as text, but it's still words from outside shown as if the hub wrote them. Jarvis's tools leave `does` and `note` out when they read a design, so they can't be fed back to him as instructions.
- **A wrong design looks as finished as a right one.** The checks and the run are the defence: a take that can't print or jams says so the moment it's opened.
- **"The phone's login" is anyone's who holds the hub's token and logs in.**
- **Guest mode can't call back a request Jarvis has already sent.**

## Consequences
- Jarvis has to be running, with his own token, for an ask to be answered.
- One tree of ideas at a time; a new idea replaces it.
- A change is only made if the design hasn't moved on since the ask.
- The model, the timings and the token limit are constants, not settings.
