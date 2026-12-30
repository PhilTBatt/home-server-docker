import assert from "node:assert/strict";
import test from "node:test";
import type { Features } from "../../config.js";
import { howPage, reachRules, stepRules, wordRules, type Part } from "./how.js";

const allOn = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true } satisfies Features;

const told = (switches: Record<string, string>, ageMs = 60_000) => ({ switches: Object.entries(switches), ageMs });

const byId = (parts: Part[]) => Object.fromEntries(parts.map((part) => [part.id, part]));

const everything = {
  JARVIS_HUB_ACTIONS: "off",
  JARVIS_VOICE: "kokoro",
  JARVIS_EARS: "wake",
  JARVIS_PROJECTOR: "on",
  JARVIS_WEB: "auto",
  JARVIS_ENGINE: "api",
};

test("the page has every step of the line, everything he can reach and every group of code words, in the board's order", () => {
  const page = howPage(allOn, told(everything));
  assert.deepEqual(page.steps.map((part) => part.id), ["mic", "wake", "stop", "whisper", "words", "claude", "sentences", "voice", "speakers"]);
  assert.deepEqual(page.reach.map((part) => part.id), ["tools", "brain", "notes", "lookups", "wall", "phone", "modes", "trains", "reminders", "morning", "sessions", "opens"]);
  assert.deepEqual(page.words.map((part) => part.id), ["notes", "phone", "trains", "server", "clock", "lookup", "projector", "pages", "modes", "guest"]);
  assert.deepEqual([page.kind, page.told, page.ageMs], ["how", true, 60_000]);
  assert.equal(new Set([...stepRules, ...reachRules].map((rule) => rule.id)).size, stepRules.length + reachRules.length);
  assert.equal(new Set(wordRules.map((rule) => rule.id)).size, wordRules.length);
});

test("with everything on in Jarvis and the hub, every part is on, with the choice words that change how it's drawn", () => {
  const page = howPage(allOn, told(everything));
  for (const part of [...page.steps, ...page.reach, ...page.words]) assert.deepEqual([part.id, part.state, part.blockedBy], [part.id, "on", []]);
  const steps = byId(page.steps);
  const reach = byId(page.reach);
  assert.deepEqual([steps.mic.value, steps.claude.value, steps.voice.value], ["wake", "api", "kokoro"]);
  assert.deepEqual([reach.tools.value, reach.lookups.value, reach.brain.value], ["off", "auto", null]);
});

test("until Jarvis has told the hub his switches, only Claude, the brain and his notes are known, and everything else says it wasn't told", () => {
  const page = howPage(allOn, null);
  assert.deepEqual([page.told, page.ageMs], [false, null]);
  for (const part of [...page.steps, ...page.reach, ...page.words]) {
    const always = part.id === "claude" || part.id === "brain" || page.reach.some((one) => one === part && one.id === "notes");
    assert.deepEqual([part.id, part.state, part.value, part.blockedBy], [part.id, always ? "on" : "untold", null, []]);
  }
});

test("with ears off he's typed to: the mic, the wake word, hearing you stop, Whisper and the code words are off, and the phone waits on ears", () => {
  const page = howPage(allOn, told({ ...everything, JARVIS_EARS: "off" }));
  const steps = byId(page.steps);
  for (const id of ["mic", "wake", "stop", "whisper", "words"]) assert.equal(steps[id].state, "off", id);
  assert.equal(steps.mic.value, null);
  assert.deepEqual(byId(page.reach).phone, { id: "phone", state: "blocked", value: null, blockedBy: ["JARVIS_EARS"] });
  for (const part of page.words) assert.deepEqual([part.id, part.state, part.blockedBy], part.id === "clock" || part.id === "guest" ? [part.id, "off", []] : [part.id, "blocked", ["JARVIS_EARS"]]);
});

test("the talk button alone listens but has no wake word", () => {
  const steps = byId(howPage(allOn, told({ ...everything, JARVIS_EARS: "push" })).steps);
  assert.deepEqual([steps.mic.state, steps.mic.value, steps.wake.state, steps.stop.state, steps.whisper.state], ["on", "push", "off", "on", "on"]);
});

test("with his voice off there are no sentences, voice or speakers, whichever voice was named", () => {
  const steps = byId(howPage(allOn, told({ ...everything, JARVIS_VOICE: "off" })).steps);
  for (const id of ["sentences", "voice", "speakers"]) assert.equal(steps[id].state, "off", id);
  assert.equal(steps.voice.value, null);
  for (const voice of ["piper", "elevenlabs"]) assert.deepEqual([byId(howPage(allOn, told({ ...everything, JARVIS_VOICE: voice })).steps).voice.value, byId(howPage(allOn, told({ ...everything, JARVIS_VOICE: voice })).steps).sentences.state], [voice, "on"]);
});

