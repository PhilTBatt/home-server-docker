// @ts-check
import { wheelNames } from "./drive-shared.js";

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {{ told: number[], felt: (boolean | null)[] }} Live */
/** @typedef {Look & { live?: Live | null, wiring?: boolean }} WiredLook */
/** @typedef {"unknown" | "quiet" | "quiet-told" | "told" | "works" | "wrong"} Signal */
/** @typedef {{ name: string, signal: Signal, turn: number | null, says: string }} MotorNow */
/** @typedef {{ is: "unknown" | "unread" | "flat" | "on", name: string, says: string }} PackNow */
/** @typedef {{ line: string, pretend: boolean, motors: MotorNow[], pack: PackNow, sense: boolean, fault: string }} WiringNow */

export const flatVolts = 2;
export const turnStep = 5;
export const offWords = "Drive mode is off";
export const lostWords = "Can't hear the robot";
export const oldWords = "The robot isn't saying what its wires are doing";
export const pretendWords = "Pretend robot";
export const unknownWords = "Not known";
export const notBuiltWords = "The wiring drawing isn't built yet";
export const keyWords = Object.freeze({ solid: "Measured at the Pico", dotted: "Pico says", grey: "Not known", red: "Pin not moving" });

/** @param {readonly string[]} names @param {boolean} [turning] @returns {string} */
export function faultWords(names, turning = true) {
  if (names.length === 0) return "";
  if (names.length === 1) return `The Pico is ${turning ? `telling the ${names[0]} motor to turn` : `sending the ${names[0]} motor a signal`}, but its pin isn't moving. Its orange wire may be touching something.`;
  const all = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `The Pico is ${turning ? `telling the ${all} motors to turn` : `sending the ${all} motors a signal`}, but their pins aren't moving. Their orange wires may be touching something.`;
}

/** @param {number | undefined} told @param {boolean | null | undefined} felt @returns {Signal} */
export function signalOf(told, felt) {
  if (told === undefined) return "unknown";
  if (told <= 0) return typeof felt === "boolean" ? "quiet" : "quiet-told";
  if (felt === true) return "works";
  return felt === false ? "wrong" : "told";
}

/** @param {number | undefined} wheel @returns {number | null} */
export function turnOf(wheel) {
  if (wheel === undefined || !Number.isFinite(wheel)) return null;
  const share = Math.round((Math.abs(wheel) * 100) / turnStep) * turnStep;
  return wheel === 0 ? 0 : Math.sign(wheel) * Math.max(turnStep, share);
}

/** @param {number | null} turn @returns {string} */
export function turnWords(turn) {
  if (turn === null) return unknownWords;
  return turn === 0 ? "told to stop" : `told ${turn > 0 ? "forwards" : "backwards"}\u00a0${Math.abs(turn)}%`;
}

/** @param {number | null} battery @param {boolean} heard @returns {PackNow} */
function packOf(battery, heard) {
  if (!heard) return { is: "unknown", name: "Motor pack", says: unknownWords };
  if (battery === null) return { is: "unread", name: "Motor pack", says: "not measured" };
  if (battery < flatVolts) return { is: "flat", name: "Motor pack", says: "off or flat" };
  return { is: "on", name: "Motor pack", says: `${battery.toFixed(1)} V` };
}

/** @param {WiredLook} look @returns {WiringNow} */
export function wiringOf(look) {
  const heard = look.on && look.robot !== null && look.robot.there;
  const live = heard ? (look.live ?? null) : null;
  const names = wheelNames[look.setup.wheels];
  const motors = names.map((name, index) => {
    const turn = heard ? turnOf(look.wheels[index]) : null;
    return { name: `${name[0].toUpperCase()}${name.slice(1)}`, signal: signalOf(live?.told[index], live?.felt[index]), turn, says: turnWords(turn) };
  });
  const wrong = names.map((_name, index) => index).filter((index) => motors[index].signal === "wrong");
  return {
    line: !look.on ? offWords : !heard ? lostWords : live === null ? oldWords : "",
    pretend: look.on && (look.robot === null ? look.want === "pretend" : look.robot.pretend),
    motors,
    pack: packOf(look.battery, heard),
    sense: look.battery !== null,
    fault: faultWords(wrong.map((index) => names[index]), wrong.every((index) => motors[index].turn !== 0 && motors[index].turn !== null)),
  };
}
