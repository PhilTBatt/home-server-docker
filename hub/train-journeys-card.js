// @ts-check
import { askMostMs, within } from "./kept.js";
import { clockMinutes, londonDay } from "./london.js";
import { clockPattern, errorText, isRunReply, stationPattern } from "./train-explorer-card.js";

export const mostChain = 6;

/**
 * @typedef {{ code: string, name: string }} Place
 * @typedef {Place & { booked: string | null, expected: string | null, late: number | null, platform: string | null, confirmed: boolean }} LegEnd
 * @typedef {{ identity: string, date: string, headcode: string | null, operator: string | null, origin: string, destination: string, from: LegEnd, to: LegEnd, departsMs?: number, arrivesMs?: number, minutes: number }} Leg
 * @typedef {{ at: Place, arrives: string, departs: string, minutes: number, need: number, ok: boolean, spare: number, tight: boolean, bookedMinutes: number | null, bookedOk: boolean | null, platforms: { off: string | null, on: string | null } }} Check
 * @typedef {{ departs: string, arrives: string, minutes: number, changes: number, legs: Leg[], checks: Check[], fastest: boolean, fewest: boolean, tight: boolean, gone: boolean }} Option
 * @typedef {{ day: string, mode: "after" | "by", time: string, from: Place, to: Place, via: Place | null, changeMinutes: number, options: Option[], searched: { note: string }, misses: string[], standIn: boolean, credit: string, disruption?: { state: string, line: string } }} JourneysReply
 * @typedef {{ departs: string, expected: string | null, late: number | null, platform: string | null, confirmed: boolean, headcode: string | null, origin: string, destination: string, gap: number, ok: boolean, tight: boolean }} SoonTrain
 * @typedef {{ day: string, station: Place, after: string, changeMinutes: number, trains: SoonTrain[], credit: string }} SoonReply
 * @typedef {{ kind: "stop", place: Place, time: string, after: string, platform: string, side: "on" | "off", day?: string }} StopLine
 * @typedef {{ kind: "train", text: string }} TrainLine
 * @typedef {{ kind: "change", text: string, tone: "ok" | "tight" | "short" }} ChangeLine
 * @typedef {{ title: string, sub: string, tags: string[], gone: boolean, lines: (StopLine | TrainLine | ChangeLine)[] }} Column
 * @typedef {{ at: Place, time: string, changing: boolean, train: { departs: string, destination: string, headcode: string | null, gap: number | null, need: number, ok: boolean | null } | null, off: { place: Place, arrives: string } | null }} ChainStep
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClockOrNull(value) {
  return value === null || (typeof value === "string" && clockPattern.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlace(value) {
  return isObject(value) && typeof value.code === "string" && /^[A-Z]{3}$/.test(value.code) && typeof value.name === "string" && value.name.length > 0 && value.name.length <= 60;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlatformOrNull(value) {
  return value === null || (typeof value === "string" && /^[A-Z0-9]{1,5}$/.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isEnd(value) {
  return isPlace(value) && isObject(value) && isClockOrNull(value.booked) && isClockOrNull(value.expected) && isPlatformOrNull(value.platform) && typeof value.confirmed === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isLeg(value) {
  return isObject(value) && isEnd(value.from) && isEnd(value.to) && typeof value.destination === "string" && (value.headcode === null || (typeof value.headcode === "string" && /^[A-Z0-9]{1,4}$/.test(value.headcode))) && typeof value.minutes === "number";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCheck(value) {
  return isObject(value) && isPlace(value.at) && typeof value.arrives === "string" && clockPattern.test(value.arrives) && typeof value.departs === "string" && clockPattern.test(value.departs) && Number.isInteger(value.minutes) && Number.isInteger(value.need) && typeof value.ok === "boolean" && typeof value.tight === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isOption(value) {
  if (!isObject(value) || !clockPattern.test(String(value.departs)) || !clockPattern.test(String(value.arrives)) || typeof value.minutes !== "number" || typeof value.changes !== "number") return false;
  if (!Array.isArray(value.legs) || value.legs.length === 0 || value.legs.length > 4 || !value.legs.every(isLeg)) return false;
  return Array.isArray(value.checks) && value.checks.length === value.legs.length - 1 && value.checks.every(isCheck) && typeof value.fastest === "boolean" && typeof value.fewest === "boolean" && typeof value.tight === "boolean" && typeof value.gone === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is JourneysReply}
 */
