import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import type { Asked, FilmClaude, FilmLine, Replied } from "./film-claude.js";
import type { Film, FilmDesk, FilmNext, FilmRequest, FilmStep } from "./film-desk.js";
import { makeFilm } from "./film-maker.js";
import type { Worked, Working } from "./film-working.js";
import { filmAsker, filmCheckerNote, filmGuideNote, filmTimes, filmTokenNote, filmUnreadNote, watchFilms, type FilmShut, type FilmTimes, type FilmWatchDeps } from "./film-work.js";

const design = { v: 1, name: "Example latch", parts: [{ id: "latch" }] };
const film: Film = { v: 1, name: "How an example latch works", from: { design }, moments: [{ id: "start", title: "Example", say: "Press it and it opens." }] };
const fresh: FilmRequest = { work: "0123456789abcdef", what: "new", ask: "how an example latch works", film: null, design: null, usd: 2 };
const open: FilmRequest = { ...fresh, work: "fedcba9876543210", what: "design", ask: "this example latch", design };
const print = "abcdef0123456789";
const nothingWrong: Worked = { ok: true, seconds: 40, moments: 1, say: ["open: went all the way"], wrong: [], notes: [], stills: [{ png: "iVBORw0KGgoAAAANSUhEUg==", moments: ["start"] }] };
const jammed: Worked = { ...nothingWrong, wrong: [{ moment: "start", words: "the latch hits the wall" }] };
const quick: Partial<FilmTimes> = { off: 10, retry: 10, shortest: 1, shut: 5, away: 5, beat: 10, look: 2, pace: 40, calm: 60, able: 10, tell: 200, tellAgain: 5, tellFor: 200 };

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

const soon = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const says = (value: unknown): Partial<Replied> => ({ text: JSON.stringify(value), blocks: [{ type: "text", text: JSON.stringify(value) }] });
const never = (signal: AbortSignal) => new Promise<void>((resolve) => (signal.aborted ? resolve() : signal.addEventListener("abort", () => resolve(), { once: true })));

async function until(what: () => boolean, ms = 4_000): Promise<void> {
  const end = performance.now() + ms;
  while (!what()) {
    assert.ok(performance.now() < end, "it never happened");
    await soon(2);
  }
}

function home(nexts: (FilmNext | Error)[], more: Partial<FilmDesk> = {}) {
  const steps: string[] = [];
  const done: { work: string; ended: unknown }[] = [];
  const ables: boolean[] = [];
  const reads: Film[] = [];
  let features = 0;
  const desk: FilmDesk = {
    on: async () => (features++, true),
    next: async (able, signal) => {
      ables.push(able);
      const one = nexts.shift();
      if (one instanceof Error) throw one;
      if (one !== undefined) return one;
      await Promise.race([never(signal), soon(20)]);
      return { status: 204, request: null };
    },
    step: async (_work, step, go) => (steps.push(`${step} ${go}`), 200),
    read: async (_work, one) => (reads.push(one), { status: 200, read: { read: true, print } }),
    done: async (work, ended) => (done.push({ work, ended }), { status: 200, film: "keep" in ended ? "0a1b2c3d" : null }),
    ...more,
  };
  return { desk, steps, done, ables, reads, asked: () => features };
}

function checker(work: (film: Film, signal: AbortSignal) => Promise<Worked | "busy" | "cut off"> = async () => nothingWrong) {
  const paces: { go: boolean; at: number }[] = [];
  const seen = { stops: 0, worked: 0 };
  const working: Working = {
    ready: async () => true,
    work: (film, signal) => (seen.worked++, work(film as unknown as Film, signal)),
    pace: (go) => void paces.push({ go, at: performance.now() }),
    stop: () => void seen.stops++,
  };
  return { working, paces, seen };
}

