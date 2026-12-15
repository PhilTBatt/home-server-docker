import assert from "node:assert/strict";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, test } from "node:test";
import { keepWarm, textLimitMs, timedWhisper, warmCheckMs, warmClipBytes, whisperHost, whisperOptions, whisperPort, whisperText, type ToText } from "./whisper.js";
import { createEventReader, encodeEvent, type WyomingEvent } from "./wyoming.js";

type StandIn = { port: number; heard: WyomingEvent[]; closed: Promise<void>; server: Server; sockets: Set<Socket> };

const stillOpen = new Set<() => unknown>();

afterEach(async () => {
  const closing = [...stillOpen];
  stillOpen.clear();
  for (const close of closing) await Promise.resolve().then(close).catch(() => {});
});

async function standIn(answer: (event: WyomingEvent, socket: Socket) => void): Promise<StandIn> {
  const heard: WyomingEvent[] = [];
  let closedNow: () => void = () => {};
  const closed = new Promise<void>((resolve) => (closedNow = resolve));
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    const reader = createEventReader();
    socket.on("data", (bytes: Buffer) => {
      for (const event of reader.push(bytes)) {
        heard.push(event);
        answer(event, socket);
      }
    });
    socket.on("close", () => closedNow());
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const standing = { port: (server.address() as AddressInfo).port, heard, closed, server, sockets };
  stillOpen.add(() => stopped(standing));
  return standing;
}

async function stopped(standing: StandIn) {
  for (const socket of standing.sockets) socket.destroy();
  await new Promise((resolve) => standing.server.close(resolve));
}

const says = (text: string) => (event: WyomingEvent, socket: Socket) => {
  if (event.type === "audio-stop") socket.write(encodeEvent({ type: "transcript", data: { text }, payload: null }));
};

test("Whisper is reached at its service's name on Wyoming's usual port, and gets a minute to turn a recording into text", () => {
  assert.deepEqual([whisperHost, whisperPort, textLimitMs], ["whisper", 10300, 60_000]);
});

test("a recording goes to Whisper as 16-bit mono at 16,000 Hz in Whisper's own language, and the text comes back tidied, with the connection closed", { timeout: 10_000 }, async () => {
  const standing = await standIn(says("  Turn the\n lights on.  "));
  const toText = whisperText({ host: "127.0.0.1", port: standing.port });
  assert.equal(await toText(Uint8Array.of(1, 2, 3, 4), new AbortController().signal), "Turn the lights on.");
  assert.deepEqual(
    standing.heard.map((event) => [event.type, event.data]),
    [
      ["transcribe", {}],
      ["audio-start", { rate: 16000, width: 2, channels: 1 }],
      ["audio-chunk", { rate: 16000, width: 2, channels: 1 }],
      ["audio-stop", {}],
    ],
  );
  await standing.closed;
  await stopped(standing);
});

test("Whisper not answering in time is given up on, saying how long it had, and the connection is closed", { timeout: 10_000 }, async () => {
  const standing = await standIn(() => {});
  const toText = whisperText({ host: "127.0.0.1", port: standing.port, limitMs: 100 });
  await assert.rejects(toText(Uint8Array.of(1, 2), new AbortController().signal), { message: "Whisper took longer than 0.1 seconds" });
  await standing.closed;
  await stopped(standing);
});

test("a Whisper that stops reading the sound is still given up on in time, and the connection is closed", { timeout: 10_000 }, async () => {
  const standing = await standIn(() => {});
  standing.server.on("connection", (socket: Socket) => socket.pause());
  const toText = whisperText({ host: "127.0.0.1", port: standing.port, limitMs: 300 });
  const began = performance.now();
  await assert.rejects(toText(new Uint8Array(16_000_000), new AbortController().signal), { message: "Whisper took longer than 0.3 seconds" });
  assert.ok(performance.now() - began < 1500, `${performance.now() - began} ms`);
  for (const socket of standing.sockets) socket.resume();
  await standing.closed;
  await stopped(standing);
});

test("calling it off stops at once with the caller's reason, not as a time-out, and closes the connection", { timeout: 10_000 }, async () => {
  const standing = await standIn(() => {});
  const toText = whisperText({ host: "127.0.0.1", port: standing.port, limitMs: 5000 });
  const control = new AbortController();
  const asking = toText(Uint8Array.of(1, 2), control.signal);
  await new Promise((resolve) => setTimeout(resolve, 30));
  control.abort(new Error("Muted"));
  await assert.rejects(asking, { message: "Muted" });
  await standing.closed;
  await stopped(standing);
});

