// @ts-check

export const riverStart = 96;
export const riverEnd = 1184;
export const riverMiddle = 372;
export const riverSwing = 36;
export const labelWidth = 150;
export const mostLabels = 12;
export const tickY = 540;
export const labelGap = 18;
export const farGap = 66;
const stageLeft = 32;
const stageRight = 1248;

/**
 * @typedef {{ seq: number, kind: string, title: string, time: string, minute: number }} TodayEvent
 * @typedef {{ text: string, minute: number }} TodayHour
 * @typedef {{ kind: "today", day: string, now: string, span: number, hours: TodayHour[], events: TodayEvent[], more: number, reach: "room" | "home" | "owner" }} TodayPage
 * @typedef {{ name: string, tone: string }} Source
 * @typedef {{ seq: number, x: number, y: number, tone: string, newest: boolean, label: { x: number, above: boolean, far: boolean, edge: number, time: string, title: string } | null }} DropView
 * @typedef {{ name: string, tone: string, count: number }} SourceCount
 * @typedef {{ drops: DropView[], river: string, flowPath: string, ticks: { x: number, text: string, now: boolean }[], sources: SourceCount[], pills: { text: string, tone: string }[], empty: boolean, note: string }} TodayView
 */

/** @type {Record<string, Source>} */
export const sources = {
  "hub.started": { name: "The hub", tone: "yellow" },
  "mode.switched": { name: "Modes", tone: "cyan" },
  "reminder.due": { name: "Reminders", tone: "blue" },
  "trains.changed": { name: "Trains", tone: "mint" },
  "phone.rang": { name: "Find my phone", tone: "warm" },
  "projector.switched": { name: "The projector", tone: "purple" },
  "morning.up": { name: "You", tone: "soft" },
  "session.waiting": { name: "Claude Code", tone: "grey" },
  "screen.paired": { name: "Screens", tone: "grey" },
  "backup.ran": { name: "Backups", tone: "mint" },
  "container.stopped": { name: "Health and watchers", tone: "yellow" },
  "container.started": { name: "Health and watchers", tone: "yellow" },
  "container.unhealthy": { name: "Health and watchers", tone: "yellow" },
  "monitor.down": { name: "Health and watchers", tone: "yellow" },
  "monitor.up": { name: "Health and watchers", tone: "yellow" },
  "watcher.fired": { name: "Health and watchers", tone: "yellow" },
  "note.arrived": { name: "The brain", tone: "purple" },
  "deal.found": { name: "Deals", tone: "mint" },
  "lookup.finished": { name: "Look-ups", tone: "blue" },
  "spend.warned": { name: "Jarvis's spend", tone: "warm" },
  "reminder.snoozed": { name: "Reminders", tone: "blue" },
  "dogs.fed": { name: "The dogs", tone: "soft" },
  "dogs.walked": { name: "The dogs", tone: "soft" },
  "game.achievement": { name: "Games", tone: "blue" },
  "sound.heard": { name: "House sounds", tone: "soft" },
  "print.started": { name: "The printer", tone: "warm" },
  "print.finished": { name: "The printer", tone: "warm" },
  "print.failed": { name: "The printer", tone: "warm" },
  "print.watch.paused": { name: "The printer", tone: "warm" },
  "printer.power": { name: "The printer", tone: "warm" },
};
const other = { name: "Other", tone: "grey" };

/**
 * @param {string} kind
 * @returns {Source}
 */
