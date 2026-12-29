import { errorOf, reasonOf, type CodeWordReply } from "./code-words.js";
import { endPlain, type Manner } from "./drive-himself-manner.js";
import { driveThinkModel, moveWords, type EndWhy, type Goal, type LookForHim, type Much, type Numbers, type ThinkGo, type Thinker, type Thought, type Way } from "./drive-himself-think.js";
import { himselfStopIn, type HimselfWord } from "./drive-himself-words.js";
import { driveAlreadySay, driveGuestSay, driveLockedSay, driveOnSay, drivePretendSay } from "./drive-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import { pause } from "./wake.js";

export const himselfTimes = { freeMs: 50, checkMs: 200, oldMs: 11_000, thinkMs: 13_000, sayMs: 4_000, untoldMs: 4_000, tellMs: 60_000, staysMost: 2, nonesMost: 3, keepMs: 10_000, kept: 12, againMs: 500, againMost: 6 } as const;
export const himselfHubMs = { quick: 3_000, go: 5_000, look: 7_000, move: 6_000 } as const;

export const himselfUnreachedSay = "I couldn't reach the hub. The robot stops by itself when it hears nothing.";
export const himselfLostSay = "I lost touch with the hub, so I've stopped.";
export const himselfMissedSay = "I didn't catch that, so I've stopped.";
export const himselfNotSetOffSay = "I haven't set off.";
export const himselfOverSay = "That go's over.";
export const himselfStartFailed = "I couldn't take the robot out.";
export const himselfNotYoursSay = "Only Phil can send me off with the robot.";
export const himselfRoomOnlySay = "I only drive the robot when you ask me out loud, in the room with me.";
export const himselfTimedSay = "I only drive the robot when you ask me yourself, so I haven't set off.";
export const himselfNotNow: Readonly<Partial<Record<EndWhy, string>>> = {
  guests: driveGuestSay,
  locked: driveLockedSay,
  bedtime: "It's bedtime, so I'm leaving the robot where it is.",
};

export type HimselfReply = { status: number; fields: Record<string, unknown> };
export type HimselfPlan = { go: string; picture: number; way: Way; much: Much; say: string; saw: string };
export type HimselfHub = {
  drive(signal: AbortSignal): Promise<HimselfReply>;
  go(goal: Goal, words: string, signal: AbortSignal): Promise<HimselfReply>;
  look(go: string, signal: AbortSignal): Promise<HimselfReply>;
  plan(plan: HimselfPlan, signal: AbortSignal): Promise<HimselfReply>;
  move(go: string, picture: number, signal: AbortSignal): Promise<HimselfReply>;
  hold(go: string, signal: AbortSignal): Promise<HimselfReply>;
  end(why: EndWhy, say: string, signal: AbortSignal): Promise<HimselfReply>;
  stop(signal: AbortSignal): Promise<HimselfReply>;
  told(signal: AbortSignal): Promise<HimselfReply>;
};
export type HimselfSpoken = { done: Promise<unknown>; stop(): void };
export type HimselfLine = { v: 1; kind: "drive-himself"; at: string; goal: Goal; ended: EndWhy; looks: number; moves: number; ms: number; model: string } & Numbers;
export type HimselfDeps = {
  hub: HimselfHub;
  think: Thinker;
  manner: Manner;
  turnOn(signal: AbortSignal): Promise<CodeWordReply>;
  say(line: string, still: () => boolean, shown: boolean): Promise<HimselfSpoken | null>;
  note(line: string): void;
  now(): number;
  signal: AbortSignal;
  busy(): boolean;
  shut(): EndWhy | null;
  known?(said: string): boolean;
  record?(line: HimselfLine): void;
  times?: Partial<Record<keyof typeof himselfTimes, number>>;
};
export type Himself = {
  on(): boolean;
  takes(word: HimselfWord, signal: AbortSignal, asks?: boolean): Promise<boolean>;
  likely(word: HimselfWord): boolean;
  ask(word: HimselfWord, signal: AbortSignal, refused?: string | null): Promise<CodeWordReply>;
  hold(): void;
  heard(said: string | null): void;
  stopped(said: string | null): Promise<string> | null;
  close(): Promise<void>;
};

