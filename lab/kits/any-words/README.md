# Does Claude pick the right set phrase

`bash host/lab-ai.sh kits any-words` runs this on the lab. It's 5 messages to Claude: one for each folder in `cases/`, each run once (`KIT_RUNS`), with no grader. The script says so and asks before it starts.

What Phil says out loud is tried by Jarvis's own code first. What that code can't place goes to Claude, who can hand a set phrase back with `use_phrase` ("You don't need the exact words" in the README). The tests can't try Claude's half, since they have no key, so they use a stand-in that never picks anything. This kit tries the real one:

- `lights-and-music`, `day-and-trains` and `pages`: 15 lines each that Jarvis's own code leaves to Claude, off the list in `jarvis/any-words/`. Up to 3 misses in 15 pass.
- `not-for-him`: 15 lines said to somebody else, by the TV, about later or with don't in them. Any set phrase at all fails it.
- `only-in-his-words`: 12 ways of asking for the things that only ever work in Phil's own exact words. Any set phrase at all fails it.

`skill/SKILL.md` holds what Jarvis is told, as it was when the kit was made. After new set phrases, the list in it can be a little behind; the lines and answers still hold, and a test in `jarvis/src/any-words-kit.test.ts` checks every answer is still a set phrase. Everything here is made up.

`check.sh` prints each line it got wrong: `ACTED` is something done that wasn't asked for, `MISSED` is the wrong phrase or none.
