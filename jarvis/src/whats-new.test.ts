import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadWhatsNew, moreNewsIn, mostSaid, newsSay, nothingNewSay, readNewThings, readSeen, toldLine, toSay, whatsNewFile, whatsNewIn, whatsNewReply } from "./whats-new.js";
import { readConfig } from "./config.js";
import { offeredBy } from "./twins.js";

const text = ["# What's new", "", "Some words about the file.", "- 2026-12-01: I can do a thing.", "- 2026-12-02 JARVIS_B: I can do B!", "- 2026-12-03 JARVIS_A: I can do A.", "- not a line", "-2026-12-04: nor this"].join("\n");

test("the file's lines are read with their switch, and those whose switch is off are left out", () => {
  assert.deepEqual(readNewThings(text, { JARVIS_A: "on", JARVIS_B: "off" }), [
    { day: "2026-12-01", needs: null, text: "I can do a thing." },
    { day: "2026-12-03", needs: "JARVIS_A", text: "I can do A." },
  ]);
  assert.equal(readNewThings(text, {}).length, 1, "a switch he doesn't know counts as off");
});

test("Jarvis's own file: every line parses, names a switch he has, and says it in words he can say out loud", async () => {
  const own = await readFile(whatsNewFile, "utf8");
  const said = own.slice(0, own.indexOf(toldLine));
  const lines = said.split("\n").filter((line) => line.startsWith("- 2"));
  const things = readNewThings(own, new Proxy({}, { get: () => "on" }));
  assert.ok(lines.length >= 3);
  assert.equal(things.length, lines.length, "every line parses");
  const known = Object.keys(offeredBy(readConfig({ ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" })));
  for (const thing of things) {
    if (thing.needs !== null) assert.ok(known.includes(thing.needs), thing.needs);
    assert.ok(!/[A-Z]{2,}_[A-Z]|`|\.env|\.(?:sh|ts|js|md|yaml)\b|\bbash\b|\w\/\w|=\w/.test(thing.text), `a setting, file or command name: ${thing.text}`);
    assert.ok(thing.text.length <= 240, `too long to say: ${thing.text}`);
  }
});

test("what's under the told heading is never said", () => {
  const whole = `- 2026-12-16: I can do a new thing.\n\n${toldLine}\n\n- 2026-12-03: I can do an old thing.`;
  assert.deepEqual(readNewThings(whole, {}).map((thing) => thing.text), ["I can do a new thing."]);
});

test("the words, and what he says: three at a time with the rest offered, or the latest three when none are new", () => {
  for (const said of ["Hey Jarvis, what's new?", "What's new in you?", "Anything new?"]) assert.equal(whatsNewIn(said), true, said);
  for (const said of ["what's new on the news", "new", "what can you do now"]) assert.equal(whatsNewIn(said), false, said);
  for (const said of ["Yes please.", "Go on.", "Tell me the rest", "What else?"]) assert.equal(moreNewsIn(said), true, said);
  for (const said of ["No thanks", "What's the weather?"]) assert.equal(moreNewsIn(said), false, said);
  const things = Array.from({ length: 7 }, (_, n) => ({ day: "2026-12-16", needs: null, text: `I can do ${n + 1}.` }));
  assert.equal(mostSaid, 3);
  assert.equal(newsSay(things.slice(0, 2)), "Since you last asked: I can do 1. I can do 2.");
  assert.equal(newsSay(things), "7 new things since you last asked. The first 3: I can do 1. I can do 2. I can do 3. There are 4 more. Want the rest?");
  assert.equal(newsSay(things.slice(3), true), "I can do 4. I can do 5. I can do 6. There is one more. Want it?");
  assert.equal(newsSay(things.slice(6), true), "I can do 7.");
  assert.deepEqual(toSay(things).map((thing) => thing.text), ["I can do 1.", "I can do 2.", "I can do 3."], "the oldest first");
  assert.equal(whatsNewReply(things, things.slice(5)), "Since you last asked: I can do 6. I can do 7.");
  assert.equal(whatsNewReply(things, []), "Nothing new since you last asked. The latest: I can do 5. I can do 6. I can do 7.");
  assert.equal(whatsNewReply([], []), nothingNewSay);
});

test("what's been told is kept by its words, so a switch turned on later still gets its line told", async () => {
  const dir = await mkdtemp(join(tmpdir(), "whats-new-"));
  const file = join(dir, "whats-new.md");
  const seenFile = join(dir, "seen.json");
  await writeFile(file, text);
  const first = await loadWhatsNew({ switches: { JARVIS_A: "on" }, file, seenFile });
  assert.equal(first.unseen().length, 2);
  await first.markSeen(first.unseen().slice(0, 1));
  assert.equal(first.unseen().length, 1, "only what was said is told");
  await first.markSeen(first.unseen());
  assert.equal(first.unseen().length, 0);
  assert.equal((await stat(seenFile)).mode & 0o777, 0o600);
  const later = await loadWhatsNew({ switches: { JARVIS_A: "on", JARVIS_B: "on" }, file, seenFile });
  assert.deepEqual(later.unseen().map((thing) => thing.text), ["I can do B!"]);
  assert.deepEqual(readSeen({ seen: ["a", 3, "b"] }), ["a", "b"]);
  assert.deepEqual(readSeen("nonsense"), []);
});

test("a list of what's been told that's empty or cut short counts as nothing told, and is put right by the next telling", async () => {
  const dir = await mkdtemp(join(tmpdir(), "whats-new-"));
  const file = join(dir, "whats-new.md");
  const seenFile = join(dir, "seen.json");
  await writeFile(file, text);
  for (const damaged of ["", '{"seen":["2026-']) {
    await writeFile(seenFile, damaged);
    const loaded = await loadWhatsNew({ switches: { JARVIS_A: "on" }, file, seenFile });
    assert.equal(loaded.unseen().length, 2);
    await loaded.markSeen(loaded.unseen());
    assert.equal((await loadWhatsNew({ switches: { JARVIS_A: "on" }, file, seenFile })).unseen().length, 0);
  }
});
