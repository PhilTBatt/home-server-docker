import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { onlineTroubles, OnlineVoiceProblem, type OnlinePick, type OnlineVoice, type OnlineVoiceControl } from "./online-voice.js";
import type { SpeechEngine } from "./speech.js";
import { mostToldWords, readVoiceWork, voiceDesk, voiceDeskFailures, voiceOffMs, voiceRetryMs, voiceShutMs, voiceStateOf, voiceToldEveryMs, voiceTokenNote, voiceTryLine, voiceWorkDone, watchVoiceDesk, type VoiceDesk, type VoiceDone, type VoiceState, type VoiceWork } from "./voice-desk.js";
import type { SaidWord, SaidWords } from "./said-words.js";

const butler = "Abcd1234Efgh";
const other = "Wxyz9876Mnop";
const listed: OnlineVoice[] = [{ id: butler, name: "The Butler", about: "Dry and calm", made: true }, { id: other, name: "Second try", about: null, made: false }];
const id = "0123456789abcdef";

function madeUpVoice(more: Partial<OnlineVoiceControl> = {}) {
  let pick: OnlinePick | null = { id: butler, name: "The Butler", steady: 50 };
  const listeners = new Set<() => void>();
  const sampled: [string, number, string][] = [];
  let lists = 0;
  const fresh: (boolean | undefined)[] = [];
  const control: OnlineVoiceControl = {
    picked: () => pick,
    trouble: () => null,
    code: () => null,
    usage: () => ({ month: "2026-12", characters: 12_300, most: 140_000, costEstimateUsd: 0.492 }),
    list: async (_signal, options) => {
      lists += 1;
      fresh.push(options?.fresh);
      return listed;
    },
    pick: async (voice, steady) => {
      pick = { id: voice, name: listed.find((one) => one.id === voice)?.name ?? "", steady };
      for (const listener of listeners) listener();
      return pick;
    },
    sample: async (voice, steady, line) => {
      sampled.push([voice, steady, line]);
      return new Uint8Array(480);
    },
    changed: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    ...more,
  };
  return { control, sampled, listeners, fresh, lists: () => lists };
}

