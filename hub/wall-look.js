// @ts-check

/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look-pen.js").LookTab} LookTab */
/** @typedef {import("./wall-look-pen.js").LookBody} LookBody */
/** @typedef {{ tone: "bad" | "next", what: string, since: string, tab?: string, whole?: { what: string, since: string } }} LookNote */
/** @typedef {{ kind: "home", home: LookPage, notes: LookNote[], morning: LookPage | null, leave: LookPage | null, night: LookPage | null }} LookHome */
/** @typedef {"locked" | "ringing" | "page" | "talk" | "leave" | "morning" | "night" | "standby" | "home"} Moment */

export const lookScale = 2 / 3;
export const homeTabMs = 120_000;
export const captionMost = 70;
export const captionLine = 34;
export const captionPartMs = 4_500;
export const captionRoom = 540;
export const captionSize = 32;
export const changeMs = 1_300;
export const barWide = 1728;
export const stepKeptMs = 7 * 24 * 60 * 60 * 1000;
export const looks = ["old", "new"];
export const mostTabs = 41;
export const overKeptMs = 10_000;
const lookKey = "home-hub-wall-look";
const stepKey = "home-hub-wall-look-step";
const lastKey = "home-hub-wall-look-last";

/** @param {unknown} value @returns {value is Record<string, any>} */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @param {number} most @returns {value is string} */
function words(value, most) {
  return typeof value === "string" && value.length <= most;
}

/** @param {unknown} rows */
function isRows(rows) {
  return Array.isArray(rows) && rows.length <= 3 && rows.every((row) => Array.isArray(row) && row.length === 2 && words(row[0], 40) && words(row[1], 80));
}

/** @param {any} body */
function hasWords(body) {
  return isObject(body) && words(body.kick, 80) && words(body.big, 80) && words(body.sub, 400) && isRows(body.rows);
}

/** @param {unknown} body @returns {body is LookBody} */
export function isLookBody(body) {
  if (!hasWords(body)) return false;
  const one = /** @type {Record<string, any>} */ (body);
  if (!["ok", "empty", "failed", "off", "waiting"].includes(one.state) || !words(one.tone, 20) || (one.draw !== null && !isObject(one.draw))) return false;
  if (one.credit !== undefined && !words(one.credit, 200)) return false;
  return one.flip === undefined || (isObject(one.flip) && words(one.flip.on, 40) && words(one.flip.off, 40) && hasWords(one.flip.words));
}

/** @param {unknown} page @returns {page is LookPage} */
export function isLookPage(page) {
  if (!isObject(page) || page.kind !== "look" || !words(page.id, 20) || !words(page.title, 60) || !words(page.under, 120) || !["tabs", "toggle", "steps"].includes(page.bar) || !words(page.at, 40) || !words(page.opens, 20) || typeof page.guest !== "boolean") return false;
  return Array.isArray(page.tabs) && page.tabs.length <= mostTabs && page.tabs.every((tab) => isObject(tab) && words(tab.id, 20) && words(tab.name, 60) && (tab.chip === undefined || words(tab.chip, 12)) && (tab.of === undefined || words(tab.of, 20)) && (tab.body === null || isLookBody(tab.body)));
}

/** @param {unknown} home @returns {home is LookHome} */
export function isLookHome(home) {
  if (!isObject(home) || home.kind !== "home" || !isLookPage(home.home) || !Array.isArray(home.notes)) return false;
  if (!home.notes.every((note) => isObject(note) && (note.tone === "bad" || note.tone === "next") && words(note.what, 80) && words(note.since, 80) && (note.tab === undefined || words(note.tab, 20)) && (note.whole === undefined || (isObject(note.whole) && words(note.whole.what, 240) && words(note.whole.since, 240))))) return false;
  return [home.morning, home.leave, home.night].every((page) => page === null || isLookPage(page));
}

/**
 * @param {{ picture: unknown, asked: string, kept: string | null }} from
 * @returns {"old" | "new"}
 */
export function lookFor({ picture, asked, kept }) {
  const said = new URLSearchParams(asked).get("look");
  const pick = said !== null && looks.includes(said) ? said : kept !== null && looks.includes(kept) ? kept : isObject(picture) ? picture.look : "old";
  return pick === "new" ? "new" : "old";
}