export function isJourneysReply(value) {
  if (!isObject(value) || (value.mode !== "after" && value.mode !== "by") || !clockPattern.test(String(value.time)) || !isPlace(value.from) || !isPlace(value.to)) return false;
  if (!Array.isArray(value.options) || value.options.length > 8 || !value.options.every(isOption)) return false;
  return isObject(value.searched) && typeof value.searched.note === "string" && Array.isArray(value.misses) && value.misses.every((one) => typeof one === "string") && typeof value.credit === "string" && typeof value.standIn === "boolean" && typeof value.changeMinutes === "number";
}

/**
 * @param {unknown} value
 * @returns {value is SoonReply}
 */
export function isSoonReply(value) {
  if (!isObject(value) || !isPlace(value.station) || !clockPattern.test(String(value.after)) || typeof value.credit !== "string" || typeof value.changeMinutes !== "number") return false;
  return Array.isArray(value.trains) && value.trains.length <= 20 && value.trains.every((one) => isObject(one) && clockPattern.test(String(one.departs)) && isClockOrNull(one.expected) && isPlatformOrNull(one.platform) && typeof one.destination === "string" && Number.isInteger(one.gap) && typeof one.ok === "boolean" && typeof one.tight === "boolean");
}

/**
 * @param {LegEnd} end
 * @returns {string}
 */
function timeOf(end) {
  if (end.booked === null) return end.expected ?? "";
  return end.expected === null || end.expected === end.booked ? end.booked : `${end.booked} (${end.expected})`;
}

/**
 * @param {Check} check
 * @returns {ChangeLine}
 */
export function changeLine(check) {
  const tone = !check.ok ? "short" : check.tight ? "tight" : "ok";
  const verdict = tone === "short" ? "too short" : tone === "tight" ? "tight" : "enough";
  const booked = check.bookedMinutes !== null && check.bookedMinutes !== check.minutes ? `, ${check.bookedMinutes} on the timetable` : "";
  return { kind: "change", text: `Change at ${check.at.name}: ${check.minutes} min (you need ${check.need}${booked}), ${verdict}`, tone };
}

/**
 * @param {number | undefined} at
 * @returns {{ day?: string }}
 */
function dayOf(at) {
  return Number.isFinite(at) ? { day: londonDay(Number(at)) } : {};
}

/**
 * @param {string} day
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
export function dayAcross(day, from, to) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const moved = clockMinutes(to) - clockMinutes(from);
  const days = moved < -720 ? 1 : moved > 720 ? -1 : 0;
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * @param {Option} option
 * @returns {Column}
 */
export function columnOf(option) {
  /** @type {(StopLine | TrainLine | ChangeLine)[]} */
  const lines = [];
  option.legs.forEach((leg, i) => {
    if (i > 0) lines.push(changeLine(option.checks[i - 1]));
    lines.push({ kind: "stop", place: { code: leg.from.code, name: leg.from.name }, time: timeOf(leg.from), after: leg.from.expected ?? leg.from.booked ?? option.departs, platform: leg.from.platform ?? "", side: "on", ...dayOf(leg.departsMs) });
    lines.push({ kind: "train", text: [leg.headcode ?? "", `to ${leg.destination}`, `${leg.minutes} min`].filter((one) => one !== "").join(" · ") });
    lines.push({ kind: "stop", place: { code: leg.to.code, name: leg.to.name }, time: timeOf(leg.to), after: leg.to.expected ?? leg.to.booked ?? option.arrives, platform: leg.to.platform ?? "", side: "off", ...dayOf(leg.arrivesMs) });
  });
  /** @type {string[]} */
  const tags = [];
  if (option.fastest) tags.push("fastest");
  if (option.fewest) tags.push("fewest changes");
  if (option.tight) tags.push("tight change");
  if (option.gone) tags.push("already left");
  return { title: `${option.departs} to ${option.arrives}`, sub: `${option.minutes} min · ${option.changes === 0 ? "direct" : option.changes === 1 ? "1 change" : `${option.changes} changes`}`, tags, gone: option.gone, lines };
}

