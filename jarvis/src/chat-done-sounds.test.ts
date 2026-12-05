import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import { runChat, type ChatDeps } from "./chat.js";
import { ModesOff, type Mode, type ModeEvent, type ModeHub } from "./modes.js";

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
  return {
    items: read(),
    push(item: T) {
      waiting.push(item);
      wake();
    },
    close() {
      over = true;
      wake();
    },
  };
}

type Use = { name: string; ok: boolean; asks?: boolean };

function toolSession(uses: Use[]): AgentSession {
  let stopped: string | null = null;
  return {
    async ask(_question: string, listener: AnswerListener = {}) {
      for (const use of uses) {
        listener.tool?.(use.name, {});
        if (use.asks === true && !(await listener.confirm?.(use.name.replace(/^mcp__hub__/, ""), {}))) {
          listener.toolDone?.(use.name, false);
          continue;
        }
        listener.toolDone?.(use.name, use.ok);
      }
      listener.text?.("Done.");
      return { text: "Done.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function soundChat(options: { uses?: Use[]; sounds?: boolean; fail?: Mode[]; off?: boolean } = {}) {
  const lines = channel<string>();
  const modeEvents = channel<ModeEvent>();
  const sounds: boolean[] = [];
  const hub: ModeHub = {
    get: async () => Promise.reject(new Error("unused")),
    async set(mode, until, by) {
      if (options.off === true) throw new ModesOff("modes are off");
      if (options.fail?.includes(mode) === true) throw new Error("the hub said: no");
      return { mode, until: until?.toISOString() ?? null, by };
    },
    async schedule() {},
  };
  const deps: ChatDeps = {
    lines: lines.items,
    session: toolSession(options.uses ?? []),
    write: () => {},
    prompt: () => {},
    questionTimeoutMs: 1000,
    confirm: async () => "no",
    modes: { hub, events: modeEvents.items },
    guest: { open: async () => ({ session: toolSession(options.uses ?? []), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: undefined }) },
    ...(options.sounds === false ? {} : { doneSounds: (ok: boolean) => void sounds.push(ok) }),
  };
  const running = runChat(deps);
  return {
    sounds,
    async type(text: string) {
      lines.push(text);
      await settled();
    },
    async end() {
      lines.close();
      modeEvents.close();
      await running;
    },
  };
}

test("a change Claude makes with a tool sounds done when its result shows it worked, and failed when it didn't", { timeout: 5_000 }, async () => {
  const chat = soundChat({ uses: [{ name: "mcp__hub__set_reminder", ok: true }, { name: "mcp__hub__wall_back", ok: false }] });
  await chat.type("Remind me at six.");
  assert.deepEqual(chat.sounds, [true, false]);
  await chat.end();
});

test("reading tools make no sound, and nor does a change Phil said no to", { timeout: 5_000 }, async () => {
  const chat = soundChat({ uses: [{ name: "mcp__hub__get_weather", ok: true }, { name: "Read", ok: false }, { name: "mcp__hub__scan_library", ok: true, asks: true }] });
  await chat.type("What's the weather?");
  assert.deepEqual(chat.sounds, []);
  await chat.end();
});

test("his own code's changes sound too: a mode change that works sounds done, one the hub refuses sounds failed", { timeout: 5_000 }, async () => {
  const chat = soundChat({ fail: ["coding"] });
  await chat.type("/mode gaming");
  assert.deepEqual(chat.sounds, [true]);
  await chat.type("/mode coding");
  assert.deepEqual(chat.sounds, [true, false]);
  await chat.end();
});

test("no sounds in bedtime: going to bed is silent, and so is everything until he's back to normal", { timeout: 5_000 }, async () => {
  const chat = soundChat({ uses: [{ name: "mcp__hub__set_reminder", ok: true }] });
  await chat.type("/mode bedtime");
  await chat.type("Remind me at six.");
  assert.deepEqual(chat.sounds, []);
  await chat.type("/mode normal");
  assert.deepEqual(chat.sounds, [true]);
  await chat.end();
});

test("no sounds in guest mode", { timeout: 5_000 }, async () => {
  const chat = soundChat({ uses: [{ name: "mcp__hub__set_reminder", ok: true }] });
  await chat.type("/guest");
  await chat.type("Remind me at six.");
  assert.deepEqual(chat.sounds, []);
  await chat.end();
});

test("with JARVIS_DONE_SOUNDS off there's nothing to play, and everything else goes on as before", { timeout: 5_000 }, async () => {
  const chat = soundChat({ sounds: false, uses: [{ name: "mcp__hub__set_reminder", ok: true }] });
  await chat.type("Remind me at six.");
  await chat.type("/mode gaming");
  assert.deepEqual(chat.sounds, []);
  await chat.end();
});
