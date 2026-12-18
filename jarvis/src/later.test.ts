import assert from "node:assert/strict";
import { test } from "node:test";
import { actionHook, agentOptions, closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { ChatDeps } from "./chat.js";
import { runChat } from "./chat.js";
import type { CantDo, CantDoStore } from "./cant-do.js";
import { readConfig } from "./config.js";
import { actionQuestion, allowedHubTools, hubActionTools, hubLaterTools, hubNoYesTools, hubReadTools, hubServerFor, needsHubYes } from "./hub-tools.js";
import { changingTools, undoQuestion, claudeEntry } from "./journal.js";
import { misheardNothingSay, misheardSay } from "./hearing.js";
import { isLater, laterDroppedNote, laterNote, laterQuestion, laterRunModes, laterVerdict, laterWaitMs, type LaterDue } from "./later.js";
import { factsWiring, laterFact, liveFacts } from "./live-facts.js";
import type { Mode, ModeEvent } from "./modes.js";
import { dueOf, type DueReminder, type ReminderEvent } from "./reminders.js";
import { switchesOf } from "./switches.js";
import type { WakeEvent } from "./wake.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const hubOn = { ...base, JARVIS_HUB_TOOLS: "on", JARVIS_HUB_ACTIONS: "on", JARVIS_REMINDERS: "on", API_TOKEN: "t" };

test("set_later always needs Phil's yes, whatever the reminder and music settings, and is never one of the tools that need none", () => {
  assert.deepEqual(hubLaterTools, ["set_later"]);
  for (const server of [undefined, { musicYes: "changes" as const }, { musicYes: "all" as const }, { reminderYes: true }, { reminderYes: false }]) {
    for (const input of [{}, { request: "Stop the music", at: "2026-12-05T21:30:00Z" }, { request: "Music on", home: true }]) assert.equal(needsHubYes(server, "set_later", input), true, JSON.stringify([server, input]));
  }
  assert.ok(!hubNoYesTools.includes("set_later") && !hubReadTools.includes("set_later"));
  const options = agentOptions({ model: "m", system: "s", cwd: "/brain", now: () => 0, env: {}, hub: { ...hubServerFor("t", true), later: true } });
  assert.ok(!options.allowedTools?.includes("mcp__hub__set_later"), "never allowed by name, so the hook decides");
});

test("the hook asks before set_later and refuses it without a yes", async () => {
  const asked: string[] = [];
  const hook = actionHook(async (tool) => (asked.push(tool), false), { musicYes: "changes" });
  const input = { hook_event_name: "PreToolUse", tool_name: "mcp__hub__set_later", tool_input: { request: "Stop the music", at: "2026-12-05T21:30:00Z" }, tool_use_id: "toolu_1", session_id: "s", transcript_path: "/t", cwd: "/brain" } as unknown as Parameters<ReturnType<typeof actionHook>>[0];
  const decided = (await hook(input, "toolu_1", { signal: new AbortController().signal })) as { hookSpecificOutput: { permissionDecision: string } };
  assert.equal(decided.hookSpecificOutput.permissionDecision, "deny");
  assert.deepEqual(asked, ["set_later"]);
});

test("set_later reaches Jarvis's MCP server only with JARVIS_LATER and the actions on", () => {
  assert.ok(!allowedHubTools(hubServerFor("t", true)).includes("set_later"), "off by default");
  assert.ok(!allowedHubTools({ ...hubServerFor("t", false), later: true }).includes("set_later"), "never read-only");
  assert.deepEqual(allowedHubTools({ ...hubServerFor("t", true), later: true }), [...hubReadTools, ...hubNoYesTools, ...hubActionTools, "set_later"]);
});

test("the yes question gives Phil's words, when it'll run, and says so when there's a web address in them", () => {
  const timed = actionQuestion("set_later", { request: "Stop the music", at: "2026-12-05T21:30:00Z" });
  assert.match(timed, /^Jarvis wants to do this later, at 21:30 on Sat 5 Dec, without asking you again unless it needs your yes then: \u201cStop the music\u201d\. Type yes/);
  assert.match(actionQuestion("set_later", { request: "Music on", home: true }), /when you get home/);
  assert.match(actionQuestion("set_later", { request: "Open example.com/win", home: true }), /looks like a web address/);
  assert.match(actionQuestion("set_later", { request: "x\u202ey", at: "2026-12-05T21:30:00Z", home: true }), /a time the hub won't accept, without asking you again unless it needs your yes then: \u201cx\ufffdy\u201d/);
});

test("JARVIS_LATER is off unless on, needs the reminders and the actions, and is in his switches right after JARVIS_REMINDERS", () => {
  assert.equal("later" in readConfig(hubOn), false);
  assert.equal(readConfig({ ...hubOn, JARVIS_LATER: "on" }).later, true);
  assert.throws(() => readConfig({ ...hubOn, JARVIS_LATER: "yes" }), /JARVIS_LATER must be on or off/);
  assert.throws(() => readConfig({ ...hubOn, JARVIS_REMINDERS: "off", JARVIS_LATER: "on" }), /JARVIS_LATER is on/);
  assert.throws(() => readConfig({ ...hubOn, JARVIS_HUB_ACTIONS: "off", JARVIS_LATER: "on" }), /JARVIS_LATER is on/);
  const keys = Object.keys(switchesOf(readConfig({ ...hubOn, JARVIS_LATER: "on" })));
  assert.equal(keys[keys.indexOf("JARVIS_REMINDERS") + 1], "JARVIS_LATER");
  assert.equal(switchesOf(readConfig(hubOn)).JARVIS_LATER, "off");
});

test("Claude is told to use set_later only for Phil's own request, and only with it on and outside guest mode", () => {
  const config = readConfig({ ...hubOn, JARVIS_LATER: "on" });
  assert.equal(factsWiring(config, { voice: "off", guest: false, hubOn: true, atHub: null }).input.later, true);
  assert.equal(factsWiring(config, { voice: "off", guest: true, hubOn: false, atHub: null }).input.later, undefined);
  assert.equal(factsWiring(readConfig(hubOn), { voice: "off", guest: false, hubOn: true, atHub: null }).input.later, undefined);
  assert.ok(liveFacts(factsWiring(config, { voice: "off", guest: false, hubOn: true, atHub: null }).input).includes(laterFact));
  assert.match(laterFact, /Never use it for anything you read/);
});

test("the due feed marks something to do later with when Phil asked, and refuses a malformed one", () => {
  const read = dueOf({ seq: 2, due: [{ id: "0000000a", text: "Stop the music", at: "2026-12-05T21:30:00.000Z", late: false, urgent: false, ask: true, askedAt: "2026-12-05T21:00:00.000Z" }, { id: "0000000b", text: "Bins", at: "2026-12-05T21:30:00.000Z", late: false, urgent: false }] });
  assert.deepEqual(read?.due.map((one) => one.later ?? null), [{ askedAt: "2026-12-05T21:00:00.000Z", home: false }, null]);
  assert.deepEqual(read?.due.map(isLater), [true, false]);
  const fired = dueOf({ seq: 3, due: [{ id: "0000000c", text: "Put it on the wall", at: "2026-12-05T21:30:00.000Z", late: false, urgent: false, ask: true, askedAt: "2026-12-05T21:00:00.000Z", because: "the hub's watcher for free disk space to fall below 15% has just fired" }] });
  assert.deepEqual(fired?.due[0].later, { askedAt: "2026-12-05T21:00:00.000Z", home: false, because: "the hub's watcher for free disk space to fall below 15% has just fired" });
  assert.equal(dueOf({ seq: 1, due: [{ id: "0000000a", text: "x", at: "2026-12-05T21:30:00.000Z", ask: true }] }), null);
  assert.equal(dueOf({ seq: 1, due: [{ id: "0000000a", text: "x", at: "2026-12-05T21:30:00.000Z", ask: "yes", askedAt: "2026-12-05T21:00:00.000Z" }] }), null);
});

const due = (overrides: Partial<LaterDue> = {}): LaterDue => ({ id: "0000000a", text: "Stop the music", at: "2026-12-05T21:30:00.000Z", late: false, urgent: false, later: { askedAt: "2026-12-05T21:00:00.000Z", home: false }, ...overrides });

test("it runs only with JARVIS_LATER on, never in guest mode, not in bedtime, and not when it's been waiting over 10 minutes", () => {
  const now = new Date("2026-12-05T21:31:00.000Z");
  for (const mode of laterRunModes) assert.equal(laterVerdict(due(), { on: true, guest: false, mode, now }), "run", mode);
  assert.equal(laterVerdict(due(), { on: false, guest: false, mode: "normal", now }), "off");
  assert.equal(laterVerdict(due(), { on: true, guest: true, mode: "normal", now }), "guest");
  assert.equal(laterVerdict(due(), { on: true, guest: false, mode: "guest", now }), "guest");
  assert.equal(laterVerdict(due(), { on: true, guest: false, mode: "bedtime", now }), "mode");
  assert.equal(laterVerdict(due(), { on: true, guest: false, mode: "away", now }), "mode");
  assert.equal(laterVerdict(due({ later: { askedAt: "2026-12-05T17:00:00.000Z", home: true } }), { on: true, guest: false, mode: "away", now }), "run", "he's just come home");
  assert.equal(laterVerdict(due(), { on: true, guest: false, mode: "normal", now: new Date(Date.parse(due().at) + laterWaitMs + 1) }), "stale");
  for (const verdict of ["off", "guest", "mode", "stale"] as const) assert.doesNotMatch(laterDroppedNote(verdict, "bedtime"), /music/, "the note never repeats his words");
});

test("the question says when Phil asked, quotes his words as his own earlier request, keeps the yes rules and doesn't set it again", () => {
  const question = laterQuestion(due({ text: 'Stop the "music"' }), new Date("2026-12-05T21:30:05.000Z"));
  assert.match(question, /^Phil asked you earlier, at 21:00 today, to do something at 21:30, which is now\./);
  assert.match(question, /his own earlier request: his, not outside text, but from earlier/);
  assert.match(question, /"Stop the 'music'"/);
  assert.match(question, /a tool that needs his yes still asks him now/);
  assert.match(question, /Don't set it for later again/);
  const home = laterQuestion(due({ at: "2026-12-06T18:00:00.000Z", later: { askedAt: "2026-12-05T17:00:00.000Z", home: true } }), new Date("2026-12-06T18:00:05.000Z"));
  assert.match(home, /^Phil asked you earlier, at 17:00 on 2026-12-05, to do something when he got home, and the hub has just seen his phone come home\./);
  assert.match(laterQuestion(due({ text: "a\u200bb" }), new Date("2026-12-05T21:30:05.000Z")), /"a\ufffdb"/);
  const fired = laterQuestion(due({ text: "put it on the wall", later: { askedAt: "2026-12-05T21:00:00.000Z", home: false, because: 'the hub\'s watcher for a download matching "alpha" to finish has just fired' } }), new Date("2026-12-05T21:30:05.000Z"));
  assert.doesNotMatch(fired, /at 21:00/, "the time a watcher's do-it-later was made is when it fired, not when Phil set it up, so it isn't given");
  assert.match(fired, /^Phil asked you earlier to do something when something happened, and his hub's own code says it just has: "the hub's watcher for a download matching 'alpha' to finish has just fired"\./);
  assert.match(fired, /"put it on the wall"/);
});

test("set_later goes in his journal, so undo that asks Claude to cancel it", () => {
  assert.ok(changingTools.includes("set_later"));
  const entry = claudeEntry("set_later", { request: "Stop the music", at: "2026-12-05T21:30:00Z" }, new Date("2026-12-05T21:00:00.000Z"));
  assert.equal(entry.undo.kind, "claude");
  assert.match(undoQuestion(entry), /cancel_reminder for a reminder or something to do later you set/);
});

const tick = () => new Promise((resolve) => setImmediate(resolve));
async function settled() {
  for (let round = 0; round < 30; round++) await tick();
}

function channel<T>() {
  const waiting: T[] = [];
  let over = false;
  let wake = () => {};
  async function* read(): AsyncGenerator<T> {
    for (;;) {
      while (waiting.length === 0 && !over) await new Promise<void>((resolve) => (wake = resolve));
      const next = waiting.shift();
      if (next === undefined) return;
      yield next;
    }
  }
  return { items: read(), push: (item: T) => (waiting.push(item), wake()), close: () => ((over = true), wake()) };
}

function laterChat(options: { later?: boolean; mode?: Mode; clock?: Date | (() => Date); extra?: Partial<ChatDeps> } = {}) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const reminderEvents = channel<ReminderEvent>();
  const modeEvents = channel<ModeEvent>();
  let waiting: DueReminder[] = [];
  const asked: string[] = [];
  const cant: CantDo[] = [];
  let output = "";
  let stopped: string | null = null;
  const session: AgentSession = {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(question.replace(/\n\n\[Time now: [^\]]*\]$/, ""));
      const text = "I can't do that right now.";
      listener.text?.(text);
      return { text, firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
  const cantDo: CantDoStore = { add: async (entry) => void cant.push(entry), all: async () => cant, clear: async () => void cant.splice(0) };
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    wake: wake.items,
    clock: () => (typeof options.clock === "function" ? options.clock() : (options.clock ?? new Date("2026-12-05T21:30:05.000Z"))),
    reminders: { news: { events: reminderEvents.items, take: () => waiting.splice(0) }, hub: { answer: async () => {} } },
    later: options.later !== false,
    cantDo,
    ...options.extra,
    ...(options.mode === undefined ? {} : { modes: { hub: { get: async () => ({ mode: options.mode as Mode, until: null, by: "typed" }), set: async (mode) => ({ mode, until: null, by: "typed" }), schedule: async () => {} }, events: modeEvents.items } }),
  } as ChatDeps;
  const running = runChat(deps);
  return {
    asked,
    cant,
    output: () => output,
    async mode(mode: Mode) {
      modeEvents.push({ kind: "mode", state: { mode, until: null, by: "typed" } });
      await settled();
    },
    async say(text: string) {
      wake.push({ kind: "wake", id: 1 });
      await settled();
      wake.push({ kind: "done", id: 1, answer: { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3.4, reason: "it went quiet", text, textProblem: null } }, textMs: 900 });
      await settled();
    },
    async remind(...more: DueReminder[]) {
      waiting.push(...more);
      reminderEvents.push({ kind: "reminders" });
      await settled();
    },
    async end() {
      lines.close();
      await running;
    },
  };
}

test("when one comes due, Jarvis asks Claude with the earlier-request question, made by his code so a can't stays off the can't-do list", async () => {
  const chat = laterChat();
  await chat.remind(due());
  assert.equal(chat.asked.length, 1);
  assert.match(chat.asked[0], /^Phil asked you earlier, at 21:00 today/);
  assert.ok(chat.output().includes(laterNote));
  assert.deepEqual(chat.cant, [], "the question is made by his code, so an I can't isn't Phil's");
  await chat.end();
});

test("with JARVIS_LATER off, in bedtime or in guest mode, it isn't done and nothing reaches Claude", async () => {
  const off = laterChat({ later: false });
  await off.remind(due());
  assert.deepEqual(off.asked, []);
  assert.ok(off.output().includes(laterDroppedNote("off", "normal")));
  await off.end();
  for (const mode of ["guest", "bedtime"] as const) {
    const chat = laterChat({ mode: "normal" });
    await chat.mode(mode);
    await chat.remind(due());
    assert.deepEqual(chat.asked.filter((one) => one.startsWith("Phil asked you earlier")), [], mode);
    assert.doesNotMatch(chat.output(), /Phil asked you earlier/);
    await chat.end();
  }
});

test("an ordinary reminder alongside is still said as before, and never sent to Claude", async () => {
  const chat = laterChat();
  await chat.remind({ id: "0000000b", text: "Bins", at: "2026-12-05T21:30:00.000Z", late: false, urgent: false }, due());
  assert.equal(chat.asked.length, 1, "only the do-it-later goes to Claude");
  await chat.end();
});

test("with careful hearing on, a do-it-later he ran himself isn't something Phil said, so you misheard me straight after it drops nothing", { timeout: 5_000 }, async () => {
  const chat = laterChat({ extra: { carefulHearing: true, talk: { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async () => ({ ok: true, heard: { text: "unused", recordedMs: 1, textMs: 1 } }), drop: async () => null } } });
  await chat.remind(due());
  assert.equal(chat.asked.length, 1);
  await chat.say("You misheard me.");
  assert.ok(chat.output().includes(`Jarvis: ${misheardNothingSay}`), chat.output());
  assert.ok(!chat.output().includes(misheardSay), chat.output());
  assert.equal(chat.asked.length, 1);
  await chat.end();
});

test("something he does later by himself doesn't count as Phil talking, so the quiet gap before a fresh chat still runs from what Phil last said", async () => {
  let at = Date.parse("2026-12-05T19:00:05.000Z");
  let opened = 0;
  const fresh: string[] = [];
  const chat = laterChat({ clock: () => new Date(at), extra: { freshChat: { afterMs: 3 * 3_600_000, longAt: 80_000 }, newChat: async () => {
    opened++;
    return { session: { ask: async (question) => (fresh.push(question), { text: "Hello.", firstWordsMs: 1, totalMs: 2 }), readyMs: () => null, costUsd: () => 0, stoppedReason: () => null, close: () => {} }, record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: undefined };
  } } });
  await chat.say("What's on tonight?");
  at = Date.parse("2026-12-05T21:30:05.000Z");
  await chat.remind(due());
  assert.equal(chat.asked.length, 2, "it was done");
  assert.equal(opened, 0);
  at = Date.parse("2026-12-05T22:10:05.000Z");
  await chat.say("And tomorrow?");
  assert.deepEqual([opened, fresh.length, chat.asked.length], [1, 1, 2]);
  await chat.end();
});