function madeUpWords(start: SaidWord[] = [{ word: "Cholmondeley", said: "chumley" }]) {
  let own = start;
  const listeners = new Set<() => void>();
  const words: SaidWords = {
    all: () => own,
    own: () => own,
    add: async (word, said) => {
      if (said === "nope" || word === said || own.length >= mostToldWords) return { refused: "I won't" };
      own = [...own, { word, said }];
      for (const listener of listeners) listener();
      return { added: { word, said } };
    },
    remove: async (word) => {
      const before = own.length;
      own = own.filter((one) => one.word !== word);
      return own.length < before;
    },
    changed: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return { words, listeners };
}

function madeUpEngine() {
  const spoken: string[] = [];
  const engine: SpeechEngine = {
    name: "Made up",
    sampleRate: 16_000,
    splitsSentences: false,
    async *speak(text) {
      for await (const piece of text) spoken.push(piece);
      yield new Uint8Array(320);
    },
    check: async () => {},
  };
  return { engine, spoken };
}

function madeUpDesk(replies: (() => { status: number; work?: VoiceWork; id?: string } | Promise<never>)[], stop: AbortController) {
  const told: VoiceState[] = [];
  const answers: [string, VoiceDone][] = [];
  let asked = 0;
  const statuses: number[] = [];
  const desk: VoiceDesk = {
    tell: async (state) => {
      told.push(state);
      return statuses.shift() ?? 200;
    },
    next: async () => {
      asked += 1;
      await new Promise((resolve) => setImmediate(resolve));
      const reply = replies.shift();
      if (reply === undefined) {
        stop.abort();
        return { status: 204, work: null };
      }
      const { work, ...more } = await reply();
      return { ...more, work: work ?? null };
    },
    answer: async (work, done) => {
      answers.push([work, done]);
      return 200;
    },
  };
  return { desk, told, answers, statuses, asked: () => asked };
}

const settled = async () => {
  for (let turn = 0; turn < 10; turn++) await new Promise((resolve) => setImmediate(resolve));
};

test("the line Play says is one short line with a time, a price and a train in it, the same each time", () => {
  assert.ok(voiceTryLine.length <= 90, String(voiceTryLine.length));
  assert.match(voiceTryLine, /\b\d\d:\d\d\b/);
  assert.match(voiceTryLine, /£\d+\.\d\d/);
  assert.match(voiceTryLine, /late/);
});

test("what he tells the hub is only what the phone shows, with names cleaned and cut and anything the hub would refuse left out", () => {
  const { control } = madeUpVoice();
  const { words } = madeUpWords([{ word: "Cholmondeley", said: "chumley" }, { word: "3rd", said: "third" }]);
  const voices = [{ ...listed[0], name: `\u202eThe Butler ${"x".repeat(60)}`, preview: "https://example.com/a.mp3" }, listed[0], { ...listed[1], name: "\u200b" }, { ...listed[1], id: "../up" }, { ...listed[1], about: "y".repeat(300) }] as OnlineVoice[];
  const state = voiceStateOf({ uses: "elevenlabs", voices, online: control, words });
  assert.deepEqual(Object.keys(state), ["engine", "voices", "pick", "trouble", "code", "usage", "words"]);
  assert.deepEqual(state.voices, [{ id: butler, name: `The Butler ${"x".repeat(29)}`, about: "Dry and calm", made: true }, { id: other, name: "Second try", about: "y".repeat(100), made: false }]);
  assert.deepEqual(state.words, [{ word: "Cholmondeley", said: "chumley" }]);
  assert.deepEqual([state.pick, state.usage?.characters], [{ id: butler, name: "The Butler", steady: 50 }, 12_300]);
  assert.deepEqual(voiceStateOf({ uses: "kokoro", voices: null, online: null, words: null }), { engine: "kokoro", voices: null, pick: null, trouble: null, code: null, usage: null, words: null });
  assert.equal(voiceStateOf({ uses: "elevenlabs", voices: Array.from({ length: 70 }, (_, at) => ({ ...listed[0], id: `Voice${String(at).padStart(4, "0")}` })), online: control, words }).voices?.length, 60);
});

test("work from the hub is taken only in its exact shape", () => {
  const good: VoiceWork[] = [{ id, do: "sample", voice: butler, steady: 0 }, { id, do: "use", voice: butler, steady: 100 }, { id, do: "say", text: "chumley" }, { id, do: "add", word: "Belvoir", said: "beaver" }, { id, do: "remove", word: "Belvoir" }, { id, do: "list" }];
  for (const one of good) assert.deepEqual(readVoiceWork(one), one);
  for (const bad of [null, {}, { ...good[0], id: "x" }, { ...good[0], steady: 101 }, { ...good[0], steady: 1.5 }, { ...good[0], voice: "../../user" }, { ...good[0], text: "anything" }, { id, do: "say", text: "Read https://example.com" }, { id, do: "say", text: "x".repeat(61) }, { id, do: "add", word: "Belvoir" }, { id, do: "forget", word: "Belvoir" }, { id, do: "list", fresh: true }, { ...good[4], more: 1 }]) assert.equal(readVoiceWork(bad), null, JSON.stringify(bad));
});

test("Play makes his fixed line in that voice and steadiness, a word is said by his ordinary voice, and each comes back as a WAV", async () => {
  const { control, sampled } = madeUpVoice();
  const { words } = madeUpWords();
  const { engine, spoken } = madeUpEngine();
  const deps = { engine: () => engine, online: control, words };
  const never = new AbortController().signal;
  const played = await voiceWorkDone({ id, do: "sample", voice: other, steady: 80 }, deps, never);
  assert.ok("sound" in played);
  assert.deepEqual([Buffer.from(played.sound).toString("latin1", 0, 4), new DataView(played.sound.buffer).getUint32(24, true), played.sound.length], ["RIFF", 24_000, 44 + 480]);
  await voiceWorkDone({ id, do: "sample", voice: other, steady: 80 }, { ...deps, said: (text) => text.replace("18:05", "eighteen oh five") }, never);
  assert.deepEqual(sampled, [[other, 80, voiceTryLine], [other, 80, voiceTryLine.replace("18:05", "eighteen oh five")]]);
  const word = await voiceWorkDone({ id, do: "say", text: "Cholmondeley" }, deps, never);
  assert.ok("sound" in word);
  assert.equal(new DataView(word.sound.buffer).getUint32(24, true), 16_000);
  assert.deepEqual(spoken, ["Cholmondeley."]);
  assert.deepEqual(await voiceWorkDone({ id, do: "use", voice: other, steady: 80 }, deps, never), { done: true });
  assert.deepEqual(control.picked(), { id: other, name: "Second try", steady: 80 });
  assert.deepEqual(await voiceWorkDone({ id, do: "add", word: "Belvoir", said: "beaver" }, deps, never), { done: true });
  assert.deepEqual(await voiceWorkDone({ id, do: "remove", word: "Belvoir" }, deps, never), { done: true });
  assert.deepEqual(words.own(), [{ word: "Cholmondeley", said: "chumley" }]);
});

test("anything that goes wrong is one of the fixed codes, never the words of the error", async () => {
  const { control } = madeUpVoice();
  const { words } = madeUpWords();
  const never = new AbortController().signal;
  const deps = { engine: () => null, online: control, words };
  const sample: VoiceWork = { id, do: "sample", voice: butler, steady: 50 };
  for (const trouble of onlineTroubles) assert.deepEqual(await voiceWorkDone(sample, { ...deps, online: { ...control, sample: async () => { throw new OnlineVoiceProblem(trouble, "the key abc was refused"); } } }, never), { failed: trouble });
  assert.deepEqual(await voiceWorkDone(sample, { ...deps, online: { ...control, sample: async () => { throw new Error("the key abc was refused"); } } }, never), { failed: "failed" });
  const turned = (code: string) => voiceWorkDone(sample, { ...deps, online: { ...control, sample: async () => { throw new OnlineVoiceProblem("away", "the key abc was refused", code); } } }, never);
  assert.deepEqual([await turned("unsupported_model"), await turned("The key abc")], [{ failed: "away", code: "unsupported_model" }, { failed: "away" }], "their word for it goes too, if it's only small letters and underscores");
  assert.deepEqual(await voiceWorkDone(sample, { ...deps, online: { ...control, sample: () => new Promise(() => {}) } }, never, 20), { failed: "too-slow" });
  assert.deepEqual(await voiceWorkDone(sample, { ...deps, online: { ...control, sample: async () => new Uint8Array(0) } }, never), { failed: "failed" }, "no sound isn't a sound");
  assert.deepEqual(await voiceWorkDone(sample, { ...deps, online: { ...control, sample: async () => new Uint8Array(2 * 1024 * 1024) } }, never), { failed: "failed" }, "more than the hub takes");
  assert.deepEqual(await voiceWorkDone(sample, { ...deps, online: null }, never), { failed: "not-online" });
  assert.deepEqual(await voiceWorkDone({ id, do: "say", text: "chumley" }, deps, never), { failed: "no-speech" });
  assert.deepEqual(await voiceWorkDone({ id, do: "remove", word: "Belvoir" }, deps, never), { failed: "no-word" });
  assert.deepEqual(await voiceWorkDone({ id, do: "add", word: "Belvoir", said: "Belvoir" }, deps, never), { failed: "word-refused" });
  assert.deepEqual(await voiceWorkDone({ id, do: "add", word: "Belvoir", said: "nope" }, deps, never), { failed: "failed" });
  const full = madeUpWords(Array.from({ length: mostToldWords }, (_, at) => ({ word: `word ${"x".repeat(at)}`, said: "x" })));
  assert.deepEqual(await voiceWorkDone({ id, do: "add", word: "Belvoir", said: "beaver" }, { ...deps, words: full.words }, never), { failed: "words-full" });
  assert.deepEqual(await voiceWorkDone({ id, do: "add", word: "Belvoir", said: "beaver" }, { ...deps, words: null }, never), { failed: "failed" });
  assert.deepEqual([...voiceDeskFailures], ["no-voice", "key", "limit", "plan", "voice-gone", "away", "not-online", "no-speech", "failed", "too-slow", "words-full", "word-refused", "no-word", "guest", "locked"], "the same list as the hub's");
});

test("he tells the hub at the start, again with his list of voices, on a change before he answers, and every five minutes", async () => {
  const stop = new AbortController();
  const { control, listeners, lists } = madeUpVoice();
  const words = madeUpWords();
  let at = 0;
  const later = (ms: number) => async () => {
    await settled();
    at += ms;
    return { status: 204 } as never;
  };
  const seen: number[] = [];
  const { desk, told, answers } = madeUpDesk([later(1000), () => ({ status: 200, work: { id, do: "use", voice: other, steady: 80 } }), later(voiceToldEveryMs - 2000), later(2000), later(1000)], stop);
  const answer = desk.answer;
  desk.answer = async (...asked) => {
    seen.push(told.length);
    return answer(...asked);
  };
  const notes: string[] = [];
  await watchVoiceDesk({ desk, uses: "elevenlabs", engine: () => null, online: control, words: words.words, note: (line) => void notes.push(line), signal: stop.signal, now: () => at, wait: async () => {}, shortestLoopMs: 0 });
  assert.deepEqual([told[0].voices, told[1].voices?.length, told[0].pick?.id], [null, 2, butler], "said at once, then with the list");
  assert.deepEqual(answers, [[id, { done: true }]]);
  assert.equal(told[seen[0] - 1].pick?.id, other, "the hub knew the new voice before it was told the work was done");
  assert.equal(lists(), 2, "the list is asked for at the start and five minutes on");
  assert.deepEqual([listeners.size, words.listeners.size], [0, 0], "nothing's left listening");
  assert.match(notes.join("\n"), /^voice on the phone: a voice picked, done, \d+ ms$/);
  assert.doesNotMatch(notes.join("\n"), /Butler|Second|Cholmondeley|chumley/);
});

test("a change made anywhere else is told straight away", async () => {
  const stop = new AbortController();
  const words = madeUpWords();
  const { desk, told } = madeUpDesk([async () => {
    await settled();
    await words.words.add("Belvoir", "beaver");
    await settled();
    return { status: 204 } as never;
  }], stop);
  await watchVoiceDesk({ desk, uses: "kokoro", engine: () => null, online: null, words: words.words, note: () => {}, signal: stop.signal, now: () => 0, wait: async () => {}, shortestLoopMs: 0 });
  assert.deepEqual(told.map((one) => one.words?.length), [1, 2]);
  assert.deepEqual([told[0].engine, told[0].voices, told[0].usage], ["kokoro", null, null]);
});

test("a look for new voices asks for the list afresh, never holds up a play, tells the hub before it's answered, and isn't undone by an older list", async () => {
  const stop = new AbortController();
  const waiting: { fresh: boolean | undefined; give: (voices: OnlineVoice[]) => void }[] = [];
  const { control } = madeUpVoice({ list: (_signal, options) => new Promise((resolve) => waiting.push({ fresh: options?.fresh, give: resolve })) });
  const tap = "fedcba9876543210";
  const added = { id: "Made1234Made", name: "Third try", about: null, made: true };
  const { desk, told, answers } = madeUpDesk([
    () => ({ status: 200, work: { id, do: "list" } }),
    () => ({ status: 200, work: { id: tap, do: "sample", voice: butler, steady: 50 } }),
    async () => {
      await settled();
      assert.deepEqual([waiting.map((one) => one.fresh), answers.map(([one]) => one)], [[false, true], [tap]], "the play is answered while the list is still on its way");
      waiting[1].give([...listed, added]);
      await settled();
      waiting[0].give(listed);
      await settled();
      return { status: 204 } as never;
    },
  ], stop);
  let known: number | undefined;
  const answer = desk.answer;
  desk.answer = async (...asked) => {
    if (asked[0] === id) known = told.at(-1)?.voices?.length;
    return answer(...asked);
  };
  await watchVoiceDesk({ desk, uses: "elevenlabs", engine: () => null, online: control, words: null, note: () => {}, signal: stop.signal, now: () => 0, wait: async () => {}, shortestLoopMs: 0 });
  assert.deepEqual([answers[1], known, told.at(-1)?.voices?.length], [[id, { done: true }], 3, 3]);
});

test("a look that fails keeps the voices he had and answers with its code, and in guest mode none is made", async () => {
  const stop = new AbortController();
  let shut: "guest" | null = null;
  let asked = 0;
  const { control } = madeUpVoice({ list: async (_signal, options) => {
    asked += 1;
    if (options?.fresh === true) throw new OnlineVoiceProblem("away", "x");
    return listed;
  } });
  const { desk, told, answers } = madeUpDesk([async () => {
    await settled();
    return { status: 200, work: { id, do: "list" } } as never;
  }, async () => {
    await settled();
    shut = "guest";
    return { status: 200, work: { id, do: "list" } } as never;
  }], stop);
  await watchVoiceDesk({ desk, uses: "elevenlabs", engine: () => null, online: control, words: null, note: () => {}, signal: stop.signal, shut: () => shut, now: () => 0, wait: async () => stop.abort(), shortestLoopMs: -1 });
  await settled();
  assert.deepEqual([answers, told.at(-1)?.voices?.length, asked], [[[id, { failed: "away" }], [id, { failed: "guest" }]], 2, 2]);
  assert.deepEqual(await voiceWorkDone({ id, do: "list" }, { engine: () => null, online: null, words: null }, new AbortController().signal), { failed: "not-online" });
});

test("a play is told once it's answered, so the month's use on the phone goes up with it", async () => {
  const stop = new AbortController();
  let characters = 0;
  const { control } = madeUpVoice({ usage: () => ({ month: "2026-12", characters, most: 140_000, costEstimateUsd: 0 }), sample: async () => {
    characters += 84;
    return new Uint8Array(480);
  } });
  const { desk, told, answers } = madeUpDesk([async () => {
    await settled();
    return { status: 200, work: { id, do: "sample", voice: butler, steady: 50 } } as never;
  }, async () => {
    await settled();
    return { status: 204 } as never;
  }], stop);
  await watchVoiceDesk({ desk, uses: "elevenlabs", engine: () => null, online: control, words: null, note: () => {}, signal: stop.signal, now: () => 0, wait: async () => {}, shortestLoopMs: 0 });
  assert.deepEqual([answers.length, told.at(-1)?.usage?.characters], [1, 84]);
});

test("a change asked for on the phone is told before it's answered, so the phone's reply already has it", async () => {
  const stop = new AbortController();
  const { words } = madeUpWords();
  const { desk, told } = madeUpDesk([async () => {
    await settled();
    return { status: 200, work: { id, do: "remove", word: "Cholmondeley" } } as never;
  }], stop);
  let known: number | undefined;
  const answer = desk.answer;
  desk.answer = async (...asked) => {
    known = told.at(-1)?.words?.length;
    return answer(...asked);
  };
  await watchVoiceDesk({ desk, uses: "kokoro", engine: () => null, online: null, words, note: () => {}, signal: stop.signal, now: () => 0, wait: async () => {}, shortestLoopMs: 0 });
  assert.equal(known, 0);
});

test("in guest mode or a lockdown he tells the hub nothing, asks for nothing and lists nothing, and work handed over just before is dropped", async () => {
  for (const why of ["guest", "locked"] as const) {
    const stop = new AbortController();
    const { control, sampled, lists } = madeUpVoice();
    let shut: "guest" | "locked" | null = why;
    const waits: number[] = [];
    const { desk, told, answers, asked } = madeUpDesk([() => {
      shut = why;
      return { status: 200, work: { id, do: "sample", voice: butler, steady: 50 } };
    }], stop);
    await watchVoiceDesk({ desk, uses: "elevenlabs", engine: () => null, online: control, words: null, note: () => {}, signal: stop.signal, shut: () => shut, now: () => 0, wait: async (ms) => {
      waits.push(ms);
      if (waits.length === 2) {
        assert.deepEqual([told.length, asked(), lists()], [0, 0, 0]);
        shut = null;
      }
      if (waits.length === 4) stop.abort();
    }, shortestLoopMs: 0 });
    assert.deepEqual(answers, [[id, { failed: why }]]);
    assert.deepEqual([sampled, waits], [[], [voiceShutMs, voiceShutMs, voiceShutMs, voiceShutMs]]);
  }
});

test("a hub too old for it is left alone for minutes and never mentioned, one that wants his own token is named once, and one that's restarted is told everything again", async () => {
  const run = async (statuses: (number | "gone")[]) => {
    const stop = new AbortController();
    const waits: number[] = [];
    const notes: string[] = [];
    const { desk, told } = madeUpDesk(statuses.map((status) => async () => {
      await settled();
      if (status === "gone") throw new Error("connect ECONNREFUSED 10.0.0.1");
      return { status } as never;
    }), stop);
    await watchVoiceDesk({ desk, uses: "kokoro", engine: () => null, online: null, words: null, note: (line) => void notes.push(line), signal: stop.signal, now: () => 0, wait: async (ms) => void waits.push(ms), shortestLoopMs: 0 });
    return { waits, notes, told: told.length };
  };
  assert.deepEqual(await run([404, 404]), { waits: [voiceOffMs, voiceOffMs], notes: [], told: 3 });
  assert.deepEqual(await run([403, 403]), { waits: [voiceOffMs, voiceOffMs], notes: [voiceTokenNote], told: 3 });
  assert.deepEqual(await run([204, "gone", "gone", 204]), { waits: [voiceRetryMs, voiceRetryMs], notes: ["voice on the phone: couldn't ask the hub, so trying again shortly"], told: 3 });
});

test("work he can't read is handed back as failed, and a hub that won't take how his voice is set is named once", async () => {
  const stop = new AbortController();
  const notes: string[] = [];
  let at = 0;
  const after = async () => {
    await settled();
    at += 61_000;
    return { status: 204 } as never;
  };
  const { desk, answers, statuses, told } = madeUpDesk([() => ({ status: 200, id }), after, after, after], stop);
  statuses.push(400, 400, 200);
  await watchVoiceDesk({ desk, uses: "kokoro", engine: () => null, online: null, words: null, note: (line) => void notes.push(line), signal: stop.signal, now: () => at, wait: async () => {}, shortestLoopMs: 0 });
  assert.deepEqual(answers, [[id, { failed: "failed" }]]);
  assert.deepEqual([told.length, notes], [3, ["voice on the phone: the hub didn't take how his voice is set, so the API and Jarvis may be from different updates"]]);
});

test("a list that can't be read leaves the rest told, and is asked for again a minute later", async () => {
  const stop = new AbortController();
  let at = 0;
  let lists = 0;
  const { control } = madeUpVoice({ trouble: () => "key", list: async () => {
    lists += 1;
    throw new OnlineVoiceProblem("key", "refused");
  } });
  const after = (ms: number) => async () => {
    await settled();
    at += ms;
    return { status: 204 } as never;
  };
  const { desk, told } = madeUpDesk([after(30_000), after(31_000), after(1000)], stop);
  await watchVoiceDesk({ desk, uses: "elevenlabs", engine: () => null, online: control, words: null, note: () => {}, signal: stop.signal, now: () => at, wait: async () => {}, shortestLoopMs: 0 });
  assert.equal(lists, 2);
  assert.deepEqual([told[0].voices, told[0].trouble, told[0].usage?.most], [null, "key", 140_000]);
});

test("the desk talks to the hub with his token: what he tells, what he's handed, a sound as a WAV and a refusal as JSON", async () => {
  const seen: { method: string; url: string; auth: string; type: string; body: Buffer }[] = [];
  let work: unknown = { id, do: "say", text: "chumley" };
  const server = createServer(async (incoming, outgoing) => {
    const pieces: Buffer[] = [];
    for await (const piece of incoming) pieces.push(piece as Buffer);
    seen.push({ method: incoming.method ?? "", url: incoming.url ?? "", auth: incoming.headers.authorization ?? "", type: incoming.headers["content-type"] ?? "", body: Buffer.concat(pieces) });
    if (incoming.url === "/voice/next" && work === null) return void outgoing.writeHead(204).end();
    outgoing.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(incoming.url === "/voice/next" ? work : {}));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const desk = voiceDesk("jarvis-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const never = new AbortController().signal;
  try {
    const state = voiceStateOf({ uses: "piper", voices: null, online: null, words: null });
    assert.equal(await desk.tell(state, never), 200);
    assert.deepEqual(await desk.next(never), { status: 200, work });
    work = { id, do: "sing", text: "chumley" };
    assert.deepEqual(await desk.next(never), { status: 200, work: null, id });
    work = null;
    assert.deepEqual(await desk.next(never), { status: 204, work: null });
    assert.equal(await desk.answer(id, { sound: new Uint8Array([1, 2, 3]) }, never), 200);
    assert.equal(await desk.answer(id, { failed: "away" }, never), 200);
    assert.deepEqual(seen.map((one) => `${one.method} ${one.url} ${one.auth} ${one.type}`.trim()), ["POST /voice/told Bearer jarvis-token application/json", "GET /voice/next Bearer jarvis-token", "GET /voice/next Bearer jarvis-token", "GET /voice/next Bearer jarvis-token", `POST /voice/${id}/sound Bearer jarvis-token audio/wav`, `POST /voice/${id}/done Bearer jarvis-token application/json`]);
    assert.deepEqual([JSON.parse(seen[0].body.toString("utf8")), [...seen[4].body], seen[5].body.toString("utf8")], [state, [1, 2, 3], '{"failed":"away"}']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