/** @param {string} asked @param {Pick<Storage, "getItem" | "setItem" | "removeItem">} storage @returns {string | null} */
export function keptLook(asked, storage) {
  try {
    const said = new URLSearchParams(asked).get("look");
    if (said !== null && looks.includes(said)) storage.setItem(lookKey, said);
    if (said === "usual") storage.removeItem(lookKey);
    return storage.getItem(lookKey);
  } catch {
    return null;
  }
}

/** @param {() => Pick<Storage, "getItem">} storage @returns {{ look?: "new" }} */
export function lastLook(storage) {
  try {
    return storage().getItem(lastKey) === "new" ? { look: "new" } : {};
  } catch {
    return {};
  }
}

/** @param {() => Pick<Storage, "getItem" | "setItem" | "removeItem">} storage @param {unknown} picture */
export function keepLook(storage, picture) {
  try {
    const now = isObject(picture) && picture.look === "new";
    if (now === (lastLook(storage).look === "new")) return;
    if (now) storage().setItem(lastKey, "new");
    else storage().removeItem(lastKey);
  } catch {
    return;
  }
}

/** @param {Pick<Storage, "getItem">} storage @param {number} now @returns {number} */
export function keptStep(storage, now) {
  try {
    const kept = JSON.parse(storage.getItem(stepKey) ?? "null");
    return isObject(kept) && Number.isInteger(kept.step) && kept.step >= 0 && kept.step <= 3 && typeof kept.at === "number" && now - kept.at < stepKeptMs ? kept.step : 0;
  } catch {
    return 0;
  }
}

/** @param {Pick<Storage, "setItem">} storage @param {number} step @param {number} now */
export function keepStep(storage, step, now) {
  try {
    storage.setItem(stepKey, JSON.stringify({ step, at: now }));
  } catch {
    return;
  }
}

/** @param {unknown} activity @returns {boolean} */
export function talkingNow(activity) {
  return typeof activity === "string" && ["heard", "listening", "thinking", "looking", "speaking", "needs"].includes(activity);
}

/**
 * @param {{ locked: boolean, ringing: boolean, opened: boolean, activity: unknown, showing: boolean, morning: boolean, leave: boolean, resting: boolean, bedtime: boolean, guest: boolean }} now
 * @returns {Moment}
 */
export function momentOf(now) {
  if (now.locked) return "locked";
  if (now.ringing) return "ringing";
  if (now.opened) return "page";
  if (now.leave && !now.bedtime && !now.guest) return "leave";
  if (talkingNow(now.activity) || now.showing) return "talk";
  if (now.morning && !now.guest) return "morning";
  if (now.bedtime) return "night";
  if (now.resting) return "standby";
  return "home";
}

/** @param {LookPage} page @returns {string} */
export function leaveKeyOf(page) {
  const way = page.tabs.find((tab) => tab.id === "theway")?.body?.draw;
  if (isObject(way) && typeof way.name === "string" && typeof way.time === "string") return `${String(way.end)}/${way.end === "train" ? "" : way.name}/${way.time}`;
  return `${page.id}/${page.tabs[0]?.body?.kick ?? ""}`;
}

/** @param {{ yaw: number, pitch: number, zoom: number }} turn @returns {{ yaw: number, pitch: number, zoom: number } | null} */
export function heldTurn({ yaw, pitch, zoom }) {
  const near = Math.min(3, Math.max(1, zoom));
  return yaw === 0 && pitch === 0 && near === 1 ? null : { yaw, pitch, zoom: near };
}

/**
 * @param {{ text: string, due: string, from: string, timer?: unknown }[]} timers
 * @param {number} now
 * @param {boolean} hidden
 * @returns {{ text: string, due: string, from: string } | null}
 */
export function soonTimer(timers, now, hidden) {
  const running = timers.filter((one) => one.timer === true && Date.parse(one.due) > now - overKeptMs).sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
  const first = running[0];
  return first === undefined ? null : { text: hidden || first.text.trim() === "" ? "Timer" : first.text, due: first.due, from: first.from };
}

/**
 * @param {LookHome | null} home
 * @param {{ day: string, clock: string, city: boolean, night: boolean }} now
 * @returns {LookPage}
 */
