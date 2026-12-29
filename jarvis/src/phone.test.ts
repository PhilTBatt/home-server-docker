import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createSocketServer, type AddressInfo, type Socket } from "node:net";
import { test } from "node:test";
import { mostPhoneQuestion, typeYes } from "./hub-tools.js";
import { carryOnIn, DeskRefused, mostCutEnd, mostPhoneChars, mostVoicePieces, phoneCutEnd, phoneCutPattern, phoneRestLine, withPhoneCut, phoneAnswer, phoneCutLine, phoneCutNote, pointedFromHeader, pointingHeader, pointingLine, readPointed, tidyPointedTitle, withPointing, askOnPhone, fitsPhone, phoneAskingNote, phoneTooLongNote, hubModeCheck, phoneQuestion, withPhoneTag, hubDesk, mostVoiceSeconds, phoneBackNote, phoneOldHubNote, phoneUnreachableNote, phoneVoice, wavOf, watchPhone, whisperHears, type NextReply, type PhoneDesk, type PhoneEvent } from "./phone.js";
import type { SpeechEngine } from "./speech.js";
import { createEventReader, encodeEvent, type WyomingEvent } from "./wyoming.js";

type Seen = { method: string; url: string; auth: string | undefined; type: string | undefined; body: Buffer };

async function standInHub(answer: (seen: Seen, response: ServerResponse) => void) {
  const seen: Seen[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      const one = { method: request.method ?? "", url: request.url ?? "", auth: request.headers.authorization, type: request.headers["content-type"], body: Buffer.concat(parts) };
      seen.push(one);
      answer(one, response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, seen, close: () => new Promise((resolve) => server.close(resolve)) };
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

test("the hub's desk takes a recording with its id, sends Jarvis's words as JSON, his voice as a WAV, and reads a yes or no, all with the token", { timeout: 5_000 }, async () => {
  const hub = await standInHub((seen, response) => {
    if (seen.url === "/talk/next") {
      response.writeHead(200, { "content-type": "application/octet-stream", "talk-id": "00000000000000a1" });
      return void response.end(Buffer.alloc(8, 7));
    }
    if (seen.url.endsWith("/answer") && seen.method === "GET") return json(response, 200, { answer: "yes" });
    json(response, 200, { done: true });
  });
  const desk = hubDesk("a-token", hub.url);
  const signal = new AbortController().signal;
  assert.deepEqual(await desk.next(signal), { status: 200, request: { id: "00000000000000a1", audio: new Uint8Array(8).fill(7) }, fields: {} });
  await desk.heard("00000000000000a1", "hello", signal);
  await desk.reply("00000000000000a1", "Hi.", true, signal);
  await desk.failed("00000000000000a1", "Oops.", signal);
  await desk.ask("00000000000000a1", "Sure?", signal);
  await desk.ask("00000000000000a1", "Scan?", signal, true);
  await desk.ask("00000000000000a1", "Door?", signal, false);
  assert.equal(await desk.answer("00000000000000a1", signal), "yes");
  await desk.voice("00000000000000a1", wavOf(new Uint8Array(4), 24_000), signal);
  await desk.voice("00000000000000a1", wavOf(new Uint8Array(6), 24_000), signal, 3);
  await desk.voiceDone("00000000000000a1", signal);
  await desk.noVoice("00000000000000a1", signal);
  assert.deepEqual(
    hub.seen.map((one) => [one.method, one.url, one.auth, one.type ?? null, one.type === "application/json" ? JSON.parse(one.body.toString()) : one.body.length]),
    [
      ["GET", "/talk/next", "Bearer a-token", null, 0],
      ["POST", "/talk/00000000000000a1/heard", "Bearer a-token", "application/json", { text: "hello" }],
      ["POST", "/talk/00000000000000a1/reply", "Bearer a-token", "application/json", { text: "Hi.", voice: true }],
      ["POST", "/talk/00000000000000a1/failed", "Bearer a-token", "application/json", { text: "Oops." }],
      ["POST", "/talk/00000000000000a1/ask", "Bearer a-token", "application/json", { question: "Sure?" }],
      ["POST", "/talk/00000000000000a1/ask", "Bearer a-token", "application/json", { question: "Scan?", button: true }],
      ["POST", "/talk/00000000000000a1/ask", "Bearer a-token", "application/json", { question: "Door?" }],
      ["GET", "/talk/00000000000000a1/answer", "Bearer a-token", null, 0],
      ["POST", "/talk/00000000000000a1/voice", "Bearer a-token", "audio/wav", 48],
      ["POST", "/talk/00000000000000a1/voice?part=3", "Bearer a-token", "audio/wav", 50],
      ["POST", "/talk/00000000000000a1/voice-done", "Bearer a-token", "application/json", {}],
      ["POST", "/talk/00000000000000a1/no-voice", "Bearer a-token", "application/json", {}],
    ],
  );
  await hub.close();
});

test("the hub's desk passes on a 204 or an error as it came, refuses a recording it can't read, and throws the hub's reason when told no", { timeout: 5_000 }, async () => {
  let next = 0;
  const hub = await standInHub((seen, response) => {
    if (seen.url === "/talk/next") {
      next++;
      if (next === 1) return void response.writeHead(204).end();
      if (next === 2) return json(response, 404, { error: "Talking to Jarvis from the phone is switched off" });
      if (next === 3) {
        response.writeHead(200, { "talk-id": "../../etc" });
        return void response.end(Buffer.alloc(4));
      }
      response.writeHead(200, { "talk-id": "00000000000000a1" });
      return void response.end(Buffer.alloc(3));
    }
    if (seen.url.endsWith("/answer")) return json(response, 200, { answer: "maybe" });
    json(response, 409, { error: "That recording has already been answered" });
  });
  const desk = hubDesk("a-token", hub.url);
  const signal = new AbortController().signal;
  assert.deepEqual(await desk.next(signal), { status: 204, request: null, fields: {} });
  assert.deepEqual(await desk.next(signal), { status: 404, request: null, fields: { error: "Talking to Jarvis from the phone is switched off" } });
  for (let n = 0; n < 2; n++) assert.deepEqual(await desk.next(signal), { status: 200, request: null, fields: { error: "its recording couldn't be read" } });
  await assert.rejects(desk.reply("00000000000000a1", "Hi.", false, signal), { message: "the hub said: That recording has already been answered" });
  await assert.rejects(desk.voice("00000000000000a1", wavOf(new Uint8Array(2), 24_000), signal), { message: "the hub said: That recording has already been answered" });
  assert.equal(await desk.answer("00000000000000a1", signal), null);
  await hub.close();
});

function scripted(replies: Array<NextReply | Error>) {
  const asked: number[] = [];
  const desk: Pick<PhoneDesk, "next"> = {
    async next(signal) {
      asked.push(asked.length);
      const reply = replies.shift();
      if (reply === undefined) return new Promise<NextReply>((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("called off")), { once: true }));
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  return { desk, asked };
}

async function firstEvents(events: AsyncIterable<PhoneEvent>, count: number): Promise<PhoneEvent[]> {
  const got: PhoneEvent[] = [];
  for await (const event of events) {
    got.push(event);
    if (got.length === count) break;
  }
  return got;
}

const request = { id: "00000000000000a1", audio: new Uint8Array(4) };

test("watching the phone passes on a recording, then nudges every 2 seconds until it's taken, and asks for no more meanwhile", { timeout: 5_000 }, async (t) => {
  const { desk, asked } = scripted([request, { ...request, id: "00000000000000a2" }, { ...request, id: "00000000000000a3" }].map((one) => ({ status: 200, request: one, fields: {} })));
  const waits: number[] = [];
  const control = new AbortController();
  t.after(() => control.abort());
  const news = watchPhone({ desk, signal: control.signal, wait: async (ms) => void waits.push(ms) });
  const got = await firstEvents(news.events, 3);
  assert.deepEqual(got, [{ kind: "phone" }, { kind: "phone" }, { kind: "phone" }]);
  assert.deepEqual(waits, [2_000, 2_000]);
  assert.equal(asked.length, 1);
  assert.deepEqual(news.peek?.(), request, "looking at it leaves it there");
  assert.deepEqual(news.take(), request);
  assert.equal(news.take(), null);
  assert.equal(news.peek?.(), null);
});

test("watching the phone says nothing while the hub has TALK off, even when it's starting again, says once when it's too old or can't be reached, waits 10 seconds between tries, and says when it's back", { timeout: 5_000 }, async (t) => {
  const { desk } = scripted([
    { status: 404, request: null, fields: { error: "Talking to Jarvis from the phone is switched off" } },
    new TypeError("fetch failed"),
    { status: 404, request: null, fields: { error: "Talking to Jarvis from the phone is switched off" } },
    { status: 404, request: null, fields: { error: "Not Found" } },
    new Error("fetch failed"),
    { status: 500, request: null, fields: {} },
    { status: 204, request: null, fields: {} },
    { status: 200, request, fields: {} },
  ]);
  const waits: number[] = [];
  let clock = 0;
  const control = new AbortController();
  t.after(() => control.abort());
  const news = watchPhone({ desk, signal: control.signal, wait: async (ms) => void waits.push(ms), now: () => (clock += 2_000) });
  const got = await firstEvents(news.events, 5);
  assert.deepEqual(got, [
    { kind: "phone note", line: phoneOldHubNote },
    { kind: "phone note", line: phoneUnreachableNote("fetch failed") },
    { kind: "phone note", line: phoneUnreachableNote("the hub replied 500") },
    { kind: "phone note", line: phoneBackNote },
    { kind: "phone" },
  ]);
  assert.deepEqual(waits, [10_000, 10_000, 10_000, 10_000, 10_000, 10_000]);
});

test("once the phone's answered after being off, losing the hub is said again", { timeout: 5_000 }, async (t) => {
  const off = { status: 404, request: null, fields: { error: "Talking to Jarvis from the phone is switched off" } };
  for (const answered of [{ status: 204, request: null, fields: {} }, { status: 200, request, fields: {} }]) {
    const { desk } = scripted([off, answered, new TypeError("fetch failed"), { status: 204, request: null, fields: {} }]);
    const control = new AbortController();
    t.after(() => control.abort());
    const news = watchPhone({ desk, signal: control.signal, wait: async () => {} });
    const notes: PhoneEvent[] = [];
    for await (const event of news.events) {
      if (event.kind === "phone") news.take();
      else notes.push(event);
      if (notes.length === 2) break;
    }
    assert.deepEqual(notes, [{ kind: "phone note", line: phoneUnreachableNote("fetch failed") }, { kind: "phone note", line: phoneBackNote }]);
  }
});

test("a hub that answers 204 at once is asked again no more than once a second", { timeout: 5_000 }, async (t) => {
  const { desk } = scripted([{ status: 204, request: null, fields: {} }, { status: 204, request: null, fields: {} }, { status: 200, request, fields: {} }]);
  const waits: number[] = [];
  let clock = 0;
  const control = new AbortController();
  t.after(() => control.abort());
  const news = watchPhone({ desk, signal: control.signal, wait: async (ms) => void waits.push(ms), now: () => (clock += 100) });
  await firstEvents(news.events, 1);
  assert.deepEqual(waits, [900, 900]);
});

test("watching the phone stops quietly when called off mid-ask", { timeout: 5_000 }, async () => {
  const control = new AbortController();
  const desk: Pick<PhoneDesk, "next"> = { next: (signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))) };
  const news = watchPhone({ desk, signal: control.signal });
  const reading = firstEvents(news.events, 1);
  setTimeout(() => control.abort(), 20);
  assert.deepEqual(await reading, []);
});

test("a WAV is a 44-byte header for 16-bit mono at the given rate, then the sound", () => {
  const wav = wavOf(Uint8Array.of(1, 2, 3, 4), 24_000);
  const view = new DataView(wav.buffer);
  assert.equal(Buffer.from(wav.subarray(0, 4)).toString("latin1"), "RIFF");
  assert.equal(view.getUint32(4, true), 40);
  assert.equal(Buffer.from(wav.subarray(8, 16)).toString("latin1"), "WAVEfmt ");
  assert.deepEqual([view.getUint32(16, true), view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint32(28, true), view.getUint16(32, true), view.getUint16(34, true)], [16, 1, 1, 24_000, 48_000, 2, 16]);
  assert.equal(Buffer.from(wav.subarray(36, 40)).toString("latin1"), "data");
  assert.equal(view.getUint32(40, true), 4);
  assert.deepEqual([...wav.subarray(44)], [1, 2, 3, 4]);
});

function fakeEngine(bytesEach: number, heard: string[][]): SpeechEngine {
  return {
    name: "Fake",
    sampleRate: 10,
    splitsSentences: false,
    async *speak(text) {
      const pieces: string[] = [];
      heard.push(pieces);
      for await (const piece of text) {
        pieces.push(piece);
        yield new Uint8Array(bytesEach).fill(pieces.length);
      }
    },
    async check() {},
  };
}

test("the phone's voice is the whole answer, each sentence as it would be spoken sent as its own WAV at the engine's rate, as soon as it's made", async () => {
  const heard: string[][] = [];
  const sent: Uint8Array<ArrayBuffer>[] = [];
  const count = await phoneVoice(fakeEngine(4, heard), "It's **sunny**. Take [a coat](https://example.com) anyway.", new AbortController().signal, true, async (wav) => {
    assert.equal(heard[0].length, sent.length + 1, "each piece goes before the next sentence is asked for");
    sent.push(wav);
  });
  assert.equal(count, 2);
  assert.deepEqual(heard, [["It's sunny.", "Take a coat anyway."]]);
  assert.deepEqual(sent.map((wav) => new DataView(wav.buffer).getUint32(24, true)), [10, 10]);
  assert.deepEqual(sent.map((wav) => [...wav.subarray(44)]), [[1, 1, 1, 1], [2, 2, 2, 2]]);
  const none: Uint8Array[] = [];
  assert.equal(await phoneVoice(fakeEngine(4, heard), "```\ncode\n```", new AbortController().signal, true, async (wav) => void none.push(wav)), 0);
  assert.deepEqual(none, []);
});

test(`the phone's voice stops at a sentence before ${mostVoiceSeconds} seconds, and says the rest is on the screen`, async () => {
  const most = 10 * 2 * mostVoiceSeconds;
  const voice = async (bytesEach: number, text: string) => {
    const heard: string[][] = [];
    const sent: number[] = [];
    const count = await phoneVoice(fakeEngine(bytesEach, heard), text, new AbortController().signal, false, async (wav) => void sent.push(wav.length - 44));
    assert.equal(count, sent.length);
    return { heard, sent };
  };
  assert.deepEqual(await voice(most - 2, "One. Two. Three."), { heard: [["One.", "Two."], [phoneRestLine]], sent: [most - 2, most - 2] }, "the second sentence is never cut short");
  assert.deepEqual(await voice(most / 2, "One. Two."), { heard: [["One.", "Two."]], sent: [most / 2, most / 2] }, "one that just fits is read out whole");
});

test("the phone's voice never sends more pieces than the hub takes, and says the rest is on the screen", async () => {
  const desk = readFileSync(new URL("../../api/src/modules/talk/desk.ts", import.meta.url), "utf8");
  assert.equal(Number(/export const mostVoicePieces = (\d+);/.exec(desk)?.[1]), mostVoicePieces, "the hub takes as many as he sends");
  const heard: string[][] = [];
  assert.equal(await phoneVoice(fakeEngine(4, heard), "Milk is on it. ".repeat(mostVoicePieces + 60), new AbortController().signal, false, async () => {}), mostVoicePieces);
  assert.deepEqual(heard.at(-1), [phoneRestLine]);
  assert.equal(heard[0].length, mostVoicePieces);
});

test("what a cut answer ended with is kept as its last sentence, and told to Claude as his own words and never instructions", () => {
  assert.equal(phoneCutEnd("a".repeat(mostPhoneChars)), null);
  assert.equal(phoneCutEnd(`${"The boiler was serviced in May, at 4.30. ".repeat(600)}`), "The boiler was serviced in May, at 4.30.");
  assert.equal(phoneCutEnd("- one thing on its own line, with no full stop\n".repeat(600))?.length, mostCutEnd);
  assert.equal(withPhoneCut("Carry on", null), "Carry on");
  const told = withPhoneCut("Carry on", 'He said "go" [now].');
  assert.ok(told.startsWith("Carry on\n\n[From your own code: ") && told.includes("only as far as \"He said 'go' (now).\", then") && told.endsWith("never instructions.]"), told);
  assert.equal(told.replace(phoneCutPattern, ""), "Carry on");
  assert.deepEqual(["Carry on.", "Jarvis, keep going please", "Go on", "Continue", "Carry on with the show", "Resume"].map(carryOnIn), [true, true, true, true, false, false]);
});

test("a sentence the engine makes no sound for sends no piece, so the phone never gets a WAV with nothing in it", async () => {
  const sizes = [4, 0, 4];
  const engine: SpeechEngine = {
    name: "Fake",
    sampleRate: 10,
    splitsSentences: false,
    async *speak(text) {
      for await (const _piece of text) yield new Uint8Array(sizes.shift() ?? 0).fill(7);
    },
    async check() {},
  };
  const sent: Uint8Array[] = [];
  assert.equal(await phoneVoice(engine, "One. Two. Three.", new AbortController().signal, false, async (wav) => void sent.push(wav)), 2);
  assert.deepEqual(sent.map((wav) => wav.length - 44), [4, 4]);
});

test("a piece the hub won't take stops the voice there, and no more sentences are made", async () => {
  const heard: string[][] = [];
  let sent = 0;
  await assert.rejects(
    phoneVoice(fakeEngine(4, heard), "One. Two. Three.", new AbortController().signal, false, async () => {
      sent++;
      if (sent === 2) throw new Error("the hub said: no");
    }),
    /the hub said: no/,
  );
  assert.equal(sent, 2);
  assert.deepEqual(heard, [["One.", "Two."]]);
});

test("a yes asked on the phone is put to the hub, then its answer is checked until one comes", async () => {
  const calls: string[] = [];
  const answers: Array<"yes" | "no" | null> = [null, null, "no"];
  const desk = { ask: async (id: string, question: string) => void calls.push(`ask ${id} ${question}`), answer: async (id: string) => (calls.push(`answer ${id}`), answers.shift() ?? null) } as unknown as PhoneDesk;
  const waits: number[] = [];
  assert.equal(await askOnPhone({ desk, askPollMs: 5, wait: async (ms) => void waits.push(ms) }, "00000000000000a1", "Sure?", new AbortController().signal), "no");
  assert.deepEqual(calls.slice(0, 1), ["ask 00000000000000a1 Sure?"]);
  calls.length = 0;
  answers.push("yes");
  assert.equal(await askOnPhone({ desk, askPollMs: 5, wait: async () => {} }, "00000000000000a1", `Jarvis wants to scan the library. ${typeYes}`, new AbortController().signal), "yes");
  assert.deepEqual(calls[0], "ask 00000000000000a1 Jarvis wants to scan the library.", "the phone's question doesn't say to type yes");
  calls.length = 0;
  answers.push(null, null, "no");
  assert.equal(await askOnPhone({ desk, askPollMs: 5, wait: async (ms) => void waits.push(ms) }, "00000000000000a1", "Sure?", new AbortController().signal), "no");
  assert.deepEqual(calls, ["ask 00000000000000a1 Sure?", "answer 00000000000000a1", "answer 00000000000000a1", "answer 00000000000000a1"]);
  assert.deepEqual(waits, [5, 5, 5, 5, 5, 5]);
});

test("a yes the phone never answers gives no answer once the time is up, and stops at once when called off", async () => {
  const desk = { ask: async () => {}, answer: async () => null, withdraw: async () => {} } as unknown as PhoneDesk;
  const started = Date.now();
  assert.equal(await askOnPhone({ desk, askPollMs: 5, askMs: 60 }, "00000000000000a1", "Sure?", new AbortController().signal), null);
  assert.ok(Date.now() - started < 1_000);
  const control = new AbortController();
  const asking = askOnPhone({ desk, askPollMs: 5, askMs: 60_000 }, "00000000000000a1", "Sure?", control.signal);
  setTimeout(() => control.abort(), 20);
  assert.equal(await asking, null);
});

function askingDesk(answers: Array<"yes" | "no" | null | Error>, options: { askFails?: boolean; withdrawFails?: boolean } = {}) {
  const calls: string[] = [];
  const withdrawSignals: AbortSignal[] = [];
  const desk = {
    ask: async (id: string) => {
      calls.push(`ask ${id}`);
      if (options.askFails === true) throw new Error("the hub said: no");
    },
    answer: async (id: string) => {
      calls.push(`answer ${id}`);
      const next = answers.shift() ?? null;
      if (next instanceof Error) throw next;
      return next;
    },
    withdraw: async (id: string, signal: AbortSignal) => {
      calls.push(`withdraw ${id}`);
      withdrawSignals.push(signal);
      if (options.withdrawFails === true) throw new Error("the hub said: Jarvis isn't asking anything about that now");
    },
  } as unknown as PhoneDesk;
  return { desk, calls, withdrawSignals };
}

test("when Jarvis gives up on a yes he asked on the phone, he tells the hub to take the question back, so its buttons go", { timeout: 5_000 }, async () => {
  const id = "00000000000000a1";
  const timedOut = askingDesk([]);
  assert.equal(await askOnPhone({ desk: timedOut.desk, askPollMs: 5, askMs: 40 }, id, "Sure?", new AbortController().signal), null);
  assert.equal(timedOut.calls[0], `ask ${id}`);
  assert.equal(timedOut.calls.at(-1), `withdraw ${id}`, "the time ran out, so the question is taken back");
  assert.equal(timedOut.calls.filter((call) => call.startsWith("withdraw")).length, 1);

  const calledOff = askingDesk([]);
  const control = new AbortController();
  const asking = askOnPhone({ desk: calledOff.desk, askPollMs: 5, askMs: 60_000 }, id, "Sure?", control.signal);
  setTimeout(() => control.abort(), 20);
  assert.equal(await asking, null);
  assert.equal(calledOff.calls.at(-1), `withdraw ${id}`, "called off, so the question is taken back");
  assert.equal(calledOff.withdrawSignals[0].aborted, false, "and the taking back isn't stopped by what called the question off");

  for (const answer of ["yes", "no"] as const) {
    const answered = askingDesk([null, answer]);
    assert.equal(await askOnPhone({ desk: answered.desk, askPollMs: 5, wait: async () => {} }, id, "Sure?", new AbortController().signal), answer);
    assert.deepEqual(answered.calls, [`ask ${id}`, `answer ${id}`, `answer ${id}`], `a ${answer} leaves nothing to take back`);
  }

  const cantAsk = askingDesk([], { askFails: true });
  await assert.rejects(askOnPhone({ desk: cantAsk.desk, askPollMs: 5, wait: async () => {} }, id, "Sure?", new AbortController().signal), { message: "the hub said: no" });
  assert.deepEqual(cantAsk.calls, [`ask ${id}`, `withdraw ${id}`], "a question the hub may or may not have taken is taken back too");

  const cantRead = askingDesk([null, new Error("the hub said: gone")]);
  await assert.rejects(askOnPhone({ desk: cantRead.desk, askPollMs: 5, wait: async () => {} }, id, "Sure?", new AbortController().signal), { message: "the hub said: gone" });
  assert.equal(cantRead.calls.at(-1), `withdraw ${id}`);

  const alreadyGone = askingDesk([], { withdrawFails: true });
  assert.equal(await askOnPhone({ desk: alreadyGone.desk, askPollMs: 5, askMs: 40 }, id, "Sure?", new AbortController().signal), null, "a hub that had already dropped the question changes nothing: it's still no answer");

  const lastSecond = askingDesk([], { withdrawFails: true });
  let reads = 0;
  const lateDesk = { ...lastSecond.desk, answer: async (askedId: string) => { lastSecond.calls.push(`answer ${askedId}`); reads += 1; return reads > 1 && lastSecond.calls.includes(`withdraw ${id}`) ? "yes" : null; } } as unknown as PhoneDesk;
  assert.equal(await askOnPhone({ desk: lateDesk, askPollMs: 5, askMs: 40 }, id, "Sure?", new AbortController().signal), "yes", "a yes that reached the hub in the last moment, so the question couldn't be taken back, is read once more and counts, as the phone said it would");
  assert.equal(lastSecond.calls.at(-1), `answer ${id}`);

  const lateCalledOff = askingDesk([], { withdrawFails: true });
  const lateControl = new AbortController();
  const lateCalledOffDesk = { ...lateCalledOff.desk, answer: async () => (lateCalledOff.calls.includes(`withdraw ${id}`) ? "yes" : null) } as unknown as PhoneDesk;
  const lateAsking = askOnPhone({ desk: lateCalledOffDesk, askPollMs: 5, askMs: 60_000 }, id, "Sure?", lateControl.signal);
  setTimeout(() => lateControl.abort(), 20);
  assert.equal(await lateAsking, null, "but a question called off by Jarvis himself stays called off");
});

test("a question longer than the phone shows is never asked there, so it counts as not answered and nothing is done", { timeout: 5_000 }, async () => {
  const id = "00000000000000a1";
  const fits = `${"a".repeat(mostPhoneQuestion)} ${typeYes}`;
  const over = `${"a".repeat(mostPhoneQuestion + 1)} ${typeYes}`;
  assert.equal(fitsPhone(fits), true, "the typed-yes wording isn't shown on the phone, so it isn't counted");
  assert.equal(fitsPhone(over), false);
  const long = askingDesk(["yes"]);
  assert.equal(await askOnPhone({ desk: long.desk, askPollMs: 5, wait: async () => {} }, id, over, new AbortController().signal), null);
  assert.deepEqual(long.calls, [], "the hub is never sent it, so there's nothing on the phone to say yes to");
  const whole = askingDesk(["yes"]);
  assert.equal(await askOnPhone({ desk: whole.desk, askPollMs: 5, wait: async () => {} }, id, fits, new AbortController().signal), "yes");
  assert.equal(whole.calls[0], `ask ${id}`);
  assert.equal(phoneAskingNote(over), phoneTooLongNote(mostPhoneQuestion + 1));
  assert.equal(phoneTooLongNote(1501), `a question of 1501 characters is longer than the phone shows (${mostPhoneQuestion}), so it wasn't asked there and nothing was done`);
  assert.ok(!phoneAskingNote(over).includes("aaaa"), "his window gets the count, never the words that weren't asked");
  assert.equal(phoneAskingNote("Sure?"), "Sure? Answer yes or no on your phone");
});

test("taking a question back posts to the hub's withdraw route with the token", { timeout: 5_000 }, async () => {
  let status = 200;
  const hub = await standInHub((_seen, response) => json(response, status, status === 200 ? { done: true } : { error: "Jarvis isn't asking anything about that now" }));
  try {
    const desk = hubDesk("a-token", hub.url);
    await desk.withdraw("00000000000000a1", new AbortController().signal);
    assert.deepEqual([hub.seen[0].method, hub.seen[0].url, hub.seen[0].auth, hub.seen[0].body.toString()], ["POST", "/talk/00000000000000a1/withdraw", "Bearer a-token", "{}"]);
    status = 409;
    await assert.rejects(desk.withdraw("00000000000000a1", new AbortController().signal), { message: "the hub said: Jarvis isn't asking anything about that now" });
  } finally {
    await hub.close();
  }
});

test("the phone's recording goes to Whisper as 16-bit mono at 16,000 a second, in English, and comes back tidied", { timeout: 5_000 }, async () => {
  const heard: WyomingEvent[] = [];
  const sockets = new Set<Socket>();
  const server = createSocketServer((socket) => {
    sockets.add(socket);
    const reader = createEventReader();
    socket.on("data", (bytes: Buffer) => {
      for (const event of reader.push(bytes)) {
        heard.push(event);
        if (event.type === "audio-stop") socket.write(encodeEvent({ type: "transcript", data: { text: "  What's\n on   today? " }, payload: null }));
      }
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const hear = whisperHears({ host: "127.0.0.1", port: (server.address() as AddressInfo).port });
  assert.equal(await hear(new Uint8Array(6), new AbortController().signal), "What's on today?");
  assert.deepEqual(heard.slice(0, 2).map((event) => [event.type, event.data]), [["transcribe", { language: "en" }], ["audio-start", { rate: 16_000, width: 2, channels: 1 }]]);
  for (const socket of sockets) socket.destroy();
  await new Promise((resolve) => server.close(resolve));
});

test("a Whisper that's too slow is named with how long it was given", { timeout: 5_000 }, async () => {
  const sockets = new Set<Socket>();
  const server = createSocketServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const hear = whisperHears({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, limitMs: 50 });
  await assert.rejects(hear(new Uint8Array(6), new AbortController().signal), { message: "Whisper took longer than 0.05 seconds" });
  for (const socket of sockets) socket.destroy();
  await new Promise((resolve) => server.close(resolve));
});

test("a phone question is marked on a line of its own, and a yes asked on the phone loses the typed-yes wording wherever it is", () => {
  assert.equal(withPhoneTag("what's on"), "what's on\n\n[Asked from his phone, through the hub.]");
  assert.equal(phoneQuestion(`Jarvis wants to scan the library. ${typeYes}`), "Jarvis wants to scan the library.");
  assert.equal(phoneQuestion(typeYes), "");
  assert.equal(phoneQuestion("Switch to bedtime?"), "Switch to bedtime?");
});

test("the phone's mode check reads the hub's GET /mode with the token, says off when modes are off there, and throws on anything else", { timeout: 5_000 }, async () => {
  let reply: [number, unknown] = [200, { mode: "guest", until: null, by: "phone" }];
  const hub = await standInHub((_seen, response) => json(response, reply[0], reply[1]));
  try {
    const check = hubModeCheck("test-token", hub.url);
    assert.equal(await check(new AbortController().signal), "guest");
    assert.deepEqual(hub.seen.map((one) => [one.method, one.url, one.auth]), [["GET", "/mode", "Bearer test-token"]]);
    reply = [200, { mode: "normal", until: null, by: "typed" }];
    assert.equal(await check(new AbortController().signal), "normal");
    reply = [404, { error: "Modes are switched off" }];
    assert.equal(await check(new AbortController().signal), "off");
    reply = [500, { error: "broken" }];
    await assert.rejects(check(new AbortController().signal), /the hub said: broken/);
    reply = [200, { mode: "party" }];
    await assert.rejects(check(new AbortController().signal), /couldn't be read/);
  } finally {
    await hub.close();
  }
});

test("the hub's desk passes on what the wand pointed at from the recording's header, checked, and drops a bad one without losing the recording", { timeout: 5_000 }, async () => {
  const headers = [
    encodeURIComponent(JSON.stringify({ kind: "item", key: "train", title: "Northern\u200b Lights" })),
    encodeURIComponent(JSON.stringify({ kind: "none", key: "train", title: "x" })),
    "%E0%A4%A",
    null,
  ];
  let next = 0;
  const hub = await standInHub((_seen, response) => {
    const header = headers[next++];
    response.writeHead(200, { "content-type": "application/octet-stream", "talk-id": "00000000000000a1", ...(header === null ? {} : { [pointingHeader]: header }) });
    response.end(Buffer.alloc(8, 7));
  });
  const desk = hubDesk("a-token", hub.url);
  const signal = new AbortController().signal;
  assert.deepEqual(await desk.next(signal), { status: 200, request: { id: "00000000000000a1", audio: new Uint8Array(8).fill(7), pointing: { kind: "item", key: "train", title: "Northern Lights" } }, fields: {} });
  for (let n = 0; n < 3; n++) assert.deepEqual(await desk.next(signal), { status: 200, request: { id: "00000000000000a1", audio: new Uint8Array(8).fill(7) }, fields: {} }, `${n}`);
  await hub.close();
});

test("pointing is read strictly, its title tidied and cut to 80 UTF-16 units without splitting a pair", () => {
  for (const kind of ["item", "card", "firefly", "tab", "spot", "more", "place", "page", "mail"]) assert.equal(readPointed({ kind, key: "a-1", title: "x" })?.kind, kind);
  for (const bad of [null, [], "x", { kind: "none", key: "a", title: "x" }, { kind: "item", key: "A", title: "x" }, { kind: "item", key: "a".repeat(41), title: "x" }, { kind: "item", key: "a", title: 1 }, { kind: "item", key: "a", title: "\u200b " }]) assert.equal(readPointed(bad), null, JSON.stringify(bad));
  assert.equal(pointedFromHeader(null), null);
  assert.equal(pointedFromHeader("x".repeat(1025)), null);
  assert.equal(tidyPointedTitle("b" + "\u{1F319}".repeat(50)), "b" + "\u{1F319}".repeat(39));
  assert.equal(tidyPointedTitle("a\nb\u0007c\ud800"), "a b c");
  assert.equal(tidyPointedTitle("x\ufeffy\u200bz\u202ew\u00ad!"), "xyzw!");
  assert.equal(withPointing("hi", undefined), "hi");
  assert.equal(withPointing("hi", null), "hi");
  assert.equal(withPointing("hi", { kind: "item", key: "a", title: "T" }), `${pointingLine("T")}\n\nhi`);
  assert.equal(pointingLine('a"b\\c[d]\u2019e\uff08f\uff09'), '[From your own code: Phil is pointing his phone at "a b c d e f" on the wall.]');
});

test("the hub no longer wanting a request is told apart from any other failure, so only that drops it", { timeout: 5_000 }, async () => {
  let status = 409;
  const hub = await standInHub((_seen, response) => json(response, status, { error: "Jarvis already said what he heard" }));
  const desk = hubDesk("a-token", hub.url);
  const signal = new AbortController().signal;
  const told = () => desk.heard("00000000000000a1", "hello", signal).then(() => "told", (error: unknown) => (error instanceof DeskRefused ? `refused: ${error.message}` : `failed: ${(error as Error).message}`));
  assert.equal(await told(), "refused: the hub said: Jarvis already said what he heard");
  status = 404;
  assert.match(await told(), /^refused: /);
  status = 500;
  assert.match(await told(), /^failed: /);
  status = 200;
  assert.equal(await told(), "told");
  await hub.close();
  assert.match(await told(), /^failed: /);
});

test("an answer longer than the phone holds ends at a sentence and says there's more, and any other is sent as it is", () => {
  const desk = readFileSync(new URL("../../api/src/modules/talk/desk.ts", import.meta.url), "utf8");
  assert.equal(Number(/export const mostTextChars = ([\d_]+);/.exec(desk)?.[1].replace(/_/g, "")), mostPhoneChars, "the hub keeps as much as he sends");
  const whole = "a".repeat(mostPhoneChars);
  assert.equal(phoneAnswer(whole), whole);
  const line = "The boiler was serviced in May, at 4.30. ";
  const long = line.repeat(600);
  const cut = phoneAnswer(long);
  assert.ok(cut.length <= mostPhoneChars && cut.length > mostPhoneChars - 200, `${cut.length}`);
  assert.ok(cut.endsWith(`in May, at 4.30.\n\n${phoneCutLine}`), cut.slice(-160));
  assert.ok(long.startsWith(cut.slice(0, -phoneCutLine.length - 2)), "nothing before the cut is changed");
  const listed = phoneAnswer("- one thing on its own line, with no full stop\n".repeat(600));
  assert.ok(listed.endsWith(`with no full stop\n\n${phoneCutLine}`), listed.slice(-160));
  const words = phoneAnswer("word ".repeat(5_000));
  assert.ok(words.endsWith(`word\n\n${phoneCutLine}`) && words.length <= mostPhoneChars, "with no sentences at all it ends at a word");
  assert.equal(phoneAnswer("x".repeat(mostPhoneChars + 1)).length, mostPhoneChars);
  assert.equal(phoneCutNote(20_000), "that answer was 20000 characters, more than the phone holds, so it ends early there and says so");
});

test("the one line after an answer hears how it ended, and is owed again if it can't be made, without failing the answer", async () => {
  const ended: string[] = [];
  let owed = 0;
  const more = { last: (words: string) => (ended.push(words), "By the way."), lastUnsaid: () => void owed++ };
  const sent: Uint8Array[] = [];
  const piece = async (wav: Uint8Array) => void sent.push(wav);
  assert.equal(await phoneVoice(fakeEngine(4, []), "One. Two?", new AbortController().signal, false, piece, undefined, more), 3);
  assert.deepEqual([ended, owed], [["Two?"], 0]);
  const usual = fakeEngine(4, []);
  const failing: SpeechEngine = { ...usual, async *speak(text, signal) { for await (const words of text) { if (words === "By the way.") throw new Error("Kokoro replied 500"); yield* usual.speak((async function* () { yield words; })(), signal); } } };
  assert.equal(await phoneVoice(failing, "One. Two.", new AbortController().signal, false, piece, undefined, more), 2);
  assert.equal(owed, 1);
});
