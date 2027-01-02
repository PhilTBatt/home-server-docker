// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";
import { sinceSeen } from "./wall-look-things.js";
import { evenParts, turnOf } from "./wall-look.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look-pen.js").LookBody} LookBody */
/** @typedef {{ name: string, state: "looking" | "done" | "failed", site?: true }} Thing */
/** @typedef {{ say: string, counts: string, ms: number | null, ageMs: number, from: "room" | "phone" }} YesAsked */

export const bigRoom = 28;
export const subRoom = 200;
export const mostThings = 4;
export const askRoom = 390;
export const askPartMs = 12_000;
export const askBesideRows = 230;
const middle = [1250, 500];
/** @type {Record<string, string>} */
const spoken = {
  calendar: "your calendar", reminders: "your reminders", lists: "your lists", weather: "the weather", trains: "the trains", departures: "the departures", backup: "the backups", connections: "the connections",
  library: "the library", downloads: "the downloads", music: "your music", games: "your games", deals: "the deals", models: "the models",
};
const counted = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** @param {number} count @returns {string} */
export function countWords(count) {
  return counted[count] ?? String(count);
}

/** @param {unknown} value @returns {value is Record<string, any>} */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @returns {string} */
function tidy(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** @param {string} words @param {number} most @returns {string} */
export function cutAt(words, most) {
  if (words.length <= most) return words;
  const short = words.slice(0, most - 1);
  const space = short.lastIndexOf(" ");
  return `${(space > most * 0.5 ? short.slice(0, space) : short).replace(/[\s,.;:]+$/, "")}…`;
}

/** @param {string} words @returns {string[]} */
function sentences(words) {
  return words.replace(/([.!?…]["”’)]*)\s+/g, "$1\n").split("\n").filter((one) => one !== "");
}

/** @param {string} said @returns {{ big: string, sub: string }} */
export function saidParts(said) {
  const all = sentences(tidy(said));
  let from = all.length;
  let long = 0;
  while (from > 0 && (from === all.length || long + all[from - 1].length + 1 <= subRoom)) {
    from--;
    long += all[from].length + 1;
  }
  const now = all.slice(from);
  const first = now[0] ?? "";
  const rest = now.slice(1).join(" ");
  const bare = first.replace(/[.,;:]+$/, "");
  if (bare.length <= bigRoom) return { big: bare, sub: cutAt(rest, subRoom) };
  const short = first.slice(0, bigRoom + 1);
  const space = short.lastIndexOf(" ");
  if (space < bigRoom * 0.4) return { big: cutAt(first, bigRoom), sub: cutAt([first, rest].join(" ").trim(), subRoom) };
  return { big: first.slice(0, space), sub: cutAt([first.slice(space + 1), rest].join(" ").trim(), subRoom) };
}

/** @param {string[]} words @returns {string} */
function joined(words) {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** @param {Record<string, any>} jarvis @returns {{ id: string, name: string, state: "looking" | "done" | "failed" }[]} */
function usingOf(jarvis) {
  if (!Array.isArray(jarvis.using)) return [];
  return jarvis.using.filter((one) => isObject(one) && typeof one.id === "string" && tidy(one.name) !== "" && ["looking", "done", "failed"].includes(one.state)).slice(0, mostThings);
}

/** @param {Record<string, any>} jarvis @returns {Thing[]} */
function sitesOf(jarvis) {
  const cards = isObject(jarvis.lookUp) && Array.isArray(jarvis.lookUp.cards) ? jarvis.lookUp.cards : [];
  return cards.filter((card) => isObject(card) && typeof card.site === "string").slice(0, mostThings).map((card) => ({ name: card.site, state: card.state === "read" ? "done" : card.state === "not read" ? "failed" : "looking", site: /** @type {const} */ (true) }));
}

/** @param {{ id: string, name: string }} one @returns {string} */
function spokenName(one) {
  return spoken[one.id] ?? one.name.replace(/^(The|Your) /, (word) => word.toLowerCase());
}

/** @param {string} id @param {string} name @param {Partial<LookBody> & { kick: string, big: string }} body @returns {LookPage} */
function pageOf(id, name, body) {
  return { kind: "look", id: "talk", title: "Jarvis", under: "When you’re talking to him", bar: "tabs", at: "", opens: id, guest: false, tabs: [{ id, name, body: { sub: "", rows: [], state: "ok", tone: "jarvis", draw: null, ...body } }] };
}

/** @param {([string, string] | null)[]} rows @returns {[string, string][]} */
function real(rows) {
  return /** @type {[string, string][]} */ (rows.filter((row) => row !== null)).slice(0, 3);
}

/** @param {Record<string, any>} jarvis @returns {boolean} */
function saidLast(jarvis) {
  return tidy(jarvis.said) !== "" && typeof jarvis.saidAgeMs === "number" && (tidy(jarvis.heard?.text) === "" || jarvis.saidAgeMs <= Number(jarvis.heard?.ageMs ?? 0));
}

/** @param {Record<string, any>} jarvis @returns {string} */
function askedLast(jarvis) {
  const said = tidy(jarvis.said);
  return saidLast(jarvis) && (/\?["”’)]*$/.test(said) || (Array.isArray(jarvis.answers) && jarvis.answers.length > 0)) ? said : "";
}

/** @param {Record<string, any>} jarvis @returns {LookPage} */
function listening(jarvis) {
  if (jarvis.muted === true) return pageOf("listening", "Listening", { kick: "Jarvis", big: "The mic’s off", sub: "He can’t hear you until you unmute it.", tone: "soft", draw: { thing: "listening", quiet: true } });
  const asked = askedLast(jarvis);
  const text = saidLast(jarvis) ? "" : tidy(jarvis.heard?.text);
  const who = text === "" ? null : { owner: "you", unknown: "I’m not sure", other: "someone I know" }[/** @type {"owner" | "unknown" | "other"} */ (jarvis.heard?.voice)];
  return pageOf("listening", "Listening", { kick: "Listening", big: "Go on", sub: text === "" ? cutAt(asked, askBesideRows) : `“${cutAt(text, subRoom - 2)}”`, rows: real([["Heard by", "the hub’s mic"], who === undefined || who === null ? null : ["Who", who], ["To stop", "say “never mind”"]]), draw: { thing: "listening", quiet: false } });
}

/** @param {Record<string, any>} jarvis @returns {LookPage} */
function thinking(jarvis) {
  const using = usingOf(jarvis);
  const sites = sitesOf(jarvis);
  const looked = isObject(jarvis.lookUp);
  /** @type {Thing[]} */
  const things = [...using.filter((one) => sites.length === 0 || one.id !== "web").map(({ name, state }) => ({ name, state })), ...sites].slice(0, mostThings);
  const names = using.filter((one) => one.state !== "failed").map(spokenName);
  const over = using.length > 0 && using.every((one) => one.state !== "looking");
  const sub = names.length > 0 ? `${over ? "I’ve checked" : "Checking"} ${joined(names)}.` : looked ? "Looking it up on the web." : "Working it out.";
  /** @type {Record<Thing["state"], string>} */
  const words = { looking: "looking", done: "done", failed: "no answer" };
  const searches = looked && Number.isInteger(jarvis.lookUp.searches) && jarvis.lookUp.searches > 0 ? jarvis.lookUp.searches : 0;
  return pageOf("thinking", "Thinking", {
    kick: "Thinking",
    big: "One moment",
    sub,
    tone: "civic",
    rows: real([things.length > 1 ? ["Looking at", `${things.length} things`] : null, searches > 0 ? ["Searches", String(searches)] : null, ...things.map((one) => /** @type {[string, string]} */ (one.site ? [words[one.state] === "done" ? "Read" : words[one.state] === "looking" ? "Reading" : "Couldn’t read", one.name] : [one.name, words[one.state]]))]),
    draw: { thing: "thinking", things },
  });
}

/** @param {unknown} rows @returns {[string, string][]} */
function factsOf(rows) {
  if (!Array.isArray(rows)) return [];
  return /** @type {[string, string][]} */ (rows.filter((row) => Array.isArray(row) && row.length === 2 && row.every((part) => tidy(part) !== "")).map(([name, value]) => [tidy(name), tidy(value)]));
}

/** @param {Record<string, any>} jarvis @returns {LookPage} */
function talking(jarvis) {
  const { big, sub } = saidParts(tidy(jarvis.said));
  const names = usingOf(jarvis).filter((one) => one.state === "done").map((one) => one.name);
  return pageOf("talking", "Talking", { kick: "Jarvis", big: big === "" ? "Answering" : big, sub, rows: real([...factsOf(jarvis.rows), names.length === 0 ? null : ["Looked at", cutAt(joined(names.map((name, i) => (i === 0 ? name : name.replace(/^(The|Your) /, (word) => word.toLowerCase())))), 30)]]), draw: { thing: "talking" } });
}

/** @param {unknown} yes @returns {YesAsked | null} */
function yesOf(yes) {
  return isObject(yes) && typeof yes.say === "string" && typeof yes.counts === "string" && (yes.from === "room" || yes.from === "phone") ? /** @type {YesAsked} */ (yes) : null;
}

/** @param {YesAsked | null} yes @returns {"phone" | "voice" | "typed" | null} */
function howOf(yes) {
  return yes === null ? null : yes.from === "phone" ? "phone" : /^“/.test(yes.say) ? "voice" : "typed";
}

const askedWhere = { phone: "He’s asked you on your phone.", typed: "He’s asked you where he runs.", voice: "" };
const answerWords = { phone: "Tap yes or no on your phone", typed: "Type yes where he runs", voice: "Say “yes, go ahead”" };

/**
 * @param {unknown} jarvis
 * @returns {{ text: string, hint: string | null } | null}
 */
export function askingNow(jarvis) {
  if (!isObject(jarvis) || jarvis.running !== true) return null;
  if (jarvis.activity === "needs") {
    const how = howOf(yesOf(jarvis.yes));
    const said = how === "phone" ? "" : tidy(jarvis.said);
    return { text: said === "" ? "Jarvis needs a yes or no." : said, hint: how === null ? null : answerWords[how] };
  }
  const asked = ["listening", "waiting", "done"].includes(jarvis.activity) && (jarvis.activity === "listening" || (Array.isArray(jarvis.answers) && jarvis.answers.length > 0)) ? askedLast(jarvis) : "";
  return asked === "" ? null : { text: asked, hint: null };
}

/** @param {Record<string, any>} jarvis @returns {LookPage} */
function waiting(jarvis) {
  const yes = yesOf(jarvis.yes);
  const how = howOf(yes);
  const asked = how === "phone" ? "" : turnOf(evenParts(tidy(jarvis.said), askRoom), Number(jarvis.saidAgeMs ?? 0) + Math.max(0, Number(jarvis.sinceMs) || 0), askPartMs);
  const total = yes !== null && typeof yes.ms === "number" && yes.ms > 0 ? yes.ms : null;
  const gone = total === null ? 0 : Number(yes?.ageMs ?? 0) + Math.max(0, Number(jarvis.sinceMs) || 0);
  const words = how === "phone" ? ["Tap yes", "No"] : how === "voice" ? ["“Yes, go ahead”", "“No”"] : how === "typed" ? ["Type yes", "No"] : null;
  return pageOf("yes", "Waiting for a yes", {
    kick: "Waiting for you",
    big: "Yes or no?",
    sub: asked === "" ? (how === null ? "" : askedWhere[how]) : `“${asked}”`,
    tone: "next",
    rows: real(yes === null || asked.length > askBesideRows ? [] : [[how === "phone" ? "On your phone" : how === "voice" ? "Say" : "To say yes", yes.say], ["Counts", yes.counts], total === null ? null : [how === "voice" ? "Listening for" : "Waiting for", `${Math.round(total / 1000)}\u00a0seconds`]]),
    draw: { thing: "yes", words, left: total === null ? null : Math.max(0, 1 - gone / total), over: total === null ? null : total / 1000 },
  });
}

/**
 * @param {unknown} jarvis
 * @param {number} _now
 * @returns {LookPage | null}
 */
export function talkPage(jarvis, _now) {
  if (!isObject(jarvis) || jarvis.running !== true) return null;
  if (jarvis.activity === "heard" || jarvis.activity === "listening") return listening(jarvis);
  if (jarvis.activity === "thinking" || jarvis.activity === "looking") return thinking(jarvis);
  if (jarvis.activity === "speaking") return talking(jarvis);
  return jarvis.activity === "needs" ? waiting(jarvis) : null;
}

/** @param {number} i @param {number} count @returns {number} */
export function thingAt(i, count) {
  return middle[0] + (i - (count - 1) / 2) * (count <= 2 ? 660 : count === 3 ? 360 : 280);
}

/** @param {Pen} pen @param {number} t @param {number} a @param {boolean} quiet */
function drawListening(pen, t, a, quiet) {
  const [x, y] = middle;
  const c = quiet ? "soft" : "jarvis";
  if (!quiet) {
    for (let q = 0; q < 4; q++) {
      const f = 1 - ((t * 0.4 + q / 4) % 1);
      pen.arc(x, y, 210 + f * 190, 0, 6.3, c, 2.5, a * (1 - f) * 0.9);
    }
  }
  pen.swarm(x, y, quiet ? 170 : 190 + 8 * Math.sin(t * 2), t, a, { j: quiet ? 0.02 : 0.05, c });
}

/** @param {Pen} pen @param {number} t @param {number} a @param {Thing[]} things */
function drawThinking(pen, t, a, things) {
  const [x, y] = middle;
  pen.swarm(x, y, 300, t, a, { s: 0.12, w: 1.5, c: "civic", wait: true });
  pen.swarm(x, y, 74, t, a, { n: 1500, c: "civic", w: 1 });
  for (const [r, s, w] of [[330, 0.8, 3], [360, -0.5, 2.4]]) pen.arc(x, y, r, t * s, t * s + 1.7, "civic", w, a, 0.42);
  things.forEach((one, i) => {
    const at = thingAt(i, things.length);
    const g = ease(a * 1.5 - i * 0.1);
    const c = one.state === "done" ? "watch" : one.state === "failed" ? "bad" : "civic";
    if (one.state === "looking") pen.arc(at, y + 215, 16, t * 4 + i, t * 4 + i + 4, c, 5, g);
    else pen.arc(at, y + 215, 16, 0, 6.3, c, 5, g);
    if (one.state === "failed") pen.line([[at - 7, y + 208], [at + 7, y + 222]], c, 4, g, { flat: 1 });
    const size = one.site || things.length > 3 ? 30 : 36;
    pen.text(pen.clip(one.name, things.length > 3 ? 262 : 340, size, 700), at, y + 270, size, one.state === "looking" ? lookTheme.soft : c, g, "center", 700);
    if (one.state === "failed") pen.text("no answer", at, y + 312, 28, lookTheme.soft, g, "center", 500, true);
  });
}

/** @param {Pen} pen @param {number} t @param {number} a */
function drawTalking(pen, t, a) {
  const [x, y] = middle;
  const v = 0.5 + 0.5 * Math.sin(t * 7) * Math.sin(t * 2.3);
  pen.swarm(x, y, 205 + v * 26, t, a, { j: 0.05 + v * 0.09 });
  pen.arc(x, y, 285, t * 0.3, t * 0.3 + 5, "jarvis", 3, a * 0.8);
  for (let q = 0; q < 96; q++) {
    const g = (q / 96) * Math.PI * 2;
    const h = 10 + 58 * Math.abs(Math.sin(g * 5 + t * 5) * Math.sin(g * 3 - t * 3)) * (0.35 + v);
    pen.line([[x + Math.cos(g) * 306, y + Math.sin(g) * 306], [x + Math.cos(g) * (306 + h), y + Math.sin(g) * (306 + h)]], q % 8 ? "jarvis" : "#FFFFFF", 4, a * 0.85);
  }
}

/** @param {Pen} pen @param {number} t @param {number} a @param {Record<string, any>} draw @param {boolean} still */
function drawYes(pen, t, a, draw, still) {
  const x = middle[0];
  const y = 410;
  pen.swarm(x, y, 160 + 3 + 3 * Math.sin(t * 1.6), t, a, { c: "next", w: 0.15 });
  pen.arc(x, y, 232, 0, 6.3, "#FFFFFF", 3, a * 0.15);
  if (typeof draw.left === "number") {
    const left = Math.max(0, draw.left - (still ? 0 : sinceSeen(draw, t) / draw.over));
    if (left > 0) pen.arc(x, y, 232, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left, "next", 8, a);
  }
  if (draw.words === null) return;
  const [yes, no] = draw.words;
  const wide = pen.wide(yes, 62, 700);
  const noWide = pen.wide(no, 62, 700);
  const start = x - (wide + noWide + 96) / 2;
  pen.text(yes, start, 760, 62, "watch", a, "left", 700);
  pen.text("or", start + wide + 48, 764, 36, lookTheme.soft, a, "center", 500, true);
  pen.text(no, start + wide + 96, 760, 62, "bad", a, "left", 700);
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => draw.thing === "listening" || draw.thing === "talking" || (draw.thing === "thinking" && Array.isArray(draw.things)) || (draw.thing === "yes" && (draw.words === null || Array.isArray(draw.words))),
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    if (draw.thing === "listening") drawListening(pen, f.t, f.a, draw.quiet === true);
    else if (draw.thing === "thinking") drawThinking(pen, f.t, f.a, draw.things);
    else if (draw.thing === "talking") drawTalking(pen, f.t, f.a);
    else drawYes(pen, f.t, f.a, draw, f.still);
  },
  moves(f) {
    const draw = f.draw;
    if (draw?.thing === "listening") return draw.quiet === true ? [953, 203, 1547, 797] : [786, 36, 1714, 964];
    if (draw?.thing === "talking") return [710, 0, 1790, 1040];
    if (draw?.thing === "yes") return [860, 20, 1640, 800];
    if (draw?.thing !== "thinking") return null;
    const reach = Math.max(445, middle[0] - thingAt(0, Math.max(1, draw.things.length)) + 34);
    return [middle[0] - reach, 260, middle[0] + reach, 750];
  },
};
