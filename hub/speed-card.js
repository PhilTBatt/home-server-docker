// @ts-check
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { framesIn, padsSeen, straightAfter } from "./wall-speed.js";
import { aimOf, endWords, isSpeedNow, middleOf, pageRows, runRows, shortWords, speedFrom, swipesOf, whenWords } from "./speed-check.js";

/** @typedef {import("./speed-check.js").SpeedNow} SpeedNow */
/** @typedef {import("./speed-check.js").SpeedRow} SpeedRow */
/** @typedef {import("./speed-check.js").SpeedRun} SpeedRun */
/** @typedef {import("./speed-check.js").Spot} Spot */
/** @typedef {{ id: string, screens: number, tapTimes: number[], frames: number[], pings: number[], misses: Spot[], swipes: { went: Spot, want: Spot }[], presses: { n: number, startMs: number, backMs: number }[], pads: number | null }} Game */

export const speedPath = "/api/diagnostics/speed";
export const tapsWanted = 8;
export const pressesWanted = 5;
export const followEveryMs = 2_000;
const pingsWanted = 5;
const mostPresses = 10;
const mostMs = 60_000;
/** @type {[number, number][]} */
const rings = [[0.5, 0.5], [0.14, 0.16], [0.86, 0.84], [0.84, 0.18], [0.16, 0.82], [0.5, 0.14], [0.3, 0.6], [0.72, 0.42]];
/** @type {{ from: [number, number], to: [number, number], words: string }[]} */
const lines = [{ from: [0.14, 0.5], to: [0.86, 0.5], words: "Swipe along the line, left to right." }, { from: [0.5, 0.86], to: [0.5, 0.14], words: "Now up the line, bottom to top." }];
const askMostMs = 15_000;
const noAnswer = "Couldn't reach the hub. Try again in a moment.";
const stoppedSays = "Stopped before it was finished, so nothing was kept.";
export const lostSays = "The check ended before it was finished, so there are no new numbers. Run it again.";
export const doneSays = "Done. The numbers are on the card.";

/** @param {string} id @returns {HTMLElement} */
function part(id) {
  return /** @type {HTMLElement} */ (document.getElementById(id));
}

/** @param {SpeedRow} row @returns {HTMLElement} */
function rowOf({ name, words }) {
  const item = document.createElement("li");
  item.className = "row";
  const box = document.createElement("div");
  box.className = "row-words";
  const title = document.createElement("span");
  title.textContent = name;
  const under = document.createElement("span");
  under.className = "row-sub";
  under.textContent = words;
  box.append(title, under);
  item.append(box);
  return item;
}

/** @param {number} ms @returns {number} */
const whole = (ms) => Math.min(mostMs, Math.max(0, Math.round(ms)));

/**
 * @param {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }} sheets
 */