function claudeSaying(reply: (asked: Asked, signal: AbortSignal) => Partial<Replied> | Promise<Partial<Replied>>) {
  const asked: { step: string; usd: number; calledOff: boolean }[] = [];
  const claude = (_work: string, usd: number): FilmClaude => async (one, signal) => {
    const mine = { step: one.step, usd, calledOff: false };
    asked.push(mine);
    signal.addEventListener("abort", () => (mine.calledOff = true), { once: true });
    return { text: null, stop: "end_turn", blocks: [], failed: null, usd: 0.25, ...(await reply(one, signal)) };
  };
  return { claude, asked };
}

const well = (asked: Asked) => says(asked.step === "looking at it" ? { good: true } : { film });
const taken = (request: FilmRequest): FilmNext => ({ status: 200, request });
const looksUp: typeof makeFilm = (request, deps) => makeFilm(request, { ...deps, lookUp: async (_asking, { claude, signal }) => (await claude({ step: "looking up", system: "x", turns: [], maxTokens: 1, ms: 1_000 }, signal), { facts: null, sources: [], failed: "bad-answer" }) });

function watching(desk: FilmDesk, more: Partial<FilmWatchDeps>) {
  const stop = new AbortController();
  stops.push(() => stop.abort());
  const notes: string[] = [];
  const over = watchFilms({ desk, claude: claudeSaying(well).claude, working: checker().working, quiet: () => true, note: (line) => notes.push(line), signal: stop.signal, make: looksUp, ...more, times: { ...quick, ...more.times } });
  return { notes, stop, end: async () => (stop.abort(), await over) };
}

test("a film that's asked for is made and kept, the hub hears each step, and the note has numbers and no words of his", async () => {
  const hub = home([taken(fresh)]);
  const { claude, asked } = claudeSaying(well);
  const work = watching(hub.desk, { claude });
  await until(() => work.notes.length === 1);
  await work.end();
  assert.deepEqual(hub.done, [{ work: fresh.work, ended: { keep: print } }]);
  assert.deepEqual([...new Set(hub.steps)], ["looking up 1", "drawing 1", "checking 1", "looking at it 2"]);
  assert.deepEqual(asked.map((one) => [one.step, one.usd]), [["looking up", 2], ["drawing", 2], ["looking at it", 2]]);
  assert.match(work.notes[0] ?? "", /^film 0123456789abcdef \(a new one\): made and kept as 0a1b2c3d, 2 goes, 1 check, \d+ s, about \$0\.75$/);
});

test("films are made one at a time, in turn, and one that goes badly doesn't stop the next", async () => {
  const hub = home([taken(fresh), taken(open), taken({ ...open, work: "1111111111111111" })]);
  let going = 0;
  let most = 0;
  const work = watching(hub.desk, {
    make: async (request) => {
      most = Math.max(most, ++going);
      await soon(15);
      going--;
      if (request.work === fresh.work) throw new Error("Example words of a film");
      return request.work === open.work ? { failed: "not-good", goes: 6, checks: 6 } : { keep: print, goes: 2, checks: 1 };
    },
  });
  await until(() => work.notes.length === 3);
  await work.end();
  assert.deepEqual([most, hub.done.map((one) => one.ended)], [1, [{ failed: "cut-off" }, { failed: "not-good" }, { keep: print }]]);
  assert.ok(!work.notes.join().includes("Example words") && !work.notes.join().includes(open.ask));
});

