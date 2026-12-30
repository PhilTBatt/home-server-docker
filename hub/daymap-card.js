// @ts-check
import { anchorOf, bandsView, labelSides, clockText, dayLine, doingAt, endOf, hoursView, livePlay, positionAt, readDayMap, rewound, scrubbedTo, setSpeed, smoothPath, splitTrail, statsOf, stepPlay } from "./wall-daymap.js";

export const cardFrameMs = 66;
export const cardEveryMs = 60_000;
const svgSpace = "http://www.w3.org/2000/svg";

/**
 * @typedef {import("./wall-daymap.js").DayMapPage} DayMapPage
 * @typedef {import("./wall-daymap.js").Play} Play
 * @typedef {{ page: DayMapPage | null, play: Play | null, day: "today" | "yesterday", at: number, frame: number, on: boolean | null }} CardState
 */

/**
 * @param {Play | null} play
 * @returns {string}
 */
export function playingWord(play) {
  if (play === null) return "";
  return play.playing ? String(play.speed) : "";
}

/**
 * @param {"today" | "yesterday"} day
 * @returns {string}
 */
export function dayMapAddress(day) {
  return `/api/daymap?day=${day}`;
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {Record<string, string | number>} attributes
 * @returns {SVGElement}
 */
function drawn(tag, className, attributes) {
  const one = /** @type {SVGElement} */ (document.createElementNS(svgSpace, tag));
  if (className !== "") one.setAttribute("class", className);
  for (const [name, value] of Object.entries(attributes)) one.setAttribute(name, String(value));
  return one;
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @param {import("./wall-daymap.js").DayStop[]} stops
 * @returns {("above" | "below" | null)[]}
 */
export function cardNames(stops) {
  /** @type {{ name: string, x: number, y: number }[]} */
  const written = [];
  const kept = stops.map((stop) => {
    const { name, x, y } = stop;
    if (x === null || y === null) return stop;
    if (written.some((one) => one.name === name && Math.abs(one.x - x) < 260 && Math.abs(one.y - y) < 120)) return { ...stop, x: null };
    written.push({ name, x, y });
    return stop;
  });
  return labelSides(kept).map((side, index) => (kept[index].x === null ? null : side));
}

const dayNames = { today: "Today", yesterday: "Yesterday" };

/**
 * @param {ReturnType<typeof import("./sheets.js").createSheets>} sheets
 */
export function createDayMapCard(sheets) {
  const box = byId("daymap-card");
  const scrub = /** @type {HTMLInputElement} */ (byId("daymap-scrub"));
  /** @type {CardState} */
  const state = { page: null, play: null, day: "today", at: 0, frame: 0, on: null };

  const stop = () => {
    if (state.frame !== 0) clearTimeout(state.frame);
    state.frame = 0;
  };

  /**
   * @param {DayMapPage} page
   * @param {number} t
   */
  const drawAt = (page, t) => {
    const split = splitTrail(page.drawing, t);
    /**
     * @param {string} id
     * @param {import("./wall-daymap.js").Spot[][]} runs
     * @param {string} className
     */
    const paths = (id, runs, className) => byId(id).replaceChildren(...runs.map((spots) => drawn("path", className, { d: smoothPath(spots) })));
    paths("daymap-ghost", split.ghost, "daymap-ghost-line");
    paths("daymap-walk", split.walk, "daymap-walk-line");
    paths("daymap-sleepers", split.ride, "daymap-sleeper-line");
    paths("daymap-ride", split.ride, "daymap-ride-line");
    const spot = positionAt(page.drawing, t);
    const dot = byId("daymap-dot");
    dot.classList.toggle("daymap-dot-off", spot === null);
    if (spot !== null) dot.setAttribute("transform", `translate(${Math.round(spot.x)} ${Math.round(spot.y)})`);
    for (const one of byId("daymap-stops").children) one.classList.toggle("daymap-stop-lit", Number(one.getAttribute("data-from")) <= t);
    for (const one of [...byId("daymap-where").children, ...byId("daymap-did").children]) one.classList.toggle("daymap-band-lit", Number(one.getAttribute("data-from")) <= t);
    scrub.value = String(Math.round(t));
    byId("daymap-doing").textContent = `${clockText(t, page.length)} · ${doingAt(page, t).text || "Nothing recorded"}`;
    const word = playingWord(state.play);
    for (const button of box.querySelectorAll(".daymap-play")) {
      const on = button.getAttribute("data-play") === word;
      button.classList.toggle("daymap-play-on", on);
      button.setAttribute("aria-pressed", String(on));
    }
  };

  const tick = () => {
    state.frame = 0;
    const page = state.page;
    if (page === null || state.play === null || box.hidden || document.hidden) return;
    state.play = stepPlay(state.play, page, Date.now());
    drawAt(page, state.play.t);
    if (state.play.playing) state.frame = Number(setTimeout(tick, state.play.speed === 1 ? 1000 : cardFrameMs));
  };

  const run = () => {
    stop();
    tick();
  };

  /**
   * @param {string} text
   */
  const blank = (text) => {
    state.page = null;
    stop();
    box.classList.add("daymap-guest");
    byId("daymap-stats").textContent = text;
    for (const id of ["daymap-ghost", "daymap-walk", "daymap-sleepers", "daymap-ride", "daymap-stops", "daymap-where", "daymap-did", "daymap-hours"]) byId(id).replaceChildren();
    byId("daymap-doing").textContent = "";
  };

  /**
   * @param {DayMapPage} page
   */
  const build = (page) => {
    byId("daymap-stats").textContent = [dayLine(page), ...statsOf(page)].join(" · ");
    const sides = cardNames(page.stops);
    byId("daymap-stops").replaceChildren(
      ...page.stops.flatMap((stop, index) => {
        if (stop.x === null || stop.y === null) return [];
        const group = drawn("g", "daymap-stop", { transform: `translate(${stop.x} ${stop.y})`, "data-from": stop.from });
        const mark = stop.home ? drawn("path", "daymap-house", { d: "M-16 12 L-16 -4 L0 -18 L16 -4 L16 12 Z" }) : drawn("circle", "daymap-pin", { r: 12 });
        group.append(mark);
        if (sides[index] === null) return [group];
        const name = drawn("text", "daymap-stop-name", { x: 0, y: sides[index] === "below" ? 50 : -28, "text-anchor": anchorOf(stop.x) });
        name.textContent = stop.name;
        group.append(name);
        return [group];
      }),
    );
    /**
     * @param {"where" | "doing"} row
     * @returns {HTMLElement[]}
     */
    const rowOf = (row) =>
      bandsView(page, endOf(page), 0, 100).flatMap((band, index) => {
        if (band.row !== row) return [];
        const one = document.createElement("span");
        one.className = `daymap-band daymap-band-${band.kind}`;
        one.style.left = `${band.x}%`;
        one.style.width = `${band.w}%`;
        one.setAttribute("data-from", String(page.strip[index].from));
        one.title = band.label;
        return [one];
      });
    byId("daymap-where").replaceChildren(...rowOf("where"));
    byId("daymap-did").replaceChildren(...rowOf("doing"));
    byId("daymap-hours").replaceChildren(
      ...hoursView(page, 0, 100)
        .filter((_, index) => index % 2 === 0)
        .map((hour) => {
          const one = document.createElement("span");
          one.textContent = hour.label;
          one.style.left = `${hour.x}%`;
          return one;
        }),
    );
    scrub.max = String(page.length);
  };

  /**
   * @param {"rewind" | "1" | "8" | "60"} which
   */
  const choose = (which) => {
    const page = state.page;
    if (page === null || state.play === null) return;
    const now = Date.now();
    state.play = which === "rewind" ? rewound(page, now) : Number(which) === 1 && state.play.t >= endOf(page) ? livePlay(page, now) : setSpeed(state.play, page, Number(which), now);
    run();
  };

  for (const button of box.querySelectorAll(".daymap-play")) {
    button.addEventListener("click", () => choose(/** @type {"rewind" | "1" | "8" | "60"} */ (button.getAttribute("data-play") ?? "1")));
  }
  scrub.addEventListener("input", () => {
    if (state.page === null) return;
    state.play = scrubbedTo(state.page, Number(scrub.value), Date.now());
    run();
  });
  const replay = byId("daymap-replay");
  replay.addEventListener("click", () => {
    const speeds = byId("daymap-speeds");
    speeds.hidden = !speeds.hidden;
    replay.setAttribute("aria-expanded", String(!speeds.hidden));
  });
  const dayPick = byId("daymap-day");
  dayPick.addEventListener("click", () => sheets.pick(dayPick, {
    title: "Which day",
    options: Object.entries(dayNames).map(([id, name]) => ({ id, name })),
    chosen: state.day,
    picked: (id) => {
      state.day = id === "yesterday" ? "yesterday" : "today";
      dayPick.textContent = dayNames[state.day];
      state.at = 0;
      blank("Loading...");
      void load(true);
    },
  }));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else if (state.play?.playing === true) run();
  });

  /**
   * @param {boolean} [force]
   */
  const load = async (force = false) => {
    if (!force && Date.now() - state.at < cardEveryMs) return;
    state.at = Date.now();
    const asked = state.day;
    if (state.on === null) {
      box.hidden = false;
      blank("Loading...");
    }
    /** @type {Response} */
    let response;
    /** @type {unknown} */
    let reply;
    try {
      response = await fetch(dayMapAddress(state.day), { cache: "no-store" });
      reply = await response.json().catch(() => null);
    } catch {
      if (asked !== state.day) return;
      if (state.page === null) blank("Couldn't reach the API.");
      else byId("daymap-stats").textContent = `Couldn't reach the API. ${[dayLine(state.page), ...statsOf(state.page)].join(" · ")}`;
      state.at = 0;
      return false;
    }
    if (asked !== state.day) return;
    if (response.status === 404) {
      state.on = false;
      box.hidden = true;
      stop();
      return;
    }
    state.on = true;
    box.hidden = false;
    const page = readDayMap(reply);
    box.classList.toggle("daymap-guest", page === null || page.guest);
    if (page === null || page.guest) {
      blank(page === null ? "Couldn't read the day map." : "Private while guests are here.");
      if (page !== null) return;
      state.at = 0;
      return false;
    }
    const was = state.page;
    state.page = page;
    build(page);
    if (state.play === null || was === null || was.day !== page.day) state.play = livePlay(page, Date.now());
    run();
  };

  return {
    load,
    again() {
      state.at = 0;
    },
    hide() {
      stop();
    },
    /** @returns {boolean | null} */
    on: () => state.on,
  };
}