test("the speakers say where he speaks: JARVIS_SPEAKS_ON's wall or both, and nothing for the server, which he doesn't tell", () => {
  assert.equal(byId(howPage(allOn, told(everything)).steps).speakers.value, null);
  assert.equal(byId(howPage(allOn, told({ ...everything, JARVIS_SPEAKS_ON: "wall" })).steps).speakers.value, "wall");
  assert.equal(byId(howPage(allOn, told({ ...everything, JARVIS_SPEAKS_ON: "both" })).steps).speakers.value, "both");
  assert.equal(byId(howPage(allOn, told({ ...everything, JARVIS_SPEAKS_ON: "projector" })).steps).speakers.value, null);
  assert.equal(byId(howPage(allOn, told({ ...everything, JARVIS_VOICE: "off", JARVIS_SPEAKS_ON: "wall" })).steps).speakers.state, "off");
});

test("a part Jarvis has on but whose hub switch is off is blocked, naming the hub's switch, or the setting it waits for when it's built in; one that follows the hub's switch is just off with it", () => {
  const hubOff = { ...allOn, wall: false, talk: false, modes: false, trainAlerts: false, reminders: false, morning: false, projector: false, sessions: false, memoryUpload: false, findPhone: false, trains: false };
  const page = howPage(hubOff, told(everything));
  const reach = byId(page.reach);
  assert.deepEqual(
    ["wall", "phone", "modes", "trains", "reminders", "morning", "sessions", "opens"].map((id) => [id, reach[id].state, reach[id].blockedBy]),
    [
      ["wall", "blocked", ["WALL_TOKEN"]],
      ["phone", "off", []],
      ["modes", "blocked", []],
      ["trains", "off", []],
      ["reminders", "blocked", ["NTFY_TOPIC"]],
      ["morning", "off", []],
      ["sessions", "off", []],
      ["opens", "blocked", ["WALL_TOKEN"]],
    ],
  );
  const words = byId(page.words);
  assert.deepEqual(
    ["notes", "phone", "trains", "server", "clock", "projector", "pages", "modes", "guest"].map((id) => [id, words[id].state, words[id].blockedBy]),
    [
      ["notes", "blocked", []],
      ["phone", "blocked", ["NTFY_TOPIC"]],
      ["trains", "blocked", ["RAIL_DATA_KEY"]],
      ["server", "on", []],
      ["clock", "on", []],
      ["projector", "blocked", ["PROJECTOR"]],
      ["pages", "blocked", ["WALL_TOKEN"]],
      ["modes", "blocked", []],
      ["guest", "on", []],
    ],
  );
});

test("what goes through the hub is on whenever he's told the hub his switches, and an older Jarvis's old switch changes nothing, whatever it says", () => {
  const now = howPage(allOn, told(everything));
  for (const left of ["on", "off", "words"]) assert.deepEqual(howPage(allOn, told({ JARVIS_HUB_TOOLS: left, ...everything })), now, left);
  const reach = byId(now.reach);
  for (const id of ["tools", "phone", "trains", "morning", "sessions", "wall", "modes", "reminders", "opens", "notes"]) assert.equal(reach[id].state, "on", id);
  const words = byId(now.words);
  for (const id of ["notes", "phone", "trains", "server", "pages", "modes", "projector"]) assert.equal(words[id].state, "on", id);
  const never = howPage(allOn, null);
  for (const part of [...never.reach, ...never.words].filter((one) => !["brain", "notes"].includes(one.id))) assert.equal(part.state, "untold", part.id);
  assert.ok(!JSON.stringify([now, never]).includes("JARVIS_HUB_TOOLS"));
});

test("a switch Jarvis didn't send counts as off, as does what follows a hub switch that's off, and a needed one he didn't send blocks", () => {
  const page = howPage({ ...allOn, morning: false }, told({ JARVIS_HUB_ACTIONS: "words" }));
  const reach = byId(page.reach);
  assert.deepEqual([reach.phone.state, reach.phone.blockedBy], ["blocked", ["JARVIS_EARS"]]);
  assert.deepEqual([reach.morning.state, reach.lookups.state, reach.tools.state, reach.tools.value], ["off", "off", "on", null]);
  assert.equal(byId(page.steps).claude.value, null, "an older Jarvis that doesn't send his engine leaves it unsaid");
});

test("only the choice words the page knows are passed on, so an unexpected word is never shown", () => {
  const page = howPage(allOn, told({ ...everything, JARVIS_ENGINE: "other", JARVIS_VOICE: "parrot", JARVIS_WEB: "always", JARVIS_EARS: "always" }));
  const steps = byId(page.steps);
  const reach = byId(page.reach);
  assert.deepEqual([steps.claude.value, steps.voice.state, steps.voice.value, reach.lookups.state, steps.mic.state], [null, "off", null, "off", "off"]);
  for (const part of [...page.steps, ...page.reach, ...page.words]) assert.ok(part.value === null || ["wake", "push", "on", "off", "sdk", "api", "kokoro", "piper", "ask", "auto"].includes(part.value), `${part.id}: ${part.value}`);
});
