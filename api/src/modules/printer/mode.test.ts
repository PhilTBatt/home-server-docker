import assert from "node:assert/strict";
import { test } from "node:test";
import { capabilities } from "./commands.js";
import { badAccessCode, createMode, harmlessProbes, needsDeveloper, neverProbedWith } from "./mode.js";

test("nothing is known to begin with: every class is unknown, with no reason", () => {
  const mode = createMode();
  for (const capability of capabilities) assert.deepEqual(mode.of(capability), { state: "unknown", why: null });
  assert.deepEqual(Object.keys(mode.view()), ["watch", "light", "control", "speed", "start"]);
});

test("a class becomes known only from its own command: one refused never greys another", () => {
  const mode = createMode();
  mode.commandResult("control", "refused");
  assert.deepEqual(mode.view(), {
    watch: { state: "unknown", why: null },
    light: { state: "unknown", why: null },
    control: { state: "refused", why: needsDeveloper },
    speed: { state: "unknown", why: null },
    start: { state: "unknown", why: null },
  });
  mode.commandResult("light", "ok");
  assert.deepEqual(mode.of("light"), { state: "works", why: null });
  assert.deepEqual(mode.of("speed"), { state: "unknown", why: null });
  assert.equal(needsDeveloper, "The printer only takes this in LAN Only with Developer Mode");
});

test("no answer leaves a class as it was, and watching is never decided by a command", () => {
  const mode = createMode();
  mode.commandResult("speed", "unanswered");
  assert.equal(mode.of("speed").state, "unknown");
  mode.commandResult("speed", "ok");
  mode.commandResult("speed", "unanswered");
  assert.equal(mode.of("speed").state, "works");
  mode.commandResult("watch", "refused");
  assert.equal(mode.of("watch").state, "unknown");
  mode.watching();
  assert.deepEqual(mode.of("watch"), { state: "works", why: null });
  mode.loginRefused();
  assert.deepEqual(mode.of("watch"), { state: "refused", why: badAccessCode });
});

test("a refused upload means no local start; an accepted one proves nothing until the printer takes the print", () => {
  const mode = createMode();
  mode.uploadResult(true);
  assert.equal(mode.of("start").state, "unknown");
  mode.uploadResult(false);
  assert.deepEqual(mode.of("start"), { state: "refused", why: needsDeveloper });
});

test("a reconnect forgets everything, and a view handed out can't change the record", () => {
  const mode = createMode();
  mode.commandResult("light", "refused");
  mode.watching();
  const view = mode.view();
  view.light.state = "works";
  mode.of("watch").state = "refused";
  assert.equal(mode.of("light").state, "refused");
  assert.equal(mode.of("watch").state, "works");
  mode.reset();
  for (const capability of capabilities) assert.deepEqual(mode.of(capability), { state: "unknown", why: null });
});

test("the only probes are harmless ones, and pause, resume, stop and starting a print are never used to find out", () => {
  assert.deepEqual(Object.keys(harmlessProbes), ["light", "speed"]);
  assert.deepEqual([...neverProbedWith], ["pause", "resume", "stop", "project_file"]);
});