test("guests or a lockdown at any step stop everything at once, and the hub is told which", async () => {
  for (const [at, why] of [["looking up", "guest"], ["drawing", "locked"], ["checking", "guest"], ["looking at it", "locked"], ["mending", "guest"]] as [FilmStep, FilmShut][]) {
    let now: FilmShut | null = null;
    let calledOff = false;
    const hub = home([taken(fresh)]);
    const { working, seen } = checker(async (_film, signal) => {
      if (at !== "checking") return at === "mending" ? jammed : nothingWrong;
      now = why;
      await never(signal);
      calledOff = true;
      return "cut off";
    });
    const { claude, asked } = claudeSaying(async (one, signal) => {
      if (one.step !== at) return well(one);
      now = why;
      await never(signal);
      calledOff = true;
      return { failed: "cut-off" };
    });
    const work = watching(hub.desk, { claude, working, shut: () => now });
    await until(() => work.notes.length === 1);
    const soFar = asked.length;
    await soon(20);
    assert.deepEqual([calledOff, hub.done, asked.length, seen.stops], [true, [{ work: fresh.work, ended: { failed: why } }], soFar, 1], at);
    assert.match(work.notes[0] ?? "", why === "guest" ? /not made, guest mode/ : /not made, the hub is locked down/);
    await work.end();
  }
});

test("once guests have gone or a lockdown's over he's back asking within seconds, before the hub takes him for away", async () => {
  for (const why of ["guest", "locked"] as const) {
    let clock = 0;
    let askedAt = 0;
    const hub = home([]);
    hub.desk.on = async () => ((askedAt ||= clock), true);
    const work = watching(hub.desk, { shut: () => (clock < 601_000 ? why : null), now: () => clock, times: filmTimes, wait: async (ms) => ((clock += ms), void (await soon(0))) });
    await until(() => askedAt > 0);
    await work.end();
    assert.ok(askedAt >= 601_000 && askedAt <= 607_000, `${askedAt}`);
  }
});

test("with guests here nothing is asked for, and one taken as they arrive goes back before Claude hears of it", async () => {
  const hub = home([taken(fresh)]);
  const shut = watching(hub.desk, { shut: () => "guest" });
  await soon(40);
  await shut.end();
  assert.deepEqual([hub.asked(), hub.done], [0, []]);
  let now: FilmShut | null = null;
  const next = hub.desk.next;
  hub.desk.next = async (able, signal) => ((now = "guest"), next(able, signal));
  const { claude, asked } = claudeSaying(well);
  const arriving = watching(hub.desk, { claude, shut: () => now });
  await until(() => arriving.notes.length === 1);
  await arriving.end();
  assert.deepEqual([asked.length, hub.done], [0, [{ work: fresh.work, ended: { failed: "guest" } }]]);
});

test("while a film's worked out he's given way to the moment he's needed, and it goes on after a calm spell", async () => {
  let quiet = true;
  let finish = () => {};
  const hub = home([taken(open)]);
  const { working, paces } = checker(() => new Promise((resolve) => (finish = () => resolve(nothingWrong))));
  const work = watching(hub.desk, { working, quiet: () => quiet });
  await until(() => paces.length > 0);
  const began = paces[0]?.at as number;
  assert.equal(paces[0]?.go, false, "it waits until he's been quiet a while");
  await until(() => paces.at(-1)?.go === true);
  assert.ok((paces.at(-1)?.at as number) - began >= (quick.calm as number) - 2);
  const before = paces.length;
  await until(() => paces.length >= before + 2);
  assert.ok(paces.slice(before).every((one) => one.go), "said again and again, since it's only believed for a few seconds");
  quiet = false;
  const talks = performance.now();
  await until(() => paces.at(-1)?.go === false);
  assert.ok((paces.at(-1)?.at as number) - talks < 1000);
  quiet = true;
  const calm = performance.now();
  await until(() => paces.at(-1)?.go === true);
  assert.ok((paces.at(-1)?.at as number) - calm >= (quick.calm as number) - 4);
  finish();
  await until(() => work.notes.length === 1);
  assert.equal(paces.at(-1)?.go, false, "and nothing's left running after");
  const after = paces.length;
  await soon(60);
  assert.equal(paces.length, after, "nothing's said once it's worked out");
  await work.end();
  assert.deepEqual([filmTimes.look, filmTimes.pace, filmTimes.calm, filmTimes.shut], [100, 2_000, 3_000, 1_000]);
});

