import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lookingOnly, openHouse, type House, type HouseOptions, type Turn } from "./stand-in-house.js";

export const wordsFolder = fileURLToPath(new URL("../any-words/", import.meta.url));

export type Way = { said: string; like: string };
export type Near = { said: string; other: string | null };
export type Thing = { id: string; ways: Way[]; near: Near[] };
export type Fate = "right" | "claude" | "wrong";
export type WayResult = { id: string; said: string; like: string; fate: Fate; did: string };
export type NearResult = { id: string; said: string; other: string | null; set: boolean; did: string | null };
export type Result = { ways: WayResult[]; near: NearResult[]; claudeLike: string[] };

function readThings(text: string): Thing[] {
  const things: Thing[] = [];
  let like = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    const thing = things.at(-1);
    if (line.startsWith("# ")) things.push({ id: line.slice(2).trim(), ways: [], near: [] });
    else if (thing === undefined) throw new Error(`A line before the first thing: ${line}`);
    else if (line.startsWith("= ")) {
      like = line.slice(2).trim();
      thing.ways.push({ said: like, like });
    } else if (line.startsWith("- ")) {
      const other = / > ([a-z][a-z:-]*)$/.exec(line);
      thing.near.push({ said: line.slice(2, other === null ? undefined : other.index).trim(), other: other === null ? null : other[1] });
    } else thing.ways.push({ said: line, like });
  }
  return things;
}

export function allThings(folder = wordsFolder): Thing[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith(".txt"))
    .sort()
    .flatMap((name) => readThings(readFileSync(`${folder}/${name}`, "utf8")));
}

type Before = (house: House) => Promise<unknown>;
const says = (...lines: readonly string[]): Before => async (house) => {
  for (const line of lines) await house.say(line);
};
const weatherUp = says("show me the weather");
const showOn = says("show me the network pages");
const walking = says("walk me through the room board");
const watching: Before = (house) => house.bench("Put the board down.");
const benchUp = says("show me the workbench");
const makingPage = says("let's make a page about trains");

export const before: Readonly<Record<string, Before>> = {
  "morning-up": (house) => house.wakeUp(), "morning-snooze": (house) => house.wakeUp(), "morning-stop": (house) => house.wakeUp(),
  awake: (house) => house.mode("bedtime"), "im-back": (house) => house.mode("gaming"), normal: (house) => house.mode("gaming"),
  "reminder-snooze": (house) => house.remind(), "reminder-done": (house) => house.remind(), "reminder-cancel": (house) => house.remind(), "reminder-stop": (house) => house.remind(),
  "found-phone": says("find my phone"), "stop-ring": says("find my phone"), "lockdown-yes": says("lockdown"),
  "work-off": says("I'm not going into work tomorrow"), "work-home": says("I'm not going into work tomorrow"), "alarm-yes": says("turn off my alarm"), "alarm-no": says("turn off my alarm"),
  "walk-next": walking, "walk-back": walking, "walk-again": walking, "walk-where": walking, "walk-step": walking, "walk-apart": walking, "walk-together": walking, "walk-later": walking, "walk-without": walking, "walk-show": walking, "walk-stop": walking,
  "part-size": says("make me a phone stand"),
  "model-turn": benchUp, "pieces-this": benchUp,
  "bench-point": watching, "bench-step": watching, "bench-see": watching, "bench-board": watching, "bench-part": watching, "bench-piece": watching, "bench-where": watching, "bench-why": watching, "bench-wait": watching, "bench-carry-on": watching, "bench-dropped": watching, "bench-done": watching,
  "whats-new-more": says("what's new"), why: (house) => house.remind(), "not-now": (house) => house.alert("Your 18:12 is cancelled."), "again-in": (house) => house.alert("Your 18:12 is cancelled."),
  undo: says("pause the music"), "undo-some": says("pause the music", "next song", "show me the weather"), "what-changed": says("pause the music"),
  "say-again": says("what time is it"), "that-wall": says("why is the sky blue"), "that-phone": says("why is the sky blue"), "that-brain": says("why is the sky blue"),
  "email-send": says("reply to the letting agent saying thursday's fine"), "email-gone": says("check my email for my order number"),
  "page-mode-done": makingPage, "page-mode-cancel": makingPage, "page-mode-keep": makingPage, "conversation-end": says("let's chat"),
  "show-next": showOn, "show-back": showOn, "show-pause": showOn, "show-stay": showOn, "show-go-on": showOn, "show-stop": showOn, loop: showOn, faster: showOn, slower: showOn, "show-every": showOn,
  "keep-up": weatherUp, "keep-up-for": weatherUp, "keep-up-until": weatherUp, "favourite-add": weatherUp, "favourite-remove": weatherUp, "keep-page": weatherUp, "review-finished": says("review the pages"), "review-needs-work": says("review the pages"), "review-bin": weatherUp, "review-unbin": weatherUp,
  "let-go": says("show me the weather", "keep this up"), back: weatherUp, "next-tab": weatherUp, "previous-tab": weatherUp, "up-a-level": weatherUp, "tab-name": weatherUp, "open-that": weatherUp,
  "routine-run-after-all": says("skip film night today"), misheard: says("why is the sky blue"), "wake-heard": says("why is the sky blue"), "wake-what": says("why is the sky blue"), "not-me": says("why is the sky blue"),
  "quiz-stop": says("quiz me"), "say-that-word": says("where does Priya live"), "no-i-meant": says("set a reminder for nine"), "drive-off": says("drive mode"), "drive-cameras-off": says("drive mode"), "drive-himself": says("drive mode"),
  "stop": says("why is the sky blue"), "door-stop": (house) => Promise.resolve((house.hub.doorMoving = true)),
};

