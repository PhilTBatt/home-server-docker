// @ts-check
import { onTheWay } from "./leave-card.js";
import { clockMinutes, londonMinutes } from "./london.js";

/**
 * @typedef {{ leaves: string, expected: string, cancelled: boolean, platform: string | null, bus?: boolean }} Leg
 * @typedef {{ time: string, where: string, change: string | null, state: string, late: boolean }} TrainRow
 */

const clock = /^\d\d:\d\d$/;
export const mostLater = 4;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} due
 * @param {unknown} expected
 * @returns {string | null}
 */
function comes(due, expected) {
  if (typeof expected === "string" && clock.test(expected)) return expected;
  return typeof due === "string" && clock.test(due) ? due : null;
}

/**
 * @param {Leg} leg
 * @returns {{ text: string, late: boolean }}
 */
export function trainStateText(leg) {
  if (leg.cancelled) return { text: "Cancelled", late: true };
  if (leg.expected === "On time") return { text: "On time", late: false };
  if (clock.test(leg.expected)) return { text: `Expected ${leg.expected}`, late: true };
  return { text: leg.expected, late: true };
}

/**
 * @param {unknown[]} departures
 * @param {unknown} buses
 * @returns {unknown[]}
 */
export function withBuses(departures, buses) {
  if (!Array.isArray(buses) || buses.length === 0) return departures;
  const at = (/** @type {unknown} */ one) => (isObject(one) && typeof one.due === "string" && clock.test(one.due) ? clockMinutes(one.due) : 0);
  return [...departures, ...buses].sort((a, b) => ((at(a) - at(b) + 2160) % 1440) - 720);
}

/**
 * @param {Leg} leg
 * @returns {string | null}
 */
export function boardsAt(leg) {
  return leg.bus === true ? "Replacement bus" : leg.platform === null ? null : `Platform ${leg.platform}`;
}

/**
 * @param {unknown} via
 * @param {unknown} leg
 * @returns {string | null}
 */
export function changeLine(via, leg) {
  if (typeof via !== "string" || via === "" || !isObject(leg) || leg.cancelled === true || !("best" in leg)) return null;
  const tight = !isObject(leg.best) && isObject(leg.tight);
  const next = isObject(leg.best) ? leg.best : isObject(leg.tight) ? leg.tight : null;
  if (next === null) return `Change at ${via}: no train on the board yet`;
  const arrives = comes(leg.arrives, leg.arrivesExpected);
  const leaves = comes(next.leaves, next.expected);
  if (arrives === null || leaves === null) return null;
  const platform = next.bus === true ? ", replacement bus" : typeof next.platform === "string" ? `, platform ${next.platform}` : "";
  const minutes = typeof next.change === "number" && Number.isInteger(next.change) ? ` (${next.change} min${tight ? ", tight" : ""})` : "";
  return `Change at ${via}: ${arrives} to ${leaves}${platform}${minutes}`;
}

/**
 * @param {Leg[]} legs
 * @param {import("./leave-card.js").LeaveView | null} leave
 * @returns {boolean}
 */
export function topSaysIt(legs, leave) {
  if (legs.length === 0 || legs[0].cancelled) return false;
  return leave === null || (leave.state !== "waiting" && leave.state !== "sent") || leave.train === null || leave.train === legs[0].leaves;
}

/**
 * @param {unknown} via
 * @param {Leg[]} legs
 * @returns {TrainRow[]}
 */
export function laterTrains(via, legs) {
  const named = legs.length > 0 && changeLine(via, legs[0]) !== null;
  return legs.slice(1, 1 + mostLater).map((leg) => {
    const state = trainStateText(leg);
    return { time: leg.leaves, where: boardsAt(leg) ?? "No platform yet", change: named ? (changeLine(via, leg)?.replace(`Change at ${via}: `, "Change ") ?? null) : changeLine(via, leg), state: state.text, late: state.late };
  });
}

/**
 * @param {import("./leave-card.js").LeaveView | null} leave
 * @param {number} now
 * @returns {import("./home-tiles.js").Part[]}
 */
function leaveParts(leave, now) {
  if (leave === null) return [];
  if (leave.state === "stopped" && !onTheWay(leave, londonMinutes(now))) return [];
  if (leave.state === "stopped") return [{ is: "bright", text: "On your way" }];
  if ((leave.state !== "waiting" && leave.state !== "sent") || leave.leaveAt === null) return [];
  const left = clockMinutes(leave.leaveAt) - londonMinutes(now);
  if (leave.state === "sent" || left <= 0) return [{ is: "bright", text: "Time to go" }];
  if (left > 60) return [{ is: "line", text: `Leave at ${leave.leaveAt}` }];
  return [{ is: "picture", picture: { draw: "ring", share: 1 - left / 60, words: String(left), under: "min" }, beside: "leave in" }];
}

/**
 * @param {string[]} times
 * @returns {string}
 */
function listed(times) {
  return times.length === 1 ? times[0] : `${times.slice(0, -1).join(", ")} and ${times[times.length - 1]}`;
}

/**
 * @param {{ to: string, via: unknown, legs: Leg[], leave: import("./leave-card.js").LeaveView | null } | { locked: true }} read
 * @param {number} now
 * @returns {import("./home-tiles.js").Part[]}
 */
export function trainTile(read, now) {
  if ("locked" in read) return [{ is: "line", text: "Not asked for while the hub's locked down." }];
  const leg = read.legs.find((one) => !one.cancelled) ?? read.legs[0];
  if (leg === undefined) return [{ is: "line", text: `No trains to ${read.to} listed right now.` }];
  const state = trainStateText(leg);
  const change = changeLine(read.via, leg);
  const off = read.legs.filter((one) => one.cancelled).map((one) => one.leaves);
  const before = leg.cancelled ? [] : off.slice(0, read.legs.indexOf(leg));
  const going = read.leave !== null && read.leave.state !== "stopped" && read.leave.train !== null && off.includes(read.leave.train) ? null : read.leave;
  const where = boardsAt(leg);
  return [
    { is: "big", text: leg.leaves, unit: "" },
    { is: "bright", text: `to ${read.to}` },
    { is: "pill", text: where === null || leg.cancelled ? state.text : `${where} \u00b7 ${state.text.toLowerCase()}`, late: state.late },
    ...(before.length === 0 ? [] : [/** @type {import("./home-tiles.js").Part} */ ({ is: "pill", text: `${listed(before)} cancelled`, late: true })]),
    ...(leg.cancelled && off.length > 1 ? [/** @type {import("./home-tiles.js").Part} */ ({ is: "line", text: `So ${off.length === 2 ? "is" : "are"} the ${off.length > 3 ? `${off.length - 1} after it` : listed(off.slice(1))}` })] : []),
    ...leaveParts(going, now),
    ...(change === null ? [] : [/** @type {import("./home-tiles.js").Part} */ ({ is: "line", text: change })]),
  ];
}