export function standbyPage(home, { day, clock, city, night }) {
  const first = home === null ? null : tabOf(home.home, null);
  const words = first?.body ?? null;
  const live = words !== null && words.state === "ok" && !night;
  return {
    kind: "look",
    id: "standby",
    title: night ? "Goodnight" : "Home Hub",
    under: day,
    bar: "tabs",
    at: "",
    opens: "standby",
    guest: false,
    tabs: [{ id: "standby", name: "Resting", body: { kick: live ? words.kick : "", big: live ? words.big : "", sub: live && first?.id === "train" ? words.sub : "", rows: [], state: "ok", tone: live ? words.tone : "soft", draw: { clock, city } } }],
  };
}

/** @param {LookPage} page @returns {LookTab[]} */
export function barTabs(page) {
  return page.tabs.filter((tab) => tab.of === undefined);
}

/**
 * @param {LookPage} page
 * @param {string | null} picked
 * @returns {LookTab | null}
 */
export function tabOf(page, picked) {
  return page.tabs.find((tab) => tab.id === picked) ?? page.tabs.find((tab) => tab.id === page.opens) ?? page.tabs[0] ?? null;
}

/**
 * @param {LookPage} page
 * @param {string} tab
 * @param {1 | -1} way
 * @returns {string | null}
 */
export function tabBeside(page, tab, way) {
  const bar = barTabs(page);
  const here = page.tabs.find((one) => one.id === tab);
  const at = bar.findIndex((one) => one.id === (here?.of ?? tab));
  return at === -1 ? (bar[0]?.id ?? null) : (bar[at + way]?.id ?? null);
}

/**
 * @param {{ tab: string, at: number } | null} mine
 * @param {{ tab: string, at: number } | null} hub
 * @param {number} now
 * @returns {string | null}
 */
export function homeTabNow(mine, hub, now) {
  const live = [mine, hub].filter((one) => one !== null && now - one.at < homeTabMs);
  live.sort((a, b) => /** @type {{ at: number }} */ (b).at - /** @type {{ at: number }} */ (a).at);
  return live[0]?.tab ?? null;
}

/**
 * @typedef {{ x: number, w: number, chip: number, label: number, num: boolean, on: boolean }} BarStep
 * @param {number} n
 * @param {number} i
 * @param {number} [W]
 * @returns {BarStep[]}
 */
export function fit(n, i, W = barWide) {
  const eq = W / n;
  if (eq >= 184) return Array.from({ length: n }, (_, j) => ({ x: eq * (j + 0.5), w: eq, chip: eq >= 230 ? 60 : 54, label: eq >= 270 ? 34 : eq >= 215 ? 30 : 28, num: true, on: j === i }));
  const want = [320, 200, 200];
  const near = [0, 1, 2].filter((d) => d < 2 || n < 15);
  const has = (/** @type {number} */ d) => (i - d >= 0 ? 1 : 0) + (d > 0 && i + d < n ? 1 : 0);
  const used = near.reduce((sum, d) => sum + want[d] * has(d), 0);
  const left = n - near.reduce((sum, d) => sum + has(d), 0);
  const rest = left > 0 ? (W - used) / left : 0;
  const stretch = left > 0 ? 1 : W / used;
  let x = 0;
  return Array.from({ length: n }, (_, j) => {
    const d = Math.abs(j - i);
    const named = near.includes(d);
    const w = named ? want[d] * stretch : rest;
    const chip = d === 0 ? 62 : named ? 50 : Math.max(14, Math.min(46, rest - 12));
    x += w;
    return { x: x - w / 2, w, chip, label: d === 0 ? 34 : named ? 26 : 0, num: chip >= 38, on: d === 0 };
  });
}

/** @param {string} words @returns {number} */
const captionLines = (words) => linesIn(words, captionSize, captionRoom, bodyWide, bodySpace);

/** @param {string} words @param {number} most @param {boolean} said @returns {boolean} */
function captionFits(words, most, said) {
  return words.length <= most && captionLines(said ? `“${words}”` : words) <= (most > captionLine ? 2 : 1);
}

/** @param {string} hint @param {boolean} alone @returns {string} */
export function hintNow(hint, alone) {
  const answers = hint.split(/(?<=”) or (?=“)/);
  while (answers.length > 1 && captionLines(answers.join(" or ")) > (alone ? 3 : 2)) answers.pop();
  return answers.join(" or ");
}

