import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { createHimself, himselfHub, himselfLostSay, himselfMissedSay, himselfNotNow, himselfNotSetOffSay, himselfOverSay, himselfStartFailed, himselfTimes, himselfUnreachedSay, lookIn, movedIn, thoughtIn, type Himself, type HimselfDeps, type HimselfHub, type HimselfLine, type HimselfReply } from "./drive-himself.js";
import { endPlain, type Manner } from "./drive-himself-manner.js";
import type { EndWhy, Goal, LookForHim, Numbers, Thinker, Thought } from "./drive-himself-think.js";
import type { HimselfWord } from "./drive-himself-words.js";
import { driveNotHeardSay, driveOnSay, driveStartFailed } from "./drive-words.js";
import { spentIn } from "./spend.js";

const limit = { timeout: 10_000 };
const closers: AbortController[] = [];
after(() => closers.forEach((one) => one.abort()));
const signal = new AbortController().signal;
const manner: Manner = { setOff: (goal) => `Off I go: ${goal}.`, forMove: (does) => `I'll go ${does}.`, forEnd: (why, tell) => (tell === "" ? endPlain[why] : tell) };
const goId = "0a1b2c3d";
const numbers: Numbers = { tries: 1, inputTokens: 1_000, outputTokens: 50, costEstimateUsd: 0.01 };
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const word = (goal: Goal = "find", named = true): HimselfWord => ({ goal, words: "find the dog's bed", named, thing: goal === "find" ? "the dog's bed" : null });
const forward: Thought = { saw: "a secret slipper by the wall", sure: "high", way: "forward", much: "little", say: "going on", answer: "going", tell: "" };

type Step = "go" | "look" | "plan" | "move" | "hold" | "end" | "stop" | "drive" | "told";
type Trouble = "gone" | "odd" | "rubbish" | { status: number; why: string; error?: string };

function standInHub(options: { on?: boolean; lookMs?: number; moveMs?: number } = {}) {
  const calls: string[] = [];
  const wrong: string[] = [];
  const troubles = new Map<Step, Trouble>();
  const state = { on: options.on ?? true, picture: 0, looked: null as number | null, planned: null as number | null, going: false, go: goId, still: true, ended: null as string | null };
  let watching: ((step: Step) => void) | null = null;
  const reached = (step: Step, words = ""): HimselfReply | null => {
    calls.push(words === "" ? step : `${step} ${words}`);
    watching?.(step);
    const trouble = troubles.get(step);
    if (trouble === "gone") throw new TypeError("fetch failed");
    if (trouble === "odd") return { status: 500, fields: { error: "Something went wrong" } };
    if (trouble === "rubbish") return { status: 200, fields: { v: 9, nonsense: true } };
    return trouble === undefined ? null : { status: trouble.status, fields: { error: trouble.error ?? "No", why: trouble.why } };
  };
  const held = (ms: number, one: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (one.aborted) return reject(new Error("aborted"));
      const timer = setTimeout(resolve, ms);
      one.addEventListener("abort", () => (clearTimeout(timer), reject(new Error("aborted"))), { once: true });
    });
  const hub: HimselfHub = {
    drive: async () => reached("drive") ?? { status: 200, fields: { on: state.on } },
    async go(goal, words) {
      const no = reached("go", `${goal} ${words}`);
      if (no !== null) return no;
      if (state.going) wrong.push("two goes at once");
      state.going = true;
      return { status: 200, fields: { go: state.go, told: { on: true } } };
    },
    async look(go, one) {
      const no = reached("look");
      if (no !== null) return no;
      if (go !== state.go) wrong.push("another go's look");
      if (!state.still) wrong.push("a look while moving");
      await held(options.lookMs ?? 1, one);
      state.looked = ++state.picture;
      const look: LookForHim = { v: 1, go, picture: state.picture, photo: "cGljdHVyZQ==", near: null, last: null, home: null, left: { pictures: 10, moves: 9, seconds: 100 } };
      return { status: 200, fields: look as unknown as Record<string, unknown> };
    },
    async plan(plan) {
      const no = reached("plan", `${plan.picture} ${plan.way} ${plan.much}`);
      if (no !== null) return no;
      if (plan.picture !== state.looked) wrong.push("a plan from an old picture");
      state.planned = plan.picture;
      return { status: 200, fields: { ok: true, does: `${plan.way} a little` } };
    },
    async move(go, picture, one) {
      const no = reached("move", String(picture));
      if (no !== null) return no;
      if (picture !== state.looked || picture !== state.planned) wrong.push(`a move on picture ${picture} with no look of its own`);
      if (!state.still) wrong.push("two moves at once");
      state.looked = state.planned = null;
      state.still = false;
      try {
        await held(options.moveMs ?? 1, one);
      } catch (error) {
        calls.push("move cut");
        throw error;
      } finally {
        state.still = true;
      }
      return { status: 200, fields: { v: 1, did: "all", why: null, ms: 900 } };
    },
    hold: async () => reached("hold") ?? { status: 200, fields: {} },
    async end(why, say) {
      const no = reached("end", say === "" ? why : `${why}: ${say}`);
      if (no !== null) return no;
      state.going = false;
      return { status: 200, fields: { on: false } };
    },
    async stop() {
      const no = reached("stop");
      if (no !== null) return no;
      state.going = state.on = false;
      return { status: 200, fields: { on: false } };
    },
    told: async () => reached("told") ?? { status: 200, fields: { on: false, ended: state.ended === null ? null : { why: state.ended, say: "", agoMs: 1 } } },
  };
  return { hub, calls, wrong, troubles, state, onStep: (then: (step: Step) => void) => void (watching = then) };
}