test("Whisper's own refusal and a Whisper that isn't there come through as errors that say so", { timeout: 10_000 }, async () => {
  const refusing = await standIn((event, socket) => {
    if (event.type === "audio-stop") socket.write(encodeEvent({ type: "error", data: { text: "Model not loaded" }, payload: null }));
  });
  await assert.rejects(whisperText({ host: "127.0.0.1", port: refusing.port })(Uint8Array.of(1, 2), new AbortController().signal), { message: "The Wyoming server refused: Model not loaded" });
  await stopped(refusing);
  const gone = await standIn(() => {});
  const port = gone.port;
  await stopped(gone);
  await assert.rejects(whisperText({ host: "127.0.0.1", port })(Uint8Array.of(1, 2), new AbortController().signal), { message: `Couldn't reach the Wyoming server at 127.0.0.1:${port} (ECONNREFUSED)` });
});

test("Whisper's limit is the one set, or its usual minute when none is", () => {
  assert.equal(textLimitMs, 60_000);
  assert.deepEqual(whisperOptions({}), {});
  assert.deepEqual(whisperOptions({ whisperLimitMs: 20_000 }), { limitMs: 20_000 });
});

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what: () => boolean, withinMs = 5_000) {
  const end = Date.now() + withinMs;
  while (!what()) {
    if (Date.now() > end) throw new Error("it never happened");
    await pause(2);
  }
}

test("every Whisper run is logged with how long it took and how long since the one before ended, in numbers only, whether or not it made text", async () => {
  const lines: string[] = [];
  let clock = 1_000;
  const answers: Array<() => Promise<string>> = [
    async () => {
      clock += 1_900;
      return "Turn the lights on.";
    },
    async () => {
      clock += 14_500;
      return "What time is it?";
    },
    async () => {
      clock += 800;
      throw new Error("Whisper took longer than 0.8 seconds");
    },
    async () => {
      clock += 2_049.6;
      return "";
    },
  ];
  const whisper = timedWhisper(
    () => (answers.shift() as () => Promise<string>)(),
    (line) => lines.push(line),
    () => clock,
  );
  const signal = new AbortController().signal;
  assert.equal(whisper.quietMs(), null);
  assert.equal(await whisper.toText(Uint8Array.of(1, 2), signal), "Turn the lights on.");
  clock += 412_400;
  assert.equal(whisper.quietMs(), 412_400);
  assert.equal(await whisper.toText(Uint8Array.of(1, 2), signal), "What time is it?");
  clock += 3_000;
  await assert.rejects(whisper.toText(Uint8Array.of(1, 2), signal), { message: "Whisper took longer than 0.8 seconds" });
  clock += 600;
  assert.equal(await whisper.toText(Uint8Array.of(1, 2), signal), "");
  assert.deepEqual(lines, [
    "Whisper run: text in 1900 ms, the first since ears started.",
    "Whisper run: text in 14500 ms, 412 seconds after the one before ended.",
    "Whisper run: no text after 800 ms, 3 seconds after the one before ended.",
    "Whisper run: text in 2050 ms, 1 seconds after the one before ended.",
  ]);
  assert.equal(whisper.busy(), false);
});

test("a run that starts while another is still going counts as no gap at all, and Whisper counts as busy until both have ended", async () => {
  const lines: string[] = [];
  let clock = 0;
  const ends: Array<(text: string) => void> = [];
  const whisper = timedWhisper(
    () => new Promise<string>((resolve) => ends.push(resolve)),
    (line) => lines.push(line),
    () => clock,
  );
  const signal = new AbortController().signal;
  const first = whisper.toText(Uint8Array.of(1, 2), signal);
  clock = 500;
  const second = whisper.toText(Uint8Array.of(1, 2), signal);
  assert.deepEqual([whisper.busy(), whisper.quietMs()], [true, 0]);
  clock = 700;
  ends[0]?.("one");
  await first;
  assert.deepEqual([whisper.busy(), whisper.quietMs()], [true, 0]);
  clock = 2_500;
  ends[1]?.("two");
  await second;
  assert.deepEqual([whisper.busy(), whisper.quietMs()], [false, 0]);
  assert.deepEqual(lines, ["Whisper run: text in 700 ms, the first since ears started.", "Whisper run: text in 2000 ms, 0 seconds after the one before ended."]);
});

test("keeping Whisper warm sends it one second of silence that ears makes itself, throws away what comes back, and logs only how long it took", async () => {
  const lines: string[] = [];
  const sent: Uint8Array[] = [];
  let clock = 0;
  let fails = false;
  const whisper = timedWhisper(
    async (sound) => {
      sent.push(sound);
      clock += 310;
      if (fails) throw new Error("Couldn't reach the Wyoming server at whisper:10300 (ECONNREFUSED)");
      return "Thank you.";
    },
    (line) => lines.push(line),
    () => clock,
  );
  assert.equal(warmClipBytes, 32_000);
  assert.equal(await whisper.warm(new AbortController().signal), undefined);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.length, 32_000);
  assert.equal(sent[0]?.every((byte) => byte === 0), true);
  clock += 300_000;
  fails = true;
  assert.equal(await whisper.warm(new AbortController().signal), undefined);
  assert.deepEqual(lines, ["Whisper kept warm in 310 ms, the first since ears started.", "Whisper wasn't kept warm: no answer after 310 ms, 300 seconds after the one before ended."]);
  assert.equal(whisper.quietMs(), 0);
});

