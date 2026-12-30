// @ts-check

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {{ told: number[], felt: (boolean | null)[] }} Live */
/** @typedef {Look & { live?: Live | null }} LiveLook */
/** @typedef {{ at: number, look: LiveLook }} Seen */
/** @typedef {{ title: string, is: "good" | "odd" | "unsure", says: string[] }} Finding */
/** @typedef {{ head: string, parts: Finding[] }} Findings */

export const thresholds = Object.freeze({
  reportsLeast: 3,
  turningLeast: 0.03,
  offVolts: 2,
  lowVolts: 4.4,
  jumpVolts: 0.3,
  dipVolts: 0.2,
  clearDipVolts: 0.3,
  bigDipVolts: 1.5,
  holeMs: 300,
  justBeforeMs: 150,
  sameReportMs: 60,
  restMs: 500,
  turnMs: 500,
  longestMs: 1500,
  settleMs: 900,
});

const pins = ["GP0", "GP1", "GP2"];

/** @param {string} words @returns {string} */
const capital = (words) => words.charAt(0).toUpperCase() + words.slice(1);
/** @param {number} value @returns {number} */
const tenth = (value) => Math.round(value * 10) / 10;
/** @param {number} value @returns {string} */
const volts = (value) => value.toFixed(1);
/** @param {Seen[]} seen @returns {number[]} */
const voltsIn = (seen) => seen.flatMap(({ look }) => (typeof look.battery === "number" ? [look.battery] : []));
/** @param {number[]} list @returns {number} */
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];
/** @param {LiveLook} look @returns {string} */
const heldIn = ({ wheels, battery, live, at }) => JSON.stringify([wheels, battery, live ?? null, at]);

/**
 * @param {Seen | null} last
 * @param {Seen} next
 * @returns {boolean}
 */
export function isNewReport(last, next) {
  const robot = next.look.robot;
  if (robot?.there !== true) return false;
  if (last === null || last.look.robot === null) return true;
  if (robot.ageMs < last.look.robot.ageMs || heldIn(last.look) !== heldIn(next.look)) return true;
  return next.at - robot.ageMs - (last.at - last.look.robot.ageMs) > thresholds.sameReportMs;
}

/** @param {LiveLook} look @returns {boolean} */
export function isStill(look) {
  return look.wheels.length > 0 && look.wheels.every((one) => Math.abs(one) < thresholds.turningLeast);
}

/** @param {LiveLook} look @param {number} wheel @returns {boolean} */
export function turnsAlone({ wheels, live }, wheel) {
  if (wheel >= wheels.length || (live != null && !(live.told[wheel] > 0))) return false;
  return wheels.every((one, at) => (at === wheel) === Math.abs(one) >= thresholds.turningLeast);
}

/** @param {Seen[]} rest @returns {Seen[]} */
export const atRest = (rest) => rest.filter(({ look }, at) => at > 0 && isStill(look) && isStill(rest[at - 1].look));

/** @param {Seen[]} seen @returns {boolean} */
const tellsNothing = (seen) => seen.length > 0 && seen.every(({ look }) => look.live == null);

/** @param {Seen[]} rest @returns {{ part: Finding, still: number | null, why: string }} */
function packOf(rest) {
  const found = (/** @type {Finding["is"]} */ is, /** @type {string} */ says, /** @type {number | null} */ still, why = "") => ({ part: { title: "Battery pack", is, says: [says] }, still, why });
  const quiet = atRest(rest);
  const read = voltsIn(quiet);
  if (quiet.length >= thresholds.reportsLeast && read.length === 0 && tellsNothing(quiet)) return found("unsure", "The robot isn't saying what its wires or battery are doing. Its program looks older than this check, so update the robot from the Gadgets page and try again", null);
  if (quiet.length >= thresholds.reportsLeast && read.length === 0) return found("unsure", "No battery reading. Its wire isn't fitted, or it's come loose. This can only check the signals, not the power", null);
  if (read.length < thresholds.reportsLeast) return found("unsure", `Only ${read.length} ${read.length === 1 ? "reading" : "readings"} with everything still. That's too few to say`, null, "Can't tell about its power without enough readings at rest");
  const low = Math.min(...read);
  const high = Math.max(...read);
  const usual = middle(read);
  if (high <= thresholds.offVolts) return found("odd", `${volts(usual)} V. It looks switched off, flat or not joined`, null, "Can't tell about its power with nothing from the pack");
  if (tenth(high - low) >= thresholds.jumpVolts) return found("odd", `Jumped between ${volts(low)} and ${volts(high)} V with nothing turning. It looks like a loose ground or pack wire`, null, "Can't tell about its power while the pack's reading jumps about");
  if (usual < thresholds.lowVolts) return found("odd", `${volts(usual)} V at rest. That looks low for four batteries`, usual);
  return found("good", `${volts(usual)} V at rest, and steady`, usual);
}

