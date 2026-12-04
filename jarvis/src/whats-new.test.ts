import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { toSay, loadWhatsNew, mostSaid, newsSay, nothingNewSay, readNewThings, readSeen, watchWhatsNew, whatsNewFile, whatsNewIn, whatsNewReply } from "./whats-new.js";

const text = ["# What's new", "", "Some words about the file.", "- 2026-12-01: I can do a thing.", "- 2026-12-02 JARVIS_B: I can do B!", "- 2026-12-03 JARVIS_A: I can do A.", "- not a line", "-2026-12-04: nor this"].join("\n");

test("the file's lines are read with their switch, and those whose switch is off are left out", () => {
  assert.deepEqual(readNewThings(text, { JARVIS_A: "on", JARVIS_B: "off" }), [
    { day: "2026-12-01", needs: null, text: "I can do a thing." },
    { day: "2026-12-03", needs: "JARVIS_A", text: "I can do A." },
  ]);
  assert.equal(readNewThings(text, {}).length, 1, "a switch he doesn't know counts as off");
});

test("Jarvis's own file is readable, and every switch it names is one he has", async () => {
  const own = await readFile(whatsNewFile, "utf8");
  const lines = own.split("\n").filter((line) => line.startsWith("- 2"));
  assert.ok(lines.length >= 8);
  assert.equal(readNewThings(own, new Proxy({}, { get: () => "on" })).length, lines.length, "every line parses");
  const config = await readFile(new URL("../src/config.ts", import.meta.url), "utf8");
  for (const line of lines) {
    const needs = /^- \d{4}-\d\d-\d\d (JARVIS_[A-Z_]+):/.exec(line)?.[1];
    if (needs !== undefined) assert.ok(config.includes(`env.${needs}`), needs);
  }
});

test("the words, and what he says: the unseen ones, five at most, or the latest three when none are new", () => {
  for (const said of ["Hey Jarvis, what's new?", "What's new in you?", "Anything new?"]) assert.equal(whatsNewIn(said), true, said);
  for (const said of ["what's new on the news", "new", "what can you do now"]) assert.equal(whatsNewIn(said), false, said);
  const things = Array.from({ length: 7 }, (_, n) => ({ day: "2026-12-03", needs: null, text: `I can do ${n + 1}.` }));
  assert.equal(newsSay(things.slice(0, 2)), "Since my last update: I can do 1. I can do 2.");
  assert.equal(newsSay(things), `Since my last update: I can do 1. I can do 2. I can do 3. I can do 4. I can do 5. And 2 more: ask me what's new.`);
  assert.deepEqual(toSay(things).map((thing) => thing.text), ["I can do 1.", "I can do 2.", "I can do 3.", "I can do 4.", "I can do 5."], "the oldest first, so asking again says the rest");
  assert.equal(whatsNewReply(things, things.slice(5)), "Since my last update: I can do 6. I can do 7.");
  assert.equal(mostSaid, 5);
  assert.equal(whatsNewReply(things, []), "Nothing new since you last asked. The latest: I can do 5. I can do 6. I can do 7.");
  assert.equal(whatsNewReply([], []), nothingNewSay);
});

test("what's been told is kept by its words, so a switch turned on later still gets its line told", async () => {
  const dir = await mkdtemp(join(tmpdir(), "whats-new-"));
  const file = join(dir, "whats-new.md");
  const seenFile = join(dir, "seen.json");
  await writeFile(file, text);
  const signal = new AbortController().signal;
  const first = await loadWhatsNew({ switches: { JARVIS_A: "on" }, signal, file, seenFile });
  assert.equal(first.unseen().length, 2);
  await first.markSeen(first.unseen().slice(0, 1));
  assert.equal(first.unseen().length, 1, "only what was said is told");
  await first.markSeen(first.unseen());
  assert.equal(first.unseen().length, 0);
  assert.equal((await stat(seenFile)).mode & 0o777, 0o600);
  const later = await loadWhatsNew({ switches: { JARVIS_A: "on", JARVIS_B: "on" }, signal, file, seenFile });
  assert.deepEqual(later.unseen().map((thing) => thing.text), ["I can do B!"]);
  assert.deepEqual(readSeen({ seen: ["a", 3, "b"] }), ["a", "b"]);
  assert.deepEqual(readSeen("nonsense"), []);
});

test("the nudge comes after a pause, then every minute while anything is unseen, and stops once all is told", async () => {
  let unseen = 2;
  const waits: number[] = [];
  const events = watchWhatsNew({ unseen: () => unseen, signal: new AbortController().signal, firstMs: 5, everyMs: 7, wait: async (ms) => void waits.push(ms) });
  const got: string[] = [];
  for await (const event of events) {
    got.push(event.kind);
    if (got.length === 2) unseen = 0;
  }
  assert.deepEqual(got, ["whats new", "whats new"]);
  assert.deepEqual(waits, [5, 7, 7]);
});