const careful = (moves = 3): Thinker => {
  let thought = 0;
  return async () => ({ thought: ++thought > moves ? { ...forward, answer: "found", tell: "It's by the back door." } : { ...forward, way: thought % 2 === 0 ? "left" : "forward" }, numbers });
};
const careless: Thinker = async () => ({ thought: { ...forward, much: "some" }, numbers });
const slow: Thinker = async (_look, _go, one) => {
  await new Promise<void>((resolve) => one.addEventListener("abort", () => resolve(), { once: true }));
  return { failed: "too-slow", numbers };
};
const rubbish: Thinker = async () => ({ thought: { way: "up", much: "loads" } as unknown as Thought, numbers });

function drives(options: { hub?: ReturnType<typeof standInHub>; think?: Thinker; sayMs?: number; times?: HimselfDeps["times"]; turnOn?: string; changed?: Partial<HimselfDeps> } = {}) {
  const stand = options.hub ?? standInHub();
  const said: string[] = [];
  const unshown: string[] = [];
  const cuts: string[] = [];
  const notes: string[] = [];
  const lines: HimselfLine[] = [];
  const room = { busy: false, shut: null as EndWhy | null, turnedOn: 0 };
  let sayingNow: ((line: string) => void) | null = null;
  const closing = new AbortController();
  closers.push(closing);
  const himself: Himself = createHimself({
    hub: stand.hub,
    think: options.think ?? careful(),
    manner,
    turnOn: async () => (room.turnedOn++, (stand.state.on = (options.turnOn ?? driveOnSay) === driveOnSay), { say: options.turnOn ?? driveOnSay }),
    async say(line, still, shown) {
      if (!shown) unshown.push(line);
      if (!still() || room.busy) return null;
      said.push(line);
      sayingNow?.(line);
      let stop = () => {};
      const done = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, options.sayMs ?? 1);
        stop = () => (clearTimeout(timer), cuts.push(line), resolve());
      });
      return { done, stop: () => stop() };
    },
    note: (line) => void notes.push(line),
    now: () => Date.now(),
    signal: closing.signal,
    busy: () => room.busy,
    shut: () => room.shut,
    record: (line) => void lines.push(line),
    times: { freeMs: 1, checkMs: 5, untoldMs: 40, tellMs: 500, ...options.times },
    ...options.changed,
  });
  const over = async (most = 3_000) => {
    const until = Date.now() + most;
    while (himself.on() && Date.now() < until) await wait(2);
    assert.equal(himself.on(), false, "the go ended");
    await wait(20);
  };
  return { himself, stand, said, unshown, cuts, notes, lines, room, closing, over, onSay: (then: (line: string) => void) => void (sayingNow = then) };
}

const steps = (calls: readonly string[]) => calls.map((call) => call.split(" ")[0]);

test("a go looks, thinks, plans, says and moves, one move to a look, until he's found it, then tells Phil what he found", limit, async () => {
  const one = drives();
  assert.deepEqual(await one.himself.ask(word(), signal), { say: manner.setOff("find") });
  assert.equal(one.himself.on(), true);
  await one.over();
  assert.deepEqual(one.stand.calls, ["drive", "go find find the dog's bed", "look", "plan 1 forward little", "move 1", "look", "plan 2 left little", "move 2", "look", "plan 3 forward little", "move 3", "look", "end found: It's by the back door."]);
  assert.deepEqual(one.said, [manner.forMove("forward a little", forward), manner.forMove("left a little", forward), manner.forMove("forward a little", forward), "It's by the back door."]);
  assert.deepEqual([one.stand.wrong, one.cuts], [[], []]);
});