const leftToClaude: readonly string[] = ["no-i-meant"];
const answers: readonly string[] = ["lockdown-yes", "email-send"];
const claudeKinds: readonly [RegExp, string][] = [[/looking through your brain/, "questions"], [/what's on the wall/, "looking"], [/what you missed|since you last spoke|catching up/i, "missed"], [/your day|the day so far/i, "day"], [/looking at/i, "looking"], [/can't-do/i, "improve"], [/put (?:it|that|them) right|your last answer changed|correct/i, "corrected"]];

const details = /^(?:lights-|room-scene|tv-|projector|printer-light|music-volume|volume-set|say-word|forget-word|bedtime-at|away-until|mode-|office-|day-off|keep-up|show-every|slideshow|loop|page-for|note|list-|print-|build-add|routine|walk-(?:start|lesson|step|show|without)|pieces-named|model-|design-|part-|drone$|quiz$|email-|look-up|two-at-once|reminder-snooze|again-in|undo-some|tab-name|claude:|page:|tab:)/;

export function same(one: string, other: string): boolean {
  const fold = (text: string) =>
    text
      .replace(/HERE when "[^"]*"/, "HERE when")
      .replace(/"minutes":\d{2,3}/, '"minutes":N')
      .replace(/Voice note, [\d: -]+/, "")
      .toLowerCase()
      .replace(/\\n/g, " ")
      .replace(/[^a-z0-9{}/ ]+/g, " ")
      .replace(/\b(?:a|an|the|my|to|is|that|down|cheers|please|for me)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  return one === other || fold(one) === fold(other);
}

const inHisWords = new Set(["note", "part-new", "part-size", "design-new", "design-change", "email-question", "email-reply", "build-add", "look-up"]);
const fillers = /\b(?:um+|erm|er|uh|bloody|sodding|damn|mate|pal|jarvis|ta|cheers|please)\b/i;
const routesOf = (did: string): string => did.split(" | ").map((one) => one.replace(/ \{.*$/, "").replace(/ [^/]*$/, "")).join(" | ");

const asGood: Readonly<Record<string, RegExp>> = {
  "bench-dropped": /"kind":"wait"/, "bench-done": /"kind":"carry on"/, "bench-piece": /"ask":"part"/, "bench-part": /"ask":"piece"/, "walk-again": /said: First, put the board down/, "walk-without": /\/guides\/open\/(?:without|show)/, "printer-what": /GET \/printer/, "routine-next": /Next is film night/,
  "page:ask": /"page":"showoff"/, "page:projects": /"sets":\["projects"\]/, "page:train": /GET \/trains/, "page:overnight": /Claude \(missed\)/, trains: /"page":"train"/, "build-next": /"page":"roadmap"/, "hows-my-day": /"page":"daymap"/, "tab:whichgames": /"page":"games"/, "tab:familytree": /"page":"robots"/,
  stop: /"do":"stop"/, "conversation-end": /"mode":"bedtime"/, "claude:reminders-read": /"page":"reminder"/, "keep-up": /"how":"keep"/, "show-stay": /"how":"keep"/, loop: /"loop":true/, "two-at-once": / \| /, "mode-until": /"mode":"gaming".*T21:00/, "list-add": / \| POST \/lists/, "drive-himself": /POST \/drive\/himself\/go/, "thing-size": /\/parts\/sizes\/say/, "thing-size-ask": /\/parts\/sizes\/say/,
};
const notDone = /^said: I haven't locked it down/;

function keptHisWords(id: string, wanted: string, did: string): boolean {
  if (!inHisWords.has(id) || routesOf(wanted) !== routesOf(did)) return false;
  return !fillers.test(did.replace(/Said to Jarvis/g, ""));
}

export function doneIn(turn: Turn): { claude: boolean; did: string } {
  const asks = turn.asks.filter((ask) => !lookingOnly.test(`${ask.method} ${ask.path}`)).map((ask) => `${ask.method} ${ask.path}${ask.body === null || JSON.stringify(ask.body) === "{}" ? "" : ` ${JSON.stringify(ask.body)}`}`);
  const notes = [...turn.notes.matchAll(/^ {2}\((.*)\)$/gm)].map((found) => found[1]).filter((note) => !/^(?:took |voice|Phil|your voice)/.test(note));
  if (turn.claude.length > 0) {
    const kind = notes.map((note) => claudeKinds.find(([pattern]) => pattern.test(note))?.[1]).find((one) => one !== undefined);
    return { claude: kind === undefined, did: [`Claude${kind === undefined ? "" : ` (${kind})`}`, ...asks].join(" | ") };
  }
  if (asks.length > 0) return { claude: false, did: asks.join(" | ") };
  if (turn.said.length > 0) return { claude: false, did: `said: ${turn.said.join(" ")}` };
  return { claude: false, did: `nothing: ${notes.join("; ")}` };
}

export async function tried(id: string, said: string, options: HouseOptions): Promise<{ claude: boolean; did: string }> {
  const house = await openHouse(options);
  try {
    await before[id]?.(house);
    house.later(1_000);
    return doneIn(await house.say(said, answers.includes(id) ? { follow: true } : {}));
  } finally {
    await house.end();
  }
}

export async function runThings(things: readonly Thing[], options: HouseOptions): Promise<Result> {
  const result: Result = { ways: [], near: [], claudeLike: [] };
  for (const thing of things) {
    const wanted = new Map<string, string>();
    const forClaude = thing.id.startsWith("claude:") || leftToClaude.includes(thing.id);
    for (const like of new Set(thing.ways.map((way) => way.like))) {
      const done = await tried(thing.id, like, options);
      wanted.set(like, done.did);
      if (done.claude !== forClaude) result.claudeLike.push(`${thing.id}: ${like} => ${done.did}`);
    }
    for (const way of thing.ways) {
      const done = way.said === way.like ? { claude: forClaude, did: wanted.get(way.like) ?? "" } : await tried(thing.id, way.said, options);
      const right = (details.test(thing.id) ? [wanted.get(way.like) ?? ""] : [...wanted.values()]).filter((one) => forClaude || one !== "Claude");
      result.ways.push({ id: thing.id, said: way.said, like: way.like, fate: right.some((one) => same(one, done.did) || keptHisWords(thing.id, one, done.did)) || asGood[thing.id]?.test(done.did) === true ? "right" : done.claude || notDone.test(done.did) ? "claude" : "wrong", did: done.did });
    }
    const all = new Set(wanted.values());
    for (const near of thing.near) {
      const done = await tried(thing.id, near.said, options);
      result.near.push({ id: thing.id, said: near.said, other: near.other, set: !forClaude && all.has(done.did), did: done.claude ? null : done.did });
    }
  }
  return result;
}

type Row = { right: number; claude: number; wrong: number; near: number; set: number };

export function rowsOf(result: Result): Map<string, Row> {
  const rows = new Map<string, Row>();
  const row = (id: string): Row => {
    const held = rows.get(id) ?? { right: 0, claude: 0, wrong: 0, near: 0, set: 0 };
    rows.set(id, held);
    return held;
  };
  for (const way of result.ways) row(way.id)[way.fate]++;
  for (const near of result.near) {
    row(near.id).near++;
    if (near.set) row(near.id).set++;
  }
  return rows;
}

const share = (part: number, whole: number): string => `${whole === 0 ? 0 : Math.round((100 * part) / whole)}%`;

export function tableOf(result: Result): string {
  const rows = rowsOf(result);
  const own = [...rows].filter(([id]) => !id.startsWith("claude:"));
  const kept = [...rows].filter(([id]) => id.startsWith("claude:"));
  const widest = Math.max(...[...rows.keys()].map((id) => id.length), 12);
  const line = (id: string, one: Row): string => `${id.padEnd(widest)}  ${share(one.right, one.right + one.claude + one.wrong).padStart(4)}  ${[one.right, one.claude, one.wrong, one.near, one.set].map((many) => String(many).padStart(5)).join(" ")}`;
  const sum = (some: readonly (readonly [string, Row])[]): Row => some.reduce((all, [, one]) => ({ right: all.right + one.right, claude: all.claude + one.claude, wrong: all.wrong + one.wrong, near: all.near + one.near, set: all.set + one.set }), { right: 0, claude: 0, wrong: 0, near: 0, set: 0 });
  const heads = `${"".padEnd(widest)}  ${"".padStart(4)}  ${["right", "  ask", "wrong", " near", " set "].join(" ")}`;
  return [
    "right: his own code did it. ask: it went to Claude, who works it out. wrong: something else happened.",
    "near: things that sound like it and aren't. set: how many of those set it off.",
    "",
    heads,
    ...own.sort(([, one], [, other]) => one.right / (one.right + one.claude + one.wrong) - other.right / (other.right + other.claude + other.wrong)).map(([id, one]) => line(id, one)),
    ...(own.length === 0 ? [] : ["", line("his own code", sum(own))]),
    ...(kept.length === 0 ? [] : ["", "Things only Claude does, where right means it was left to Claude:", ...kept.map(([id, one]) => line(id, one)), "", line("Claude's", sum(kept))]),
  ].join("\n");
}

export function linesOf(result: Result): string {
  const wrong = result.ways.filter((way) => way.fate === "wrong").map((way) => `  ${way.said}\n      like "${way.like}", but it did: ${way.did}`);
  const asked = result.ways.filter((way) => way.fate === "claude").map((way) => `  ${way.said}`);
  const set = result.near.filter((near) => near.set).map((near) => `  ${near.said}\n      did: ${near.did ?? "nothing"}`);
  return [
    ...(wrong.length === 0 ? [] : ["", "Did something else:", ...wrong]),
    ...(set.length === 0 ? [] : ["", "Set it off when it shouldn't:", ...set]),
    ...(asked.length === 0 ? [] : ["", "Went to Claude:", ...asked]),
  ].join("\n");
}