test("him talking doesn't hold up what's only waiting on Claude", async () => {
  const hub = home([taken(open)]);
  const { working, paces } = checker();
  const work = watching(hub.desk, { working, quiet: () => false });
  await until(() => work.notes.length === 1);
  await work.end();
  assert.deepEqual(hub.done, [{ work: open.work, ended: { keep: print } }]);
  assert.ok(paces.length > 0 && paces.every((one) => !one.go));
});

test("a film stopped at the hub is dropped at the next word from it, and the hub isn't told what it knows", async () => {
  let gone = false;
  const hub = home([taken(open)], { step: async () => (gone ? 404 : 200) });
  const { claude, asked } = claudeSaying(async (_asked, signal) => {
    gone = true;
    await never(signal);
    return { failed: "cut-off" };
  });
  const work = watching(hub.desk, { claude });
  await until(() => work.notes.length === 1);
  await work.end();
  assert.deepEqual([asked.map((one) => one.calledOff), hub.done], [[true], []]);
  assert.match(work.notes[0] ?? "", /not made, stopped at the hub/);
});

test("a hub that goes away and comes back doesn't lose a film that's been paid for", async () => {
  let away = 0;
  const hub = home([new Error("refused"), { status: 502, request: null }, taken(open)]);
  const { step, done, read } = hub.desk;
  const flaky = <Given extends unknown[], Answer>(ask: (...given: Given) => Promise<Answer>) => async (...given: Given): Promise<Answer> => {
    if (away-- > 0) throw new Error("refused");
    return ask(...given);
  };
  Object.assign(hub.desk, { step: flaky(step), read: flaky(read), done: flaky(done) });
  const { claude } = claudeSaying((asked) => ((away = 3), well(asked)));
  const work = watching(hub.desk, { claude, make: (request, deps) => makeFilm(request, { ...deps, times: { hubAgain: 5 } }) });
  await until(() => work.notes.length === 1);
  await work.end();
  assert.deepEqual(hub.done, [{ work: open.work, ended: { keep: print } }]);
  assert.equal(hub.asked(), 3, "and it asks afresh whether films are on");
});

test("a film the hub won't keep, or has forgotten, is said to be so and not tried for ever", async () => {
  for (const [status, after, step, note, told] of [[409, 200, 200, /no good one/, [{ keep: print }, { failed: "not-good" }]], [409, 404, 200, /no room for it/, [{ keep: print }, { failed: "not-good" }]], [409, 404, 404, /no room for it/, null], [409, 409, 409, /guest mode/, null], [404, 404, 200, /stopped at the hub/, [{ keep: print }]], [423, 423, 200, /locked down/, [{ keep: print }]], [500, 200, 200, /cut off/, null]] as const) {
    const ended: unknown[] = [];
    const hub = home([taken(open)], { step: async () => (ended.length === 0 ? 200 : step), done: async (_work, one) => (ended.push(one), { status: "keep" in one ? status : after, film: null }) });
    const work = watching(hub.desk, { times: { tellFor: 30, beat: 10_000 } });
    await until(() => work.notes.length === 1);
    await work.end();
    assert.match(work.notes[0] ?? "", note);
    if (told !== null) assert.deepEqual(ended, told);
  }
});