/**
 * @param {unknown} value
 * @returns {{ disruption: string, warn: boolean }}
 */
export function disruptionLine(value) {
  if (!isObject(value) || typeof value.line !== "string" || typeof value.state !== "string" || [...value.line].length > 240) return { disruption: "", warn: false };
  return { disruption: value.line, warn: value.state === "warn" };
}

/**
 * @param {JourneysReply} reply
 * @param {string} dayWord
 * @returns {{ head: string, columns: Column[], empty: string, searched: string, misses: string, credit: string, disruption: string, warn: boolean }}
 */
export function journeysView(reply, dayWord) {
  const when = reply.mode === "by" ? `arriving by ${reply.time}` : `leaving after ${reply.time}`;
  return {
    head: `${reply.from.name} to ${reply.to.name}, ${when} ${dayWord}${reply.via === null ? "" : `, changing at ${reply.via.name}`}${reply.standIn ? " · stand-in trains" : ""}`,
    columns: reply.options.map(columnOf),
    empty: reply.options.length === 0 ? "No journeys found in the three hours searched." : "",
    searched: `${reply.searched.note}. Changes need ${reply.changeMinutes} min.`,
    misses: `Not searched: ${reply.misses.map((one) => one.charAt(0).toLowerCase() + one.slice(1)).join("; ")}.`,
    credit: reply.credit,
    ...disruptionLine(reply.disruption),
  };
}

/**
 * @param {SoonTrain} train
 * @param {number} need
 * @returns {string}
 */
export function soonText(train, need) {
  const time = train.expected === null || train.expected === train.departs ? train.departs : `${train.departs} (${train.expected})`;
  const verdict = !train.ok ? `too soon to change, you need ${need}` : train.tight ? "tight" : "enough";
  return `${time} to ${train.destination}${train.platform === null ? "" : ` · plat ${train.platform}`} · ${train.gap} min, ${verdict}`;
}

/**
 * @param {Place} at
 * @param {string} time
 * @param {boolean} changing
 * @returns {ChainStep[]}
 */
export function startChain(at, time, changing) {
  return [{ at, time, changing, train: null, off: null }];
}

/**
 * @param {ChainStep[]} chain
 * @param {SoonTrain} train
 * @param {number} need
 * @returns {ChainStep[]}
 */
export function takeTrain(chain, train, need) {
  const last = chain[chain.length - 1];
  if (last === undefined || last.train !== null || chain.length > mostChain) return chain;
  return [...chain.slice(0, -1), { ...last, train: { departs: train.departs, destination: train.destination, headcode: train.headcode, gap: last.changing ? train.gap : null, need, ok: last.changing ? train.ok : null } }];
}

/**
 * @param {ChainStep[]} chain
 * @param {Place} place
 * @param {string} arrives
 * @returns {ChainStep[]}
 */
export function getOff(chain, place, arrives) {
  const last = chain[chain.length - 1];
  if (last === undefined || last.train === null || last.off !== null) return chain;
  const done = [...chain.slice(0, -1), { ...last, off: { place, arrives } }];
  return chain.length >= mostChain ? done : [...done, { at: place, time: arrives, changing: true, train: null, off: null }];
}

/**
 * @param {ChainStep[]} chain
 * @returns {{ text: string, tone: "ok" | "tight" | "short" | "plain" }[]}
 */