type Asking = { stop: AbortController; held: boolean };
type Go = { id: string | null; goal: Goal; words: string; thing: string | null; over: AbortController; turn: AbortController | null; held: boolean; speaking: HimselfSpoken | null; ended: EndWhy | null; picture: number; looks: number; moved: number; seen: string[]; moves: string[]; numbers: Numbers; startedAt: number };
type Turned = "again" | "over";

const tellsHub: readonly EndWhy[] = ["found", "done", "not-sure"];
const noNumbers: Numbers = { tries: 0, inputTokens: null, outputTokens: null, costEstimateUsd: null };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(words: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (words as readonly string[]).includes(value);
}

export function himselfHub(token: string, url = hubApiUrl): HimselfHub {
  const auth = { Authorization: `Bearer ${token}` };
  const send = async (path: string, init: RequestInit, signal: AbortSignal, ms: number): Promise<HimselfReply> => {
    const response = await fetch(`${url}${path}`, { ...init, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]) });
    const parsed: unknown = await response.json().catch(() => null);
    return { status: response.status, fields: isObject(parsed) ? parsed : {} };
  };
  const post = (path: string, body: object, signal: AbortSignal, ms: number = himselfHubMs.quick) => send(path, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, ms);
  return {
    drive: (signal) => send("/drive", { headers: auth }, signal, himselfHubMs.quick),
    go: (goal, words, signal) => post("/drive/himself/go", { goal, words }, signal, himselfHubMs.go),
    look: (go, signal) => post("/drive/himself/look", { go }, signal, himselfHubMs.look),
    plan: (plan, signal) => post("/drive/himself/plan", plan, signal),
    move: (go, picture, signal) => post("/drive/himself/move", { go, picture }, signal, himselfHubMs.move),
    hold: (go, signal) => post("/drive/himself/hold", { go }, signal),
    end: (why, say, signal) => post("/drive/himself/end", { why, say }, signal),
    stop: (signal) => post("/drive/stop", {}, signal),
    told: (signal) => send("/drive/himself", { headers: auth }, signal, himselfHubMs.quick),
  };
}

export function lookIn(fields: Record<string, unknown>, go: string): LookForHim | null {
  const { picture, photo, near, last, home, left } = fields;
  if (fields.v !== 1 || fields.go !== go || typeof picture !== "number" || !Number.isSafeInteger(picture) || picture < 0) return null;
  if (typeof photo !== "string" || photo === "" || !isObject(left) || !(near === null || (typeof near === "number" && Number.isFinite(near) && near >= 0))) return null;
  if (last !== null && !(isObject(last) && typeof last.does === "string" && oneOf(["all", "some", "none"], last.did))) return null;
  if (home !== null && !(isObject(home) && oneOf(["ahead", "left", "right", "behind"], home.way) && typeof home.degrees === "number" && typeof home.mm === "number")) return null;
  return fields as unknown as LookForHim;
}

export function thoughtIn(value: unknown): Thought | null {
  if (!isObject(value) || ![value.saw, value.say, value.tell].every((words) => typeof words === "string")) return null;
  const fits = oneOf(["high", "medium", "low"], value.sure) && oneOf(["forward", "back", "left", "right", "stay"], value.way) && oneOf(["little", "some"], value.much) && oneOf(["going", "found", "done", "stuck"], value.answer);
  return fits ? (value as unknown as Thought) : null;
}

export function movedIn(fields: Record<string, unknown>): { did: "all" | "some" | "none"; why: string | null } | null {
  const { did, why } = fields;
  return fields.v === 1 && oneOf(["all", "some", "none"], did) && (why === null || typeof why === "string") ? { did, why } : null;
}

function whyIn({ status, fields }: HimselfReply): EndWhy {
  return oneOf(Object.keys(endPlain) as EndWhy[], fields.why) ? fields.why : status === 423 ? "locked" : status === 404 ? "stopped" : "failed";
}

const refuses = (status: number): boolean => status === 409 || status === 423 || status === 404;

function printed(value: unknown): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) : "";
}

function added(one: number | null, other: number | null): number | null {
  return one === null && other === null ? null : (one ?? 0) + (other ?? 0);
}