/** @param {string} word @param {number} most @param {boolean} said @returns {string[]} */
function pieces(word, most, said) {
  if (captionFits(word, most, said)) return [word];
  const wide = captionRoom * (most > captionLine ? 1.8 : 0.9);
  /** @type {string[]} */
  const out = [""];
  for (const letter of word) {
    const last = out[out.length - 1];
    if (last !== "" && (last.length + letter.length > most || bodyWide(last + letter) * captionSize > wide)) out.push(letter);
    else out[out.length - 1] += letter;
  }
  return out;
}

/** @param {string} text @param {(word: string) => string[]} pieces @param {(words: string) => boolean} fits @returns {string[]} */
function inTurns(text, pieces, fits) {
  /** @type {string[]} */
  const out = [];
  let line = "";
  for (const word of text.trim().split(/[ \t\n]+/).flatMap(pieces)) {
    const next = line === "" ? word : `${line} ${word}`;
    if (fits(next) || line === "") {
      line = next;
      continue;
    }
    out.push(line);
    line = word;
  }
  if (line !== "") out.push(line);
  return out;
}

/** @param {string} text @param {number} [most] @param {boolean} [said] @returns {string[]} */
export function captionParts(text, most = captionMost, said = false) {
  return inTurns(text, (word) => pieces(word, most, said), (words) => captionFits(words, most, said));
}

/** @param {string} text @param {number} most @returns {string[]} */
function lettersOf(text, most) {
  const cut = (/** @type {string} */ word) => {
    const letters = Array.from(word);
    return letters.length <= most ? [word] : Array.from({ length: Math.ceil(letters.length / most) }, (_, i) => letters.slice(i * most, (i + 1) * most).join(""));
  };
  return inTurns(text, cut, (words) => words.length <= most);
}

/** @param {string} text @param {number} most @returns {string[]} */
export function evenParts(text, most) {
  const parts = lettersOf(text, most);
  for (let size = Math.ceil(text.length / Math.max(1, parts.length)); size < most; size++) {
    const even = lettersOf(text, size);
    if (even.length <= parts.length) return even;
  }
  return parts;
}

/** @param {string} text @param {number} ageMs @param {number} [most] @param {boolean} [said] @returns {string} */
export function captionNow(text, ageMs, most = captionMost, said = false) {
  const parts = captionParts(text, most, said);
  return parts[Math.min(parts.length - 1, Math.max(0, Math.floor(ageMs / captionPartMs)))] ?? "";
}

export const bigRoom = 460;
const bigLeast = 34;
/** @type {[number, string][]} */
const letterWidths = [[0.3, "’'.,:;l!iI|j\u00a0"], [0.44, "()1frt-‑“”"], [0.54, "z7/xvs"], [0.6, "acehknoquybdgp234ZFJTL?+−"], [0.71, "BGRDHNOQU…w"], [0.89, "MmW%@"]];

/** @param {string} word @returns {number} */
export function wordWide(word) {
  return Array.from(word).reduce((sum, letter) => sum + (letterWidths.find(([, letters]) => letters.includes(letter))?.[0] ?? (letter.charCodeAt(0) > 0x2e80 ? 1.05 : 0.66)), 0);
}

const bodyWidths = new Map("026‘’ 027',.:; 030l 031! 032Ii 033j 037/ 038()f 039° 042r 0431t 045\" 046“” 050z 051- 052– 055Ls 056?Fy 057v 058ax 059+7 060ETk 061c 0623e 06325£ 064Ju 06548PZhn 066Y 06769 068Sgo 069B 070#&bdpq 071KRX€ 072V 0750 077A 079DU 080C 081H 083G 086N 087%OQ 088w 091— 094M 098m 105W 113@".split(" ").flatMap((one) => Array.from(one.slice(3)).map((letter) => /** @type {[string, number]} */ ([letter, Number(one.slice(0, 3)) / 100]))));
const bodySpace = 0.223;

/** @param {string} word @returns {number} */
export function bodyWide(word) {
  return Array.from(word).reduce((sum, letter) => sum + (bodyWidths.get(letter) ?? bodyWidths.get(letter.normalize("NFD")[0]) ?? (letter.charCodeAt(0) > 0x2e80 ? 1.4 : 1)), 0);
}

