import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { filmFullNote, filmHubNote, filmTokenNote, lineDesk, lineSound, lineTimes, mostLineChars, readFilmLine, watchFilmLines, type FilmLine, type FilmLineDeps, type LineDesk, type LineTimes } from "./explainer-voice.js";
import type { SpeechEngine } from "./speech.js";
import { houseVoice } from "./voice.js";

const ids = ["0123456789abcdef", "1123456789abcdef", "2123456789abcdef", "3123456789abcdef"];
const line = (at = 0, text = `Example words ${["one", "two", "three", "four"][at]}.`): FilmLine => ({ id: ids[at], text });
const quick: LineTimes = { ...lineTimes, make: 2_000, calm: 30, calmLook: 5, look: 5, lineWait: 40, tell: 80, checkAgain: 10, shut: 10, off: 10, retry: 10, shortest: 0 };
const settle = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(there: () => boolean): Promise<void> {
  const started = performance.now();
  while (!there()) {
    assert.ok(performance.now() - started < 10_000, "it never happened");
    await settle(2);
  }
}

function madeUpEngine(more: { pieceMs?: () => number; fails?: () => boolean; well?: () => boolean } = {}) {
  const spoken: string[] = [];
  const cut: string[] = [];
  let checks = 0;
  let busy = 0;
  let most = 0;
  const engine: SpeechEngine = {
    name: "Made up",
    sampleRate: 24_000,
    splitsSentences: false,
    async *speak(text, signal) {
      busy += 1;
      most = Math.max(most, busy);
      try {
        for await (const piece of text) {
          spoken.push(piece);
          if (more.fails?.() === true) throw new Error("Example engine trouble with Example words");
          await new Promise<void>((resolve, reject) => {
            const stopped = () => {
              clearTimeout(timer);
              cut.push(piece);
              reject(signal.reason);
            };
            const timer = setTimeout(() => {
              signal.removeEventListener("abort", stopped);
              resolve();
            }, more.pieceMs?.() ?? 1);
            signal.addEventListener("abort", stopped, { once: true });
          });
          yield new Uint8Array(24_000).fill(1);
        }
      } finally {
        busy -= 1;
      }
    },
    async check() {
      checks += 1;
      if (more.well?.() === false) throw new Error("Example engine isn't there");
    },
  };
  return { engine, spoken, cut, checks: () => checks, most: () => most };
}

type Reply = { status: number; line?: FilmLine | null; id?: string };

function madeUpHub(replies: (Reply | (() => Reply | Promise<Reply>))[], stop: AbortController, more: { told?: number[]; sent?: number[] } = {}) {
  const told: boolean[] = [];
  const sent: [string, number][] = [];
  const failed: [string, string][] = [];
  const events: string[] = [];
  const desk: LineDesk = {
    async tell(voice) {
      told.push(voice);
      events.push(`told ${voice}`);
      return more.told?.shift() ?? 200;
    },
    async next() {
      events.push("next");
      const reply = replies.shift();
      if (reply === undefined) {
        stop.abort();
        return { status: 204, line: null };
      }
      const { line: made, ...rest } = typeof reply === "function" ? await reply() : reply;
      return { ...rest, line: made ?? null };
    },
    async send(id, wav) {
      sent.push([id, wav.length]);
      events.push("sound");
      return more.sent?.shift() ?? 200;
    },
    async fail(id, why) {
      failed.push([id, why]);
      events.push(why);
      return 200;
    },
  };
  return { desk, told, sent, failed, events };
}

function start(desk: LineDesk, engine: SpeechEngine | null, stop: AbortController, more: Partial<FilmLineDeps> = {}) {
  const notes: string[] = [];
  const over = watchFilmLines({ desk, engine, quiet: () => true, note: (one) => void notes.push(one), signal: stop.signal, times: quick, ...more });
  return { notes, over };
}

test("a line from the hub is read strictly: an id of its shape and plain words of a line's length, and nothing else", () => {
  assert.deepEqual(readFilmLine(line()), line());
  assert.notEqual(readFilmLine(line(0, "x".repeat(mostLineChars))), null);
  for (const wrong of [null, [], {}, { id: ids[0] }, { ...line(), more: 1 }, { ...line(), id: "x" }, { ...line(), text: 5 }, line(0, " "), line(0, "x".repeat(mostLineChars + 1)), line(0, "Example\u202e words"), line(0, "Example\nwords"), line(0, "Example\u200b")]) assert.equal(readFilmLine(wrong), null, JSON.stringify(wrong)?.slice(0, 60));
});

