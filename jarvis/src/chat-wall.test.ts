import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { EarsAnswer } from "./ears-client.js";
import { runChat, shortSpokenLine, shortSpokenNote, type ChatDeps } from "./chat.js";
import { alreadyFullSay, cantSeeSay } from "./screen.js";
import type { PhoneDesk, PhoneEvent, PhoneRequest } from "./phone.js";
import type { Heard, Talk } from "./talk.js";
import type { WakeEvent } from "./wake.js";
import type { WallChat } from "./wall.js";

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

type Answering = (question: string, listener: AnswerListener) => Promise<string>;

function fakeSession(asked: string[], answering?: Answering): AgentSession {
  let stopped: string | null = null;
  return {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(question);
      const text = answering === undefined ? "Bins tonight." : await answering(question, listener);
      listener.text?.(text);
      return { text, firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function fakeWall(log: string[]): WallChat {
  const make = (label: string): WallChat => ({
    answer() {
      log.push(`${label}answer`);
      return {
        text: (delta) => void log.push(`${label}text ${delta}`),
        restart: () => void log.push(`${label}restart`),
        asking: async (waiting) => {
          log.push(`${label}asking`);
          try {
            return await waiting;
          } finally {
            log.push(`${label}asked`);
          }
        },
        end: (answered) => void log.push(`${label}end ${answered}`),
        caption: (piece) => (log.push(`${label}caption ${piece.text} ${piece.ms}`), () => {}),
      };
    },
    listening: (on) => void log.push(`${label}listening ${on}`),
    woke: () => void log.push(`${label}woke`),
    heard: (heard) => void log.push(`${label}heard ${heard.text}${heard.voice === undefined ? "" : ` (${heard.voice.who})`}`),
    lookUp: () => ({ progress: (got) => void log.push(`${label}look-up ${got.searches} ${got.sites.map((one) => `${one.site}:${one.state}`).join(",")}`), end: (ended) => void log.push(`${label}look-up ${ended}`) }),
    get quiet() {
      return make("quiet ");
    },
  });
  return make("");
}

const heard: Heard = { text: "What's on tonight?", recordedMs: 2000, textMs: 300 };

function talkWith(sent: Heard | null = heard): Talk {
  return {
    check: async () => "Ears: ready",
    start: async () => ({ ok: true, id: 7 }),
    send: async () => (sent === null ? { ok: false, why: "nothing was heard" } : { ok: true, heard: sent }),
    drop: async () => null,
  };
}

function chat(lines: string[], overrides: Partial<ChatDeps> = {}, answering?: Answering) {
  const log: string[] = [];
  const asked: string[] = [];
  let output = "";
  async function* typed() {
    for (const line of lines) yield line;
  }
  const deps: ChatDeps = {
    lines: typed(),
    session: fakeSession(asked, answering),
    write: (text) => void (output += text),
    prompt: () => {},
    questionTimeoutMs: 1000,
    wall: fakeWall(log),
    ...overrides,
  };
  return { run: () => runChat(deps), log, asked, output: () => output };
}

test("a typed question shows him working, but its answer's words only go to the quiet wall", async () => {
  const { run, log } = chat(["When are the bins?"]);
  await run();
  assert.deepEqual(log, ["quiet answer", "quiet text Bins tonight.", "quiet end true"]);
});

test("an answer that fails ends without counting as done", async () => {
  const { run, log } = chat(["/talk", ""], { talk: talkWith() }, async () => Promise.reject(new Error("the API is down")));
  await run();
  assert.deepEqual(log.slice(-2), ["answer", "end false"]);
});

test("an answer that starts again tells the wall, so the words from before go", async () => {
  const { run, log } = chat(["/talk", ""], { talk: talkWith() }, async (_question, listener) => {
    listener.text?.("Bins are on Thurs");
    listener.restart?.();
    return "The bins go out tonight.";
  });
  await run();
  assert.deepEqual(log.slice(-4), ["text Bins are on Thurs", "restart", "text The bins go out tonight.", "end true"]);
});

test("a retry tells the wall too", async () => {
  const { run, log } = chat(["/talk", ""], { talk: talkWith() }, async (_question, listener) => {
    listener.retry?.();
    return "Done.";
  });
  await run();
  assert.ok(log.includes("restart"), log.join(" | "));
});

test("whose voice it was only goes to the wall with JARVIS_VOICES on", async () => {
  const voiced: Heard = { ...heard, voice: { who: "sam", owner: false, score: 0.7 } };
  const off = chat(["/talk", ""], { talk: talkWith(voiced) });
  await off.run();
  assert.ok(off.log.includes("heard What's on tonight?"), off.log.join(" | "));
  const on = chat(["/talk", ""], { talk: talkWith(voiced), voices: { other: "answer" } });
  await on.run();
  assert.ok(on.log.includes("heard What's on tonight? (sam)"), on.log.join(" | "));
});

test("waiting for a yes shows he needs you, for as long as it's asked", async () => {
  const { run, log } = chat(
    ["/talk", ""],
    { confirm: async () => "yes", talk: talkWith() },
    async (_question, listener) => {
      await listener.confirm?.("scan_library", {});
      return "Scanning.";
    },
  );
  await run();
  assert.deepEqual(log.slice(-5), ["answer", "asking", "asked", "text Scanning.", "end true"]);
});

test("/talk shows him listening, then what was heard, then the answer", async () => {
  const { run, log } = chat(["/talk", ""], { talk: talkWith() });
  await run();
  assert.deepEqual(log, ["listening true", "listening false", "heard What's on tonight?", "answer", "text Bins tonight.", "end true"]);
});

test("a dropped recording stops the listening and shows nothing heard", async () => {
  const { run, log } = chat(["/talk", "never mind that"], { talk: talkWith() });
  await run();
  assert.deepEqual(log.slice(0, 2), ["listening true", "listening false"]);
  assert.ok(!log.some((line) => line.startsWith("heard")));
});

test("a recording that came back with nothing shows nothing heard", async () => {
  const { run, log } = chat(["/talk", ""], { talk: talkWith(null) });
  await run();
  assert.deepEqual(log, ["listening true", "listening false"]);
});

test("a recording still open when the chat ends stops showing him listening", async () => {
  const { run, log } = chat(["/talk"], { talk: talkWith() });
  await run();
  assert.deepEqual(log, ["listening true", "listening false"]);
});

function wakeChat() {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const log: string[] = [];
  const asked: string[] = [];
  const deps: ChatDeps = {
    lines: lines.items,
    session: fakeSession(asked),
    write: () => {},
    prompt: () => {},
    questionTimeoutMs: 1000,
    talk: talkWith(),
    wake: wake.items,
    wall: fakeWall(log),
  };
  return { running: runChat(deps), lines, wake, log, asked };
}

function doneWith(text: string): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: 2, last: { seconds: 2, reason: "it went quiet", text, textProblem: null } };
}

async function until(check: () => boolean) {
  for (let tries = 0; tries < 200 && !check(); tries++) await new Promise((resolve) => setTimeout(resolve, 5));
}

test("Hey Jarvis flashes, shows him listening, and then what he heard", async () => {
  const { running, lines, wake, log, asked } = wakeChat();
  wake.push({ kind: "wake", id: 3 });
  wake.push({ kind: "done", id: 3, answer: doneWith("what's on tonight"), textMs: 200 });
  await until(() => asked.length === 1);
  lines.close();
  wake.close();
  await running;
  assert.deepEqual(log, ["woke", "listening true", "listening false", "heard what's on tonight", "answer", "text Bins tonight.", "end true"]);
});

test("the talk button flashes like Hey Jarvis", async () => {
  const { running, lines, wake, log, asked } = wakeChat();
  wake.push({ kind: "wake", id: 4, button: true });
  wake.push({ kind: "done", id: 4, answer: doneWith("hello"), textMs: 200 });
  await until(() => asked.length === 1);
  lines.close();
  wake.close();
  await running;
  assert.deepEqual(log.slice(0, 4), ["woke", "listening true", "listening false", "heard hello"]);
});

test("a question from the phone shows him working and needing you, but never its words or his", async () => {
  const lines = channel<string>();
  const phoneEvents = channel<PhoneEvent>();
  const log: string[] = [];
  const asked: string[] = [];
  let waiting: PhoneRequest | null = { id: "00000000000000a1", audio: new Uint8Array(32_000) };
  const desk: PhoneDesk = {
    next: async () => Promise.reject(new Error("unused")),
    heard: async () => {},
    reply: async () => {},
    failed: async () => {},
    ask: async () => {},
    answer: async () => "yes",
    withdraw: async () => {},
    voice: async () => {},
    voiceDone: async () => {},
    noVoice: async () => {},
  };
  const deps: ChatDeps = {
    lines: lines.items,
    session: fakeSession(asked, async (_question, listener) => {
      await listener.confirm?.("scan_library", {});
      return "Scanning now.";
    }),
    write: () => {},
    prompt: () => {},
    questionTimeoutMs: 1000,
    wall: fakeWall(log),
    phone: {
      mode: async () => "normal",
      news: {
        events: phoneEvents.items,
        take() {
          const taken = waiting;
          waiting = null;
          return taken;
        },
      },
      desk,
      hear: async () => "scan the library",
      voice: null,
    },
  };
  const running = runChat(deps);
  phoneEvents.push({ kind: "phone" });
  await until(() => log.includes("quiet end true"));
  lines.close();
  phoneEvents.close();
  await running;
  assert.deepEqual(log, ["quiet answer", "quiet asking", "quiet asked", "quiet text Scanning now.", "quiet end true"]);
});

function captioningSpeech(): ChatDeps["speak"] {
  return (_after, caption) => ({
    text: (delta: string) => caption?.({ text: delta.trim(), ms: 900 }),
    gap: () => {},
    tool: () => {},
    restart: () => {},
    end: () => {},
    stop: () => {},
    finish: () => false,
    done: () => Promise.resolve(),
    report: () => ({ firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false }),
  });
}

test("each spoken answer's speech gets that answer's caption hook, so a typed question's captions go only to the quiet wall", async () => {
  const typed = chat(["When are the bins?"], { speak: captioningSpeech() });
  await typed.run();
  assert.ok(typed.log.includes("quiet caption Bins tonight. 900"), typed.log.join(" | "));
  assert.ok(!typed.log.some((line) => line.startsWith("caption")), typed.log.join(" | "));
  const spoken = chat(["/talk", ""], { talk: talkWith(), speak: captioningSpeech() });
  await spoken.run();
  assert.ok(spoken.log.includes("caption Bins tonight. 900"), spoken.log.join(" | "));
});

function sayingSpeech(said: string[]): ChatDeps["speak"] {
  return () => ({
    text: (delta: string) => void said.push(delta),
    gap: () => {},
    tool: () => {},
    restart: () => void said.splice(0),
    end: () => {},
    stop: () => {},
    finish: () => false,
    done: () => Promise.resolve(),
    report: () => ({ firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false }),
  });
}

const longAnswer = async (_question: string, listener: AnswerListener) => {
  for (const piece of ["Your 08:33 is 4 minutes late", "; you'll still make the change.\n", "\nEvery train: 08:33 platform 2, 08:45 platform 16."]) listener.text?.(piece);
  return "";
};

function talkSaying(texts: string[]): Talk {
  const waiting = [...texts];
  return { ...talkWith(), send: async () => ({ ok: true, heard: { ...heard, text: waiting.shift() ?? "" } }) };
}

function spokenTo(texts: string[], answering: Answering = longAnswer, overrides: Partial<ChatDeps> = {}) {
  const said: string[] = [];
  return { said, ...chat(texts.flatMap(() => ["/talk", ""]), { talk: talkSaying(texts), speak: sayingSpeech(said), ...overrides }, answering) };
}

const detail = "Every train: 08:33 platform 2, 08:45 platform 16.";

test("a spoken answer is said in full, detail and all, with the wall on or off", async () => {
  for (const overrides of [{}, { wall: undefined }]) {
    const { run, said, asked, output } = spokenTo(["is the usual one late?"], longAnswer, overrides);
    await run();
    assert.equal(said.join(""), `Your 08:33 is 4 minutes late; you'll still make the change.\n\n${detail}`);
    assert.ok(!asked[0].includes(shortSpokenLine), asked[0]);
    assert.ok(!output().includes(shortSpokenNote), output());
  }
});

test("once he says he can see the screen, the headline is said and the detail shown, and saying he can't puts the whole answer back", async () => {
  const { run, said, log, asked, output } = spokenTo(["I can see the screen.", "is the usual one late?", "I can't see the screen", "is the usual one late?"]);
  await run();
  const all = said.join("|");
  assert.equal(asked.length, 2, "neither wording reaches Claude");
  assert.ok(asked[0].includes(shortSpokenLine) && !asked[1].includes(shortSpokenLine), asked.join("\n"));
  assert.equal(all.split(detail).length - 1, 1, all);
  assert.ok(all.indexOf(detail) > all.indexOf(cantSeeSay), all);
  assert.ok(all.startsWith("I'll keep it short and put the rest on the screen until you say otherwise."), all);
  assert.equal(log.join("|").split(detail).length - 1, 2, "the wall gets it all both times");
  assert.equal(output().split(`(${shortSpokenNote})`).length - 1, 1, output());
});

test("what he typed is short too while he can see the screen", async () => {
  const said: string[] = [];
  const { run, asked } = chat(["/talk", "", "is the usual one late?"], { talk: talkSaying(["I can see the screen"]), speak: sayingSpeech(said) }, longAnswer);
  await run();
  assert.ok(asked[0].includes(shortSpokenLine), asked[0]);
  assert.ok(!said.join("|").includes(detail), said.join("|"));
});

test("a guest gets whole answers whatever Phil said about the screen, and his setting is there when he's back", async () => {
  const said: string[] = [];
  const asked: string[] = [];
  const open = async () => ({ session: fakeSession(asked, longAnswer), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [] });
  const { run } = chat(["/talk", "", "/guest", "is the usual one late?", "/guest off", "is the usual one late?"], { session: fakeSession(asked, longAnswer), talk: talkSaying(["I can see the screen"]), speak: sayingSpeech(said), newChat: open, guest: { open } }, longAnswer);
  await run();
  assert.deepEqual(asked.map((one) => one.includes(shortSpokenLine)), [false, true], asked.join("\n---\n"));
  assert.equal(said.join("|").split(detail).length - 1, 1, said.join("|"));
});

test("with a time it goes back to whole answers by itself, and 4 in the morning ends it whatever he said", async () => {
  for (const [words, start, before, after] of [
    ["I can see the screen for the next hour", "2026-12-15T20:00:00Z", "2026-12-15T20:59:59Z", "2026-12-15T21:00:00Z"],
    ["I can see the screen until 9", "2026-12-15T20:00:00Z", "2026-12-15T20:59:59Z", "2026-12-15T21:00:00Z"],
    ["I can see the screen", "2026-12-15T20:00:00Z", "2026-12-16T03:59:59Z", "2026-12-16T04:00:00Z"],
  ]) {
    let now = new Date(start);
    const times = [before, after];
    const { run, asked } = spokenTo([words, "first question", "second question"], async (question, listener) => {
      now = new Date(times[1]);
      return longAnswer(question, listener);
    }, { clock: () => now, said: () => void (now = new Date(times[0])) });
    await run();
    assert.deepEqual(asked.map((question) => question.includes(shortSpokenLine)), [true, false], words);
  }
});

test("saying he can't see it when he never said he could just says so", async () => {
  const { run, said, asked } = spokenTo(["I can't see the screen"]);
  await run();
  assert.deepEqual(asked, []);
  assert.equal(said.join(""), alreadyFullSay);
});

test("a blank line before a tool call doesn't cut the real answer short: the cut looks only after the last tool", async () => {
  const answering = async (_question: string, listener: AnswerListener) => {
    listener.text?.("Let me check.\n\nOne moment.");
    listener.tool?.("mcp__hub__get_status", {});
    for (const piece of [" The server's fine.", "\n\nAll eleven containers are up."]) listener.text?.(piece);
    return "";
  };
  const { run, said } = spokenTo(["I can see the screen", "how's everything?"], answering);
  await run();
  assert.ok(said.join("").endsWith("Let me check. The server's fine."), said.join(""));
});

function watchedWall(log: string[]): WallChat {
  const make = (label: string): WallChat => {
    const plain = label === "" ? fakeWall(log) : fakeWall(log).quiet;
    return {
      ...plain,
      answer: () => ({
        ...plain.answer(),
        looking: (tool) => void log.push(`${label}looking ${tool}`),
        looked: (tool, ok) => void log.push(`${label}looked ${tool} ${ok}`),
        yesListening: (ms) => void log.push(`${label}ring ${ms}`),
        asking: async (waiting, how) => {
          log.push(`${label}yes ${how?.counts} ${how?.from} ${how?.ms}`);
          return await waiting;
        },
      }),
      get quiet() {
        return make("quiet ");
      },
    };
  };
  return make("");
}

test("each tool he uses is told to the wall by its short name and how it ended, and one Phil said no to is taken off", async () => {
  const log: string[] = [];
  const { run } = chat(["/talk", ""], { confirm: async () => "no", talk: talkWith(), wall: watchedWall(log) }, async (_question, listener) => {
    listener.tool?.("mcp__hub__get_calendar", { days: 2 });
    listener.toolDone?.("mcp__hub__get_calendar", true);
    listener.tool?.("mcp__hub__scan_library", {});
    await listener.confirm?.("mcp__hub__scan_library", {});
    listener.toolDone?.("mcp__hub__scan_library", false);
    return "Dentist at two.";
  });
  await run();
  assert.deepEqual(log.filter((line) => /look|yes/.test(line)), ["looking get_calendar", "looked get_calendar true", "looking scan_library", "yes typed room null", "looked scan_library null"]);
});
