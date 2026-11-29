import assert from "node:assert/strict";
import { test } from "node:test";
import { modeNames, type ModeView } from "../modes/modes.js";
import type { Session } from "../sessions/sessions.js";
import { modeLooksOf, modesPage, mostHeld } from "./modes-page.js";

function view(fields: Partial<ModeView> = {}): ModeView {
  return { mode: "normal", since: "2026-11-29T21:40:00.000Z", until: null, by: "voice", held: 0, ...fields };
}

const sessions: Session[] = [
  { name: "hub", state: "working", since: "2026-11-29T20:00:00.000Z", lastSeen: "2026-11-29T21:00:00.000Z" },
  { name: "site", state: "waiting", since: "2026-11-29T20:00:00.000Z", lastSeen: "2026-11-29T21:00:00.000Z" },
  { name: "old", state: "stopped", since: "2026-11-29T20:00:00.000Z", lastSeen: "2026-11-29T21:00:00.000Z" },
  { name: "api", state: "working", since: "2026-11-29T20:00:00.000Z", lastSeen: "2026-11-29T21:00:00.000Z" },
];

test("the mode's look gives the held count, and only coding asks the session manager, for counts", () => {
  let asked = 0;
  const list = () => (asked++, sessions);
  assert.deepEqual(modeLooksOf(view({ mode: "bedtime", held: 3 }), list), { held: 3, sessions: null });
  assert.equal(asked, 0, "only coding mode reads the sessions");
  assert.deepEqual(modeLooksOf(view({ mode: "coding" }), list), { held: 0, sessions: { working: 2, waiting: 1 } });
  assert.equal(asked, 1);
  assert.deepEqual(modeLooksOf(view({ mode: "coding" })), { held: 0, sessions: null }, "with SESSIONS off there's nothing to count");
  assert.ok(!JSON.stringify(modeLooksOf(view({ mode: "coding" }), list)).match(/hub|site|api/), "never a session's name");
  for (const held of [-2, Number.NaN, 1e9, 2.6]) assert.ok(Number.isInteger(modeLooksOf(view({ held })).held) && modeLooksOf(view({ held })).held >= 0 && modeLooksOf(view({ held })).held <= mostHeld, String(held));
});

test("the modes page gives the mode, when it started and ends, and the held count, as plain instants", () => {
  assert.deepEqual(modesPage(view({ mode: "away", until: "2026-12-01T18:00:00Z", held: 0 })), { kind: "modes", mode: "away", since: "2026-11-29T21:40:00.000Z", until: "2026-12-01T18:00:00.000Z", held: 0 });
  assert.equal(modesPage(view({ since: "not a time" })).since, "1970-01-01T00:00:00.000Z");
  assert.equal(modesPage(view({ until: "nope" })).until, null);
});

const instant = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value);

test("the modes page's output has exactly the keys and types the wall's check takes", () => {
  for (const mode of modeNames) {
    const page = modesPage(view({ mode, until: mode === "away" ? "2026-12-01T18:00:00.000Z" : null, held: 2 }));
    assert.deepEqual(Object.keys(page), ["kind", "mode", "since", "until", "held"]);
    assert.equal(page.kind, "modes");
    assert.ok((modeNames as readonly string[]).includes(page.mode));
    assert.ok(instant(page.since));
    assert.ok(page.until === null || instant(page.until));
    assert.ok(Number.isInteger(page.held) && page.held >= 0 && page.held <= mostHeld);
    const looks = modeLooksOf(view({ mode }), () => sessions);
    assert.deepEqual(Object.keys(looks), ["held", "sessions"]);
    assert.ok(looks.sessions === null || (Object.keys(looks.sessions).join() === "working,waiting" && Object.values(looks.sessions).every((n) => Number.isInteger(n) && n >= 0 && n <= 10)));
  }
});