export function chainLines(chain) {
  return chain.flatMap((step, i) => {
    /** @type {{ text: string, tone: "ok" | "tight" | "short" | "plain" }[]} */
    const lines = [];
    if (step.train === null) {
      lines.push({ text: i === 0 && !step.changing ? `At ${step.at.name} from ${step.time}: pick a train` : `Off at ${step.at.name} at ${step.time}: pick the next train`, tone: "plain" });
      return lines;
    }
    if (step.train.gap !== null && step.train.ok !== null) {
      const tone = !step.train.ok ? "short" : step.train.gap - step.train.need <= 2 ? "tight" : "ok";
      lines.push({ text: `Change at ${step.at.name}: ${step.train.gap} min (you need ${step.train.need}), ${tone === "short" ? "too short" : tone === "tight" ? "tight" : "enough"}`, tone });
    }
    lines.push({ text: `${step.train.departs} from ${step.at.name} to ${step.train.destination}${step.off === null ? ": tap where you'd get off" : `, off at ${step.off.place.name} at ${step.off.arrives}`}`, tone: "plain" });
    return lines;
  });
}

/**
 * @param {{ from: string, to: string, mode: string, time: string, day: string, change: string }} fields
 * @returns {Record<string, string> | string}
 */
export function journeyAskOf(fields) {
  const from = fields.from.trim().replace(/ {2,}/g, " ");
  const to = fields.to.trim().replace(/ {2,}/g, " ");
  if (!stationPattern.test(from)) return "From: type the station's name or its three-letter code.";
  if (!stationPattern.test(to)) return "To: type the station's name or its three-letter code.";
  if (from.toLowerCase() === to.toLowerCase()) return "From and To must be different stations.";
  /** @type {Record<string, string>} */
  const ask = { from, to };
  if (fields.day === "tomorrow") ask.day = "tomorrow";
  if (fields.time !== "") {
    if (!clockPattern.test(fields.time)) return "Pick a time.";
    ask[fields.mode === "arrive" ? "arrive" : "leave"] = fields.time;
  } else if (fields.day === "tomorrow") return "For tomorrow, pick a time.";
  if (fields.change !== "") {
    if (!/^\d{1,2}$/.test(fields.change) || Number(fields.change) < 1 || Number(fields.change) > 30) return "Minutes to change: a whole number from 1 to 30.";
    ask.change = String(Number(fields.change));
  }
  return ask;
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function input(id) {
  return /** @type {HTMLInputElement} */ (part(id));
}

/**
 * @param {string} tag
 * @param {string} text
 * @param {string} [name]
 * @returns {HTMLElement}
 */
function made(tag, text, name) {
  const one = document.createElement(tag);
  one.textContent = text;
  if (name !== undefined) one.className = name;
  return one;
}

/**
 * @param {string} name
 * @param {HTMLElement} child
 * @returns {HTMLElement}
 */
function holding(name, child) {
  const row = made("li", "", name);
  row.append(child);
  return row;
}

/**
 * @param {string} text
 */
function say(text) {
  part("jny-status").textContent = text;
}

/** @type {{ day: string, need: number, chain: ChainStep[] }} */
const state = { day: "today", need: 5, chain: [] };

/**
 * @param {string} path
 * @returns {Promise<{ status: number, reply: unknown }>}
 */
async function read(path) {
  const response = await fetch(path, { cache: "no-store", signal: within(askMostMs) });
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  return { status: response.status, reply };
}

function drawChain() {
  const box = part("jny-chain");
  box.hidden = state.chain.length === 0;
  part("jny-chain-list").replaceChildren(...chainLines(state.chain).map((line) => made("li", line.text, `jny-chain-line jny-${line.tone}`)));
}

let chainTurn = 0;

/**
 * @param {Place} place
 * @param {string} after
 * @param {string} day
 */
async function soonAt(place, after, day) {
  chainTurn += 1;
  const mine = chainTurn;
  say(`Asking what calls at ${place.name}...`);
  const query = new URLSearchParams({ station: place.code, after, change: String(state.need) });
  if (day !== "today") query.set("day", day);
  try {
    const { status, reply } = await read(`/api/train-explorer/journeys/soon?${query.toString()}`);
    if (mine !== chainTurn) return;
    if (status !== 200 || !isSoonReply(reply)) {
      say(errorText(reply, status));
      return;
    }
    say("");
    part("jny-soon-title").textContent = `Leaving ${reply.station.name} after ${reply.after}`;
    part("jny-soon-note").textContent = reply.trains.length === 0 ? "Nothing calls there in the next hour and a half." : "Tap a train to take it.";
    part("jny-soon-list").replaceChildren(
      ...reply.trains.map((train) => {
        const button = made("button", soonText(train, reply.changeMinutes), `jny-pick jny-${!train.ok ? "short" : train.tight ? "tight" : "ok"}`);
        button.setAttribute("type", "button");
        button.addEventListener("click", () => void takeAndRun(place, train, dayAcross(reply.day, reply.after, train.departs)));
        return holding("jny-soon-row", button);
      }),
    );
    part("jny-soon").hidden = false;
    part("jny-soon").scrollIntoView({ block: "nearest" });
  } catch {
    if (mine === chainTurn) say("The hub didn't answer.");
  }
}

/**
 * @param {Place} place
 * @param {SoonTrain} train
 * @param {string} day
 */
async function takeAndRun(place, train, day) {
  chainTurn += 1;
  const mine = chainTurn;
  const before = state.chain;
  state.chain = takeTrain(state.chain, train, state.need);
  drawChain();
  part("jny-soon").hidden = true;
  part("jny-run").replaceChildren();
  const query = new URLSearchParams({ from: place.code, at: train.departs });
  if (day !== "today") query.set("day", day);
  say("Getting that train's stops...");
  try {
    const { status, reply } = await read(`/api/train-explorer/run?${query.toString()}`);
    if (mine !== chainTurn) return;
    if (status !== 200 || !isRunReply(reply)) {
      say(errorText(reply, status));
      return;
    }
    if (reply.train.headcode !== null && train.headcode !== null ? reply.train.headcode !== train.headcode : reply.train.destination !== train.destination) {
      say(`Two trains leave ${place.name} at ${train.departs}, and the hub could only get the stops of the one to ${reply.train.destination}. Pick another train.`);
      state.chain = before;
      drawChain();
      part("jny-soon").hidden = false;
      return;
    }
    say("");
    const start = reply.stops.findIndex((one) => one.asked === "from");
    const later = reply.stops.slice(start + 1).filter((one) => one.code !== null && one.arrive !== null && !one.cancelled);
    let last = train.departs;
    let lastDay = day;
    part("jny-run").replaceChildren(
      ...later.map((stop) => {
        const arrives = stop.arrive?.expected ?? stop.arrive?.booked ?? "";
        const thatDay = dayAcross(lastDay, last, arrives);
        last = arrives === "" ? last : arrives;
        lastDay = thatDay;
        const button = made("button", `${arrives} ${stop.name}${stop.platform.now === null ? "" : ` · plat ${stop.platform.now}`}`, "jny-pick");
        button.setAttribute("type", "button");
        button.addEventListener("click", () => {
          const there = { code: stop.code ?? "", name: stop.name };
          state.chain = getOff(state.chain, there, arrives);
          part("jny-run").replaceChildren();
          drawChain();
          void soonAt(there, arrives, thatDay);
        });
        return holding("jny-run-row", button);
      }),
    );
  } catch {
    if (mine === chainTurn) say("The hub didn't answer.");
  }
}

/**
 * @param {JourneysReply} reply
 */
function drawJourneys(reply) {
  const view = journeysView(reply, state.day);
  part("jny-head").textContent = view.head;
  part("jny-empty").textContent = view.empty;
  part("jny-tap").hidden = view.columns.length === 0;
  part("jny-searched").textContent = view.searched;
  part("jny-disruption").textContent = view.disruption;
  part("jny-disruption").classList.toggle("jny-warn", view.warn);
  part("jny-misses").textContent = view.misses;
  part("jny-credit").textContent = view.credit;
  part("jny-options").replaceChildren(
    ...view.columns.map((column) => {
      const box = made("article", "", column.gone ? "jny-option jny-gone" : "jny-option");
      box.append(made("h3", column.title, "jny-title"), made("p", column.sub, "jny-sub"));
      if (column.tags.length > 0) box.append(made("p", column.tags.join(" · "), "jny-tags"));
      const list = made("ol", "", "jny-lines");
      for (const line of column.lines) {
        if (line.kind === "stop") {
          const button = made("button", `${line.time} ${line.place.name}${line.platform === "" ? "" : ` · plat ${line.platform}`}`, `jny-pick jny-stop-${line.side}`);
          button.setAttribute("type", "button");
          const after = line.after;
          button.addEventListener("click", () => {
            state.chain = startChain(line.place, after, line.side === "off");
            part("jny-run").replaceChildren();
            drawChain();
            void soonAt(line.place, after, line.day ?? state.day);
          });
          list.append(holding("jny-line", button));
        } else list.append(made("li", line.text, line.kind === "train" ? "jny-line jny-train" : `jny-line jny-change jny-${line.tone}`));
      }
      box.append(list);
      return box;
    }),
  );
  part("jny-found").hidden = false;
}

/**
 * @returns {Record<string, string> | null}
 */
function asked() {
  const ask = journeyAskOf({ from: input("jny-from").value, to: input("jny-to").value, mode: /** @type {HTMLSelectElement} */ (part("jny-mode")).value, time: input("jny-time").value, day: input("jny-tomorrow").checked ? "tomorrow" : "today", change: input("jny-change").value.trim() });
  if (typeof ask === "string") {
    say(ask);
    return null;
  }
  return ask;
}

let turn = 0;

async function find() {
  const ask = asked();
  if (ask === null) return;
  turn += 1;
  const mine = turn;
  say("Searching... (this can take a few of the hub's Realtime Trains reads)");
  try {
    const { status, reply } = await read(`/api/train-explorer/journeys?${new URLSearchParams(ask).toString()}`);
    if (mine !== turn) return;
    if (status !== 200 || !isJourneysReply(reply)) {
      part("jny-found").hidden = true;
      say(errorText(reply, status));
      return;
    }
    state.day = ask.day === "tomorrow" ? "tomorrow" : "today";
    state.need = reply.changeMinutes;
    if (input("jny-change").value.trim() === "") input("jny-change").placeholder = String(reply.changeMinutes);
    say("");
    drawJourneys(reply);
    part("jny-found").scrollIntoView({ block: "start" });
  } catch {
    if (mine === turn) say("The hub didn't answer.");
  }
}

async function wall() {
  const ask = asked();
  if (ask === null) return;
  say("Asking the wall...");
  try {
    const response = await fetch("/api/train-explorer/journeys/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ask, by: "words" }), signal: within(askMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    say(response.status === 200 ? "They're on the wall." : errorText(reply, response.status));
  } catch {
    say("The hub didn't answer.");
  }
}

export const diagramShowPath = "/api/train-lines/show";

/**
 * @param {Record<string, string>} ask
 * @returns {{ view: "diagram", by: "words", journeys: Record<string, string> }}
 */
export function diagramBody(ask) {
  return { view: "diagram", by: "words", journeys: ask };
}

async function diagram() {
  const ask = asked();
  if (ask === null) return;
  say("Asking the wall...");
  try {
    const response = await fetch(diagramShowPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(diagramBody(ask)), signal: within(askMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    say(response.status === 200 ? "They're on the train diagram." : errorText(reply, response.status));
  } catch {
    say("The hub didn't answer.");
  }
}

let diagramWired = false;

/**
 * @param {boolean} on
 */
export function showJourneysDiagram(on) {
  part("jny-diagram").hidden = !on;
  if (!on || diagramWired) return;
  diagramWired = true;
  part("jny-diagram").addEventListener("click", () => void diagram());
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showTrainJourneys(on) {
  part("jny-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("jny-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void find();
  });
  part("jny-wall").addEventListener("click", () => void wall());
  part("jny-soon-close").addEventListener("click", () => {
    part("jny-soon").hidden = true;
  });
  part("jny-chain-clear").addEventListener("click", () => {
    chainTurn += 1;
    say("");
    state.chain = [];
    part("jny-run").replaceChildren();
    part("jny-soon").hidden = true;
    drawChain();
  });
}