test("Whisper is kept warm only while ears is idle, nothing is with Whisper, and it has been quiet for the time set; and stopping ends it", { timeout: 20_000 }, async () => {
  assert.equal(warmCheckMs, 15_000);
  const lines: string[] = [];
  let clock = 0;
  let idle = false;
  let hold: ((text: string) => void) | null = null;
  let warms = 0;
  let stopped: unknown = null;
  const inner: ToText = (sound, signal) => {
    if (sound.length === warmClipBytes) warms++;
    signal.addEventListener("abort", () => (stopped = signal.reason));
    return new Promise<string>((resolve) => (hold = resolve));
  };
  const whisper = timedWhisper(inner, (line) => lines.push(line), () => clock);
  const warming = keepWarm(whisper, { everyMs: 300_000, idle: () => idle, checkMs: 2 });
  try {
    await pause(40);
    assert.equal(warms, 0, "not while ears is muted, recording or working");
    idle = true;
    await until(() => warms === 1);
    await pause(40);
    assert.equal(warms, 1, "not while a run is with Whisper, its own included");
    clock = 400;
    (hold as unknown as (text: string) => void)("");
    await until(() => !whisper.busy());
    clock = 400 + 299_999;
    await pause(40);
    assert.equal(warms, 1, "not until it has been quiet for the time set");
    const real = whisper.toText(Uint8Array.of(1, 2), new AbortController().signal);
    await pause(40);
    clock = 400 + 299_999 + 2_000;
    (hold as unknown as (text: string) => void)("Turn the lights on.");
    await real;
    clock += 299_999;
    await pause(40);
    assert.equal(warms, 1, "a real run counts as use, so the wait starts again from its end");
    clock += 1;
    await until(() => warms === 2);
    idle = false;
    warming.stop();
    assert.equal(stopped instanceof Error && stopped.message, "ears is stopping");
    (hold as unknown as (text: string) => void)("");
    await until(() => !whisper.busy());
    idle = true;
    clock += 900_000;
    await pause(40);
    assert.equal(warms, 2, "nothing after it's stopped");
  } finally {
    warming.stop();
  }
  assert.deepEqual(lines, [
    "Whisper kept warm in 400 ms, the first since ears started.",
    "Whisper run: text in 2000 ms, 300 seconds after the one before ended.",
    "Whisper kept warm in 0 ms, 300 seconds after the one before ended.",
  ]);
});

test("a run ears gives up on is only hung up on: nothing tells a Whisper that carries on regardless to stop, so the next run waits behind it", { timeout: 20_000 }, async () => {
  let free = Promise.resolve();
  const worked: number[] = [];
  let jobs = 0;
  const standing = await standIn((event, socket) => {
    if (event.type !== "audio-stop") return;
    const job = jobs++;
    const takes = job === 0 ? 600 : 20;
    free = free.then(() => pause(takes)).then(() => {
      worked.push(job);
      if (!socket.destroyed) socket.write(encodeEvent({ type: "transcript", data: { text: `job ${job}` }, payload: null }));
    });
  });
  const lines: string[] = [];
  const whisper = timedWhisper(whisperText({ host: "127.0.0.1", port: standing.port, limitMs: 100 }), (line) => lines.push(line));
  const signal = new AbortController().signal;
  await assert.rejects(whisper.toText(Uint8Array.of(1, 2), signal), { message: "Whisper took longer than 0.1 seconds" });
  await standing.closed;
  assert.deepEqual(
    standing.heard.map((event) => event.type),
    ["transcribe", "audio-start", "audio-chunk", "audio-stop"],
  );
  assert.deepEqual(worked, [], "the stand-in is still working on the run ears gave up on");
  const patient = timedWhisper(whisperText({ host: "127.0.0.1", port: standing.port, limitMs: 5_000 }), (line) => lines.push(line));
  const began = Date.now();
  assert.equal(await patient.toText(Uint8Array.of(1, 2), signal), "job 1");
  assert.equal(Date.now() - began >= 300, true, "a 20 ms job waited for the rest of the 600 ms one");
  assert.deepEqual(worked, [0, 1]);
  assert.match(lines[0] ?? "", /^Whisper run: no text after 1[0-9]{2} ms, the first since ears started\.$/);
  assert.match(lines[1] ?? "", /^Whisper run: text in [3-9][0-9]{2} ms, the first since ears started\.$/);
  await stopped(standing);
});
