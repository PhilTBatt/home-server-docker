// @ts-check

export const nightKinds = ["event", "train", "leave", "reminder"];
export const sourceWords = ["ok", "failed", "off"];
export const todayMost = 4;
export const morningMost = 3;
export const afternoonMost = 2;
export const mostMoving = 6;
export const stageWidth = 1280;
export const cardWidth = 236;
export const cardHeight = 64;
export const cardGap = 10;
export const cardStep = 40;
export const stackTop = 126;
export const stackBottom = 412;
export const lampX = 836;
export const afternoonFrame = 43;
export const afternoonLine = 20;
export const goodnightNote = "Goodnight as a tide: today going out on the left, the time under the moon, tomorrow coming in on the right.";
export const guestDayLine = "Private while guests are here";

/**
 * @typedef {"event" | "train" | "leave" | "reminder"} NightKind
 * @typedef {{ time: string | null, title: string, note: string | null, kind: NightKind, done: boolean }} NightItem
 * @typedef {{ date: string, weekday: string, office: boolean | null, items: NightItem[], more: number }} NightDay
 * @typedef {{ items: NightItem[], more: number, freeFrom: string | null }} Afternoon
 * @typedef {"ok" | "failed" | "off"} SourceWord
 * @typedef {{ kind: "goodnight", at: string, guest: boolean, today: NightDay, tomorrow: NightDay & { afternoon: Afternoon | null, first: string | null }, wake: string | null, line: string, sources: { calendar: SourceWord, office: SourceWord, reminders: SourceWord, trains: SourceWord } }} GoodnightPage
 * @typedef {"train" | "event" | "reminder" | "leave" | "afternoon"} CardTone
 * @typedef {{ key: string, side: "today" | "tomorrow", x: number, y: number, w: number, h: number, title: string, lines: string[], tone: CardTone, done: boolean, label: string }} NightCard
 * @typedef {{ x: number, y: number, h: number, tone: CardTone }} Tether
 * @typedef {{ x: number, y: number, tone: CardTone }} Buoy
 * @typedef {{ x: number, y: number, d: number }} Star
 * @typedef {{ kicker: string, day: string, empty: string | null }} SideHead
 * @typedef {{ guest: boolean, clock: string, night: string, line: string, today: SideHead, tomorrow: SideHead, cards: NightCard[], tethers: Tether[], buoys: Buoy[], wake: { time: string, x: number, y: number } | null, back: string, front: string, crest: string, starsA: Star[], starsB: Star[], moving: number, key: string }} GoodnightView
 */

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isWords(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most && !/[\u0000-\u001f\u007f-\u009f]/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isClock(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000;
}

/**
 * @param {unknown} value
 * @returns {value is NightItem}
 */
function isItem(value) {
  if (typeof value !== "object" || value === null) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  return (one.time === null || isClock(one.time)) && isWords(one.title, 60) && (one.note === null || isWords(one.note, 60)) && typeof one.kind === "string" && nightKinds.includes(one.kind) && typeof one.done === "boolean";
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is NightItem[]}
 */
function isItems(value, most) {
  return Array.isArray(value) && value.length <= most && value.every(isItem);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is NightDay}
 */
function isDay(value, most) {
  if (typeof value !== "object" || value === null) return false;
  const day = /** @type {Record<string, unknown>} */ (value);
  return typeof day.date === "string" && /^\d{4}-\d\d-\d\d$/.test(day.date) && isWords(day.weekday, 12) && (day.office === null || typeof day.office === "boolean") && isItems(day.items, most) && isCount(day.more);
}

/**
 * @param {unknown} value
 * @returns {value is GoodnightPage}
 */
export function isGoodnightPage(value) {
  if (typeof value !== "object" || value === null) return false;
  const page = /** @type {Record<string, unknown>} */ (value);
  if (page.kind !== "goodnight" || typeof page.guest !== "boolean" || typeof page.at !== "string" || !isWords(page.line, 120)) return false;
  if (!isDay(page.today, todayMost) || !isDay(page.tomorrow, morningMost)) return false;
  const tomorrow = /** @type {Record<string, unknown>} */ (page.tomorrow);
  if (!(tomorrow.first === null || isClock(tomorrow.first))) return false;
  const afternoon = tomorrow.afternoon;
  if (afternoon !== null) {
    if (typeof afternoon !== "object" || afternoon === undefined) return false;
    const later = /** @type {Record<string, unknown>} */ (afternoon);
    if (!isItems(later.items, afternoonMost) || !isCount(later.more) || !(later.freeFrom === null || isClock(later.freeFrom))) return false;
  }
  if (!(page.wake === null || isClock(page.wake))) return false;
  const sources = page.sources;
  if (typeof sources !== "object" || sources === null) return false;
  const words = /** @type {Record<string, unknown>} */ (sources);
  return ["calendar", "office", "reminders", "trains"].every((key) => typeof words[key] === "string" && sourceWords.includes(/** @type {string} */ (words[key])));
}

/**
 * @param {number} value
 * @returns {number}
 */
function clamp(value) {
  return Math.min(1, Math.max(0, value));
}

/**
 * @param {number} t
 * @returns {number}
 */
function smooth(t) {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
}

/**
 * @param {number} x
 * @param {number} centre
 * @param {number} width
 * @param {number} height
 * @returns {number}
 */
function bump(x, centre, width, height) {
  return height * Math.exp(-Math.pow((x - centre) / width, 2));
}

/**
 * @param {number} x
 * @param {number[]} lifts
 * @returns {number}
 */
export function surface(x, lifts) {
  let y = 512;
  y -= 32 * smooth((432 - x) / 432);
  y += 14 * smooth((x - 848) / 48);
  y -= 46 * smooth((x - 1040) / 240);
  for (const at of lifts) y -= bump(x, at, 24, 16);
  return y;
}

/**
 * @param {number} x
 * @returns {number}
 */
function stillness(x) {
  return 0.15 + 0.85 * smooth(Math.abs(x - 640) / 240 - 0.6);
}

/**
 * @param {number[]} lifts
 * @param {number} off
 * @param {number} amp
 * @param {number} len
 * @param {number} phase
 * @returns {string}
 */
export function waterPath(lifts, off, amp, len, phase) {
  const points = [];
  for (let x = 0; x <= stageWidth; x += 16) points.push(`${x} ${Math.round(surface(x, lifts) + off + amp * stillness(x) * Math.sin(x / len + phase))}`);
  return `M0 720 L${points.join(" L")} L${stageWidth} 720 Z`;
}

/**
 * @param {number[]} lifts
 * @returns {string}
 */
function crestPoints(lifts) {
  const points = [];
  for (let x = 0; x <= stageWidth; x += 8) points.push(`${x},${Math.round(surface(x, lifts)) - 2}`);
  return points.join(" ");
}

/**
 * @param {NightItem} item
 * @returns {CardTone}
 */
function toneOf(item) {
  return item.kind;
}

/**
 * @param {NightItem} item
 * @returns {string}
 */
export function itemTitle(item) {
  if (item.kind === "train" || item.kind === "leave" || item.time === null) return item.title;
  return `${item.time} ${item.title}`;
}

/**
 * @param {NightItem} item
 * @returns {string | null}
 */
export function itemNote(item) {
  if (item.kind !== "event" || !item.done) return item.note;
  return item.note === null ? "Done" : `${item.note} · done`;
}

/**
 * @param {NightDay} day
 * @returns {string}
 */
export function dayLine(day) {
  const kind = day.office === true ? " · office day" : day.office === false ? " · home day" : "";
  const more = day.more > 0 ? ` · ${day.more} more` : "";
  return `${day.weekday}${kind}${more}`;
}

/**
 * @param {Afternoon} afternoon
 * @returns {string[]}
 */
export function afternoonLines(afternoon) {
  const lines = afternoon.items.map((item) => `${item.time === null ? "" : `${item.time} `}${item.title}${item.note === null ? "" : ` · ${item.note}`}`);
  if (afternoon.more > 0) lines.push(`${afternoon.more} more`);
  if (afternoon.freeFrom !== null) lines.push(`Free after ${afternoon.freeFrom}`);
  return lines.slice(0, 3);
}

const londonDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * @param {GoodnightPage} page
 * @param {"today" | "tomorrow"} side
 * @returns {string | null}
 */
function emptyLine(page, side) {
  const day = side === "today" ? page.today : page.tomorrow;
  if (page.guest || day.items.length > 0 || (side === "tomorrow" && page.tomorrow.afternoon !== null)) return null;
  if (side === "today" && londonDay.format(new Date(page.at)) !== page.today.date) return null;
  if (page.sources.calendar === "failed") return "The calendar couldn't be read";
  if (page.sources.calendar === "ok") return side === "today" ? "Nothing in the calendar today" : "Nothing in the calendar tomorrow";
  return null;
}

/**
 * @param {number} seed
 * @returns {Star[]}
 */
export function starsFor(seed) {
  let at = seed;
  const next = () => {
    at = (at * 9301 + 49297) % 233280;
    return at / 233280;
  };
  /** @type {Star[]} */
  const stars = [];
  for (let i = 0; i < 400 && stars.length < 30; i++) {
    const x = Math.round(next() * 1248 + 16);
    const y = Math.round(next() * 380 + 30);
    const d = next() > 0.8 ? 3 : 2;
    const inSaid = x < 340 && y < 130;
    const inLeft = x < 420 && y > 60;
    const inMiddle = x > 440 && x < 840 && y > 120 && y < 350;
    const inMoon = x > 570 && x < 710 && y < 150;
    const inRight = x > 860 && y > 60;
    if (inSaid || inLeft || inMiddle || inMoon || inRight) continue;
    stars.push({ x, y, d });
  }
  return stars;
}

const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @param {GoodnightPage} page
 * @param {number} now
 * @returns {GoodnightView}
 */
export function goodnightView(page, now) {
  /** @type {NightCard[]} */
  const cards = [];
  if (!page.guest) {
    page.today.items.slice(0, todayMost).forEach((item, i) => {
      const note = itemNote(item);
      const title = itemTitle(item);
      cards.push({ key: `today-${i}`, side: "today", x: 32 + i * cardStep, y: stackTop + i * (cardHeight + cardGap), w: cardWidth, h: cardHeight, title, lines: note === null ? [] : [note], tone: toneOf(item), done: item.done, label: note === null ? title : `${title}, ${note}` });
    });
    /** @type {{ title: string, lines: string[], tone: CardTone, h: number, done: boolean }[]} */
    const rising = page.tomorrow.items.slice(0, morningMost).map((item) => {
      const note = itemNote(item);
      return { title: itemTitle(item), lines: note === null ? [] : [note], tone: toneOf(item), h: cardHeight, done: false };
    });
    if (page.tomorrow.afternoon !== null) {
      const room = stackBottom - stackTop - rising.length * (cardHeight + cardGap);
      const fit = Math.max(1, Math.floor((room - afternoonFrame) / afternoonLine));
      const lines = afternoonLines(page.tomorrow.afternoon).slice(0, fit);
      const { items, more } = page.tomorrow.afternoon;
      const hidden = lines.length > items.length ? 0 : items.length - lines.length + more;
      rising.push({ title: hidden > 0 ? `Afternoon · ${hidden} more` : "Afternoon", lines, tone: "afternoon", h: afternoonFrame + lines.length * afternoonLine, done: false });
    }
    let bottom = stackBottom;
    rising.forEach((one, j) => {
      const step = 3 - j;
      const right = stageWidth - 32 - step * cardStep;
      const y = bottom - one.h;
      bottom = y - cardGap;
      cards.push({ key: `tomorrow-${j}`, side: "tomorrow", x: right - cardWidth, y, w: cardWidth, h: one.h, title: one.title, lines: one.lines, tone: one.tone, done: one.done, label: [one.title, ...one.lines].join(", ") });
    });
  }
  const anchors = cards.map((card) => (card.side === "today" ? card.x + 20 : card.x + card.w - 20));
  const lifts = [...anchors, ...(page.wake === null || page.guest ? [] : [lampX])];
  const tethers = cards.map((card, i) => {
    const x = anchors[i];
    const top = card.y + card.h;
    return { x, y: top, h: Math.max(0, Math.round(surface(x, lifts)) - top - 2), tone: card.tone };
  });
  const buoys = anchors.map((x, i) => ({ x, y: Math.round(surface(x, lifts)) - 1, tone: cards[i].tone }));
  const wake = page.wake === null || page.guest ? null : { time: page.wake, x: lampX, y: Math.round(surface(lampX, lifts)) - 38 };
  const stars = starsFor(11);
  const clock = londonClock.format(new Date(now));
  const night = `${page.today.weekday} night · sleep well`;
  const today = { kicker: page.guest ? "Today" : "Today's tide, going out", day: page.guest ? `${page.today.weekday} · ${guestDayLine}` : dayLine(page.today), empty: emptyLine(page, "today") };
  const tomorrow = { kicker: page.guest ? "Tomorrow" : "Tomorrow's tide, coming in", day: page.guest ? page.tomorrow.weekday : dayLine(page.tomorrow), empty: emptyLine(page, "tomorrow") };
  return {
    guest: page.guest,
    clock,
    night,
    line: page.line,
    today,
    tomorrow,
    cards,
    tethers,
    buoys,
    wake,
    back: waterPath(lifts, -14, 4, 32, 0.8),
    front: waterPath(lifts, 0, 3, 22, 0),
    crest: crestPoints(lifts),
    starsA: stars.filter((_, i) => i % 2 === 0),
    starsB: stars.filter((_, i) => i % 2 === 1),
    moving: wake === null ? mostMoving - 1 : mostMoving,
    key: `${clock} ${JSON.stringify({ ...page, at: "" })}`,
  };
}