test("guests or a lockdown at the hub stop it on the hub's word alone, before his own flag has caught up", async () => {
  for (const [status, why] of [[409, "guest"], [423, "locked"]] as const) {
    const told = [{ work: fresh.work, ended: { failed: why } }];
    for (const paidFirst of [0, 1, 2]) {
      let paid = 0;
      const hub = home([taken(fresh)], { step: async () => (paid >= paidFirst ? status : 200) });
      const { claude } = claudeSaying((asked) => (paid++, well(asked)));
      const work = watching(hub.desk, { claude, shut: () => null, times: { beat: 10_000 } });
      await until(() => work.notes.length === 1);
      await work.end();
      assert.deepEqual([paid, hub.done], [paidFirst, told], "nothing more is paid for");
    }
    let here = false;
    const during = home([taken(open)], { step: async () => (here ? status : 200) });
    const { claude, asked } = claudeSaying(async (_asked, signal) => ((here = true), await never(signal), { failed: "cut-off" }));
    const waiting = watching(during.desk, { claude, shut: () => null });
    await until(() => waiting.notes.length === 1);
    await waiting.end();
    assert.deepEqual([asked.map((one) => one.calledOff), during.done.map((one) => one.ended)], [[true], [{ failed: why }]], "one already on its way is called off");
    const reading = home([taken(open)], { read: async () => ({ status, read: null }) });
    const drawn = claudeSaying(well);
    const read = watching(reading.desk, { claude: drawn.claude, shut: () => null, times: { beat: 10_000 } });
    await until(() => read.notes.length === 1, 1_000);
    await read.end();
    assert.deepEqual([drawn.asked.length, reading.done.map((one) => one.ended)], [1, [{ failed: why }]]);
  }
});

test("nothing is paid for until the hub has just said to go on: it's waited for a while, and no longer", async () => {
  let words = 0;
  const hub = home([taken(open)], { step: async () => (++words > 6 ? 200 : 0) });
  const { claude, asked } = claudeSaying((one) => (assert.ok(words > 6), well(one)));
  const work = watching(hub.desk, { claude, times: { beat: 10_000 } });
  await until(() => work.notes.length === 1);
  await work.end();
  assert.deepEqual([asked.length, hub.done.map((one) => one.ended)], [2, [{ keep: print }]]);
  for (const status of [0, 502, 403]) {
    const away = home([taken(open)], { step: async () => status });
    const none = claudeSaying(well);
    const gone = watching(away.desk, { claude: none.claude, times: { tellFor: 30, beat: 10_000 } });
    await until(() => gone.notes.length === 1);
    await gone.end();
    assert.deepEqual([none.asked.length, away.done.map((one) => one.ended)], [0, [{ failed: "cut-off" }]]);
  }
});

test("a word that crosses with the film being kept doesn't make a kept film look stopped", async () => {
  let kept = false;
  let crossing = 0;
  let last = 0;
  const hub = home([taken(open)], {
    step: async (_work, step) => {
      if (step !== "looking at it") return 200;
      last = performance.now();
      if (++crossing <= 2) return 200;
      await until(() => kept);
      return 404;
    },
    done: async (_work, _ended, signal) => {
      const from = performance.now();
      kept = true;
      await Promise.race([soon(40), never(signal)]);
      signal.throwIfAborted();
      assert.ok(last <= from, "and no more are sent once it's being handed over");
      return { status: 200, film: "0a1b2c3d" };
    },
  });
  const { claude } = claudeSaying(async (asked) => (asked.step === "looking at it" ? (await until(() => crossing > 2), well(asked)) : well(asked)));
  const work = watching(hub.desk, { claude });
  await until(() => work.notes.length === 1);
  await work.end();
  assert.match(work.notes[0] ?? "", /made and kept as 0a1b2c3d/);
});

test("closing calls everything off, the working-out first, and tells the hub it was cut off", async () => {
  let calledOff = false;
  const hub = home([taken(open)]);
  const { working, seen } = checker(async (_film, signal) => {
    await never(signal);
    calledOff = true;
    return "cut off";
  });
  const work = watching(hub.desk, { working });
  await until(() => seen.worked > 0);
  work.stop.abort();
  assert.equal(seen.stops, 1, "stopped there and then");
  await work.end();
  assert.deepEqual([calledOff, hub.done], [true, [{ work: open.work, ended: { failed: "cut-off" } }]]);
});