/** @template {{ notes: unknown[], caption: { text: string, colour: string, hint?: string | null, asks?: boolean } | null }} T @param {T | undefined} was @param {T} now @returns {boolean} */
export function sameFrame(was, now) {
  if (was === undefined || was.notes.length !== now.notes.length || (was.caption === null) !== (now.caption === null)) return false;
  if (!was.notes.every((note, i) => note === now.notes[i])) return false;
  if (was.caption !== null && now.caption !== null && (was.caption.text !== now.caption.text || was.caption.colour !== now.caption.colour || was.caption.hint !== now.caption.hint || was.caption.asks !== now.caption.asks)) return false;
  return [...new Set([...Object.keys(was), ...Object.keys(now)])].every((key) => key === "notes" || key === "caption" || /** @type {any} */ (was)[key] === /** @type {any} */ (now)[key]);
}

/** @param {string} big @returns {number} */
export function bigSize(big) {
  const widest = Math.max(0.01, ...big.split(/[ \t\n]+|(?<=-)/).map(wordWide));
  return Math.max(bigLeast, Math.min(big.length > 34 ? 52 : big.length > 24 ? 64 : 80, Math.floor(bigRoom / widest)));
}

/** @param {string} sub @returns {number} */
export function subSize(sub) {
  return sub.length > 180 ? 28 : sub.length > 120 ? 30 : 33;
}

/** @param {string} words @param {number} size @param {number} room @param {(word: string) => number} [widthOf] @param {number} [space] @returns {number} */
export function linesIn(words, size, room, widthOf = wordWide, space = 0.3) {
  let lines = words.trim() === "" ? 0 : 1;
  let wide = 0;
  for (const word of words.split(/[ \t\n]+/)) {
    const next = widthOf(word) * size;
    if (wide > 0 && wide + size * space + next > room) {
      lines++;
      wide = next;
    } else wide += (wide > 0 ? size * space : 0) + next;
    for (; room > 0 && wide > room; wide -= room) lines++;
  }
  return lines;
}

const bodyWider = 1.08;
export const panelRoom = { tabs: 724, steps: 696 };
export const askWide = 540;
export const askLines = 5;
const askSize = 28;
const askLetters = 33;

/** @param {string} text @param {number} ageMs @param {string | null} [hint] @returns {string} */
export function askNow(text, ageMs, hint = null) {
  const lines = Math.max(1, Math.min(3, askLines - linesIn(hint ?? "", askSize * bodyWider, askWide)));
  return turnOf(evenParts(text, askLetters * lines), ageMs, captionPartMs);
}

/** @param {string[]} parts @param {number} ageMs @param {number} partMs @returns {string} */
export function turnOf(parts, ageMs, partMs) {
  return parts[Math.max(0, Math.floor(ageMs / partMs)) % Math.max(1, parts.length)] ?? "";
}

/**
 * @param {import("./wall-look-pen.js").LookWords} words
 * @param {[string, string][] | null} rows
 * @param {{ steps: boolean, button: boolean }} on
 * @returns {{ big: number, sub: number, tight: boolean }}
 */
export function panelSizes(words, rows, { steps, button }) {
  const big = bigSize(words.big), sub = subSize(words.sub);
  if (rows === null) return { big, sub, tight: false };
  const high = panelHigh(words, rows, button, big, sub);
  return high <= (steps ? panelRoom.steps : panelRoom.tabs) ? { big, sub, tight: false } : { big: Math.min(big, 62), sub: Math.min(sub, 30), tight: true };
}

/**
 * @param {import("./wall-look-pen.js").LookWords} words
 * @param {[string, string][] | null} rows
 * @param {boolean} button
 * @param {number} big
 * @param {number} sub
 * @returns {number}
 */
function panelHigh(words, rows, button, big, sub) {
  const listed = rows === null ? 0 : rows.reduce((sum, [name, value]) => sum + 16 + 39 * Math.max(1, linesIn(value, 31, bigRoom - 18 - wordWide(name) * 28)), 20);
  return 60 + linesIn(words.kick, 36, bigRoom) * 44 + 10 + linesIn(words.big, big, bigRoom) * big * 1.03 + 10 + linesIn(words.sub, sub * bodyWider, bigRoom) * sub * 1.34 + listed + (button ? 88 : 0);
}