test("he asks and answers with his own token, at the films' routes only, and never follows a redirect", async () => {
  const seen: string[] = [];
  const replies: [number, string, Record<string, string>?][] = [[200, JSON.stringify(line())], [200, JSON.stringify({ id: ids[1], text: "" })], [200, "{ not json"], [204, ""], [423, "{}"], [200, "{}"], [404, "{}"], [200, "{}"], [302, "", { location: "/elsewhere" }]];
  const server = createServer((request, response) => {
    const body: Buffer[] = [];
    request.on("data", (piece: Buffer) => void body.push(piece));
    request.on("end", () => {
      const said = Buffer.concat(body);
      seen.push(`${request.method} ${request.url} ${request.headers.authorization} ${request.headers["content-type"] ?? "-"} ${request.headers["content-type"] === "audio/wav" ? said.length : said.toString()}`);
      const [status, text, headers] = replies.shift() ?? [500, ""];
      response.writeHead(status, headers).end(status === 204 ? undefined : text);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const desk = lineDesk("test-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const { signal } = new AbortController();
  try {
    assert.deepEqual(await desk.next(signal), { status: 200, line: line() });
    assert.deepEqual(await desk.next(signal), { status: 200, line: null, id: ids[1] });
    assert.deepEqual(await desk.next(signal), { status: 200, line: null });
    assert.deepEqual(await desk.next(signal), { status: 204, line: null });
    assert.deepEqual(await desk.next(signal), { status: 423, line: null });
    assert.deepEqual([await desk.tell(false, signal), await desk.fail(ids[0], "busy", signal), await desk.send(ids[0], new Uint8Array(50), signal)], [200, 404, 200]);
    await assert.rejects(desk.next(signal));
  } finally {
    server.closeAllConnections();
    server.close();
  }
  assert.deepEqual([...new Set(seen.slice(0, 5))], ["GET /explainer/voice/next Bearer test-token - "]);
  assert.deepEqual(seen.slice(5, 8), ['POST /explainer/voice/told Bearer test-token application/json {"voice":false}', `POST /explainer/voice/${ids[0]}/done Bearer test-token application/json {"failed":"busy"}`, `POST /explainer/voice/${ids[0]}/sound Bearer test-token audio/wav 50`]);
  assert.equal(seen.length, 9);
});

test("a line goes to his own house voice a sentence at a time, with numbers and pauses said his way, whatever voice he answers in", async (t) => {
  for (const voice of ["kokoro", "elevenlabs", "piper"] as const) {
    const asked: { url: string; input: string }[] = [];
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      asked.push({ url, input: (JSON.parse(String(init.body)) as { input: string }).input });
      return new Response(new Uint8Array(4_800).fill(1), { headers: { "content-type": "audio/pcm" } });
    });
    const engine = houseVoice({ voice, kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 } as never, () => [{ word: "Example", said: "eggs ample" }]);
    const wav = Buffer.from(await lineSound(engine, "Example costs £12.40. Hey Jarvis - it's 18:05!", new AbortController().signal));
    t.mock.restoreAll();
    assert.ok(asked.every((one) => one.url === "http://kokoro:8880/v1/audio/speech"), "only ever the engine on the server");
    assert.equal(asked.length, 2);
    const said = asked.map((one) => one.input).join(" ");
    assert.match(said, /eggs ample/);
    assert.match(said, /twelve pounds forty/);
    assert.match(said, /my wake word/);
    assert.doesNotMatch(said, /\d|£|jarvis/i);
    assert.deepEqual([wav.toString("latin1", 0, 4), wav.readUInt32LE(24), wav.readUInt32LE(40)], ["RIFF", 24_000, wav.length - 44]);
    assert.equal(wav.length - 44, 2 * (4_800 + 5_280 * 2), "each sentence is followed by his usual quiet");
  }
  await assert.rejects(lineSound(madeUpEngine().engine, "...", new AbortController().signal), /line's worth/);
});

test("he makes one line after another while it's quiet, sends each as a WAV, and writes down how many and how long, never a word", async () => {
  const stop = new AbortController();
  const { engine, most } = madeUpEngine();
  const { desk, told, sent, failed, events } = madeUpHub([{ status: 200, line: line(0) }, { status: 200, line: line(1, "Example one. Example two.") }, { status: 204 }], stop);
  const { notes, over } = start(desk, engine, stop);
  await over;
  assert.deepEqual([told, sent, failed, most()], [[true], [[ids[0], 24_044], [ids[1], 48_044]], [], 1]);
  assert.deepEqual(events, ["told true", "next", "sound", "next", "sound", "next", "next"]);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /^explainers: 2 lines read out for a film, 2 s of sound in \d+ s$/);
});

test("he asks for nothing while he's listening, thinking or speaking, nor for a moment after, and says he's there meanwhile", async () => {
  const stop = new AbortController();
  const { engine } = madeUpEngine();
  let quiet = false;
  let freed = 0;
  let asked = 0;
  const { desk, events, told } = madeUpHub([() => {
    asked = performance.now();
    return { status: 204 };
  }], stop);
  const { over } = start(desk, engine, stop, { quiet: () => quiet });
  await until(() => told.length >= 3);
  assert.ok(!events.includes("next") && told.every((one) => one), events.join(", "));
  quiet = true;
  freed = performance.now();
  await over;
  assert.ok(asked - freed >= quick.calm - 1);
  assert.ok(lineTimes.calm >= 2_000, "longer than the gap between an answer and the listening after it");
});

test("a wake word part-way through a line stops the making at once, the line goes back unspent, and he starts again only once it's been quiet a while", async () => {
  const stop = new AbortController();
  let quiet = true;
  let freed = 0;
  let handed = 0;
  const { engine, spoken, cut } = madeUpEngine({ pieceMs: () => (freed === 0 ? 60_000 : 1) });
  const { desk, sent, failed } = madeUpHub([{ status: 200, line: line(0, "Example one. Example two. Example three.") }, () => {
    handed = performance.now();
    return { status: 200, line: line(0, "Example one.") };
  }], stop);
  const { notes, over } = start(desk, engine, stop, { quiet: () => quiet });
  await until(() => spoken.length === 1);
  quiet = false;
  await until(() => failed.length === 1);
  assert.deepEqual([cut, spoken, failed], [["Example one."], ["Example one."], [[ids[0], "busy"]]]);
  await settle(30);
  freed = performance.now();
  quiet = true;
  await over;
  assert.ok(handed - freed >= quick.calm - 1, "not straight back to it");
  assert.deepEqual([spoken, sent.map(([id]) => id)], [["Example one.", "Example one."], [ids[0]]]);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /^explainers: 1 line read out for a film, 1 s of sound in \d+ s$/, "being put off isn't worth a word");
});

test("a line that comes after he's waited on the hub a while isn't started until it's been quiet a moment, since he wasn't looking meanwhile", async () => {
  const stop = new AbortController();
  let begun = 0;
  let handed = 0;
  const { engine } = madeUpEngine({ pieceMs: () => ((begun = performance.now()), 1) });
  const { desk } = madeUpHub([async () => {
    await settle(quick.calmLook * 8 + 20);
    handed = performance.now();
    return { status: 200, line: line() };
  }], stop);
  await start(desk, engine, stop).over;
  assert.ok(begun - handed >= quick.calm - 1, `${begun - handed} ms`);
});

test("a line that comes just as he's wanted is handed straight back when he doesn't get a quiet moment", async () => {
  const stop = new AbortController();
  const { engine, spoken } = madeUpEngine();
  let quiet = true;
  const { desk, failed } = madeUpHub([() => {
    quiet = false;
    return { status: 200, line: line() };
  }], stop);
  const { over } = start(desk, engine, stop, { quiet: () => quiet });
  await until(() => failed.length === 1);
  stop.abort();
  await over;
  assert.deepEqual([spoken, failed], [[], [[ids[0], "busy"]]]);
});

test("in guest mode or a lockdown he neither asks nor makes, and one that starts part-way stops him", async () => {
  const stop = new AbortController();
  const { engine, spoken, cut } = madeUpEngine({ pieceMs: () => 60_000 });
  let shut: "guest" | "locked" | null = "locked";
  const { desk, events, failed } = madeUpHub([{ status: 200, line: line() }], stop);
  const { over } = start(desk, engine, stop, { shut: () => shut });
  await settle(60);
  assert.deepEqual(events, []);
  shut = null;
  await until(() => spoken.length === 1);
  shut = "guest";
  await until(() => failed.length === 1);
  assert.deepEqual([spoken, cut, failed], [["Example words one."], ["Example words one."], [[ids[0], "busy"]]]);
  const before = events.length;
  await settle(60);
  assert.equal(events.length, before, "and he asks for no more");
  stop.abort();
  await over;
});

test("with no voice he says so and asks for no work, and once his voice is back he says that and carries on", async () => {
  const stop = new AbortController();
  let well = false;
  const { engine } = madeUpEngine({ well: () => well });
  const { desk, told, events, sent } = madeUpHub([{ status: 200, line: line() }], stop);
  const { over } = start(desk, engine, stop);
  await until(() => told.length >= 3);
  assert.ok(told.every((one) => !one) && !events.includes("next"), "said again now and then, so the hub knows he's there");
  well = true;
  await over;
  assert.deepEqual([told.at(-1), sent.length], [true, 1]);
  const off = new AbortController();
  const silent = madeUpHub([], off);
  const without = start(silent.desk, null, off);
  await until(() => silent.told.length >= 2);
  off.abort();
  await without.over;
  assert.ok(silent.told.every((one) => !one) && !silent.events.includes("next"), "JARVIS_VOICE off");
});

test("a line his voice couldn't say has failed, and if his voice has gone altogether that's what he says", async () => {
  const stop = new AbortController();
  let well = true;
  const { engine } = madeUpEngine({ fails: () => true, well: () => well });
  const { desk, failed, told } = madeUpHub([{ status: 200, line: line(0) }, () => {
    well = false;
    return { status: 200, line: line(1) };
  }], stop);
  const { notes, over } = start(desk, engine, stop);
  await until(() => told.at(-1) === false);
  assert.deepEqual(failed, [[ids[0], "failed"], [ids[1], "no-speech"]]);
  stop.abort();
  await over;
  assert.doesNotMatch(notes.join("\n"), /Example/);
});

test("a voice that never answers is given up on in time, even one that takes no notice of being stopped", async () => {
  const stop = new AbortController();
  const stuck: SpeechEngine = { name: "Stuck", sampleRate: 24_000, splitsSentences: false, check: async () => {}, async *speak() { await new Promise(() => {}); } };
  const { desk, failed } = madeUpHub([{ status: 200, line: line() }, { status: 204 }], stop);
  const { notes, over } = start(desk, stuck, stop, { times: { ...quick, make: 40 } });
  const alive = setInterval(() => {}, 1_000);
  await over;
  clearInterval(alive);
  assert.deepEqual(failed, [[ids[0], "failed"]]);
  assert.deepEqual(notes, ["explainers: 0 lines read out for a film, 0 s of sound in 0 s, and 1 go that didn't work"]);
  assert.ok(lineTimes.lineWait + lineTimes.make < 60_000, "inside the minute the hub gives a line");
});

test("what he can't read goes back as failed, and trouble with the hub is said once, waited out and tried again", async () => {
  const stop = new AbortController();
  const { engine } = madeUpEngine();
  const waits: number[] = [];
  const { desk, failed, told } = madeUpHub([{ status: 200, id: ids[2] }, { status: 500 }, { status: 500 }, () => Promise.reject(new Error("no route to Example")), { status: 403 }, { status: 403 }, { status: 404 }, { status: 423 }, { status: 200, line: line(3) }], stop);
  const { notes, over } = start(desk, engine, stop, { times: { ...quick, retry: 7, off: 8, shut: 9 }, wait: async (ms) => (waits.push(ms), await settle(1)) });
  await over;
  assert.deepEqual(failed, [[ids[2], "failed"]]);
  assert.deepEqual(notes.slice(0, -1), [filmHubNote, filmTokenNote], "each once, however often it happens");
  assert.deepEqual(waits.filter((ms) => ms >= 7 && ms <= 9), [7, 7, 7, 8, 8, 8, 9]);
  assert.equal(told.length, 8, "and he says how his voice is each time he's back");
});

test("when the hub has no room he says so once and carries on asking", async () => {
  const stop = new AbortController();
  const { engine } = madeUpEngine();
  const { desk } = madeUpHub([{ status: 200, line: line(0) }, { status: 200, line: line(1) }, { status: 204 }], stop, { sent: [409, 409] });
  const { notes, over } = start(desk, engine, stop);
  await over;
  assert.deepEqual(notes, [filmFullNote]);
});

test("it's wired to the voice on the server and to everything that says he's busy, and it can't reach a speaker or the online voice", () => {
  const main = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  const wiring = main.split("\n").filter((one) => one.includes("watchFilmLines({"));
  assert.equal(wiring.length, 1);
  assert.match(wiring[0], /^ {2}if \(config\.hubToken !== null\) void watchFilmLines\(\{ desk: lineDesk\(config\.hubToken\), engine: config\.voice === "off" \? null : houseVoice\(config, saidWords\.all\), /);
  assert.match(wiring[0], /quiet: \(\) => chatReady && speeches\.size === 0 && !morningLoud && dipWatch\?\.quiet\(\) !== false, /);
  assert.match(wiring[0], /shut: \(\) => \(guestNow \? "guest" : lockdownWatch\?\.locked\(\) === true \? "locked" : null\) \}\);$/);
  const source = readFileSync(new URL("../src/explainer-voice.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /eleven|online|startPlayer|playSound|sayLine|speaker/i);
});