test("the hub's told whether films can be worked out here, that's looked at again now and then, and it's said once", async () => {
  let here = false;
  let looks = 0;
  const hub = home([]);
  const working: Working = { ...checker().working, ready: async () => (looks++, here) };
  const work = watching(hub.desk, { working });
  await until(() => looks > 2);
  assert.deepEqual([[...new Set(hub.ables)], work.notes], [[false], [filmCheckerNote]]);
  here = true;
  await until(() => hub.ables.at(-1) === true);
  await work.end();
  const seldom = home([]);
  looks = 0;
  const other = watching(seldom.desk, { working, times: { able: 60_000 } });
  await until(() => seldom.ables.length > 3);
  await other.end();
  assert.deepEqual([looks, filmTimes.able], [1, 60_000]);
  const broken = home([]);
  const bad = watching(broken.desk, { working: { ...working, ready: async () => Promise.reject(new Error("no folder")) } });
  await until(() => broken.ables.length > 0);
  await bad.end();
  assert.equal(broken.ables[0], false);
});

test("a film the hub can't read is never worked out", async () => {
  const hub = home([taken(open)], { read: async () => ({ status: 200, read: { read: false, problem: "Moment 1 is on 'handle', and there's no part called that." } }) });
  const { working, seen } = checker();
  const { claude } = claudeSaying((asked) => says(asked.step === "drawing" ? { film } : { cannot: "not-good" }));
  const work = watching(hub.desk, { working, claude });
  await until(() => work.notes.length === 1);
  await work.end();
  assert.deepEqual([seen.worked, hub.done], [0, [{ work: open.work, ended: { failed: "not-good" } }]]);
});

test("a request that can't be read goes back, the wrong token is said once, and with no guide nothing is taken", async () => {
  const hub = home([{ status: 200, request: null, work: fresh.work }, { status: 200, request: null }]);
  const work = watching(hub.desk, {});
  await until(() => hub.done.length === 1 && work.notes.length > 0);
  await work.end();
  assert.deepEqual([hub.done, work.notes], [[{ work: fresh.work, ended: { failed: "bad-answer" } }], [filmUnreadNote]]);
  const wrong = home(Array.from({ length: 5 }, () => ({ status: 403, request: null })));
  const told = watching(wrong.desk, {});
  await until(() => wrong.asked() > 3);
  await told.end();
  assert.deepEqual(told.notes, [filmTokenNote]);
  const bare = home([taken(fresh)]);
  const missing = watching(bare.desk, {
    guide: () => {
      throw new Error("no file");
    },
  });
  await until(() => bare.asked() > 2);
  await missing.end();
  assert.deepEqual([missing.notes, bare.done, bare.steps], [[filmGuideNote], [], []]);
});

test("the whole way with the real asker: money running out in the middle ends it, and each request is counted", async () => {
  let asked = 0;
  const server = createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      const text = JSON.stringify(asked++ === 0 ? { film } : { good: true });
      response.writeHead(200, { "content-type": "text/event-stream" });
      for (const event of [{ type: "message_start", message: { usage: { input_tokens: 9_000, output_tokens: 1 } } }, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }, { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 27_000 } }, { type: "message_stop" }]) response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      response.end();
    });
  });
  stops.push(() => (server.closeAllConnections(), server.close()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/messages`;
  for (const [usd, ended, lines] of [[2, { keep: print }, 2], [0.9, { failed: "spent" }, 1]] as const) {
    asked = 0;
    const record: FilmLine[] = [];
    const hub = home([taken({ ...open, usd })]);
    const work = watching(hub.desk, { claude: filmAsker({ apiKey: "example-key", record: async (line) => void record.push(line), url }) });
    await until(() => work.notes.length === 1);
    await work.end();
    assert.deepEqual(hub.done, [{ work: open.work, ended }]);
    assert.deepEqual([asked, record.length], [lines, lines]);
    assert.ok(record.every((line) => line.kind === "film" && line.work === open.work && line.costEstimateUsd > 0) && record.reduce((sum, line) => sum + line.costEstimateUsd, 0) <= usd);
  }
});