export const noteLong = 80;
export const notePart = 58;
export const notePartMs = 6_000;
const noteGap = 14;
const noteWide = 436;

/** @param {{ what: string, since: string }} note @returns {number} */
function noteHigh({ what, since }) {
  const long = what.length > noteLong;
  return Math.max(92, 27 + linesIn(what, long ? 28 : 34, noteWide) * (long ? 32 : 39) + linesIn(since, 28 * bodyWider, noteWide) * 35);
}

/** @param {string} text @param {number} now @returns {string} */
function notePartNow(text, now) {
  const parts = evenParts(text, notePart);
  const at = Math.floor(now / notePartMs) % Math.max(1, parts.length);
  return parts.length < 2 ? text : at === parts.length - 1 ? parts[at] : `${parts[at]}…`;
}

/**
 * @param {LookNote[]} notes
 * @param {{ words: import("./wall-look-pen.js").LookWords, rows: [string, string][] | null, steps: boolean, button: boolean }} panel
 * @param {number} now
 * @returns {LookNote[]}
 */
export function notesNow(notes, { words, rows, steps, button }, now) {
  if (!notes.some((note) => note.whole !== undefined)) return notes;
  const { big, sub } = panelSizes(words, rows, { steps, button });
  const room = (steps ? panelRoom.steps : panelRoom.tabs) - panelHigh(words, rows, button, big, sub) - noteGap;
  const whole = notes.map((note) => ({ ...note, ...(note.whole ?? {}) }));
  const turns = notes.map((note) => (note.whole === undefined ? note : { ...note, what: notePartNow(note.whole.what, now), since: notePartNow(note.whole.since, now) }));
  const most = notes.map((note) => (note.whole === undefined ? note : { what: "x".repeat(notePart), since: note.whole.since.length > notePart ? "x".repeat(notePart) : note.whole.since }));
  const fits = (/** @type {{ what: string, since: string }[]} */ list) => list.reduce((sum, note) => sum + noteHigh(note), noteGap * (list.length - 1)) <= room;
  const [one, two] = notes.length > 1 ? [whole[0], most[1]] : [whole[0], null];
  if (fits(whole)) return whole;
  if (two !== null && fits([one, two])) return [whole[0], turns[1]];
  if (fits(most) || !fits([whole[0]])) return turns;
  return [whole[0], ...turns.slice(1)];
}

/**
 * @typedef {{ kind: "tab" | "spot" | "more" | "place" | "page" | "mail", key: string, box: { left: number, top: number, width: number, height: number } }} LookTarget
 * @param {import("./wall-look-pen.js").LookSpot[]} spots
 * @returns {LookTarget[]}
 */
export function spotTargets(spots) {
  return spots.map((spot) => ({ kind: /** @type {const} */ ("spot"), key: spot.key, box: { left: spot.box[0] * lookScale, top: spot.box[1] * lookScale, width: (spot.box[2] - spot.box[0]) * lookScale, height: (spot.box[3] - spot.box[1]) * lookScale } }));
}

/**
 * @typedef {{ step: number, frames: number, cost: number, gap: number, slow: number }} Pace
 * @returns {Pace}
 */
export function startPace(step = 0, slow = 0) {
  return { step, frames: 0, cost: 0, gap: 0, slow };
}

export const paceLooked = 24;
export const paceLookedChanging = 10;
export const slowInARow = 2;
const slowGap = 120;

/**
 * @param {Pace} pace
 * @param {{ cost: number, gap: number, changing: boolean }} frame
 * @returns {{ pace: Pace, stepped: boolean }}
 */
export function paceAfter(pace, { cost, gap, changing }) {
  const slowCost = changing ? 55 : 40;
  const next = { ...pace, frames: pace.frames + 1, cost: pace.cost + Math.min(cost, slowCost * 2), gap: pace.gap + Math.min(gap, slowGap * 2) };
  if (next.frames < (changing ? paceLookedChanging : paceLooked)) return { pace: next, stepped: false };
  const slow = next.cost / next.frames > slowCost || next.gap / next.frames > slowGap;
  if (!slow || pace.step >= 3) return { pace: startPace(pace.step), stepped: false };
  if (pace.slow + 1 < slowInARow) return { pace: startPace(pace.step, pace.slow + 1), stepped: false };
  return { pace: startPace(pace.step + 1), stepped: true };
}