/** @param {Seen[]} turning @param {number} wheel @returns {{ is: Finding["is"], says: string }} */
function signalOf(turning, wheel) {
  const pin = pins[wheel];
  const looked = turning.flatMap(({ look }) => (typeof look.live?.felt[wheel] === "boolean" ? [look.live.felt[wheel]] : []));
  const there = looked.filter((one) => one).length;
  if (tellsNothing(turning)) return { is: "unsure", says: "It was told to turn, but the robot didn't say what its signal was doing" };
  if (looked.length < thresholds.reportsLeast) return { is: "unsure", says: `Couldn't look at the signal on ${pin}` };
  if (there === 0) return { is: "odd", says: `${pin} isn't moving, though it's being told to. It looks like something's wrong at the Pico's end of that wire` };
  if (there < looked.length) return { is: "odd", says: `The signal on ${pin} comes and goes: there in ${there} of ${looked.length} reports` };
  return { is: "good", says: `The signal's there on ${pin}` };
}

/** @param {Seen[]} seen @returns {boolean} */
const hasHole = (seen) => seen.some(({ at }, index) => index > 0 && at - seen[index - 1].at > thresholds.holeMs);

/** @param {Seen} seen @returns {number} */
const saidAt = ({ at, look }) => at - (look.robot?.ageMs ?? 0);

/** @typedef {{ dip: number, is: Finding["is"], says: string, none: boolean }} Power */

/** @param {{ seen: Seen[], turning: Seen[], still: number, steady: boolean, pretend: boolean }} from @returns {Power} */
function powerOf({ seen, turning, still, steady, pretend }) {
  const unsure = (/** @type {string} */ says, none = false) => ({ dip: 0, is: /** @type {const} */ ("unsure"), says, none });
  if (!steady) return unsure("Can't tell about its power without a steady signal");
  const first = seen.indexOf(turning[0]);
  if (!seen.slice(0, first).some(({ look }) => isStill(look))) return unsure("Can't tell about its power, because the robot never said it was still first");
  const read = voltsIn(turning);
  if (read.length < thresholds.reportsLeast) return unsure("Too few readings to tell about its power");
  const least = Math.min(...read);
  const dip = tenth(still - least);
  if (dip >= thresholds.dipVolts) {
    const says = `Dipped ${volts(dip)} V while it was told to turn, from ${volts(still)} to ${volts(least)} V`;
    return dip >= thresholds.bigDipVolts ? { dip, is: "odd", says: `${says}. That's a lot: it looks like tired batteries or a loose pack wire`, none: false } : { dip, is: "good", says, none: false };
  }
  const says = `No dip: ${volts(still)} V still, ${volts(least)} V while told to turn`;
  if (pretend) return unsure(says);
  const before = seen[first - 1];
  const caught = isStill(before.look) && typeof turning[0].look.battery === "number" && saidAt(turning[0]) - saidAt(before) <= thresholds.justBeforeMs;
  if (!caught || hasHole(seen)) return unsure(`${says}, but a report was missed, so it could have dipped`);
  return unsure(says, true);
}

/** @param {Power} power @param {boolean} others @returns {{ is: Finding["is"], says: string }} */
function noDip({ is, says, none }, others) {
  if (!none) return { is, says };
  if (others) return { is: "odd", says: `${says}, though another wheel did dip. If this one didn't turn, it looks like its red, brown or orange wire isn't joined` };
  return { is, says: `${says}. If it turned, that's fine: strong batteries hardly dip. If it didn't, check its red, brown and orange wires` };
}

/**
 * @param {{ names: readonly string[], rest: Seen[], wheels: Seen[][], done: boolean, pretend?: boolean }} check
 * @returns {Findings}
 */
export function findingsOf({ names, rest, wheels, done, pretend = false }) {
  const pack = packOf(rest);
  const got = wheels.length;
  const heard = wheels.map((seen, wheel) => {
    const turning = seen.filter(({ look }) => turnsAlone(look, wheel));
    if (turning.length < thresholds.reportsLeast) return { turning, signal: null, power: null };
    const signal = signalOf(turning, wheel);
    return { turning, signal, power: pack.still === null ? null : powerOf({ seen, turning, still: pack.still, steady: signal.is !== "odd", pretend }) };
  });
  const dipped = heard.map(({ power }) => power !== null && power.is === "good" && power.dip >= thresholds.clearDipVolts);
  const head = done ? "Finished. This is what it saw" : got === 0 ? "Stopped early, before any wheel turned" : `Stopped early. It got as far as the ${names[got - 1]} wheel`;
  return {
    head: pretend ? `${head}. This was the pretend robot, so none of it's about real wires` : head,
    parts: [pack.part, ...names.map((name, wheel) => {
      const title = `${capital(name)} wheel`;
      if (wheel >= got) return { title, is: /** @type {const} */ ("unsure"), says: ["Not reached, so nothing to say"] };
      const { turning, signal, power: tried } = heard[wheel];
      if (turning.length === 0) return { title, is: /** @type {const} */ ("unsure"), says: ["The robot never said it was turning this one, so there's nothing to say"] };
      if (signal === null) return { title, is: /** @type {const} */ ("unsure"), says: [`Only ${turning.length} ${turning.length === 1 ? "report" : "reports"} while it was told to turn. That's too few to say`] };
      const power = tried === null ? { is: /** @type {const} */ ("unsure"), says: pack.why } : noDip(tried, dipped.some(Boolean));
      const both = [signal, power];
      const is = both.some((one) => one.is === "odd") ? /** @type {const} */ ("odd") : both.every((one) => one.is === "good") ? /** @type {const} */ ("good") : /** @type {const} */ ("unsure");
      return { title, is, says: both.map((one) => one.says).filter((one) => one !== "") };
    })],
  };
}