export function createHimself(deps: HimselfDeps): Himself {
  const { hub, manner } = deps;
  const times = { ...himselfTimes, ...deps.times };
  const always = new AbortController().signal;
  let going: Go | null = null;
  let drivenAt: number | null = null;
  let closed = false;
  let asking: Asking | null = null;
  let telling: AbortController | null = null;
  let last: { said: string | null; at: number; say: Promise<string>; told: boolean } | null = null;

  const rest = (ms: number, signal: AbortSignal): Promise<void> => (signal.aborted ? Promise.resolve() : pause(ms, signal));
  const gone = (go: Go): boolean => go.ended !== null || go.over.signal.aborted;

  async function tellHub(why: EndWhy, say = ""): Promise<boolean> {
    const ended = await hub.end(why, say, always).catch(() => null);
    if (ended?.status === 200) return true;
    if (going !== null) return true;
    const stopped = await hub.stop(always).catch(() => null);
    return stopped?.status === 200 || stopped?.status === 404;
  }

  async function tellHubLater(why: EndWhy): Promise<void> {
    telling?.abort();
    const mine = (telling = new AbortController());
    const signal = AbortSignal.any([mine.signal, deps.signal]);
    for (let tries = 0; tries < times.againMost; tries++) {
      await rest(times.againMs * 2 ** tries, signal);
      if (signal.aborted || (await hub.end(why, "", signal).catch(() => null))?.status === 200) return;
    }
  }

  function shutOff(go: Go, why: EndWhy): void {
    go.ended = why;
    go.over.abort();
    go.speaking?.stop();
    go.speaking = null;
    if (going === go) going = null;
    deps.record?.({ v: 1, kind: "drive-himself", at: new Date(deps.now()).toISOString(), goal: go.goal, ended: why, looks: go.looks, moves: go.moved, ms: Math.max(0, Math.round(deps.now() - go.startedAt)), model: driveThinkModel, ...go.numbers });
  }

  async function tellPhil(line: string, shown: boolean, wanted: () => boolean = () => going === null): Promise<void> {
    const until = deps.now() + times.tellMs;
    while (line !== "" && !closed && !deps.signal.aborted && wanted() && deps.now() < until) {
      await rest(times.freeMs, deps.signal);
      if (deps.busy() || !wanted()) continue;
      const spoken = await deps.say(line, wanted, shown);
      if (spoken !== null) return;
    }
  }

  async function finish(go: Go, why: EndWhy, tell = "", { byHub = false, quiet = false, over = false, lost = false } = {}): Promise<void> {
    if (go.ended !== null) return;
    const saying = quiet ? null : go.speaking;
    if (!quiet) go.speaking = null;
    shutOff(go, why);
    const say = over ? himselfOverSay : lost ? himselfLostSay : manner.forEnd(why, tell);
    const reached = byHub || (await tellHub(why, tellsHub.includes(why) ? say : ""));
    if (!reached) {
      deps.note("driving himself: the hub didn't answer the end of the go or the stop");
      if (!closed && going === null && asking === null) void tellHubLater(why);
    }
    if (saying !== null) await Promise.race([saying.done, rest(times.sayMs, deps.signal)]).catch(() => {});
    if (!quiet) await tellPhil(reached ? say : himselfUnreachedSay, !reached || tell.trim() === "" || !say.includes(tell.trim()));
  }

  function beginStop(go: Go, said: string | null): Promise<string> {
    shutOff(go, "asked");
    const told = tellHub("asked");
    void told.then((reached) => (reached || closed || going !== null || asking !== null ? undefined : tellHubLater("asked")));
    const say = told.then((reached) => (reached ? (go.id === null ? "" : said === null ? himselfMissedSay : manner.forEnd("asked", "")) : himselfUnreachedSay));
    const mine = { said, at: deps.now(), say, told: false };
    last = mine;
    void say.then(async (line) => {
      await rest(times.untoldMs, deps.signal);
      if (!mine.told) await tellPhil(line, true, () => !mine.told && going === null).then(() => (mine.told = true));
    });
    return say;
  }

  async function overByHub(go: Go, reply: HimselfReply): Promise<void> {
    if (gone(go)) return;
    if (reply.fields.why !== "over") return finish(go, whyIn(reply), "", { byHub: true });
    const { ended } = (await hub.told(always).catch(() => null))?.fields ?? {};
    const why = isObject(ended) && oneOf(Object.keys(endPlain) as EndWhy[], ended.why) ? ended.why : null;
    await finish(go, why ?? "stopped", "", { byHub: true, over: why === null });
  }

  function stay(go: Go): void {
    if (go.id === null) return;
    void hub.hold(go.id, always).then(
      (reply) => (refuses(reply.status) ? overByHub(go, reply) : undefined),
      (error: unknown) => deps.note(`driving himself: the hold failed: ${reasonOf(error)}`),
    );
  }

  function check(go: Go): void {
    if (gone(go)) return;
    if (deps.signal.aborted) return void finish(go, "lost", "", { quiet: true });
    const why = deps.shut();
    if (why !== null) void finish(go, why);
  }

  async function free(go: Go): Promise<void> {
    let kept = deps.now();
    do {
      await rest(times.freeMs, go.over.signal);
      if (gone(go) || deps.now() - kept < times.keepMs) continue;
      kept = deps.now();
      stay(go);
    } while (!gone(go) && deps.busy());
  }

  async function think(go: Go, look: LookForHim, signal: AbortSignal): Promise<Thought | "bad" | "slow"> {
    const late = new AbortController();
    const both = AbortSignal.any([signal, late.signal]);
    const slow = rest(times.thinkMs, both).then(() => "slow" as const);
    const given: ThinkGo & { thing: string | null } = { goal: go.goal, words: go.words, thing: go.thing, seen: [...go.seen], moves: [...go.moves] };
    const asked = deps
      .think(look, given, both)
      .then((answer) => {
        const { numbers } = answer;
        if (isObject(numbers)) go.numbers = { tries: go.numbers.tries + (numbers.tries ?? 0), inputTokens: added(go.numbers.inputTokens, numbers.inputTokens), outputTokens: added(go.numbers.outputTokens, numbers.outputTokens), costEstimateUsd: added(go.numbers.costEstimateUsd, numbers.costEstimateUsd) };
        return "failed" in answer ? (answer.failed === "too-slow" ? ("slow" as const) : ("bad" as const)) : (thoughtIn(answer.thought) ?? ("bad" as const));
      })
      .catch(() => "bad" as const);
    const first = await Promise.race([asked, slow]);
    late.abort();
    return first;
  }

  async function speak(go: Go, line: string, thought: Thought, signal: AbortSignal): Promise<boolean> {
    if (line === "") return true;
    await go.speaking?.done;
    const theirs = [thought.say, thought.saw, thought.tell].map((words) => words.trim()).filter((words) => words !== "");
    const spoken = await deps.say(line, () => !signal.aborted && !gone(go), !theirs.some((words) => line.includes(words)));
    if (spoken === null) return false;
    if (signal.aborted) {
      spoken.stop();
      return false;
    }
    go.speaking = spoken;
    const said = spoken.done.then(
      () => {},
      () => {},
    );
    void said.then(() => (go.speaking === spoken ? (go.speaking = null) : null));
    const over = new AbortController();
    await Promise.race([said, rest(times.sayMs, AbortSignal.any([signal, over.signal]))]);
    over.abort();
    return !signal.aborted;
  }

  async function run(go: Go, id: string): Promise<void> {
    const checking = setInterval(() => check(go), times.checkMs);
    checking.unref?.();
    let first = true;
    let strikes = 0;
    let lates = 0;
    let stays = 0;
    let nones = 0;
    const strike = async (why: "failed" | "slow"): Promise<Turned> => {
      if (++strikes < 2) return "again";
      await finish(go, why);
      return "over";
    };
    const asked = async (what: string, asking: Promise<HimselfReply>, signal: AbortSignal): Promise<HimselfReply | Turned> => {
      const reply = await asking.catch((error: unknown) => reasonOf(error));
      if (gone(go)) return "over";
      if (signal.aborted) return "again";
      if (typeof reply !== "string" && reply.status === 200) return reply;
      if (typeof reply !== "string" && refuses(reply.status)) {
        await overByHub(go, reply);
        return "over";
      }
      deps.note(`driving himself: the ${what} failed: ${typeof reply === "string" ? reply : errorOf(reply.fields, reply.status)}`);
      const lost = typeof reply === "string";
      await finish(go, lost ? "lost" : "failed", "", { lost });
      return "over";
    };
    const odd = async (what: string): Promise<Turned> => {
      deps.note(`driving himself: the hub's answer to the ${what} couldn't be read`);
      await finish(go, "failed");
      return "over";
    };
    const turn = async (signal: AbortSignal): Promise<Turned> => {
      const looked = await asked("look", hub.look(id, signal), signal);
      if (typeof looked === "string") return looked;
      const at = deps.now();
      const look = lookIn(looked.fields, id);
      if (look === null) return odd("look");
      if (look.picture <= go.picture) return strike("failed");
      go.looks++;
      const thought = await think(go, look, signal);
      if (gone(go)) return "over";
      if (signal.aborted) return "again";
      if (typeof thought === "string") return strike(thought === "slow" ? "slow" : "failed");
      if (deps.now() - at > times.oldMs) return strike("slow");
      strikes = 0;
      if (thought.answer === "found" || thought.answer === "done") return finish(go, thought.answer, thought.tell).then(() => "over");
      if (thought.answer === "stuck" || (thought.sure === "low" && thought.way === "forward")) return finish(go, "not-sure", thought.tell).then(() => "over");
      go.seen = [...go.seen, thought.saw].slice(-times.kept);
      const planned = await asked("plan", hub.plan({ go: id, picture: look.picture, way: thought.way, much: thought.much, say: thought.say, saw: thought.saw }, signal), signal);
      if (typeof planned === "string") return planned;
      const { does } = planned.fields;
      if (planned.fields.ok !== true || typeof does !== "string" || does === "") return odd("plan");
      await free(go);
      if (gone(go)) return "over";
      if (signal.aborted || !(await speak(go, manner.forMove(does, thought, look), thought, signal))) return gone(go) ? "over" : "again";
      if (thought.way === "stay") {
        if (++stays < times.staysMost) return "again";
        return finish(go, "not-sure", thought.tell).then(() => "over");
      }
      stays = 0;
      if (deps.now() - at > times.oldMs) {
        if (++lates < 2) return "again";
        return finish(go, "slow").then(() => "over");
      }
      lates = 0;
      check(go);
      if (gone(go)) return "over";
      if (signal.aborted || deps.busy()) return "again";
      go.picture = look.picture;
      go.moved++;
      const went = await asked("move", hub.move(id, look.picture, signal), signal);
      if (typeof went === "string") {
        if (went === "again") go.moves = [...go.moves, moveWords(does, "some", "held")].slice(-times.kept);
        return went;
      }
      const moved = movedIn(went.fields);
      if (moved === null) return odd("move");
      go.moves = [...go.moves, moveWords(does, moved.did, moved.why)].slice(-times.kept);
      nones = moved.did === "none" ? nones + 1 : 0;
      return nones < times.nonesMost ? "again" : finish(go, "not-sure").then(() => "over");
    };
    try {
      while (!gone(go)) {
        if (!first || go.held) await free(go);
        first = false;
        go.held = false;
        check(go);
        if (gone(go)) return;
        const mine = new AbortController();
        go.turn = mine;
        if ((await turn(AbortSignal.any([mine.signal, go.over.signal, deps.signal]))) === "over") return;
      }
    } catch (error) {
      deps.note(`driving himself: ${reasonOf(error)}`);
      await finish(go, "failed");
    } finally {
      clearInterval(checking);
    }
  }

  const isMine = (said: string | null): boolean => said === null || himselfStopIn(said, deps.known);
  const driveMode = async (signal: AbortSignal): Promise<boolean | string> => {
    const on = await hub.drive(signal).then(({ status, fields }) => status === 200 && fields.on === true, (error: unknown) => reasonOf(error));
    drivenAt = on === true ? deps.now() : null;
    return on;
  };

  async function setOff(word: HimselfWord, signal: AbortSignal, mine: Asking): Promise<CodeWordReply> {
    const called = () => mine.stop.signal.aborted;
    telling?.abort();
    const before = going;
    const on = before !== null || (await driveMode(signal));
    if (called()) return { say: himselfNotSetOffSay };
    const shut = deps.shut();
    if (shut !== null) return { say: himselfNotNow[shut] ?? endPlain[shut] };
    if (typeof on === "string") return { say: failed(himselfStartFailed, hubSilentWhy), note: `couldn't reach the hub: ${on}` };
    if (!on) {
      const turned = await deps.turnOn(signal);
      if (called()) return { say: himselfNotSetOffSay };
      if (![driveOnSay, driveAlreadySay, drivePretendSay].some((say) => turned.say.startsWith(say))) return turned;
    }
    if (before !== null) await finish(before, "asked", "", { quiet: true });
    if (called()) return { say: himselfNotSetOffSay };
    const go: Go = { id: null, goal: word.goal, words: word.words, thing: word.thing, over: new AbortController(), turn: null, held: mine.held, speaking: null, ended: null, picture: -1, looks: 0, moved: 0, seen: [], moves: [], numbers: noNumbers, startedAt: deps.now() };
    going = go;
    const reply = await hub.go(word.goal, word.words, AbortSignal.any([signal, go.over.signal, deps.signal])).catch((error: unknown) => reasonOf(error));
    if (gone(go)) {
      await tellHub("asked");
      return { say: himselfNotSetOffSay };
    }
    const why = typeof reply !== "string" && refuses(reply.status) ? whyIn(reply) : null;
    const plain = typeof reply !== "string" && why !== null && typeof reply.fields.why === "string" ? printed(reply.fields.error) : "";
    const id = typeof reply !== "string" && reply.status === 200 && typeof reply.fields.go === "string" && /^[0-9a-f]{8}$/.test(reply.fields.go) ? reply.fields.go : null;
    if (id === null) {
      shutOff(go, why ?? "failed");
      if (plain !== "") return { say: plain };
      if (why !== null && why !== "failed" && why !== "stopped") return { say: himselfNotNow[why] ?? endPlain[why] };
      const reached = await tellHub("failed");
      if (!reached) {
        void tellHubLater("failed");
        return { say: himselfUnreachedSay };
      }
      return { say: failed(himselfStartFailed, hubErrorWhy), note: typeof reply === "string" ? `couldn't reach the hub: ${reply}` : `the hub said: ${errorOf(reply.fields, reply.status)}` };
    }
    go.id = id;
    void run(go, id);
    return { say: manner.setOff(word.goal) };
  }

  function stopNow(said: string | null): void {
    if (!isMine(said) || (going === null && asking === null)) return;
    asking?.stop.abort();
    if (going !== null) return void beginStop(going, said);
    if (last?.said !== said || last.told) last = { said, at: deps.now(), say: Promise.resolve(""), told: false };
  }

  return {
    on: () => going !== null,
    async takes(word, signal, asks = true) {
      const mine: Asking = { stop: new AbortController(), held: false };
      if (asks) asking = mine;
      const his = word.named || going !== null || (await driveMode(signal)) === true || mine.stop.signal.aborted;
      if (!his && asking === mine) asking = null;
      return his;
    },
    likely: (word) => word.named || going !== null || (drivenAt !== null && deps.now() - drivenAt <= times.tellMs),
    async ask(word, signal, refused = null) {
      const mine: Asking = asking ?? { stop: new AbortController(), held: false };
      asking = refused === null ? mine : null;
      try {
        return refused === null ? await setOff(word, AbortSignal.any([signal, mine.stop.signal]), mine) : { say: refused };
      } finally {
        if (asking === mine) asking = null;
      }
    },
    hold() {
      if (asking !== null) asking.held = true;
      const go = going;
      if (go === null || go.held) return;
      go.held = true;
      go.turn?.abort();
      go.speaking?.stop();
      go.speaking = null;
      stay(go);
    },
    heard(said) {
      stopNow(said);
    },
    stopped(said) {
      stopNow(said);
      if (last === null || last.told || deps.now() - last.at > times.tellMs || (said?.trim() !== last.said?.trim() && !isMine(said))) return null;
      last.told = true;
      return last.say;
    },
    async close() {
      closed = true;
      telling?.abort();
      const go = going;
      if (go !== null) await finish(go, "lost", "", { quiet: true });
    },
  };
}