export function sourceOf(kind) {
  return Object.hasOwn(sources, kind) ? sources[kind] : other;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function isWhole(value, least, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClock(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is TodayPage}
 */
export function isTodayPage(value) {
  if (!isObject(value) || value.kind !== "today") return false;
  if (typeof value.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.day) || !isClock(value.now) || !isWhole(value.span, 60, 1500) || !isWhole(value.more, 0, 1_000_000)) return false;
  if (value.reach !== "room" && value.reach !== "home" && value.reach !== "owner") return false;
  const hours = value.hours;
  if (!Array.isArray(hours) || hours.length > 4 || !hours.every((one) => isObject(one) && isClock(one.text) && isWhole(one.minute, 0, 1500))) return false;
  const events = value.events;
  return Array.isArray(events) && events.length <= 200 && events.every((one) => isObject(one) && isWhole(one.seq, 1, Number.MAX_SAFE_INTEGER) && typeof one.kind === "string" && /^[a-z]{1,20}(?:\.[a-z]{1,20}){1,2}$/.test(one.kind) && typeof one.title === "string" && one.title.length > 0 && one.title.length <= 100 && isClock(one.time) && isWhole(one.minute, 0, 1500));
}

/**
 * @param {number} x
 * @returns {number}
 */
export function riverY(x) {
  return Math.round(riverMiddle + riverSwing * Math.sin(((x - riverStart) / (riverEnd - riverStart)) * Math.PI * 3));
}

/**
 * @param {number} minute
 * @param {number} span
 * @returns {number}
 */
export function riverX(minute, span) {
  return Math.round(riverStart + (Math.min(minute, span) / span) * (riverEnd - riverStart));
}

/**
 * @param {string} text
 * @param {number} most
 * @returns {string}
 */
function cut(text, most) {
  const points = [...text];
  return points.length > most ? `${points.slice(0, most - 1).join("").trimEnd()}\u2026` : text;
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;
}

/**
 * @param {TodayPage} page
 * @returns {TodayView}
 */
export function todayView(page) {
  /** @type {Record<"above" | "below" | "aboveFar" | "belowFar", [number, number][]>} */
  const taken = { above: [], below: [], aboveFar: [], belowFar: [] };
  const fits = (/** @type {[number, number][]} */ lane, /** @type {number} */ left) => lane.every(([from, to]) => left + labelWidth <= from || left >= to);
  /** @type {DropView[]} */
  const drops = page.events.map((event, i) => {
    const x = riverX(event.minute, page.span);
    return { seq: event.seq, x, y: riverY(x), tone: sourceOf(event.kind).tone, newest: i === page.events.length - 1, label: null };
  });
  let labelled = 0;
  for (let i = page.events.length - 1; i >= 0 && labelled < mostLabels; i--) {
    const drop = drops[i];
    const event = page.events[i];
    const left = Math.max(stageLeft, Math.min(stageRight - labelWidth, drop.x - labelWidth / 2));
    if (drops.some((other) => other.label !== null && page.events[drops.indexOf(other)].title === event.title && Math.abs(other.label.x - left) < labelWidth)) continue;
    /** @type {("above" | "below" | "aboveFar" | "belowFar")[]} */
    const lanes = labelled % 2 === 0 ? ["above", "below", "aboveFar", "belowFar"] : ["below", "above", "belowFar", "aboveFar"];
    const lane = lanes.find((name) => fits(taken[name], left));
    if (lane === undefined) continue;
    taken[lane].push([left - 8, left + labelWidth + 8]);
    const above = lane === "above" || lane === "aboveFar";
    const gap = lane === "aboveFar" || lane === "belowFar" ? farGap : labelGap;
    const under = Array.from({ length: 11 }, (_, k) => riverY(Math.max(riverStart, Math.min(riverEnd, left + (labelWidth * k) / 10))));
    const edge = above ? Math.min(drop.y, ...under) - gap : Math.max(drop.y, ...under) + gap;
    drop.label = { x: left, above, far: gap === farGap, edge, time: event.time, title: cut(event.title, 48) };
    labelled++;
  }
  const points = [];
  for (let x = riverStart; x < riverEnd; x += 16) points.push(`${x},${riverY(x)}`);
  points.push(`${riverEnd},${riverY(riverEnd)}`);
  const ticks = page.hours.filter((hour) => hour.minute <= page.span - 90).map((hour) => ({ x: riverX(hour.minute, page.span), text: hour.text, now: false }));
  ticks.push({ x: riverEnd, text: `Now \u00b7 ${page.now}`, now: true });
  /** @type {Map<string, SourceCount>} */
  const counts = new Map();
  for (const event of page.events) {
    const source = sourceOf(event.kind);
    const seen = counts.get(source.name);
    if (seen === undefined) counts.set(source.name, { name: source.name, tone: source.tone, count: 1 });
    else seen.count++;
  }
  const total = page.events.length + page.more;
  const pills = [{ text: total === 0 ? "Nothing yet" : counted(total, "thing happened", "things happened"), tone: "plain" }];
  const last = page.events.at(-1);
  if (last !== undefined) pills.push({ text: `Latest at ${last.time}`, tone: "plain" });
  if (page.reach === "room") pills.push({ text: "Only what anyone may see", tone: "warn" });
  const parts = ["Everything the hub\u2019s events feed has kept today, newest at the right, coloured by where it came from."];
  if (page.reach === "room") parts.push("Guest mode is on, so only what anyone in the room may see is here.");
  if (page.more > 0) parts.push(`The latest ${counted(page.events.length, "is", "are")} drawn, and ${counted(page.more, "earlier one isn\u2019t", "earlier ones aren\u2019t")}.`);
  if (labelled < page.events.length) parts.push("Each dot is one event; the newest have their words, and a run of the same one has them once.");
  return { drops, river: points.join(" "), flowPath: `M${points.join(" L")}`, ticks, sources: [...counts.values()], pills, empty: page.events.length === 0, note: parts.join(" ") };
}