test("the log line of a go is counts and nothing he saw, and nothing he saw is ever noted", limit, async () => {
  const one = drives();
  await one.himself.ask(word(), signal);
  await one.over();
  assert.equal(one.lines.length, 1);
  assert.deepEqual({ ...one.lines[0], at: "", ms: 0, model: "" }, { v: 1, kind: "drive-himself", at: "", goal: "find", ended: "found", looks: 4, moves: 3, ms: 0, model: "", tries: 4, inputTokens: 4_000, outputTokens: 200, costEstimateUsd: 0.04 });
  assert.equal(spentIn(one.lines[0])?.usd, 0.04, "and what it cost is counted in what he's spent");
  assert.doesNotMatch(JSON.stringify([one.lines, one.notes]), /slipper|back door|dog's bed|cGljdHVyZQ/);
});

test("what he's seen and where he's moved go to the next think, and never the words of his own code", limit, async () => {
  const given: { seen: readonly string[]; moves: readonly string[]; words: string; thing?: string | null }[] = [];
  const think = careful(2);
  const one = drives({ think: async (look, go, at) => (given.push(go), think(look, go, at)) });
  await one.himself.ask(word(), signal);
  await one.over();
  assert.deepEqual(given.map((go) => [go.seen.length, go.moves.length]), [[0, 0], [1, 1], [2, 2]]);
  assert.deepEqual([given[2].words, given[2].thing, given[2].moves], ["find the dog's bed", "the dog's bed", ["forward a little", "left a little"]]);
});

test("a careless one that always says forward some still gets one look to every move, and stops when the hub says so", limit, async () => {
  const stand = standInHub();
  const one = drives({ hub: stand, think: careless });
  stand.onStep((step) => void (step === "move" && stand.calls.filter((call) => call.startsWith("move")).length === 6 && stand.troubles.set("look", { status: 409, why: "moves" })));
  await one.himself.ask(word("look"), signal);
  await one.over();
  assert.deepEqual(stand.wrong, []);
  assert.equal(steps(stand.calls).filter((step) => step === "look").length, 7);
  assert.equal(one.said.at(-1), endPlain.moves);
  assert.equal(one.said.filter((line) => line === endPlain.moves).length, 1);
  assert.ok(!steps(stand.calls).includes("end"), "the hub ended it, so it isn't told again");
});

test("too slow once is tried again with a new look, twice ends it; rubbish the same; and one good answer between starts the count again", limit, async () => {
  for (const [think, why] of [[slow, "slow"], [rubbish, "failed"], [async () => Promise.reject(new Error("broke")), "failed"], [async () => ({ failed: "claude-failed", numbers }), "failed"]] as [Thinker, EndWhy][]) {
    const one = drives({ think, times: { thinkMs: 20 } });
    await one.himself.ask(word(), signal);
    await one.over();
    assert.deepEqual(one.stand.calls, ["drive", "go find find the dog's bed", "look", "look", `end ${why}`]);
    assert.deepEqual(one.said, [endPlain[why]]);
  }
  let turn = 0;
  const mixed = drives({ think: async (look, go, at) => (++turn % 2 === 1 && turn < 6 ? rubbish(look, go, at) : turn > 6 ? { thought: { ...forward, answer: "done", tell: "That's as far as I can go." }, numbers } : careless(look, go, at)) });
  await mixed.himself.ask(word(), signal);
  await mixed.over();
  assert.equal(mixed.said.at(-1), "That's as far as I can go.");
  assert.deepEqual(mixed.stand.wrong, []);
});

test("an answer from a picture that's gone old isn't moved on, and a second one ends it", limit, async () => {
  const one = drives({ think: async (look, go, at) => (await wait(30), careless(look, go, at)), times: { oldMs: 20, thinkMs: 500 } });
  await one.himself.ask(word(), signal);
  await one.over();
  assert.deepEqual(steps(one.stand.calls), ["drive", "go", "look", "look", "end"], "not even planned");
  assert.equal(one.said.at(-1), endPlain.slow);
  const late = drives({ sayMs: 40, times: { oldMs: 25, sayMs: 200 } });
  await late.himself.ask(word(), signal);
  await late.over();
  assert.ok(!steps(late.stand.calls).includes("move"), "the words took too long, so the picture was old");
});

test("stuck, or not sure of a way forward, and he gives up kindly without moving; not sure of a turn, he may still turn", limit, async () => {
  for (const thought of [{ ...forward, answer: "stuck", tell: "I can't see a way through." }, { ...forward, sure: "low", tell: "" }] as Thought[]) {
    const one = drives({ think: async () => ({ thought, numbers }) });
    await one.himself.ask(word(), signal);
    await one.over();
    assert.deepEqual(steps(one.stand.calls), ["drive", "go", "look", "end"]);
    assert.equal(one.said[0], thought.tell === "" ? endPlain["not-sure"] : thought.tell);
  }
  let turns = 0;
  const turning = drives({ think: async () => ({ thought: ++turns === 1 ? { ...forward, sure: "low", way: "left" } : { ...forward, answer: "found", tell: "There it is." }, numbers }) });
  await turning.himself.ask(word(), signal);
  await turning.over();
  assert.ok(steps(turning.stand.calls).includes("move"));
});

test("staying put is a look and no move, and twice in a row is giving up", limit, async () => {
  const one = drives({ think: async () => ({ thought: { ...forward, way: "stay" }, numbers }) });
  await one.himself.ask(word(), signal);
  await one.over();
  assert.deepEqual(steps(one.stand.calls), ["drive", "go", "look", "plan", "look", "plan", "end"]);
});

const stopAt = {
  looking: (one: ReturnType<typeof drives>, stop: () => void) => one.stand.onStep((step) => void (step === "look" && setTimeout(stop, 3))),
  thinking: (_one: ReturnType<typeof drives>, _stop: () => void) => {},
  saying: (one: ReturnType<typeof drives>, stop: () => void) => one.onSay(() => void setTimeout(stop, 3)),
  moving: (one: ReturnType<typeof drives>, stop: () => void) => one.stand.onStep((step) => void (step === "move" && setTimeout(stop, 3))),
  between: (one: ReturnType<typeof drives>, stop: () => void) => one.stand.onStep((step) => void (step === "move" && setTimeout(() => ((one.room.busy = true), setTimeout(stop, 10)), 0))),
};

test("a stop at any step ends it there and then: the hub's told first, whatever's going is dropped, and nothing more is asked of the hub", limit, async () => {
  for (const at of Object.keys(stopAt) as (keyof typeof stopAt)[]) {
    let stopped = -1;
    let told: Promise<string> | null = null;
    const hub = standInHub({ lookMs: at === "looking" ? 200 : 1, moveMs: at === "moving" ? 500 : 1 });
    const one: ReturnType<typeof drives> = drives({ hub, sayMs: at === "saying" ? 500 : 1, think: at === "thinking" ? async (_look, _go, signalled) => (setTimeout(stop, 3), new Promise((resolve) => signalled.addEventListener("abort", () => resolve({ failed: "too-slow", numbers }), { once: true }))) : careless });
    function stop(): void {
      if (stopped >= 0) return;
      stopped = hub.calls.length;
      const began = Date.now();
      one.himself.heard("Whoa, stop!");
      assert.equal(one.himself.on(), false, at);
      assert.equal(hub.calls[stopped], "end asked", `${at}: the end is sent in the same breath`);
      assert.ok(Date.now() - began < 2_000, at);
      told = one.himself.stopped("Whoa, stop!");
    }
    stopAt[at](one, stop);
    await one.himself.ask(word("look"), signal);
    await one.over();
    await wait(30);
    assert.ok(told !== null, at);
    assert.equal(await told, endPlain.asked, at);
    assert.deepEqual(hub.calls.slice(stopped).filter((call) => call !== "move cut"), ["end asked"], at);
    assert.deepEqual([hub.wrong, one.lines.map((line) => line.ended)], [[], ["asked"]], at);
    if (at === "moving") assert.ok(hub.calls.includes("move cut"));
    if (at === "saying") assert.equal(one.cuts.length, 1);
    assert.ok(!one.said.includes(endPlain.asked), "the chat says it, once");
  }
});

test("a stop is said once whoever gets to it first, and by himself if nobody asks for it", limit, async () => {
  const one = drives({ think: slow, times: { thinkMs: 1_000 } });
  await one.himself.ask(word(), signal);
  await wait(10);
  one.himself.heard("stop");
  assert.equal(one.himself.stopped("what's the time"), null, "other words don't take its line");
  assert.equal(await one.himself.stopped("stop"), endPlain.asked);
  assert.equal(one.himself.stopped("stop"), null);
  await wait(80);
  assert.deepEqual(one.said, []);
  const alone = drives({ think: slow, times: { thinkMs: 1_000 } });
  await alone.himself.ask(word(), signal);
  await wait(10);
  alone.himself.heard("wait");
  await wait(100);
  assert.deepEqual(alone.said, [endPlain.asked]);
});

test("words he couldn't make out after his name are a stop, and with nothing going no words are", limit, async () => {
  const one = drives({ think: slow, times: { thinkMs: 1_000 } });
  one.himself.heard("stop");
  one.himself.heard(null);
  assert.deepEqual([one.himself.stopped("stop"), one.stand.calls], [null, []]);
  await one.himself.ask(word(), signal);
  await wait(10);
  one.himself.heard(null);
  assert.equal(await one.himself.stopped(null), himselfMissedSay);
  assert.equal(one.stand.calls.at(-1), "end asked");
});

test("ordinary words don't stop him", limit, async () => {
  const one = drives({ think: slow, times: { thinkMs: 1_000 } });
  await one.himself.ask(word(), signal);
  for (const said of ["what's the time", "turn the light on", "keep going"]) {
    one.himself.heard(said);
    assert.equal(one.himself.stopped(said), null, said);
  }
  assert.equal(one.himself.on(), true);
  await one.himself.close();
});

test("a stop the hub doesn't hear tries drive mode's own stop, and he says plainly when neither got through", limit, async () => {
  for (const [stopGone, say] of [[false, endPlain.asked], [true, himselfUnreachedSay]] as const) {
    const one = drives({ think: slow, times: { thinkMs: 1_000 } });
    await one.himself.ask(word(), signal);
    await wait(10);
    one.stand.troubles.set("end", "gone");
    if (stopGone) one.stand.troubles.set("stop", "gone");
    one.himself.heard("stop");
    assert.equal(await one.himself.stopped("stop"), say);
    assert.deepEqual(one.stand.calls.slice(-2), ["end asked", "stop"]);
  }
});

test("the hub going away at any step ends it, and he says the robot stops by itself", limit, async () => {
  for (const at of ["look", "plan", "move"] as const) {
    const one = drives({ think: careless });
    one.stand.onStep((step) => {
      if (step === at) for (const every of ["look", "plan", "move", "hold", "end", "stop"] as const) one.stand.troubles.set(every, "gone");
    });
    await one.himself.ask(word(), signal);
    await one.over();
    assert.deepEqual(steps(one.stand.calls).slice(-3), [at, "end", "stop"]);
    assert.equal(one.said.at(-1), himselfUnreachedSay, at);
    assert.equal(one.said.filter((line) => line === himselfUnreachedSay).length, 1, at);
  }
});

test("a hub lost for one moment at any step is said as that, not as something he couldn't see, and the hub's told the same", limit, async () => {
  for (const at of ["look", "plan", "move"] as const) {
    const one = drives({ think: careless });
    one.stand.troubles.set(at, "gone");
    await one.himself.ask(word(), signal);
    await one.over();
    assert.deepEqual([one.stand.calls.at(-1), one.said.at(-1), one.lines[0]?.ended], ["end lost", himselfLostSay, "lost"], at);
    assert.ok(!one.said.includes(endPlain.failed), at);
  }
});

test("a hub that heard neither the end nor the stop is told again once it's back, and never once he's off again", limit, async () => {
  for (const how of ["end", "stop", "again", "close"] as const) {
    const one = drives({ think: how === "stop" ? slow : careless, times: { againMs: 20 } });
    const away = () => (["look", "end", "stop"] as const).forEach((every) => one.stand.troubles.set(every, "gone"));
    if (how !== "stop") away();
    await one.himself.ask(word(), signal);
    if (how === "stop") {
      away();
      assert.equal(await one.himself.stopped("stop"), himselfUnreachedSay);
    }
    await one.over();
    assert.equal(one.stand.state.going, true, how);
    one.stand.troubles.clear();
    if (how === "again") await one.himself.ask(word(), signal);
    if (how === "close") await one.himself.close();
    const ends = one.stand.calls.filter((call) => call.startsWith("end")).length;
    await wait(200);
    const more = one.stand.calls.filter((call) => call.startsWith("end")).slice(ends);
    if (how === "again") assert.ok(!more.includes("end lost"), JSON.stringify(more));
    else assert.deepEqual([one.stand.state.going, more], how === "close" ? [true, []] : [false, [how === "stop" ? "end asked" : "end lost"]], how);
    assert.equal(one.said.filter((line) => line === himselfUnreachedSay).length, how === "stop" ? 0 : 1, how);
    await one.himself.close();
    one.closing.abort();
  }
});

test("an end that never got through doesn't switch drive mode off under a go he's started since", limit, async () => {
  const one = drives({ think: careless, times: { againMs: 20 } });
  await one.himself.ask(word(), signal);
  const end = one.stand.hub.end;
  let lost: () => void = () => {};
  one.stand.hub.end = () => new Promise((_resolve, reject) => void (lost = () => reject(new TypeError("fetch failed"))));
  void one.himself.stopped("stop");
  one.stand.hub.end = end;
  one.stand.state.going = false;
  await one.himself.ask(word(), signal);
  assert.equal(one.himself.on(), true);
  lost();
  await wait(100);
  assert.ok(!one.stand.calls.includes("stop"), JSON.stringify(one.stand.calls));
  assert.ok(!one.stand.calls.includes("end asked"), "and it isn't told again later either");
  assert.equal(one.stand.state.on, true);
  await one.himself.close();
  one.closing.abort();
});

test("a go the hub began but couldn't say so is ended once the hub's back", limit, async () => {
  const one = drives({ times: { againMs: 20 } });
  one.stand.hub.go = async () => {
    one.stand.state.going = true;
    for (const every of ["end", "stop"] as const) one.stand.troubles.set(every, "gone");
    throw new TypeError("fetch failed");
  };
  assert.equal((await one.himself.ask(word(), signal)).say, himselfUnreachedSay);
  assert.deepEqual([one.himself.on(), one.stand.state.going], [false, true]);
  one.stand.troubles.clear();
  await wait(100);
  assert.deepEqual([one.stand.calls.at(-1), one.stand.state.going], ["end failed", false]);
});

test("an answer from the hub that can't be read, or that broke, ends it as gone wrong", limit, async () => {
  for (const trouble of ["odd", "rubbish"] as const) {
    for (const at of ["look", "plan", "move"] as const) {
      const one = drives({ think: careless });
      one.stand.troubles.set(at, trouble);
      await one.himself.ask(word(), signal);
      await one.over();
      assert.equal(steps(one.stand.calls).filter((step) => step === "move").length, at === "move" ? 1 : 0, `${trouble} ${at}`);
      assert.deepEqual([one.stand.calls.at(-1), one.said.at(-1)], ["end failed", endPlain.failed], `${trouble} ${at}`);
    }
  }
});

test("the hub's own ending is said once in its plain words, at whichever step it comes", limit, async () => {
  for (const at of ["look", "plan", "move"] as const) {
    for (const why of ["time", "tipped", "taken", "close", "bedtime", "busy"] as const) {
      const one = drives({ think: careless });
      one.stand.troubles.set(at, { status: 409, why });
      await one.himself.ask(word(), signal);
      await one.over();
      assert.equal(one.said.filter((line) => line === endPlain[why]).length, 1, `${at} ${why}`);
      assert.equal(one.said.at(-1), endPlain[why]);
      assert.equal(steps(one.stand.calls).at(-1), at);
    }
  }
});

test("his name heard mid-move holds the robot and drops the move, and the go carries on from a new look once those words are dealt with", limit, async () => {
  const stand = standInHub({ moveMs: 60 });
  const one = drives({ hub: stand, think: careful(3) });
  let held = -1;
  stand.onStep((step) => {
    if (step !== "move" || held >= 0) return;
    held = 0;
    setTimeout(() => {
      held = stand.calls.length;
      one.himself.hold();
      one.room.busy = true;
    }, 5);
  });
  await one.himself.ask(word(), signal);
  await wait(80);
  assert.deepEqual(stand.calls.slice(held), ["hold", "move cut"], "nothing more while he's listening");
  one.himself.heard("what's the time");
  one.himself.hold();
  await wait(20);
  assert.equal(stand.calls.slice(held).length, 2, "held once, and still");
  one.room.busy = false;
  await one.over();
  assert.equal(stand.calls[held + 2], "look");
  assert.deepEqual(stand.wrong, []);
  assert.equal(one.said.at(-1), "It's by the back door.");
});

test("his name heard at any other step drops that step's work, and the plan of the old picture is never moved on", limit, async () => {
  for (const at of ["looking", "thinking", "saying"] as const) {
    const stand = standInHub({ lookMs: at === "looking" ? 30 : 1 });
    let holds = 0;
    const hold = () => {
      if (holds++ > 0) return;
      one.himself.hold();
      one.room.busy = true;
      setTimeout(() => (one.room.busy = false), 25);
    };
    const think = careful(2);
    const one = drives({ hub: stand, sayMs: at === "saying" ? 30 : 1, think: async (look, go, signalled) => (at === "thinking" && holds === 0 ? (hold(), await wait(10)) : undefined, think(look, go, signalled)) });
    if (at === "looking") stand.onStep((step) => void (step === "look" && setTimeout(hold, 3)));
    if (at === "saying") one.onSay(() => void setTimeout(hold, 3));
    await one.himself.ask(word(), signal);
    await one.over();
    assert.deepEqual(stand.wrong, [], at);
    const next = stand.calls.slice(stand.calls.indexOf("hold") + 1);
    assert.equal(next[0], "look", at);
  }
});

test("while he's kept waiting the hub is told he's still there, so the go isn't given up for lost", limit, async () => {
  const one = drives({ think: careful(1), times: { keepMs: 15 } });
  let busy = false;
  one.stand.onStep((step) => {
    if (step !== "plan" || busy) return;
    busy = one.room.busy = true;
    setTimeout(() => (one.room.busy = false), 60);
  });
  await one.himself.ask(word(), signal);
  await one.over();
  const holds = one.stand.calls.filter((call) => call === "hold").length;
  assert.ok(holds >= 2 && holds <= 4, String(holds));
  assert.equal(one.said.at(-1), "It's by the back door.");
});

test("while he's talking about something else no move begins, and it's looked at afresh if it took long", limit, async () => {
  const stand = standInHub();
  const one = drives({ hub: stand, think: careless, times: { oldMs: 40 } });
  stand.onStep((step) => {
    if (step !== "plan" || one.room.busy) return;
    if (stand.calls.filter((call) => call.startsWith("plan")).length === 1) {
      one.room.busy = true;
      setTimeout(() => (one.room.busy = false), 60);
    } else if (stand.calls.filter((call) => call.startsWith("plan")).length === 2) stand.troubles.set("look", { status: 409, why: "time" });
  });
  await one.himself.ask(word(), signal);
  await one.over();
  assert.deepEqual(steps(stand.calls), ["drive", "go", "look", "plan", "look", "plan", "move", "look"]);
});

test("somebody else's words starting as he finishes his own keep him still, and he looks again before he moves", limit, async () => {
  const one = drives({ think: careful(1) });
  let talked = false;
  one.onSay(() => {
    if (talked) return;
    talked = one.room.busy = true;
    setTimeout(() => (one.room.busy = false), 40);
  });
  await one.himself.ask(word(), signal);
  await wait(25);
  assert.ok(!steps(one.stand.calls).includes("move"));
  await one.over();
  assert.deepEqual(one.stand.calls.slice(2, 5), ["look", "plan 1 forward little", "look"]);
});

test("a second ask ends the first go before it starts, and the first says nothing more", limit, async () => {
  const stand = standInHub({ moveMs: 100 });
  const one = drives({ hub: stand, think: careful(1) });
  const both: Promise<unknown>[] = [];
  stand.onStep((step) => {
    if (step === "move" && both.length === 0) both.push(new Promise((resolve) => setTimeout(() => resolve(one.himself.ask({ goal: "back", words: "come back", named: false, thing: null }, signal)), 5)));
  });
  await one.himself.ask(word(), signal);
  await wait(40);
  assert.deepEqual(await both[0], { say: manner.setOff("back") });
  await one.over();
  const again = stand.calls.indexOf("go back come back");
  assert.ok(again > stand.calls.indexOf("end asked"));
  assert.deepEqual(stand.wrong, []);
  assert.deepEqual(one.lines.map((line) => [line.goal, line.ended]), [["find", "asked"], ["back", "found"]]);
  assert.equal(one.said.filter((line) => line === endPlain.asked).length, 0);
});

test("a guest, bedtime or a lockdown on his side ends it whatever the hub thinks, even mid-move", limit, async () => {
  for (const why of ["guests", "bedtime", "locked"] as const) {
    const stand = standInHub({ moveMs: 300 });
    const one = drives({ hub: stand, think: careless });
    stand.onStep((step) => void (step === "move" && setTimeout(() => (one.room.shut = why), 5)));
    await one.himself.ask(word(), signal);
    await one.over(200);
    assert.ok(stand.calls.includes("move cut") && stand.calls.includes(`end ${why}`), why);
    assert.deepEqual(await one.himself.ask(word(), signal), { say: himselfNotNow[why] });
    assert.equal(stand.calls.filter((call) => call.startsWith("go ")).length, 1, "and none starts");
  }
});

test("closing him ends the go without a word", limit, async () => {
  for (const how of ["close", "signal"] as const) {
    const one = drives({ think: slow, times: { thinkMs: 1_000 } });
    await one.himself.ask(word(), signal);
    await wait(5);
    if (how === "close") await one.himself.close();
    else one.closing.abort();
    await one.over();
    assert.deepEqual([one.stand.calls.at(-1), one.said], ["end lost", []], how);
  }
});

test("only a plain ask counts with drive mode off: it's turned on first, and a robot that isn't heard is said", limit, async () => {
  const off = drives({ hub: standInHub({ on: false }) });
  assert.equal(await off.himself.takes(word("back", false), signal), false);
  assert.equal(off.himself.likely(word("back", false)), false);
  assert.equal(await off.himself.takes(word("back", true), signal), true);
  assert.equal((await off.himself.ask(word("find", true), signal)).say, manner.setOff("find"));
  assert.equal(off.room.turnedOn, 1);
  await off.himself.close();
  const on = drives({ think: slow });
  assert.equal(await on.himself.takes(word("back", false), signal), true);
  assert.equal(on.himself.likely(word("back", false)), true);
  await on.himself.ask(word("back", false), signal);
  assert.equal(on.room.turnedOn, 0, "it's on already");
  assert.equal(on.himself.likely(word("back", false)), true);
  await on.himself.close();
  for (const say of [driveNotHeardSay, driveStartFailed]) {
    const silent = drives({ hub: standInHub({ on: false }), turnOn: say });
    assert.deepEqual(await silent.himself.ask(word(), signal), { say });
    assert.deepEqual([silent.stand.calls, silent.himself.on()], [["drive"], false]);
  }
  const gone = drives();
  gone.stand.troubles.set("drive", "gone");
  assert.equal(await gone.himself.takes(word("find", false), signal), false, "with no hub the words are nobody's but Claude's");
  assert.ok((await gone.himself.ask(word(), signal)).say.startsWith(himselfStartFailed.slice(0, -1)));
});

test("a go the hub won't start is said plainly and nothing's left going", limit, async () => {
  for (const [why, status, error] of [["close", 409, "There's something close in front."], ["low", 409, "The battery's low."], ["locked", 423, "Locked down."], ["recording", 409, "Record's on."], ["off", 409, "Drive mode's off."]] as const) {
    const one = drives();
    one.stand.troubles.set("go", { status, why, error });
    assert.deepEqual(await one.himself.ask(word(), signal), { say: error });
    assert.deepEqual([one.himself.on(), one.stand.calls.length], [false, 2]);
  }
  for (const trouble of ["odd", "rubbish", "gone"] as const) {
    const one = drives();
    one.stand.troubles.set("go", trouble);
    assert.ok((await one.himself.ask(word(), signal)).say.startsWith(himselfStartFailed.slice(0, -1)), trouble);
    assert.deepEqual([one.himself.on(), one.stand.calls.at(-1)], [false, "end failed"], "in case it did start");
  }
});

test("a stop while he's asking whether drive mode's on, or turning it on, means no go is asked for and no picture's spent", limit, async () => {
  for (const at of ["asking", "turning on"] as const) {
    const stand = standInHub({ on: at === "asking" });
    const drive = stand.hub.drive;
    if (at === "asking") stand.hub.drive = async (one) => (await wait(20), drive(one));
    const one = drives({ hub: stand, changed: at === "asking" ? {} : { turnOn: async () => (await wait(20), { say: driveOnSay }) } });
    const his = one.himself.takes(word(), signal);
    assert.equal(await his, true);
    const asking = one.himself.ask(word(), signal);
    await wait(5);
    one.himself.hold();
    one.himself.heard("no, wait");
    assert.equal(await one.himself.stopped("no, wait"), "", `${at}: the ask itself says it, so it's said once`);
    assert.deepEqual(await asking, { say: himselfNotSetOffSay }, at);
    await wait(60);
    assert.deepEqual([stand.calls, one.himself.on(), one.said], [["drive"], false, []], at);
  }
  const after = drives();
  await after.himself.takes(word(), signal);
  assert.deepEqual(await after.himself.ask(word(), signal, "Only Phil."), { say: "Only Phil." });
  assert.deepEqual([after.stand.calls, after.himself.stopped("stop")], [[], null], "refused, there's nothing to stop");
});

test("his name heard while he's setting off holds him from the first look", limit, async () => {
  for (const at of ["drive", "go"] as const) {
    const stand = standInHub();
    const { drive, go } = stand.hub;
    if (at === "drive") stand.hub.drive = async (one) => (await wait(15), drive(one));
    else stand.hub.go = async (...given) => (await wait(15), go(...given));
    const one = drives({ hub: stand });
    const asking = one.himself.ask(word(), signal);
    await wait(5);
    one.himself.hold();
    one.room.busy = true;
    await asking;
    await wait(30);
    assert.ok(!stand.calls.includes("look"), at);
    one.room.busy = false;
    await one.over();
    assert.ok(stand.calls.includes("look"), at);
  }
});

test("a hold the hub turns down with a reason ends the go with that reason at once", limit, async () => {
  const one = drives({ think: slow, times: { thinkMs: 1_000 } });
  await one.himself.ask(word(), signal);
  await wait(10);
  one.stand.troubles.set("hold", { status: 409, why: "taken" });
  one.himself.hold();
  await wait(20);
  assert.deepEqual([one.himself.on(), one.said, one.lines[0].ended], [false, [endPlain.taken], "taken"]);
});

test("a go that's over without its reason is looked up, and told plainly as over when there's none", limit, async () => {
  for (const [ended, say] of [["bedtime", endPlain.bedtime], [null, himselfOverSay], ["nonsense", himselfOverSay]] as const) {
    const one = drives({ think: careless });
    one.stand.state.ended = ended;
    one.stand.troubles.set("move", { status: 409, why: "over" });
    await one.himself.ask(word(), signal);
    await one.over();
    assert.equal(one.said.at(-1), say, String(ended));
    assert.ok(!one.said.includes(endPlain.failed));
  }
});

test("only his set lines may be shown in his window: a line with what he saw or thought is marked", limit, async () => {
  const one = drives({ think: careful(1), changed: { manner: { ...manner, forMove: (does, given) => `${does}. ${given.say}` } } });
  await one.himself.ask(word(), signal);
  await one.over();
  assert.deepEqual(one.unshown, ["forward a little. going on", "It's by the back door."]);
  const plain = drives({ think: async () => ({ thought: { ...forward, answer: "found", tell: "" }, numbers }) });
  await plain.himself.ask(word(), signal);
  await plain.over();
  assert.deepEqual([plain.said, plain.unshown], [[endPlain.found], []]);
});

test("a stop while he's still setting off is a stop: the go that comes back is ended and never run", limit, async () => {
  const stand = standInHub();
  const go = stand.hub.go;
  stand.hub.go = async (...given) => (await wait(20), go(...given));
  const one = drives({ hub: stand });
  const asking = one.himself.ask(word(), signal);
  await wait(5);
  one.himself.heard("no, stop");
  assert.equal(await one.himself.stopped("no, stop"), "");
  assert.deepEqual(await asking, { say: himselfNotSetOffSay });
  await wait(20);
  assert.deepEqual(stand.calls, ["drive", "end asked", "go find find the dog's bed", "end asked"]);
});

test("a picture he's moved on already isn't moved on again, and another go's look is no look", limit, async () => {
  const stand = standInHub();
  const look = stand.hub.look;
  let looks = 0;
  stand.hub.look = async (go, one) => {
    const reply = await look(go, one);
    return ++looks === 1 ? reply : { status: 200, fields: { ...reply.fields, picture: 1 } };
  };
  const one = drives({ hub: stand, think: careless });
  await one.himself.ask(word(), signal);
  await one.over();
  assert.equal(stand.calls.filter((call) => call.startsWith("move")).length, 1);
  assert.equal(stand.calls.at(-1), "end failed");
  const good = { v: 1, go: goId, picture: 1, photo: "YQ==", near: 300, last: { does: "forward", did: "some", why: "near" }, home: { way: "left", degrees: 20, mm: 400 }, left: { pictures: 1, moves: 1, seconds: 1 } };
  assert.ok(lookIn(good, goId) !== null);
  for (const bad of [{ go: "ffffffff" }, { v: 2 }, { picture: "1" }, { picture: -1 }, { photo: "" }, { near: "far" }, { near: undefined }, { last: "x" }, { home: { way: "up" } }, { left: null }]) assert.equal(lookIn({ ...good, ...bad }, goId), null, JSON.stringify(bad));
  for (const bad of [null, "forward", {}, { ...forward, way: "up" }, { ...forward, much: "loads" }, { ...forward, sure: "very" }, { ...forward, answer: "go" }, { ...forward, tell: 1 }]) assert.equal(thoughtIn(bad), null, JSON.stringify(bad));
  assert.deepEqual([movedIn({ v: 1, did: "some", why: "near", ms: 3 }), movedIn({ v: 1, did: "lots", why: null }), movedIn({})], [{ did: "some", why: "near" }, null, null]);
});

test("three moves in a row that didn't happen and he gives up", limit, async () => {
  const stand = standInHub();
  const move = stand.hub.move;
  stand.hub.move = async (...given) => (await move(...given), { status: 200, fields: { v: 1, did: "none", why: "near", ms: 0 } });
  const one = drives({ hub: stand, think: careless });
  await one.himself.ask(word(), signal);
  await one.over();
  assert.deepEqual([stand.calls.filter((call) => call.startsWith("move")).length, one.said.at(-1)], [himselfTimes.nonesMost, endPlain["not-sure"]]);
});

test("what he found waits until nobody's talking", limit, async () => {
  const one = drives({ think: async () => ((one.room.busy = true), { thought: { ...forward, answer: "found", tell: "There it is." }, numbers }) });
  await one.himself.ask(word(), signal);
  await one.over();
  assert.deepEqual(one.said, []);
  one.room.busy = false;
  await wait(20);
  assert.deepEqual(one.said, ["There it is."]);
});

test("each address is asked for as the hub has it, with his own token, and nothing that sets a speed or a time", limit, async () => {
  const calls: string[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    let body = "";
    request.on("data", (chunk) => (body += String(chunk)));
    request.on("end", () => {
      calls.push(`${request.method} ${request.url} ${request.headers.authorization} ${body}`.trim());
      response.writeHead(200, { "content-type": "application/json" }).end('{"on":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const hub = himselfHub("tok", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    assert.deepEqual(await hub.drive(signal), { status: 200, fields: { on: true } });
    await hub.go("look", "have a look round", signal);
    await hub.look(goId, signal);
    await hub.plan({ go: goId, picture: 3, way: "left", much: "little", say: "left", saw: "a wall" }, signal);
    await hub.move(goId, 3, signal);
    await hub.hold(goId, signal);
    await hub.end("asked", "", signal);
    await hub.end("found", "There it is.", signal);
    await hub.stop(signal);
    await hub.told(signal);
    assert.deepEqual(calls, [
      "GET /drive Bearer tok",
      'POST /drive/himself/go Bearer tok {"goal":"look","words":"have a look round"}',
      `POST /drive/himself/look Bearer tok {"go":"${goId}"}`,
      `POST /drive/himself/plan Bearer tok {"go":"${goId}","picture":3,"way":"left","much":"little","say":"left","saw":"a wall"}`,
      `POST /drive/himself/move Bearer tok {"go":"${goId}","picture":3}`,
      `POST /drive/himself/hold Bearer tok {"go":"${goId}"}`,
      'POST /drive/himself/end Bearer tok {"why":"asked","say":""}',
      'POST /drive/himself/end Bearer tok {"why":"found","say":"There it is."}',
      "POST /drive/stop Bearer tok {}",
      "GET /drive/himself Bearer tok",
    ]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
