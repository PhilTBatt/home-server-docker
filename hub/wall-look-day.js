// @ts-check

/** @typedef {import("./wall-look-pen.js").LookTab} LookTab */
/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {{ tab: string, time: string, name: string, rank: number, tone: string, at: number, past: boolean }} DayTime */
/** @typedef {{ now: number, items: DayTime[] }} Day */

const london = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const clock = /\b([01]\d|2[0-3]):([0-5]\d)\b/;
const day = 24 * 60;
const most = 5;
const justGone = 180;

/** @type {Readonly<Record<string, string>>} */
export const placeColours = { next: "#FFC857", timer: "#FFC857", outside: "#FFC857", train: "#5CE8A4", server: "#A48BFF", print: "#FF9E4A" };

/** @param {string | null | undefined} text @returns {number | null} */
const minutesOf = (text) => {
  const read = clock.exec(text ?? "");
  return read === null ? null : Number(read[1]) * 60 + Number(read[2]);
};
/** @param {string | null | undefined} text @returns {string | null} */
const timeIn = (text) => clock.exec(text ?? "")?.[0] ?? null;

/** @param {LookTab | undefined} tab @param {string} name @returns {string | null} */
export const rowOf = (tab, name) => tab?.body?.rows?.find(([one]) => one === name)?.[1] ?? null;

/** @param {LookPage} page @param {number} [here] @returns {number | null} */
export function minuteOf(page, here = Date.now()) {
  const made = Date.parse(page.at);
  if (!Number.isFinite(made)) return null;
  return Math.floor((Math.abs(here - made) < 12 * 3_600_000 ? here : made) / 60_000);
}

/** @param {LookPage} page @param {number | null} minute @returns {Day | null} */
export function dayOf(page, minute) {
  if (minute === null) return null;
  const now = minutesOf(london.format(minute * 60_000)) ?? 0;
  const tab = (/** @type {string} */ id) => page.tabs.find((one) => one.id === id && one.body !== null && one.body.state !== "failed");
  /** @type {DayTime[]} */
  const all = [];
  const add = (/** @type {string} */ id, /** @type {string | null} */ time, /** @type {string} */ name, /** @type {number} */ rank, past = false, tone = placeColours[id]) => {
    const at = minutesOf(time);
    if (at === null || time === null || all.some((one) => one.time === time && one.name === name)) return;
    const when = past ? (at > now ? at - day : at) : at < now - justGone ? at + day : at;
    all.push({ tab: id, time, name, rank, tone, at: when, past: when < now });
  };
  const [next, train, outside, print, server, timer] = ["next", "train", "outside", "print", "server", "timer"].map(tab);

  if (next?.body?.draw) {
    const on = next.body?.kick === "On now";
    add("next", timeIn(next.body?.draw.label), next.name, 0, on);
    if (on) add("next", timeIn(rowOf(next, "Ends")), "Finishes", 3);
    const then = /^(.+), (\d\d:\d\d)$/.exec(rowOf(next, "Then") ?? "");
    if (then !== null) add("next", then[2], then[1], 5);
  }
  if (timer) add("timer", timeIn(rowOf(timer, "Goes off")), "Timer", 0);
  if (train?.body?.draw) add("train", timeIn(train.body?.draw.label), train.body?.draw.tone === "bad" ? "Cancelled" : "Train", 1, false, train.body?.draw.tone === "bad" ? "bad" : placeColours.train);
  if (print) {
    add("print", timeIn(/Done at (?:about )?\d\d:\d\d/.exec(print.body?.sub ?? "")?.[0]), "Print done", 2);
    const ended = /(Finished|Stopped|It gave up) at \d\d:\d\d/.exec(print.body?.sub ?? "");
    if (ended !== null) add("print", timeIn(ended[0]), ended[1] === "Finished" ? "Print done" : "Print stopped", 2, true, ended[1] === "It gave up" ? "bad" : placeColours.print);
  }
  if (outside) {
    const sky = outside.body?.draw?.cards?.[0] ?? outside.body?.draw;
    add("outside", timeIn(rowOf(outside, "Wettest")), sky?.snow ? "Most snow" : "Most rain", 4);
    const cold = /^(.+) at (\d\d:\d\d)$/.exec(rowOf(outside, "Coldest") ?? "");
    if (cold !== null) add("outside", cold[2], `Down to ${cold[1]}`, 6);
  }
  if (server?.body?.tone === "bad") add("server", timeIn(rowOf(server, "Stopped")), server.body?.draw?.label ?? "Stopped", 0, true, "bad");

  const gone = all.filter((one) => one.past).sort((a, b) => b.at - a.at).slice(0, 1);
  const coming = all.filter((one) => !one.past).sort((a, b) => a.rank - b.rank).slice(0, most - gone.length).filter((one, i) => i < 3 || one.rank < 6);
  return { now, items: [...gone, ...coming].sort((a, b) => a.at - b.at) };
}