export function createSpeedCard(sheets) {
  const start = /** @type {HTMLButtonElement} */ (part("speed-start"));
  const line = part("speed-line");
  const sheet = /** @type {HTMLDialogElement} */ (part("speed-sheet"));
  const say = part("speed-say");
  const area = part("speed-area");
  const ring = part("speed-ring");
  const track = part("speed-track");
  const go = /** @type {HTMLButtonElement} */ (part("speed-go"));
  const next = /** @type {HTMLButtonElement} */ (part("speed-next"));
  /** @type {Game | null} */
  let game = null;
  /** @type {SpeedNow | null} */
  let running = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let follow = null;
  /** @type {{ at: number, spot: Spot } | null} */
  let down = null;
  let step = 0;
  /** @type {{ last: string | null } | null} */
  let before = null;
  /** @type {SpeedRun | null} */
  let newest = null;

  /** @param {string} path @param {object} [body] @returns {Promise<{ status: number, body: any }>} */
  const ask = async (path, body) => {
    try {
      const reply = await fetch(`${speedPath}${path}`, body === undefined ? { cache: "no-store", signal: within(askMostMs) } : { method: "POST", signal: within(askMostMs), headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return { status: reply.status, body: await reply.json().catch(() => null) };
    } catch {
      return { status: 0, body: null };
    }
  };

  /** @param {{ status: number, body: any }} reply @returns {string} */
  const wentWrong = (reply) => (typeof reply.body?.error === "string" ? `${reply.body.error}.` : noAnswer);

  /** @param {Element} element @param {[number, number]} at */
  const put = (element, at) => {
    /** @type {HTMLElement} */ (element).style.left = `${at[0] * 100}%`;
    /** @type {HTMLElement} */ (element).style.top = `${at[1] * 100}%`;
  };

  /** @param {Game} mine */
  const loop = (mine) => {
    if (game !== mine) return;
    mine.frames.push(performance.now());
    const seen = padsSeen(navigator);
    if (seen !== null) mine.pads = Math.max(mine.pads ?? 0, seen);
    requestAnimationFrame(() => loop(mine));
  };

  const showStep = () => {
    if (game === null) return;
    const taps = step < tapsWanted;
    const swipe = lines[step - tapsWanted];
    ring.hidden = !taps;
    track.hidden = swipe === undefined;
    area.hidden = !taps && swipe === undefined;
    if (taps) {
      put(ring, rings[step % rings.length]);
      say.textContent = `Tap the dot in the middle of each ring: ${step + 1} of ${tapsWanted}.`;
    } else if (swipe !== undefined) {
      track.classList.toggle("speed-up", swipe.from[0] === swipe.to[0]);
      say.textContent = swipe.words;
    } else void ready();
  };

  const showPresses = () => {
    if (game === null) return;
    const pad = running?.presses.pad ?? 0;
    say.textContent = `Now the wall. Look at it and tap the button below ${pressesWanted} times (${Math.min(pressesWanted, game.presses.length)} so far). If your controller's on, press up or down on it a few times too${pad === 0 ? "." : ` (${pad} so far).`}`;
    next.disabled = game.presses.length < pressesWanted;
  };

  const ready = async () => {
    const mine = game;
    if (mine === null) return;
    const seen = await ask("");
    if (game !== mine) return;
    running = isSpeedNow(seen.body?.running) ? seen.body.running : null;
    mine.screens = running?.screens ?? 0;
    if (running === null) return over("The check ended before it was finished. Start it again.");
    if (mine.screens === 0) return void finish();
    go.hidden = false;
    next.hidden = false;
    showPresses();
    followPads(mine);
  };

  /** @param {Game} mine */
  const followPads = (mine) => {
    follow = setTimeout(async () => {
      if (game !== mine || go.hidden) return;
      const seen = await ask("");
      if (game !== mine || go.hidden) return;
      if (isSpeedNow(seen.body?.running)) running = seen.body.running;
      showPresses();
      followPads(mine);
    }, followEveryMs);
  };

  /** @returns {object} */
  const numbers = () => {
    const mine = /** @type {Game} */ (game);
    const tap = middleOf(mine.tapTimes);
    const ping = middleOf(mine.pings);
    return { wide: Math.max(1, Math.round(window.innerWidth)), tall: Math.max(1, Math.round(window.innerHeight)), ...framesIn(mine.frames), tapMs: tap === null ? null : whole(tap), pingMs: ping === null ? null : whole(ping), secure: window.isSecureContext === true, pads: mine.pads, taps: aimOf(mine.misses), swipes: swipesOf(mine.swipes) };
  };

  const finish = async () => {
    const mine = game;
    if (mine === null) return;
    const phone = numbers();
    game = null;
    go.hidden = true;
    next.hidden = true;
    area.hidden = true;
    const reply = await ask("/phone", { id: mine.id, phone, presses: mine.presses });
    if (reply.status !== 200 || !isSpeedNow(reply.body)) return over(wentWrong(reply));
    if (mine.screens === 0) {
      over("Done. No screen has the wall open, so only this phone was checked. Open the wall on your TV and run it again for the rest.");
      return void load();
    }
    running = reply.body;
    showPages();
    watch();
  };

  const endSays = () => {
    if (before === null || newest === null || newest.at === before.last) return lostSays;
    const how = endWords(newest);
    return how === "" ? doneSays : `${how} What was measured is on the card.`;
  };

  const showPages = () => {
    const words = running === null ? "" : running.stage === "pages" ? `The wall's going through its pages: ${running.page} of ${running.of}. You can close this and it'll carry on.` : "The wall's sending its numbers.";
    say.textContent = words;
    line.textContent = words;
  };

  const watch = () => {
    if (follow !== null) clearTimeout(follow);
    follow = setTimeout(async () => {
      follow = null;
      const read = await load();
      if (read === false || running !== null) return watch();
      over(endSays());
    }, followEveryMs);
  };

  /** @param {string} words */
  const over = (words) => {
    if (follow !== null) clearTimeout(follow);
    follow = null;
    game = null;
    running = null;
    before = null;
    go.hidden = true;
    next.hidden = true;
    area.hidden = true;
    say.textContent = words;
    line.textContent = sheet.open ? "" : words;
    start.disabled = false;
  };

  const begin = async () => {
    start.disabled = true;
    before = { last: newest?.at ?? null };
    step = 0;
    down = null;
    say.textContent = "Starting...";
    for (const one of [area, go, next]) one.hidden = true;
    sheets.open(sheet, start);
    const reply = await ask("", {});
    if (reply.status !== 200 || !isSpeedNow(reply.body)) return over(wentWrong(reply));
    if (!sheet.open) {
      over(stoppedSays);
      return void ask("/stop", { id: reply.body.id });
    }
    const mine = { id: reply.body.id, screens: 0, tapTimes: [], frames: [], pings: [], misses: [], swipes: [], presses: [], pads: padsSeen(navigator) };
    game = mine;
    requestAnimationFrame(() => loop(mine));
    showStep();
    await timePings(mine);
  };

  /** @param {Game} mine */
  const timePings = async (mine) => {
    for (let i = 0; i < pingsWanted && game === mine; i++) {
      const from = performance.now();
      const reply = await fetch("/api/health", { cache: "no-store" }).catch(() => null);
      if (reply?.ok) mine.pings.push(performance.now() - from);
    }
  };

  /** @param {Game} mine @param {number} at */
  const timeTap = (mine, at) => {
    requestAnimationFrame(() => {
      straightAfter(() => void mine.tapTimes.push(Math.max(0, performance.now() - at)));
    });
  };

  area.addEventListener("pointerdown", (event) => {
    const one = /** @type {PointerEvent} */ (event);
    if (game === null || !one.isPrimary) return;
    event.preventDefault();
    const spot = { x: one.clientX, y: one.clientY };
    if (step >= tapsWanted) {
      down = { at: one.timeStamp, spot };
      area.setPointerCapture?.(one.pointerId);
      return;
    }
    const box = ring.getBoundingClientRect();
    game.misses.push({ x: spot.x - (box.left + box.width / 2), y: spot.y - (box.top + box.height / 2) });
    timeTap(game, one.timeStamp);
    step += 1;
    showStep();
  });
  area.addEventListener("pointerup", (event) => {
    const one = /** @type {PointerEvent} */ (event);
    const swipe = lines[step - tapsWanted];
    if (game === null || down === null || swipe === undefined) return;
    const went = { x: one.clientX - down.spot.x, y: one.clientY - down.spot.y };
    down = null;
    if (Math.hypot(went.x, went.y) < 40) {
      say.textContent = `${swipe.words} A little longer this time.`;
      return;
    }
    game.swipes.push({ went, want: { x: swipe.to[0] - swipe.from[0], y: swipe.to[1] - swipe.from[1] } });
    step += 1;
    showStep();
  });
  area.addEventListener("pointercancel", () => {
    down = null;
  });
  go.addEventListener("click", async (event) => {
    const mine = game;
    if (mine === null || mine.presses.length >= mostPresses) return;
    const from = performance.now();
    const startMs = event.timeStamp > 0 && event.timeStamp <= from ? from - event.timeStamp : 0;
    const reply = await ask("/press", { id: mine.id });
    if (game !== mine) return;
    if (reply.status !== 200 || typeof reply.body?.n !== "number") return over(wentWrong(reply));
    mine.presses.push({ n: reply.body.n, startMs: whole(startMs), backMs: whole(performance.now() - from) });
    showPresses();
  });
  next.addEventListener("click", () => void finish());
  start.addEventListener("click", () => void begin());
  sheet.addEventListener("close", () => {
    if (game === null) return;
    const { id } = game;
    over(stoppedSays);
    void ask("/stop", { id });
  });

  /** @param {SpeedRun[]} runs @param {Record<string, string>} titles */
  const show = (runs, titles) => {
    const [last, ...earlier] = runs;
    newest = last ?? null;
    part("speed-last").hidden = last === undefined;
    part("speed-when").textContent = last === undefined ? "It hasn't been run yet." : `Last run ${whenWords(last)}.${endWords(last) === "" ? "" : ` ${endWords(last)}`}`;
    part("speed-last").replaceChildren(...(last === undefined ? [] : runRows(last, titles).map(rowOf)));
    const pages = last === undefined ? [] : pageRows(last, titles);
    part("speed-pages").hidden = pages.length === 0;
    part("speed-pages-list").replaceChildren(...pages.map(rowOf));
    part("speed-before").hidden = earlier.length === 0;
    part("speed-before-list").replaceChildren(...earlier.map((run) => rowOf({ name: whenWords(run), words: shortWords(run) })));
  };

  /** @returns {Promise<boolean>} */
  const load = async () => {
    const reply = await ask("");
    const view = reply.status === 200 ? speedFrom(reply.body) : null;
    if (view === null) {
      sayLoad(line, reply.status === 200 ? "Couldn't read the hub's reply." : "Couldn't read the speed checks.");
      if (newest === null) part("speed-when").textContent = "Couldn't read the speed checks.";
      return false;
    }
    clearLoad(line);
    if (game === null) {
      const was = running;
      running = view.running;
      if (running !== null && running.stage !== "phone") {
        start.disabled = true;
        before ??= { last: view.runs[0]?.at ?? null };
        showPages();
        if (follow === null) watch();
      } else if (was !== null || follow === null) {
        start.disabled = false;
        if (was !== null) line.textContent = "";
      }
    }
    show(view.runs, view.titles);
    return true;
  };

  return { load, busy: () => game !== null };
}
